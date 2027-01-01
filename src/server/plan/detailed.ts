import type {DataSchema, Plan, Task} from '../../shared/types.ts';
import {toDetailedPlan} from './build.ts';
import {readSchema, schemaText, type SchemaResult} from './data-schema.ts';
import {BadReply, BusyError, failures, PublicError} from './errors.ts';
import type {PlanInput} from './input.ts';
import {contextFor, schemaInstruction, taskInstruction, type ChatMessage} from './prompts.ts';
import {callLimit, runSandbase} from './sandbase.ts';
import {assemble, batches, gaps, merge, notesFor, oldTitles, plainSpec, readTasks, salvage, schemaOutline, type Batch, type Reading} from './tasks.ts';
import {readObject, type Fields, type SecretCheck} from './text.ts';

// Layar menunggu 740 detik. Panggilan ulang hanya dimulai bila semua tahap sesudahnya masih selesai dalam 720 detik.
// Panggilan tahap task berjalan bersamaan, jadi seluruh tahap itu dihitung sebagai satu panggilan.
const totalLimit = 4 * callLimit;
const timeFor = (started: number, calls: number): boolean => Date.now() - started + calls * callLimit <= totalLimit;
// Yang boleh diulang hanya jawaban rusak atau tidak lengkap, bukan galat layanan, batas waktu, atau isi yang memuat rahasia.
const retryable = (error: unknown): boolean => !(error instanceof PublicError) || error instanceof BadReply;

// Untuk SandBase saja: model gratisnya sering sibuk beberapa puluh detik, jadi dicoba lagi sampai lima kali per tahap dengan jeda
// yang makin panjang. reserve adalah jumlah panggilan, termasuk percobaan ini, yang masih harus muat dalam batas waktu.
const busyPauses = [5000, 15_000, 30_000, 45_000, 60_000];

// Berakhir lebih cepat bila peminta pergi; runSandbase berikutnya yang menolak melanjutkan.
const pauseFor = (ms: number, gone?: AbortSignal): Promise<void> => new Promise(resolve => {
  const end = () => {
    clearTimeout(timer);
    gone?.removeEventListener('abort', end);
    resolve();
  };
  const timer = setTimeout(end, ms);
  gone?.addEventListener('abort', end);
});

function callerFor(key: string, astra: boolean, containsSecret: SecretCheck, started: number, reserve: number, gone?: AbortSignal) {
  const pauses = astra ? [] : [...busyPauses];
  return async (messages: ChatMessage[]): Promise<string> => {
    for (;;) {
      try {
        return await runSandbase(messages, key, astra, containsSecret, gone);
      } catch (error) {
        const pause = pauses[0];
        if (!(error instanceof BusyError) || pause === undefined || !timeFor(started - pause, reserve)) throw error;
        pauses.shift();
        await pauseFor(pause, gone);
      }
    }
  };
}

// Tahap 1. SandBase gratis, jadi jawaban yang rusak atau tidak lengkap diminta ulang sampai dua kali. Astra ditagih, jadi tidak diulang.
async function writeSpec(input: PlanInput, messages: ChatMessage[], key: string, astra: boolean, containsSecret: SecretCheck, started: number, gone?: AbortSignal): Promise<{spec: Fields; plan: Plan; phaseOf: Map<string, number>}> {
  const call = callerFor(key, astra, containsSecret, started, 3, gone);
  for (let attempt = 1; ; attempt++) {
    try {
      const spec = readObject(await call(attempt === 1 ? messages : [...messages, {role: 'user',
        content: 'Jawaban sebelumnya terpotong atau tidak lengkap. Tulis seluruh objek JSON dari awal, ringkas, dengan semua kunci dari title sampai summary terisi; summary ditulis paling akhir.'}]), containsSecret);
      return {spec, ...toDetailedPlan(spec, input.previous)};
    } catch (error) {
      if (astra || attempt === 3 || !retryable(error) || !timeFor(started, 3)) throw error;
    }
  }
}

// Tahap 2. Skema yang belum lolos pemeriksaan diminta ulang satu kali beserta daftar masalahnya.
// Jawaban tanpa tabel diulang sampai dua kali untuk SandBase dan satu kali untuk Astra. reserve sama artinya dengan di callerFor.
async function designSchema(input: PlanInput, spec: Fields, key: string, astra: boolean, containsSecret: SecretCheck, started: number, reserve: number, gone?: AbortSignal): Promise<{schema?: DataSchema; reason: string; busy: boolean}> {
  const {title, summary, roles, features, flow, acceptance, rules, failures: cases, security} = spec;
  const messages: ChatMessage[] = [
    {role: 'system', content: schemaInstruction},
    {role: 'user', content: JSON.stringify({...contextFor(input), spesifikasi: {title, summary, roles, features, flow, acceptance, rules, failures: cases, security}})}
  ];
  const call = callerFor(key, astra, containsSecret, started, reserve, gone);
  let busy = false;
  let best: SchemaResult | undefined;
  let repairing = false;
  let reason: string = failures.format;
  for (let attempt = 1; attempt <= (astra ? 2 : 3); attempt++) {
    if (attempt > 1 && !timeFor(started, reserve)) break;
    let content = '';
    let result: SchemaResult | undefined;
    let problems: string[];
    try {
      content = await call(messages);
      result = readSchema(readObject(content, containsSecret));
      problems = result.problems;
    } catch (error) {
      reason = error instanceof PublicError ? error.message : failures.format;
      busy = error instanceof BusyError;
      if (!retryable(error)) break;
      problems = [reason === failures.truncated ? 'Jawaban terpotong. Ringkas note dan description, dan hilangkan kunci yang kosong.' : 'Jawaban bukan JSON sesuai bentuk yang diminta atau tidak memuat satu tabel pun.'];
    }
    // Perbaikan yang membuang tabel, kolom, atau statuses bisa punya lebih sedikit masalah, tetapi menghilangkan isi skema.
    if (result && (!best || (problems.length <= best.problems.length && [...best.names].every(name => result!.names.has(name))))) best = result;
    if (!problems.length || repairing) break;
    repairing = Boolean(best);
    messages.push(...(result ? [{role: 'assistant' as const, content}] : []),
      {role: 'user', content: 'Perbaiki masalah berikut, lalu kembalikan seluruh objek JSON lagi:\n- ' + problems.slice(0, 40).join('\n- ')});
  }
  return {schema: best?.schema, reason, busy};
}

const foundation = 'Penyiapan proyek beserta pemeriksaan otomatis, migrasi awal, dan login serta hak akses, sejauh dibutuhkan spesifikasi.';
const release = 'Cadangan data beserta uji pemulihannya, pencatatan galat, penayangan, dan uji terima bersama pengguna, sejauh dibutuhkan spesifikasi. Taruh di fase terakhir.';

// Tahap 3. Fitur dibagi ke beberapa panggilan yang berjalan bersamaan. Kelompok yang gagal memakai daftar baku, jadi plan tetap utuh.
// Kekurangan jawaban SandBase diminta satu kali, hanya untuk bagian yang kurang, lalu digabung. Astra ditagih, jadi kekurangannya langsung dilengkapi di assemble.
async function planTasks(input: PlanInput, spec: Fields, plan: Plan, phaseOf: Map<string, number>, key: string, astra: boolean, containsSecret: SecretCheck, started: number, gone?: AbortSignal): Promise<Pick<Reading, 'tasks' | 'skipped'> & {reason: string}> {
  const groups = batches(plan.features, astra ? 3 : 4);
  let reason = '';
  const write = async (batch: Batch, index: number): Promise<Pick<Reading, 'tasks' | 'skipped'>> => {
    const messages: ChatMessage[] = [{role: 'system', content: taskInstruction}, {role: 'user', content: JSON.stringify({
      ide: input.idea, klarifikasi: input.answers, revisi: input.feedback, spesifikasi: plainSpec(spec),
      fase: plan.roadmap!.map((phase, number) => ({nomor: number + 1, nama: phase.name, tujuan: phase.goal})), skema: schemaOutline(plan.schema),
      fiturLain: plan.features.filter(feature => !batch.features.includes(feature)).map(feature => feature.name),
      bagianIni: batch.features.map(feature => ({feature: feature.name, description: feature.description, phase: (phaseOf.get(feature.id) ?? 0) + 1,
        subfeatures: (feature.subfeatures ?? []).map(({name, description}) => ({name, description}))})),
      tambahan: [index === 0 ? foundation : '', index === groups.length - 1 ? release : ''].filter(Boolean),
      taskLama: oldTitles(input.previous?.tasks ?? [], batch), maksimalTask: batch.limit
    })}];
    const call = callerFor(key, astra, containsSecret, started, 1, gone);
    let best: Reading | undefined;
    for (let attempt = 1; ; attempt++) {
      const last = (): boolean => astra || attempt === 2 || !timeFor(started, 1);
      try {
        const content = await call(messages).catch((error: unknown) => {
          // Jawaban yang terpotong masih memuat task utuh sebelum potongannya.
          const whole = error instanceof BadReply && error.partial ? salvage(error.partial) : '';
          if (!whole) throw error;
          return whole;
        });
        const reading = readTasks(readObject(content, containsSecret), batch, plan, phaseOf, best);
        if (!best && !reading.tasks.length && !reading.skipped.length) throw new BadReply(failures.format);
        best = best ? merge(best, reading, batch) : reading;
        const problems = gaps(best, batch);
        if (last() || !problems.length) return best;
        messages.push({role: 'assistant', content}, {role: 'user', content: 'Yang masih kurang:\n- ' + problems.slice(0, 40).join('\n- ') +
          '\nKembalikan objek JSON dengan bentuk yang sama, hanya berisi task untuk bagian yang kurang itu, lengkap dengan semua kuncinya. Task yang rinciannya kurang ditulis ulang dengan judul yang sama persis. Pakai ref baru; after boleh menunjuk ref dari jawaban sebelumnya.'});
      } catch (error) {
        if (best) return best;
        reason = error instanceof PublicError ? error.message : failures.format;
        if (last() || !retryable(error)) return {tasks: [], skipped: []};
      }
    }
  };
  const readings = await Promise.all(groups.map(write));
  return {tasks: readings.flatMap(reading => reading.tasks), skipped: readings.flatMap(reading => reading.skipped), reason};
}

/** notes berisi hal yang perlu diketahui pengguna tetapi bukan isi plan. */
export async function detailedPlan(input: PlanInput, messages: ChatMessage[], key: string, astra: boolean, containsSecret: SecretCheck, gone?: AbortSignal): Promise<Plan & {notes?: string[]}> {
  const started = Date.now();
  const {spec, plan, phaseOf} = await writeSpec(input, messages, key, astra, containsSecret, started, gone);
  let design = await designSchema(input, spec, key, astra, containsSecret, started, 2, gone);
  plan.schema = design.schema;
  const written = await planTasks(input, spec, plan, phaseOf, key, astra, containsSecret, started, gone);
  // Layanan yang tadi sibuk biasanya sudah pulih setelah tahap task. Task-nya belum merujuk tabel, tetapi PRD-nya jadi utuh.
  if (!design.schema && design.busy && !astra && timeFor(started, 1)) design = await designSchema(input, spec, key, astra, containsSecret, started, 1, gone);
  // Tahap 1 sudah ditagih, jadi hasilnya tetap dikirim walau tahap skema atau task gagal.
  plan.prd[5] = design.schema ? schemaText(design.schema) : 'Skema data belum tersusun. ' + design.reason + ' Bagian lain plan ini sudah lengkap. Kirim revisi “lengkapi skema data” untuk mencoba lagi.';
  if (design.schema) plan.schema = design.schema;
  else delete plan.schema;
  const {tasks, roadmap, missing, patched} = assemble(plan, written.tasks, phaseOf);
  const notes = notesFor(missing, patched, written.skipped, written.reason, ' Kirim revisi “rinci task yang masih baku” untuk mencoba lagi.');
  return {...plan, tasks, roadmap, ...(notes.length ? {notes} : {})};
}
