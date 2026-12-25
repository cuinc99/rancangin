import type {PlanInput} from './input.ts';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const instruction = 'Susun spesifikasi produk pendek, konkret, dan berbahasa Indonesia sesuai ide. Buat 3–5 fitur berbeda (nama dan deskripsi), 2–5 nama halaman, alur, teknologi, skema data dan kriteria penerimaan yang terukur. Untuk revisi, terapkan masukan pada ringkasan sebelumnya. Pertahankan fitur dan ejaan nama fitur yang tidak perlu berubah. Gunakan teks biasa dan kembalikan hanya objek JSON sesuai skema.';

// SandBase dan Astra memakai dua tahap: spesifikasi produk, lalu skema data. Cloudflare AI tetap memakai instruction dan toPlan yang pendek.
const noInvention = 'Jangan mengarang tarif, persentase, tenggat, dasar hukum, nama instansi, target waktu, kinerja, kapasitas, atau fakta lain yang tidak diberikan. Tulis [ISI] di tempat nilainya, misalnya "selesai dalam [ISI] detik". ';
const keepPrevious = 'Bila revisi terisi, terapkan masukannya. planLama adalah isi plan sekarang: pertahankan semua yang tidak diminta berubah beserta rinciannya, ';
const detailedInstruction = 'Kamu analis produk senior. Susun spesifikasi produk yang rinci dan siap dikerjakan tim, berbahasa Indonesia, sesuai ide dan klarifikasi. ' +
  'Tulis hal yang spesifik untuk ide ini, bukan kalimat umum yang cocok untuk aplikasi apa pun. ' + noInvention +
  'SETIAP kebutuhan yang tertulis di ide dan klarifikasi, termasuk laporan, cara bayar, keamanan, pengujian, pemulihan, dan serah terima, wajib muncul di salah satu bagian, atau di outOfScope bila pengguna menundanya. Periksa ide kalimat demi kalimat sebelum menjawab. ' +
  'Isi: summary 3–5 kalimat tentang masalah, pengguna, dan hasil; 2–6 roles dengan tugas, hak akses, dan alur masing-masing (3–7 langkah); ' +
  '5–10 features berbeda, masing-masing 3–5 subfeatures berupa kemampuan yang bisa dibangun dan diuji; 4–8 pages, tidak boleh lebih dari 8, dahulukan layar inti untuk prioritas pertama pengguna dan gabungkan layar pendukung, dengan nama halaman singkat maksimal 60 karakter tanpa penjelasan atau daftar isinya; flow alur utama 5–9 langkah; ' +
  '8–14 acceptance yang bisa diuji; 6–12 rules aturan bisnis yang menyebut siapa, kapan, syarat, dan akibatnya; 6–10 failures berisi kasus gagal, penanganannya, dan siapa yang menindaklanjuti; 3–6 outOfScope sesuai batasan pengguna; ' +
  '4–8 architecture berisi komponen nyata, tanggung jawab, dan aliran datanya; 3–7 technology beserta alasan; 5–10 security. ' +
  'Bila ada langkah antara, misalnya uang sudah diterima petugas tetapi belum disetor, rules wajib menyebut statusnya dan apa yang terkunci selama itu agar tidak diproses dua kali. ' +
  'Model data disusun terpisah, jadi jangan menulis daftar tabel atau kolom. ' +
  keepPrevious + 'dan tulis persis ejaan nama fitur dan subfitur yang tidak perlu berubah. ' +
  'Nama maksimal 60 karakter, deskripsi subfitur maksimal 200, teks lain maksimal 320, summary maksimal 800. Seluruh jawaban maksimal 2800 kata agar JSON tidak terpotong. ' +
  'Semua kunci dari title sampai summary wajib diisi dalam satu jawaban ini; summary ditulis paling akhir. ' +
  'Gunakan teks biasa tanpa Markdown dan kembalikan hanya satu objek JSON dengan bentuk persis: ' +
  '{"title":"","roles":[{"name":"","description":"","flow":[""]}],' +
  '"features":[{"name":"","description":"","subfeatures":[{"name":"","description":""}]}],"pages":[""],"flow":[""],' +
  '"acceptance":[""],"rules":[""],"failures":[""],"outOfScope":[""],"architecture":[""],"technology":[""],"security":[""],"summary":""}';
// DeepSeek sering menutup objek tepat setelah summary, jadi summary diletakkan paling akhir di bentuk di atas.
export const schemaInstruction = 'Kamu arsitek data senior. Rancang skema database relasional yang siap dibuat migrasinya untuk spesifikasi yang diberikan, dan tutup semua fitur, peran, aturan, serta alurnya. ' + noInvention +
  'Standar: nama tabel dan kolom snake_case dengan satu bahasa yang konsisten; tiap tabel punya PK id uuid; FK bernama <tabel>_id dengan ref "tabel.kolom" yang benar-benar ada di jawabanmu; created_at dan updated_at timestamptz; uang decimal(15,2); ' +
  'enum ditulis enum(nilai_a,nilai_b) dengan semua nilainya; tulis UK atau unique constraint untuk data yang tidak boleh ganda, dan indexes untuk pencarian penting. ' +
  'Bila relevan wajib ada tabel pengguna, peran, sesi perangkat, jejak audit, dan riwayat tarif atau harga dengan tanggal berlaku. Kata sandi dan OTP hanya disimpan sebagai hash. ' +
  'Bila banyak catatan A digabung ke satu catatan B (contoh: banyak pesanan dalam satu pengiriman), A wajib punya FK ke B. ' +
  'Setiap langkah antara, seperti menunggu verifikasi, setoran, atau pencocokan, wajib punya nilai status sendiri yang mengunci data agar tidak diproses atau ditagih dua kali. ' +
  'statuses mencatat semua perubahan tiap kolom status: from dan to memakai nilai enum kolom itu, from kosong untuk keadaan awal, by pelakunya, condition syarat dan akibatnya. ' +
  'statuses hanya kunci JSON di luar tables, bukan tabel database: jangan membuat tabel bernama statuses. ' +
  keepPrevious + 'termasuk nama tabel dan kolomnya. ' +
  'Paling banyak 18 tabel. Isi note hanya bila perlu, maksimal 120 karakter. Hilangkan key, ref, dan note yang kosong. Tulis JSON rapat tanpa indentasi agar tidak terpotong. ' +
  'Gunakan teks biasa tanpa Markdown dan kembalikan hanya satu objek JSON dengan bentuk persis: ' +
  '{"tables":[{"name":"","description":"","columns":[{"name":"","type":"","required":true,"key":"PK|FK|UK","ref":"tabel.kolom","note":""}],"indexes":[""]}],' +
  '"statuses":[{"table":"","column":"","transitions":[{"from":"","to":"","by":"","condition":""}]}]}';

export function contextFor(input: PlanInput) {
  return {ide: input.idea, klarifikasi: input.answers, revisi: input.feedback, ringkasanSebelumnya: input.previous?.summary ?? '',
    ...(input.provider !== 'cloudflare' && input.previous?.document ? {planLama: input.previous.document} : {})};
}

export function promptFor(input: PlanInput): ChatMessage[] {
  return [
    {role: 'system', content: input.provider === 'cloudflare' ? instruction : detailedInstruction},
    {role: 'user', content: JSON.stringify(contextFor(input))}
  ];
}
