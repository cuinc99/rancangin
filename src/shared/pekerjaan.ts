// Rincian task dan roadmap yang disusun tanpa AI. Dipakai draft offline, contoh, dan cadangan server saat AI gagal di tahap task.
import type {Phase, Task} from './types.ts';

// Urutan adalah format penyimpanan: nilai baru hanya boleh ditambahkan di akhir.
export const layers = ['Analisis', 'Data', 'Backend', 'Antarmuka', 'Integrasi', 'Pengujian', 'Operasional'];
export const sizes = ['Kecil', 'Sedang', 'Besar'];
export const sizeNotes = ['paling lama setengah hari', 'sekitar satu hari', 'dua sampai tiga hari'];
const [ANALISIS, DATA, BACKEND, ANTARMUKA, , PENGUJIAN] = [0, 1, 2, 3, 4, 5] as const;

export type TaskDetail = Required<Pick<Task, 'description' | 'acceptance' | 'layer' | 'size'>>;
export type StandardTask = TaskDetail & {title: string};

const sentence = (value: string): string => {
  const text = value.trim();
  return text && !/[.!?…]$/.test(text) ? text + '.' : text;
};

/** Empat task untuk satu fitur atau subfitur yang belum punya daftar kerja sendiri. */
export function standardTasks(name: string, description: string): StandardTask[] {
  const scope = sentence(description);
  return [
    {title: 'Tetapkan data dan aturan ' + name, layer: DATA, size: 0,
      description: 'Tulis kolom yang disimpan, aturan validasinya, dan siapa yang boleh membaca atau mengubahnya. Cakupan: ' + scope,
      acceptance: ['Tiap kolom punya tipe, penanda wajib atau opsional, dan satu contoh nilai.', 'Hak baca dan ubah tertulis untuk tiap peran.',
        'Paling sedikit dua kasus gagal punya penanganan yang disepakati.']},
    {title: 'Bangun proses dan penyimpanan ' + name, layer: BACKEND, size: 1,
      description: 'Terapkan aturan yang sudah ditetapkan di sisi server, termasuk pemeriksaan hak akses sebelum data berubah. Cakupan: ' + scope,
      acceptance: ['Data valid tersimpan dan terbaca lagi setelah halaman dimuat ulang.', 'Data tidak valid ditolak dengan pesan yang menyebut kolomnya.',
        'Pengguna tanpa hak akses ditolak, dan datanya tidak berubah.']},
    {title: 'Bangun tampilan ' + name, layer: ANTARMUKA, size: 1,
      description: 'Sambungkan layar ke prosesnya, lengkap dengan keadaan memuat, kosong, berhasil, dan gagal. Cakupan: ' + scope,
      acceptance: ['Alur utama selesai dari layar tanpa langkah manual di luar aplikasi.', 'Keadaan kosong dan gagal memberi tahu langkah berikutnya.',
        'Semua aksi bisa dijalankan dengan keyboard dan terbaca pada lebar 360 px.']},
    {title: 'Uji alur utama dan pemulihan kesalahan ' + name, layer: PENGUJIAN, size: 0,
      description: 'Tulis tes untuk jalur berhasil dan kasus gagal yang sudah ditetapkan, lalu jalankan bersama tes lain.',
      acceptance: ['Ada tes untuk satu alur berhasil dan tiap kasus gagal yang disepakati.', 'Seluruh tes lolos pada pemeriksaan otomatis.']}
  ];
}

const verbs: [pattern: RegExp, layer: number][] = [
  [/^(?:uji|cocokkan|periksa|buka hasil|verifikasi)\b/i, PENGUJIAN],
  [/^(?:tentukan|sepakati|definisikan|petakan|susun|tetapkan)\b/i, ANALISIS],
  [/^(?:rancang|tampilkan|sediakan tabel|bangun (?:formulir|sakelar|tampilan)|tautkan|hubungkan)\b/i, ANTARMUKA]
];
export const layerOf = (title: string): number => verbs.find(([pattern]) => pattern.test(title))?.[1] ?? BACKEND;

/** Rincian untuk task yang hanya punya judul, misalnya dari contoh bawaan. */
export function detailFor(title: string, name: string, description: string, layer = layerOf(title)): TaskDetail {
  const scope = 'Bagian dari ' + name + ': ' + sentence(description);
  if (layer === ANALISIS) return {layer, size: 0, description: scope + ' Hasilnya dicatat di dokumen proyek supaya task berikutnya tidak menebak.',
    acceptance: ['Keputusannya tertulis, lengkap dengan satu contoh nyata.', 'Kasus yang belum pasti ditandai dan punya penanggung jawab.']};
  if (layer === ANTARMUKA) return {layer, size: 1, description: scope + ' Sertakan keadaan memuat, kosong, dan gagal.',
    acceptance: ['Bisa dipakai dengan keyboard dan terbaca pada lebar 360 px.', 'Keadaan kosong dan gagal menyebut langkah berikutnya.']};
  if (layer === PENGUJIAN) return {layer, size: 0, description: scope + ' Tes ditulis agar bisa dijalankan ulang, bukan hanya dicoba sekali.',
    acceptance: ['Jalur berhasil dan paling sedikit satu kasus gagal tercakup.', 'Hasilnya sama saat tes dijalankan dua kali.']};
  return {layer, size: 1, description: scope + ' Aturannya diterapkan di server, bukan hanya di layar.',
    acceptance: ['Data valid berhasil diproses dan tetap ada setelah dimuat ulang.', 'Data tidak valid ditolak dengan pesan yang menyebut penyebabnya.']};
}

export type Named = {name: string; description: string};

/** Membagi fitur berurutan ke paling banyak tiga fase. owner[i] adalah fase fitur ke-i. */
export function standardRoadmap(features: Named[], pages: string[] = []): {roadmap: Phase[]; owner: number[]} {
  const count = Math.min(3, features.length);
  const owner = features.map((_, index) => Math.floor(index * count / features.length));
  const roadmap = Array.from({length: count}, (_, phase): Phase => {
    const own = features.filter((_, index) => owner[index] === phase);
    const names = own.map(item => item.name);
    const label = names.length > 2 ? names.slice(0, 2).join(', ') + ', dan ' + (names.length - 2) + ' lainnya' : names.join(' dan ');
    const last = phase === count - 1;
    return {name: label.length > 100 ? label.slice(0, 99).trimEnd() + '…' : label,
      goal: (phase === 0 ? 'Versi pertama yang sudah bisa dipakai. ' : last ? 'Pelengkap sebelum rilis penuh. ' : 'Perluasan setelah alur inti berjalan. ') +
        own.map(item => sentence(item.description)).join(' ').slice(0, 900),
      exit: [...names.slice(0, 4).map(name => name + ' berjalan dari awal sampai akhir dengan data nyata.'),
        last && pages.length > 1 ? 'Alur penuh dari ' + pages[0] + ' sampai ' + pages.at(-1) + ' lolos uji, dan pemulihan data sudah dicoba.'
          : 'Semua kriteria task di fase ini sudah diperiksa.']};
  });
  return {roadmap, owner};
}

/** Melepas ketergantungan yang menutup lingkaran, supaya selalu ada task yang bisa dimulai. Ketergantungan yang searah
 *  urutan daftar dipertahankan. Mengubah task di tempat dan mengembalikan pasangan yang dilepas. */
export function breakLoops(tasks: Task[]): {task: Task; before: Task}[] {
  const byId = new Map(tasks.map(task => [task.id, task]));
  const open = new Set<string>();
  const done = new Set<string>();
  const cut: {task: Task; before: Task}[] = [];
  const visit = (task: Task): void => {
    open.add(task.id);
    const after = task.after?.filter(id => {
      const before = byId.get(id);
      if (!before) return false;
      if (open.has(id)) {
        cut.push({task, before});
        return false;
      }
      if (!done.has(id)) visit(before);
      return true;
    });
    if (after?.length) task.after = after;
    else delete task.after;
    open.delete(task.id);
    done.add(task.id);
  };
  for (const task of tasks.toReversed()) if (!done.has(task.id)) visit(task);
  return cut;
}

/** Task tidak boleh dijadwalkan di fase sebelum pendahulunya. Mengubah task di tempat. */
export function alignPhases(tasks: Task[]): void {
  const byId = new Map(tasks.map(task => [task.id, task]));
  for (let moved = true; moved;) {
    moved = false;
    for (const task of tasks) for (const before of task.after ?? []) {
      const earliest = byId.get(before)?.phase ?? 0;
      if (earliest <= task.phase) continue;
      task.phase = earliest;
      moved = true;
    }
  }
}
