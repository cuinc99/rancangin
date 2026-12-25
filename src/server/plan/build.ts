import {z} from 'zod';
import type {Feature, Plan, Task} from '../../shared/types.ts';
import {nonempty, type PlanInput} from './input.ts';
import {block, bullets, byteLength, clip, entries, entry, itemLimit, line, named, object, paragraphs, uniqueNames, type Fields} from './text.ts';

const name = nonempty(100);
const body = nonempty(600);
// Jawaban pendek dari Cloudflare AI. Batasnya sama dengan yang diminta di instruksi.
const shortSpec = z.object({
  title: name, summary: nonempty(800),
  flow: body, technology: body, data: body, acceptance: body,
  pages: z.array(name).min(2).max(5),
  features: z.array(z.object({name, description: nonempty(360)})).min(3).max(5)
    .refine(items => new Set(items.map(item => item.name.toLowerCase())).size === items.length)
});

const plainArchitecture = 'Pisahkan antarmuka, aturan aplikasi, dan penyimpanan. Validasi masukan sebelum menyimpan.';
const featureTasks = (f: Feature): Task[] => ['Definisikan kebutuhan', 'Rancang prototipe', 'Implementasikan', 'Uji kriteria penerimaan']
  .map((step, i) => ({id: f.id + '-' + i, title: step + ' · ' + f.name, feature: f.id, phase: Math.min(i, 2), status: 0}));

/** Menyusun plan dari jawaban pendek. Melempar bila bentuknya tidak sesuai. */
export function toPlan(result: unknown, previous: PlanInput['previous']): Plan {
  let raw = object(result) && 'response' in result ? result.response : result;
  if (typeof raw === 'string') {
    if (byteLength(raw) > 8192) throw new Error();
    raw = JSON.parse(raw);
  }
  const spec = shortSpec.parse(raw);
  const features = spec.features.map((f, i): Feature => ({id: 'f' + i, name: f.name, description: f.description}));
  return {title: spec.title, summary: spec.summary, source: 'ai', version: previous ? previous.version + 1 : 1,
    prdSchema: 2, pages: spec.pages, features, tasks: features.flatMap(featureTasks), prd: [
      spec.summary, 'Kriteria penerimaan: ' + spec.acceptance,
      features.map(f => f.name + ' — ' + f.description).join('\n'), spec.flow,
      plainArchitecture, spec.data, spec.technology
    ]};
}

// Browser menolak bagian PRD di atas 100.000 karakter. Rincian subfitur tetap ada di daftar fitur bila dilepas dari sini.
const sectionLimit = 100_000;
function featureSection(features: Feature[]): string {
  const plain = features.map(f => f.name + ' — ' + f.description).join('\n');
  if (!features.some(f => f.subfeatures)) return plain;
  const detailed = features.map(f => [f.name + ' — ' + f.description,
    ...(f.subfeatures ?? []).map(item => '• ' + item.name + ': ' + item.description)].join('\n')).join('\n\n');
  return detailed.length <= sectionLimit ? detailed : plain;
}

// Hasil sudah memakai kuota atau biaya, jadi bidang rinci boleh kosong.
// Yang tetap ditolak: JSON rusak, bidang inti kosong, dan isi yang memuat rahasia.
export function toDetailedPlan(spec: Fields, previous: PlanInput['previous']): Plan {
  const body = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  const title = clip(line(spec.title), 100);
  const summary = clip(body(spec.summary), 4000);
  const featureName = uniqueNames();
  const features = named(spec.features).slice(0, 20).map((f, i): Feature => {
    const subfeatureName = uniqueNames();
    const subfeatures = named(f.subfeatures).slice(0, 12).map((item, j) => {
      const name = subfeatureName(item.name);
      return {id: 's' + i + '-' + j, name, description: clip(entry(item.description) || name, itemLimit)};
    });
    const name = featureName(f.name);
    return {id: 'f' + i, name, description: clip(body(f.description) || subfeatures.map(item => item.name).join(', ') || name, itemLimit),
      ...(subfeatures.length ? {subfeatures} : {})};
  });
  // Nama yang kepanjangan diringkas; teks lengkapnya dipindah ke bagian alur agar tidak hilang.
  const pageDetails: string[] = [];
  const pages = [...new Set((Array.isArray(spec.pages) ? spec.pages : []).map(page => {
    const full = line(object(page) ? page.name : page);
    const name = full.length > 100 ? clip(full.split(/[:(]/)[0]!.trim() || full, 100) : full;
    if (name !== full) pageDetails.push(full);
    return name;
  }).filter(Boolean))].slice(0, 8);
  const roles = named(spec.roles).slice(0, 20).map(role => ({name: clip(role.name, 100), description: entry(role.description), flow: entries(role.flow)}));
  const flowText = body(spec.flow);
  // Diagram alur membaca baris berpanah pertama, jadi alur utama ditulis dengan panah bila ada alur per peran.
  let flow = Array.isArray(spec.flow) ? entries(spec.flow)
    : roles.length && !/→|->/.test(flowText) ? flowText.split(/\n+|(?<=[.!?])\s+/).map(line).filter(Boolean) : flowText ? [flowText] : [];
  if (!flow.length) flow = roles.find(role => role.flow.length)?.flow ?? [];
  const acceptance = entries(spec.acceptance);
  const rules = entries(spec.rules);
  const failureCases = entries(spec.failures);
  const outOfScope = entries(spec.outOfScope);
  const architecture = entries(spec.architecture);
  const security = entries(spec.security);
  const technology = entries(spec.technology);
  if (!title || !summary || !features.length || !pages.length || !flow.length || !acceptance.length ||
      !technology.length) throw new Error();
  // Judul hanya memakai nama subfitur agar progres tetap cocok saat revisi menulis ulang penjelasannya.
  const tasks = features.flatMap((f): Task[] => f.subfeatures ? f.subfeatures.flatMap(item => ([
    ['Tetapkan aturan, data, dan kasus gagal: ', 0], ['Rancang layar dan pesan kesalahan: ', 1], ['Bangun: ', 2], ['Uji masukan benar dan salah: ', 2]
  ] as const).map(([step, phase], i) => ({id: item.id + '-' + i, title: step + item.name, feature: f.id, subfeature: item.id, phase, status: 0}))) : featureTasks(f));
  return {title, summary, source: 'ai', version: previous ? previous.version + 1 : 1, prdSchema: 2, pages, features, tasks, prd: [
    paragraphs(summary, roles.length && 'Pengguna utama: ' + roles.map(role => role.name).join(', ') + '.',
      block('Peran pengguna', roles.filter(role => role.description).map(role => role.name + ': ' + role.description))),
    paragraphs(block('Kriteria penerimaan', acceptance), block('Aturan bisnis', rules),
      block('Kasus gagal', failureCases), block('Di luar versi pertama', outOfScope)),
    featureSection(features),
    paragraphs(flow.map(step => clip(step, itemLimit)).join(' → '),
      block('Alur per peran', roles.filter(role => role.flow.length).map(role => role.name + ': ' + role.flow.join(' → '))),
      block('Rincian halaman', pageDetails)),
    paragraphs(architecture.length ? bullets(architecture) : plainArchitecture, block('Keamanan', security)),
    // Diisi detailedPlan setelah tahap skema.
    '',
    bullets(technology)
  ]};
}
