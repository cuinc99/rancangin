import type {DataSchema, Plan} from '../../shared/types.ts';
import {toDetailedPlan} from './build.ts';
import {readSchema, schemaText, type SchemaResult} from './data-schema.ts';
import {BadReply, BusyError, failures, PublicError} from './errors.ts';
import type {PlanInput} from './input.ts';
import {contextFor, schemaInstruction, type ChatMessage} from './prompts.ts';
import {callLimit, runSandbase} from './sandbase.ts';
import {readObject, type Fields, type SecretCheck} from './text.ts';

// Layar menunggu 560 detik. Panggilan ulang hanya dimulai bila semua panggilan sesudahnya masih selesai dalam 540 detik.
const totalLimit = 3 * callLimit;
const timeFor = (started: number, calls: number): boolean => Date.now() - started + calls * callLimit <= totalLimit;
// Yang boleh diulang hanya jawaban rusak atau tidak lengkap, bukan galat layanan, batas waktu, atau isi yang memuat rahasia.
const retryable = (error: unknown): boolean => !(error instanceof PublicError) || error instanceof BadReply;

// Untuk SandBase saja: layanan yang sedang sibuk dicoba lagi sampai dua kali per tahap setelah jeda. reserve adalah jumlah
// panggilan, termasuk percobaan ini, yang masih harus muat dalam batas waktu.
const busyPauses = [5000, 15_000];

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
async function writeSpec(input: PlanInput, messages: ChatMessage[], key: string, astra: boolean, containsSecret: SecretCheck, started: number, gone?: AbortSignal): Promise<{spec: Fields; plan: Plan}> {
  const call = callerFor(key, astra, containsSecret, started, 2, gone);
  for (let attempt = 1; ; attempt++) {
    try {
      const spec = readObject(await call(attempt === 1 ? messages : [...messages, {role: 'user',
        content: 'Jawaban sebelumnya terpotong atau tidak lengkap. Tulis seluruh objek JSON dari awal, ringkas, dengan semua kunci dari title sampai summary terisi; summary ditulis paling akhir.'}]), containsSecret);
      return {spec, plan: toDetailedPlan(spec, input.previous)};
    } catch (error) {
      if (astra || attempt === 3 || !retryable(error) || !timeFor(started, 2)) throw error;
    }
  }
}

// Tahap 2. Skema yang belum lolos pemeriksaan diminta ulang satu kali beserta daftar masalahnya.
// Jawaban tanpa tabel diulang sampai dua kali untuk SandBase dan satu kali untuk Astra.
async function designSchema(input: PlanInput, spec: Fields, key: string, astra: boolean, containsSecret: SecretCheck, started: number, gone?: AbortSignal): Promise<{schema?: DataSchema; reason: string}> {
  const {title, summary, roles, features, flow, acceptance, rules, failures: cases, security} = spec;
  const messages: ChatMessage[] = [
    {role: 'system', content: schemaInstruction},
    {role: 'user', content: JSON.stringify({...contextFor(input), spesifikasi: {title, summary, roles, features, flow, acceptance, rules, failures: cases, security}})}
  ];
  const call = callerFor(key, astra, containsSecret, started, 1, gone);
  let best: SchemaResult | undefined;
  let repairing = false;
  let reason: string = failures.format;
  for (let attempt = 1; attempt <= (astra ? 2 : 3); attempt++) {
    if (attempt > 1 && !timeFor(started, 1)) break;
    let content = '';
    let result: SchemaResult | undefined;
    let problems: string[];
    try {
      content = await call(messages);
      result = readSchema(readObject(content, containsSecret));
      problems = result.problems;
    } catch (error) {
      reason = error instanceof PublicError ? error.message : failures.format;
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
  return {schema: best?.schema, reason};
}

export async function detailedPlan(input: PlanInput, messages: ChatMessage[], key: string, astra: boolean, containsSecret: SecretCheck, gone?: AbortSignal): Promise<Plan> {
  const started = Date.now();
  const {spec, plan} = await writeSpec(input, messages, key, astra, containsSecret, started, gone);
  const {schema, reason} = await designSchema(input, spec, key, astra, containsSecret, started, gone);
  // Tahap 1 sudah ditagih, jadi hasilnya tetap dikirim walau tahap skema gagal.
  plan.prd[5] = schema ? schemaText(schema) : 'Skema data belum tersusun. ' + reason + ' Bagian lain plan ini sudah lengkap. Kirim revisi “lengkapi skema data” untuk mencoba lagi.';
  return schema ? {...plan, schema} : plan;
}
