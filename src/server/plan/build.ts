import {standardRoadmap} from '../../shared/pekerjaan.ts';
import type {Feature, Phase, Plan} from '../../shared/types.ts';
import type {PlanInput} from './input.ts';
import {plainTasks} from './tasks.ts';
import {block, bullets, clip, entries, entry, itemLimit, line, named, object, paragraphs, uniqueNames, type Fields} from './text.ts';

const plainArchitecture = 'Pisahkan antarmuka, aturan aplikasi, dan penyimpanan. Validasi masukan sebelum menyimpan.';

/** Fase dari jawaban AI beserta fase tiap fitur. Tanpa fase yang terbaca, fitur dibagi berurutan. */
function readPhases(spec: Fields, features: Feature[], pages: string[]): {roadmap: Phase[]; phaseOf: Map<string, number>} {
  const numbers = named(spec.features).map(item => Number(line(item.phase)));
  // Fase tanpa tujuan atau tanpa nama dilengkapi, bukan dibuang: nomor fase di tiap fitur menunjuk urutan aslinya.
  const roadmap = (Array.isArray(spec.phases) ? spec.phases : []).slice(0, 6).map((value, i): Phase => {
    const item: Fields = object(value) ? value : {name: value};
    const own = features.filter((_, j) => numbers[j] === i + 1).map(feature => feature.name).join(', ');
    const name = line(item.name).replace(/^fase\s*\d+\s*[:.–—-]\s*/i, '') || line(item.name);
    return {name: clip(name || own || entry(item.goal) || 'Lanjutan', 100), goal: clip(entry(item.goal) || 'Yang bisa dipakai setelah fase ini: ' + (own || name || 'lanjutan fase sebelumnya') + '.', 1000),
      exit: entries(item.exit).slice(0, 8).map(text => clip(text, 600))};
  });
  if (!named(spec.phases).some(item => entry(item.goal))) {
    const standard = standardRoadmap(features, pages);
    return {roadmap: standard.roadmap, phaseOf: new Map(features.map((feature, i) => [feature.id, standard.owner[i]!]))};
  }
  return {roadmap, phaseOf: new Map(features.map((feature, i) => {
    const phase = numbers[i]!;
    return [feature.id, Number.isInteger(phase) && phase >= 1 ? Math.min(phase, roadmap.length) - 1 : Math.floor(i * roadmap.length / features.length)];
  }))};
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
// Task diisi daftar baku lebih dulu; tahap task menggantinya.
export function toDetailedPlan(spec: Fields, previous: PlanInput['previous']): {plan: Plan; phaseOf: Map<string, number>} {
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
  const {roadmap, phaseOf} = readPhases(spec, features, pages);
  if (!title || !summary || !features.length || !pages.length || !flow.length || !acceptance.length ||
      !technology.length) throw new Error();
  const tasks = features.flatMap(feature => plainTasks(feature, phaseOf.get(feature.id) ?? 0));
  return {phaseOf, plan: {title, summary, source: 'ai', version: previous ? previous.version + 1 : 1, prdSchema: 2, pages, features, tasks, roadmap, prd: [
    paragraphs(summary, roles.length && 'Pengguna utama: ' + roles.map(role => role.name).join(', ') + '.',
      body(spec.problem) && 'Masalah: ' + clip(body(spec.problem), itemLimit), block('Tujuan', entries(spec.goals)), block('Ukuran keberhasilan', entries(spec.metrics)),
      block('Peran pengguna', roles.filter(role => role.description).map(role => role.name + ': ' + role.description)),
      block('Asumsi yang perlu dikonfirmasi', entries(spec.assumptions))),
    paragraphs(block('Kriteria penerimaan', acceptance), block('Aturan bisnis', rules),
      block('Kasus gagal', failureCases), block('Kebutuhan nonfungsional', entries(spec.nonFunctional)), block('Di luar versi pertama', outOfScope)),
    featureSection(features),
    paragraphs(flow.map(step => clip(step, itemLimit)).join(' → '),
      block('Alur per peran', roles.filter(role => role.flow.length).map(role => role.name + ': ' + role.flow.join(' → '))),
      block('Rincian halaman', pageDetails)),
    paragraphs(architecture.length ? bullets(architecture) : plainArchitecture, block('Keamanan', security)),
    // Diisi pemanggilnya: skema data dari tahap 2, atau daftar entitas dari jawaban ringkas.
    '',
    bullets(technology)
  ]}};
}
