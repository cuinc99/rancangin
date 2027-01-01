import {alignPhases, detailFor, layerOf, layers, sizes, standardTasks} from '../../shared/pekerjaan.ts';
import type {DataSchema, Feature, Phase, Plan, Subfeature, Task} from '../../shared/types.ts';
import {clip, entries, entry, line, named, object, type Fields} from './text.ts';

/** Fitur yang dikerjakan satu panggilan AI, dengan nomor urutnya di plan. */
export interface Batch {
  features: Feature[];
  limit: number;
}

// Model kadang mengubah tanda baca atau huruf besar saat menyalin nama. Tanda + dan # dipertahankan karena membedakan C, C++, dan C#.
const same = (value: unknown): string => line(value).toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim();
// Rujukan antartask, misalnya "#1" atau "a-1", dibaca tanpa tanda baca.
const refOf = (value: unknown): string => same(value).replace(/[+#]+/g, ' ').trim();
// Nama yang persis sama selalu menang. Kemiripan hanya dipakai bila tepat satu yang cocok.
function pick<T extends {name: string}>(items: T[], value: unknown): T | undefined {
  const name = line(value).toLowerCase();
  const near = same(value) ? items.filter(item => same(item.name) === same(value)) : [];
  return items.find(item => line(item.name).toLowerCase() === name) ?? (near.length === 1 ? near[0] : undefined);
}
const subfeatureCount = (feature: Feature): number => Math.max(1, feature.subfeatures?.length ?? 0);

/** Membagi fitur berurutan. Satu jawaban dibatasi 8.000 token, jadi tiap kelompok memuat sekitar delapan subfitur. */
export function batches(features: Feature[], most: number): Batch[] {
  const total = features.reduce((sum, feature) => sum + subfeatureCount(feature), 0);
  const size = Math.max(8, Math.ceil(total / most));
  const groups: Feature[][] = [[]];
  let count = 0;
  for (const feature of features) {
    const own = subfeatureCount(feature);
    if (count && count + own > size && groups.length < most) {
      groups.push([]);
      count = 0;
    }
    groups.at(-1)!.push(feature);
    count += own;
  }
  return groups.map(items => ({features: items, limit: Math.min(28, items.reduce((sum, feature) => sum + subfeatureCount(feature), 0) * 3 + 2)}));
}

/** Daftar kerja baku untuk fitur atau subfitur yang belum dirinci AI. */
export function plainTasks(feature: Feature, phase: number, subfeatures = feature.subfeatures ?? []): Task[] {
  const groups = feature.subfeatures?.length ? subfeatures : [undefined];
  return groups.flatMap(item => standardTasks(item?.name ?? feature.name, item?.description ?? feature.description).map((detail, step): Task => {
    const key = (item?.id ?? feature.id) + '-';
    return {id: key + step, feature: feature.id, phase, status: 0, ...(item ? {subfeature: item.id} : {}), ...detail, ...(step ? {after: [key + (step - 1)]} : {})};
  }));
}

const layerNames: [RegExp, number][] = [[/^(?:data|database|basis data|skema)/, 1], [/^(?:back|server|api)/, 2], [/^(?:antar|front|ui|tampilan|layar)/, 3],
  [/^(?:integrasi|integration)/, 4], [/^(?:uji|pengujian|test|qa)/, 5], [/^(?:operasi|ops|devops|infra|rilis|deploy)/, 6], [/^(?:analisis|riset)/, 0]];
const readLayer = (value: unknown, title: string): number => {
  const text = same(value);
  const exact = layers.findIndex(name => name.toLowerCase() === text);
  return exact >= 0 ? exact : text ? layerNames.find(([pattern]) => pattern.test(text))?.[1] ?? layerOf(title) : layerOf(title);
};
const readSize = (value: unknown): number => {
  const index = sizes.findIndex(name => name.toLowerCase() === same(value));
  return index >= 0 ? index : 1;
};

// Jawaban terpotong di tengah daftar masih memuat task utuh sebelum potongannya.
export function salvage(content: string): string {
  let end = content.lastIndexOf('}');
  for (let tries = 0; end > 0 && tries < 60; tries++) {
    const text = content.slice(0, end + 1) + ']}';
    try {
      JSON.parse(text);
      return text;
    } catch {
      end = content.lastIndexOf('}', end - 1);
    }
  }
  return '';
}

/** Menambah satu ketergantungan, kecuali bila membuat task saling menunggu. Yang sudah ada tidak diubah. */
function link(task: Task, before: Task | undefined, ids: Map<string, Task>): void {
  if (!before || task.after?.includes(before.id)) return;
  const seen = new Set<string>();
  const reaches = (from: Task): boolean => from === task || (from.after ?? []).some(id => !seen.has(id) && Boolean(seen.add(id)) && reaches(ids.get(id)!));
  if (!reaches(before)) task.after = [...task.after ?? [], before.id];
}

export interface Reading {
  tasks: Task[];
  /** Judul task yang fiturnya tidak ada di kelompok ini. */
  skipped: string[];
  /** Task menurut ref yang ditulis AI, supaya jawaban perbaikan bisa menunjuk task dari jawaban pertama. */
  refs: Map<string, Task>;
}

/** Mengubah jawaban tahap 3 menjadi task. Fitur tanpa pasangan dan ketergantungan yang berputar tidak ditebak.
 *  earlier adalah jawaban sebelumnya untuk kelompok yang sama; ID baru dilanjutkan dari sana. */
export function readTasks(raw: Fields, batch: Batch, plan: Pick<Plan, 'roadmap'>, phaseOf: Map<string, number>, earlier?: Reading): Reading {
  const list = (Array.isArray(raw.tasks) ? raw.tasks : []).filter(object);
  const last = (plan.roadmap?.length ?? 1) - 1;
  const counts = new Map(batch.features.map(feature => [feature.id, earlier?.tasks.filter(task => task.feature === feature.id).length ?? 0]));
  const titles = new Set<string>();
  const byRef = new Map<string, Task>();
  const waits: [Task, string[]][] = [];
  const tasks: Task[] = [];
  const skipped: string[] = [];
  for (const item of list.slice(0, 120)) {
    const title = clip(line(item.title), 300);
    if (!title) continue;
    const holders = batch.features.filter(f => pick(f.subfeatures ?? [], item.subfeature));
    // Nama fitur yang salah tulis masih bisa dikenali dari subfiturnya. Selain itu task dilewati, bukan dititipkan ke fitur lain.
    const feature = pick(batch.features, item.feature) ?? (holders.length === 1 ? holders[0] : undefined) ??
      (!line(item.feature) && batch.features.length === 1 ? batch.features[0] : undefined);
    if (!feature) {
      skipped.push(title);
      continue;
    }
    const subfeature = pick(feature.subfeatures ?? [], item.subfeature);
    // Judul yang sama di subfitur lain adalah pekerjaan lain.
    const key = JSON.stringify([feature.id, subfeature?.id, title.toLowerCase()]);
    if (titles.has(key)) continue;
    titles.add(key);
    const number = counts.get(feature.id) ?? 0;
    counts.set(feature.id, number + 1);
    const phase = Number(line(item.phase));
    const description = clip(entry(item.description), 1200);
    const acceptance = entries(item.acceptance).slice(0, 8).map(text => clip(text, 500));
    const priority = same(item.priority);
    const task: Task = {id: feature.id + '-t' + number, title, feature: feature.id, status: 0,
      phase: Number.isInteger(phase) && phase >= 1 ? Math.min(phase - 1, last) : phaseOf.get(feature.id) ?? 0,
      ...(subfeature ? {subfeature: subfeature.id} : {}), ...(/^(?:utama|tinggi|high)$/.test(priority) ? {priority: 0} : /^(?:rendah|low)$/.test(priority) ? {priority: 2} : {}),
      ...(description ? {description} : {}), ...(acceptance.length ? {acceptance} : {}), layer: readLayer(item.layer, title), size: readSize(item.size)};
    tasks.push(task);
    const ref = refOf(item.ref);
    if (ref && !byRef.has(ref)) byRef.set(ref, task);
    waits.push([task, entries(item.after).map(refOf)]);
  }
  const ids = new Map([...earlier?.tasks ?? [], ...tasks].map(task => [task.id, task]));
  for (const [task, refs] of waits) for (const ref of refs.slice(0, 8)) link(task, byRef.get(ref) ?? earlier?.refs.get(ref), ids);
  return {tasks, skipped, refs: byRef};
}

const fewestTasks = 2;
const TESTING = layers.indexOf('Pengujian');
// Satu kriteria yang spesifik tetap diterima; menambahinya dengan kriteria umum tidak membuatnya lebih jelas.
const unfinished = (task: Task): boolean => !task.description || !task.acceptance?.length;
// Satuan yang harus tercakup: tiap subfitur, atau fiturnya sendiri bila tidak punya subfitur.
const units = (feature: Feature): (Subfeature | undefined)[] => feature.subfeatures?.length ? feature.subfeatures : [undefined];
const ownedBy = (tasks: Task[], feature: Feature, item?: Subfeature): Task[] => tasks.filter(task => task.feature === feature.id && (!item || task.subfeature === item.id));

/** Kekurangan satu jawaban dibanding permintaannya, ditulis supaya bisa dikirim balik sebagai permintaan perbaikan. */
export function gaps({tasks, skipped}: Pick<Reading, 'tasks' | 'skipped'>, batch: Batch): string[] {
  return [
    ...batch.features.flatMap(feature => units(feature).flatMap(item => {
      const count = ownedBy(tasks, feature, item).length;
      return count >= fewestTasks ? [] : [(item ? 'Subfitur "' + item.name + '" di fitur "' : 'Fitur "') + feature.name + '" baru punya ' + count + ' task; perlu 2–4.'];
    })),
    ...tasks.filter(unfinished).map(task => 'Task "' + task.title + '" belum punya description atau acceptance; tulis keduanya, acceptance 2–3 butir.'),
    ...skipped.map(title => 'Task "' + title + '" memakai nama fitur yang tidak ada di bagianIni.')
  ];
}

/** Menambahkan jawaban perbaikan ke jawaban pertama. Semua task dan urutan kerja dari jawaban pertama tetap:
 *  perbaikan hanya mengisi yang kosong, menambah task di bagian yang kurang, dan menambah urutan yang tidak bertentangan. */
export function merge(best: Reading, next: Reading, batch: Batch): Reading {
  const groupOf = (task: Task): string => JSON.stringify([task.feature, task.subfeature]);
  const keyOf = (task: Task): string => JSON.stringify([task.feature, task.subfeature, same(task.title)]);
  const weak = new Set(best.tasks.filter(unfinished).map(groupOf));
  for (const feature of batch.features) for (const item of units(feature)) {
    if (ownedBy(best.tasks, feature, item).length < fewestTasks) weak.add(JSON.stringify([feature.id, item?.id]));
  }
  const lost = new Set(best.skipped.map(same));
  const known = new Map(best.tasks.map(task => [keyOf(task), task]));
  const tasks = [...best.tasks];
  const waits: [Task, string[]][] = [];
  for (const item of next.tasks) {
    const task = known.get(keyOf(item));
    if (task) {
      if (!unfinished(task)) continue;
      task.description ||= item.description;
      if (!task.acceptance?.length) task.acceptance = item.acceptance;
      if (!task.after?.length) waits.push([task, item.after ?? []]);
    } else if (!unfinished(item) && (weak.has(groupOf(item)) || lost.has(same(item.title)))) {
      waits.push([item, item.after ?? []]);
      delete item.after;
      tasks.push(item);
    }
  }
  const ids = new Map(tasks.map(task => [task.id, task]));
  const current = new Map(tasks.map(task => [keyOf(task), task]));
  const target = new Map(next.tasks.map(task => [task.id, current.get(keyOf(task))]));
  for (const [task, wanted] of waits) for (const id of wanted) link(task, ids.get(id) ?? target.get(id), ids);
  const present = new Set(tasks.map(task => same(task.title)));
  const skipped = new Map([...best.skipped, ...next.skipped].filter(title => !present.has(same(title))).map(title => [same(title), title]));
  return {tasks, skipped: [...skipped.values()], refs: best.refs};
}

// Melengkapi task tanpa deskripsi atau kriteria. Yang sudah ditulis AI tidak diganti.
function complete(task: Task, feature: Feature): void {
  const scope = feature.subfeatures?.find(item => item.id === task.subfeature) ?? feature;
  const standard = detailFor(task.title, scope.name, scope.description, task.layer);
  task.description ||= standard.description;
  if (!task.acceptance?.length) task.acceptance = standard.acceptance;
}

/** Menyatukan hasil semua kelompok dan membuang fase tanpa task. missing adalah bagian yang seluruhnya memakai daftar baku;
 *  patched adalah bagian yang sebagian isinya dilengkapi. */
export function assemble(plan: Plan, written: Task[], phaseOf: Map<string, number>): {tasks: Task[]; roadmap: Phase[]; missing: string[]; patched: string[]} {
  const missing: string[] = [];
  const patched: string[] = [];
  const tasks = plan.features.flatMap(feature => {
    const own = ownedBy(written, feature);
    const phase = phaseOf.get(feature.id) ?? 0;
    if (!own.length) {
      missing.push(feature.name);
      return plainTasks(feature, phase);
    }
    const weak = own.filter(unfinished);
    for (const task of weak) complete(task, feature);
    const list = [...own];
    for (const item of units(feature)) {
      const label = item?.name ?? feature.name;
      const mine = ownedBy(own, feature, item);
      if (!mine.length) {
        missing.push(label);
        list.push(...plainTasks(feature, phase, item && [item]));
        continue;
      }
      const only = mine.length < fewestTasks ? mine[0] : undefined;
      if (only) {
        // Satu task saja berarti pembuatannya atau pengujiannya belum tertulis.
        const standard = plainTasks(feature, only.phase, item && [item]);
        const test = standard.pop()!;
        if (only.layer === TESTING) {
          only.after = [...only.after ?? [], standard.at(-1)!.id];
          list.splice(list.indexOf(only), 0, ...standard);
        } else list.splice(list.indexOf(only) + 1, 0, {...test, after: [only.id]});
      }
      if (only || mine.some(task => weak.includes(task))) patched.push(label);
    }
    if (weak.some(task => task.subfeature == null) && !patched.includes(feature.name)) patched.push(feature.name);
    return list;
  });
  alignPhases(tasks);
  const roadmap = plan.roadmap ?? [];
  const used = roadmap.map((_, phase) => tasks.some(task => task.phase === phase));
  const moved = used.map((_, phase) => used.slice(0, phase).filter(Boolean).length);
  for (const task of tasks) task.phase = moved[task.phase] ?? 0;
  return {tasks, roadmap: roadmap.filter((_, phase) => used[phase]), missing, patched};
}

const some = (names: string[]): string => names.slice(0, 6).join(', ') + (names.length > 6 ? ', dan ' + (names.length - 6) + ' lainnya' : '');

/** Catatan untuk pengguna tentang task yang memakai isi baku atau dilewati. again adalah saran mencoba lagi, bila ada gunanya. */
export const notesFor = (missing: string[], patched: string[], skipped: string[], reason = '', again = ''): string[] => [
  ...(missing.length ? ['Task untuk ' + some(missing) + ' memakai daftar baku karena belum dirinci AI.' + (reason ? ' ' + reason : '') + again] : []),
  ...(patched.length ? ['Rincian AI untuk ' + some(patched) + ' belum lengkap, jadi sebagian deskripsi, kriteria, atau task-nya memakai isi baku. Periksa sebelum dikerjakan.' + (missing.length ? '' : again)] : []),
  ...(skipped.length ? [skipped.length + ' task dari AI dilewati karena fiturnya tidak ada di plan ini: ' + some(skipped.map(title => '“' + clip(title, 80) + '”')) + '.'] : [])
];

/** Nama tabel dan kolom saja, cukup untuk dirujuk task. */
export const schemaOutline = (schema?: DataSchema): string[] => (schema?.tables ?? []).map(table => table.name + ': ' +
  table.columns.map(column => column.name + (column.ref ? ' → ' + column.ref : /^enum/i.test(column.type) ? ' ' + column.type : '')).join(', '));

/** Judul task lama milik fitur di kelompok ini. */
export const oldTitles = (items: {feature: string; subfeature: string; title: string}[], batch: Batch): string[] => items
  .filter(item => batch.features.some(feature => same(feature.name) === same(item.feature)))
  .map(item => item.feature + (item.subfeature ? ' › ' + item.subfeature : '') + ' › ' + item.title);

export const plainSpec = (spec: Fields): Fields => ({title: spec.title, summary: spec.summary,
  roles: named(spec.roles).map(role => role.name + ': ' + entry(role.description)),
  pages: spec.pages, flow: spec.flow, rules: spec.rules, acceptance: spec.acceptance, failures: spec.failures,
  architecture: spec.architecture, technology: spec.technology, security: spec.security});
