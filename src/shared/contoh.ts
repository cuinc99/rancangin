// Data contoh, profil topik, dan templat galeri.
import {shopPrd, shopRoadmap, shopSchema, shopTasks, type DetailedTask} from './contoh-rinci.ts';
import type {DataSchema, Phase, Prd} from './types.ts';

/** Nama, deskripsi, dan indeks task di fitur yang sama. */
export type SubfeatureGroup = [name: string, description: string, members: number[]];
/** Nama, deskripsi, judul task, dan pembagiannya ke subfitur. */
export type FeatureSpec = [name: string, description: string, steps?: string[], groups?: SubfeatureGroup[]];
/** Fase beserta indeks fitur yang dikerjakan di dalamnya. */
export type PhaseSpec = Phase & {features: number[]};
export type Profile = [pattern: RegExp, pages: string[], features: FeatureSpec[]];
/** Nama, deskripsi, dan judul tiga task per subfitur. */
export type SubfeatureSpec = [name: string, description: string, tasks: string[]];

export interface PlanSpec {
  title: string;
  summary: string;
  audience: string;
  priority: string;
  pages: string[];
  features: FeatureSpec[];
  limit?: string;
  /** Yang berikut hanya dimiliki contoh bawaan. Tanpa ini, isinya disusun dari daftar fitur. */
  roadmap?: PhaseSpec[];
  tasks?: DetailedTask[][];
  prd?: Prd;
  schema?: DataSchema;
}

export interface Template {
  title: string;
  idea: string;
  audience: string;
  priority: string;
  subfeatures: SubfeatureSpec[][];
  roadmap: PhaseSpec[];
}

export const shop: PlanSpec = {
  title: 'Dashboard Toko opencode',
  summary: 'Catat penjualan dari Tokopedia, Shopee, dan toko offline. Pantau omzet, tren, dan kontribusi tiap kanal dalam satu dashboard pribadi.',
  audience: 'Pemilik toko yang mencatat transaksi dan meninjau performa sendiri',
  priority: 'Ringkasan omzet hari ini dan bulan berjalan',
  pages: ['Ringkasan penjualan', 'Catat transaksi', 'Laporan kanal'],
  features: [
    ['Ringkasan omzet', 'Lihat omzet dan jumlah transaksi hari ini serta bulan berjalan.'],
    ['Pencatatan transaksi', 'Simpan tanggal, nilai, kanal, dan catatan transaksi.'],
    ['Pengelompokan kanal', 'Pisahkan penjualan marketplace dan toko offline.'],
    ['Grafik tren', 'Bandingkan pola penjualan harian dan bulanan.'],
    ['Laporan penjualan', 'Tinjau transaksi menurut rentang tanggal dan kanal.'],
    ['Ekspor CSV', 'Unduh transaksi terfilter untuk pencatatan lanjutan.']
  ],
  roadmap: shopRoadmap, tasks: shopTasks, prd: shopPrd, schema: shopSchema
};
// Tiap subfitur contoh menunjuk indeks task di fitur yang sama.
const shopSubfeatures: SubfeatureGroup[][] = [
  [
    ['Aturan omzet dan periode', 'Definisi omzet bersih, zona waktu, dan label periode yang dipakai semua angka.', [0, 1, 4]],
    ['Kartu metrik utama', 'Kartu omzet dan jumlah transaksi yang membuka daftar sumbernya.', [2, 3, 8]],
    ['Hitungan harian dan bulanan', 'Jumlah transaksi hari ini dan bulan berjalan menurut zona waktu toko.', [5, 6, 9]],
    ['Perbandingan bulan', 'Selisih dengan bulan sebelumnya yang ikut berubah saat transaksi dikoreksi.', [7, 10]]
  ],
  [
    ['Formulir transaksi', 'Input tanggal, nilai, kanal, dan catatan dengan tanggal hari ini terisi.', [2, 4]],
    ['Validasi masukan', 'Aturan kolom wajib, nominal positif, dan pesan kesalahan spesifik.', [0, 5, 10]],
    ['Riwayat pencatatan', 'Transaksi ber-ID unik yang langsung muncul di daftar terbaru.', [6, 7]],
    ['Koreksi dan pembatalan', 'Ubah atau batalkan transaksi tanpa menghilangkan riwayat.', [1, 3, 8, 9]]
  ],
  [
    ['Daftar kanal', 'Tokopedia, Shopee, toko offline, dan penanganan kanal yang tidak dikenal.', [0, 5, 10]],
    ['Pemilihan kanal', 'Setiap transaksi menyimpan satu referensi kanal dari formulir.', [2, 4]],
    ['Filter dan kontribusi', 'Saring transaksi dan lihat porsi omzet tiap kanal.', [3, 6, 7, 9]],
    ['Arsip kanal', 'Nonaktifkan kanal sambil mempertahankan label transaksi lama.', [1, 8]]
  ],
  [
    ['Grafik penjualan', 'Grafik berlabel dengan nilai per tanggal dan filter kanal.', [2, 3, 7]],
    ['Interval dan perbandingan', 'Pengelompokan harian atau bulanan dengan aturan periode yang sama.', [0, 1, 4, 6]],
    ['Kelengkapan data', 'Tanggal kosong bernilai nol dan angka cocok dengan transaksi sumber.', [5, 9, 10]],
    ['Tabel pendamping', 'Nilai grafik dalam tabel yang dapat dijelajahi dengan keyboard.', [8]]
  ],
  [
    ['Rentang tanggal', 'Pemilih tanggal awal dan akhir dengan pemeriksaan urutan.', [2, 4, 9]],
    ['Tabel laporan', 'Kolom dan urutan tetap dengan akses ke detail transaksi.', [0, 6, 8]],
    ['Filter gabungan', 'Tanggal dan kanal bekerja bersamaan, termasuk saat hasil kosong.', [3, 5]],
    ['Subtotal per kanal', 'Subtotal dari hasil filter yang cocok dengan ringkasan.', [1, 7, 10]]
  ],
  [
    ['Susunan kolom', 'Urutan kolom, format tanggal, dan nilai rupiah yang konsisten.', [0, 1]],
    ['Unduh hasil filter', 'Ekspor hanya transaksi yang sedang ditampilkan.', [2, 3, 4, 8]],
    ['Keamanan isi berkas', 'Karakter khusus dan awalan formula ditangani sebelum ditulis.', [5, 6]],
    ['Nama dan verifikasi berkas', 'Nama mengikuti rentang tanggal dan subtotal dicocokkan ulang.', [7, 9]]
  ]
];
shop.features.forEach((feature, index) => feature.push(undefined, shopSubfeatures[index]!));
export const bookingProfile: Profile = [/reservasi|booking|janji temu|klinik/i, ['Jelajahi jadwal', 'Buat reservasi', 'Kelola reservasi'], [
    ['Ketersediaan', 'Tampilkan slot yang masih kosong berdasarkan tanggal dan layanan.'],
    ['Reservasi', 'Pilih slot, isi kontak, dan terima konfirmasi pemesanan.'],
    ['Perubahan jadwal', 'Pindahkan atau batalkan reservasi sambil melepas slot lama.']
  ]];
export const profiles: Profile[] = [
  [/\b(?:portal sekolah|absensi(?: siswa| kelas)?)\b/i, ['Jadwal pelajaran', 'Absensi kelas', 'Daftar tugas', 'Pengumuman kelas'], [
    ['Jadwal pelajaran', 'Lihat jadwal harian menurut kelas.'],
    ['Absensi dan rekap', 'Catat kehadiran siswa dan tinjau rekap per kelas.'],
    ['Tugas dan pengumpulan', 'Pantau tenggat dan progres pengumpulan tugas.'],
    ['Pengumuman kelas', 'Bagikan kabar kelas kepada siswa dan orang tua.']
  ]],
  [/\b(?:kalender konten|kanban konten)\b/i, ['Papan kanban', 'Kalender mingguan', 'Detail konten'], [
    ['Kanban konten', 'Pindahkan kartu antara Ide, Produksi, dan Terbit.'],
    ['Jadwal dan label platform', 'Jadwalkan publikasi mingguan dan filter menurut platform.'],
    ['Brief dan checklist', 'Simpan brief, periksa kesiapan, dan tetapkan penanggung jawab.']
  ]],
  [/\b(?:toko online|keranjang belanja)\b/i, ['Katalog produk', 'Detail produk', 'Keranjang', 'Admin toko'], [
    ['Katalog dan filter', 'Cari produk dan saring biji kopi menurut asal serta tingkat sangrai jika relevan.'],
    ['Keranjang dan checkout WhatsApp', 'Atur jumlah produk lalu kirim rincian pesanan melalui WhatsApp.'],
    ['Stok dan pesanan', 'Perbarui persediaan dan kelola pesanan di halaman admin.']
  ]],
  [/\bkeuangan keluarga\b/i, ['Ringkasan saldo', 'Catat transaksi', 'Anggaran dan tagihan'], [
    ['Pemasukan dan pengeluaran', 'Catat transaksi bersama anggota keluarga dan pantau tren saldo.'],
    ['Anggaran bulanan', 'Atur batas per kategori dan beri peringatan saat hampir habis.'],
    ['Pengingat tagihan', 'Jadwalkan pengingat untuk tagihan rutin.']
  ]],
  [/\bbooking studio\b/i, bookingProfile[1], [
    ['Kalender ketersediaan', 'Lihat paket dan slot studio yang tersedia.'],
    ['Reservasi studio', 'Periksa ringkasan pesanan sebelum konfirmasi dan kirim email konfirmasi.'],
    ['Dasbor studio dan pengingat', 'Kelola jadwal pemilik dan ingatkan pelanggan sehari sebelum sesi.']
  ]],
  bookingProfile,
  [/belajar|kursus|siswa|edukasi|pelajaran/i, ['Katalog materi', 'Ruang belajar', 'Progres belajar'], [
    ['Katalog materi', 'Temukan modul berdasarkan tingkat dan topik.'],
    ['Sesi belajar', 'Buka materi dan simpan posisi terakhir.'],
    ['Evaluasi', 'Kerjakan latihan dan tinjau jawaban serta progres.']
  ]],
  [/toko|jual|stok|inventaris|transaksi|keuangan|omzet|anggaran|pengeluaran/i, ['Ringkasan', 'Catat transaksi', 'Riwayat'], [
    ['Ringkasan aktivitas', 'Tampilkan total dan perubahan pada periode pilihan.'],
    ['Pencatatan transaksi', 'Masukkan nilai, tanggal, kategori, dan catatan.'],
    ['Riwayat transaksi', 'Cari, filter, dan koreksi transaksi yang telah dicatat.']
  ]],
  [/acara|event|komunitas/i, ['Daftar acara', 'Detail acara', 'Pendaftaran'], [
    ['Jadwal acara', 'Jelajahi acara menurut tanggal dan lokasi.'],
    ['Detail acara', 'Lihat agenda, persyaratan, dan kapasitas.'],
    ['Pendaftaran', 'Daftar ke acara dan kelola konfirmasi kehadiran.']
  ]]
];

// Contoh siap pratinjau. Halaman dan nama fitur diambil dari profil topik yang cocok dengan idenya.
export const templates: Record<string, Template> = {
  sekolah: {
    title: 'Portal Sekolah',
    idea: 'Buat portal sekolah untuk guru, siswa, dan orang tua: jadwal pelajaran harian, absensi dengan rekap per kelas, daftar tugas beserta tenggat dan progres pengumpulan, serta pengumuman kelas.',
    audience: 'Guru, siswa, dan orang tua',
    priority: 'Guru mencatat absensi kelas dan orang tua melihat rekapnya',
    roadmap: [
      {name: 'Jadwal dan absensi', features: [0, 1], goal: 'Guru berhenti memakai buku absen. Jadwal hari ini terlihat, kehadiran dicatat dari ponsel, dan orang tua melihat catatan anaknya.',
        exit: ['Satu kelas mencatat absensi selama seminggu penuh tanpa buku cadangan.', 'Orang tua hanya bisa membuka catatan anaknya sendiri.', 'Jadwal bentrok ditolak dengan pesan yang menyebut jadwal terkait.']},
      {name: 'Tugas dan pengumpulan', features: [2], goal: 'Siswa tahu tugas mana yang paling dekat tenggatnya, dan guru melihat siapa yang belum mengumpulkan.',
        exit: ['Satu tugas berjalan dari diberikan sampai terkumpul di satu kelas.', 'Keterlambatan dihitung dengan zona waktu sekolah.']},
      {name: 'Pengumuman kelas', features: [3], goal: 'Kabar kelas sampai ke orang yang tepat tanpa grup chat terpisah.',
        exit: ['Pengumuman hanya terlihat oleh kelas tujuannya.', 'Guru, siswa, dan orang tua menyelesaikan alurnya masing-masing tanpa bantuan.']}
    ],
    subfeatures: [
      [
        ['Jadwal harian per kelas', 'Urutan pelajaran, jam, guru, dan ruang untuk satu hari.', ['Tentukan data jam, mapel, guru, dan ruang', 'Bangun tampilan jadwal hari ini di layar ponsel', 'Tampilkan jadwal menurut kelas dan tanggal']],
        ['Perubahan jadwal', 'Penggantian guru atau jam yang terlihat jelas.', ['Tentukan siapa yang boleh mengubah jadwal', 'Bangun penanda pelajaran yang dipindah atau diganti', 'Simpan perubahan tanpa menimpa jadwal rutin']],
        ['Pencegahan bentrok', 'Guru dan ruang tidak terpakai dua kali pada jam yang sama.', ['Definisikan aturan bentrok guru dan ruang', 'Tulis pesan bentrok yang menyebut jadwal terkait', 'Uji penolakan jadwal bentrok pada batas jam']]
      ],
      [
        ['Pencatatan kehadiran', 'Guru menandai hadir, izin, sakit, atau alpa.', ['Tentukan status kehadiran dan batas waktu koreksi', 'Bangun daftar siswa yang cepat ditandai', 'Simpan absensi satu kelas dalam satu tindakan']],
        ['Rekap per kelas', 'Jumlah kehadiran menurut siswa dan rentang tanggal.', ['Sepakati rumus persentase kehadiran', 'Bangun tabel rekap dan pemilih tanggal', 'Hitung rekap dari catatan absensi terbaru']],
        ['Akses orang tua', 'Orang tua hanya melihat catatan anaknya.', ['Petakan hubungan orang tua dan siswa', 'Bangun ringkasan kehadiran untuk orang tua', 'Uji penolakan akses ke data siswa lain']]
      ],
      [
        ['Daftar tugas dan tenggat', 'Tugas menurut mapel dengan tenggat terdekat di atas.', ['Tentukan isi tugas dan aturan tenggat', 'Bangun daftar tugas untuk guru dan siswa', 'Urutkan tugas aktif menurut tenggat']],
        ['Pengumpulan tugas', 'Siswa menandai atau mengirim hasil tugas.', ['Tentukan bentuk dan batas ukuran pengumpulan', 'Bangun konfirmasi sebelum tugas dikirim', 'Catat waktu kumpul dan tandai keterlambatan']],
        ['Progres kelas', 'Guru melihat siapa yang sudah dan belum mengumpulkan.', ['Tentukan status progres yang dibutuhkan guru', 'Bangun ringkasan progres per tugas', 'Uji hitungan saat siswa pindah kelas']]
      ],
      [
        ['Penulisan pengumuman', 'Guru menulis kabar untuk kelas pilihan.', ['Tentukan peran yang boleh menerbitkan pengumuman', 'Bangun editor dan pratinjau pengumuman', 'Terbitkan pengumuman hanya ke kelas tujuan']],
        ['Daftar kabar kelas', 'Kabar terbaru dan penting mudah ditemukan.', ['Tentukan urutan dan masa tampil kabar', 'Bangun daftar kabar dan keadaan kosong', 'Tampilkan kabar sesuai kelas pengguna']],
        ['Status dibaca', 'Penanda kabar baru untuk setiap pengguna.', ['Tentukan kapan kabar dianggap sudah dibaca', 'Bangun penanda kabar belum dibaca', 'Uji status baca pada dua perangkat']]
      ]
    ]
  },
  studio: {
    title: 'Booking Studio',
    idea: 'Buat aplikasi booking studio foto: kalender ketersediaan, pilihan paket dan slot jam, ringkasan pesanan sebelum konfirmasi, email konfirmasi, pengingat otomatis sehari sebelum jadwal, dan dasbor jadwal untuk pemilik studio.',
    audience: 'Pelanggan studio foto dan pemilik studio',
    priority: 'Pelanggan memilih paket dan slot kosong tanpa jadwal ganda',
    roadmap: [
      {name: 'Jadwal dan paket', features: [0], goal: 'Pelanggan melihat slot kosong dan paket yang sesuai tanpa bertanya lewat chat.',
        exit: ['Slot yang tampil kosong memang bisa dipakai, termasuk pada hari libur.', 'Durasi paket mengubah slot yang ditawarkan.']},
      {name: 'Reservasi', features: [1], goal: 'Pelanggan memesan sendiri sampai menerima bukti, dan satu slot tidak pernah terjual dua kali.',
        exit: ['Dua pemesanan bersamaan untuk slot yang sama menghasilkan satu reservasi.', 'Email konfirmasi diterima dengan waktu dan lokasi yang benar.']},
      {name: 'Operasional studio', features: [2], goal: 'Pemilik menjalankan hari dari satu agenda, termasuk pengingat, pindah jadwal, dan pembatalan.',
        exit: ['Pengingat terkirim sehari sebelum sesi dan berhenti saat sesi dibatalkan.', 'Pemilik menjalankan satu minggu jadwal tanpa kalender lain.']}
    ],
    subfeatures: [
      [
        ['Kalender slot', 'Tanggal dan jam kosong menurut jam operasional.', ['Tentukan jam operasional, hari libur, dan zona waktu', 'Bangun kalender dengan slot kosong dan penuh', 'Hitung slot tersedia dari jadwal dan reservasi']],
        ['Pilihan paket', 'Durasi, harga, dan jumlah orang per paket.', ['Susun data paket, durasi, dan harga', 'Bangun kartu perbandingan paket', 'Sesuaikan slot dengan durasi paket pilihan']],
        ['Penutupan jadwal', 'Pemilik menutup slot untuk libur atau perawatan.', ['Tentukan aturan menutup slot yang sudah dipesan', 'Bangun kontrol tutup slot untuk pemilik', 'Uji slot tertutup tidak dapat dipesan']]
      ],
      [
        ['Formulir pemesanan', 'Data kontak dan kebutuhan sesi yang ringkas.', ['Tentukan data kontak minimum', 'Bangun formulir dengan pesan validasi', 'Validasi kontak, jumlah orang, dan paket']],
        ['Ringkasan dan konfirmasi', 'Paket, waktu, dan harga diperiksa sebelum disetujui.', ['Tentukan kapan reservasi dianggap pasti', 'Bangun halaman ringkasan pesanan', 'Kunci slot secara atomik saat dikonfirmasi']],
        ['Email konfirmasi', 'Bukti reservasi berisi waktu, lokasi, dan cara mengubah jadwal.', ['Tentukan isi email dan penyedia pengiriman', 'Bangun templat email yang terbaca di ponsel', 'Uji pengiriman ulang tanpa membuat pesanan ganda']]
      ],
      [
        ['Agenda pemilik', 'Jadwal harian dan mingguan dengan detail pelanggan.', ['Tentukan informasi agenda untuk pemilik', 'Bangun agenda harian dan mingguan', 'Tampilkan reservasi terbaru dan statusnya']],
        ['Pengingat sehari sebelum sesi', 'Pelanggan menerima pengingat pada waktu yang tepat.', ['Tentukan jam kirim dan persetujuan penerima', 'Tulis isi pengingat dan status kirim', 'Jadwalkan pengingat dan hentikan saat batal']],
        ['Ubah dan batalkan sesi', 'Slot lama dilepas ketika jadwal berubah.', ['Tentukan batas waktu perubahan dan pembatalan', 'Bangun alur pindah jadwal', 'Uji pelepasan slot lama saat sesi dipindah']]
      ]
    ]
  },
  kopi: {
    title: 'Toko Kopi Senja',
    idea: 'Buat toko online untuk kedai kopi lokal: katalog biji kopi dengan filter asal daerah dan tingkat sangrai, halaman detail produk, keranjang belanja, checkout lewat WhatsApp, dan halaman admin untuk mengelola stok serta pesanan.',
    audience: 'Pembeli kopi dan pengelola kedai',
    priority: 'Pembeli menemukan biji kopi dan mengirim pesanan lewat WhatsApp',
    roadmap: [
      {name: 'Katalog', features: [0], goal: 'Pembeli menemukan biji kopi yang cocok dari ponsel, lengkap dengan harga dan stoknya.',
        exit: ['Filter asal dan tingkat sangrai bisa digabung dan dihapus.', 'Harga mengikuti berat yang dipilih.']},
      {name: 'Keranjang dan pesanan', features: [1], goal: 'Pembeli mengirim pesanan yang lengkap lewat WhatsApp tanpa mengetik ulang.',
        exit: ['Pesan WhatsApp memuat produk, jumlah, alamat, dan subtotal yang benar.', 'Isi keranjang bertahan setelah halaman ditutup.']},
      {name: 'Pengelolaan toko', features: [2], goal: 'Pengelola memperbarui stok dan mengikuti pesanan dari satu halaman tertutup.',
        exit: ['Stok tidak pernah bernilai negatif.', 'Halaman admin menolak pengunjung tanpa izin.', 'Pengelola menjalankan satu hari penjualan tanpa catatan kertas.']}
    ],
    subfeatures: [
      [
        ['Katalog biji kopi', 'Nama, asal, sangrai, berat, harga, dan ketersediaan.', ['Susun data produk, varian berat, dan harga', 'Bangun kartu produk dengan penanda stok', 'Tampilkan katalog dari data produk aktif']],
        ['Filter asal dan sangrai', 'Gabungkan daerah asal dengan tingkat sangrai.', ['Tentukan daftar asal dan tingkat sangrai', 'Bangun filter yang mudah dihapus', 'Uji kombinasi filter tanpa hasil']],
        ['Detail produk', 'Catatan rasa, pilihan berat, dan saran seduh.', ['Tentukan isi catatan rasa dan saran seduh', 'Bangun halaman detail untuk layar kecil', 'Perbarui harga saat varian berat dipilih']]
      ],
      [
        ['Isi keranjang', 'Ubah jumlah atau hapus produk tanpa kehilangan pilihan lain.', ['Tentukan batas jumlah per produk', 'Bangun keranjang dan keadaan kosong', 'Simpan keranjang di perangkat pembeli']],
        ['Ringkasan pesanan', 'Subtotal dan data pengiriman diperiksa sebelum dikirim.', ['Tentukan data pengiriman yang diperlukan', 'Bangun ringkasan biaya yang jelas', 'Hitung ulang subtotal dari harga terbaru']],
        ['Pesan WhatsApp', 'Rincian pesanan disusun sebagai pesan siap kirim.', ['Tentukan format pesan dan nomor kedai', 'Bangun pratinjau pesan sebelum WhatsApp dibuka', 'Uji karakter khusus dalam tautan pesan']]
      ],
      [
        ['Kelola persediaan', 'Pengelola memperbarui stok tiap varian.', ['Tentukan kapan stok dikurangi', 'Bangun tabel stok dan batas menipis', 'Cegah stok bernilai negatif']],
        ['Daftar pesanan', 'Pesanan dicatat dengan status yang konsisten.', ['Tentukan status dari baru hingga selesai', 'Bangun daftar dan detail pesanan', 'Catat pesanan setelah pengelola mengonfirmasi']],
        ['Akses admin', 'Halaman pengelola terpisah dari toko publik.', ['Tentukan peran dan aturan masuk pengelola', 'Bangun alur masuk dan sesi berakhir', 'Uji penolakan akses admin tanpa izin']]
      ]
    ]
  },
  keluarga: {
    title: 'Dompet Keluarga',
    idea: 'Buat aplikasi keuangan keluarga: catat pemasukan dan pengeluaran, anggaran bulanan per kategori dengan peringatan saat hampir habis, grafik tren saldo, pengingat tagihan rutin, dan akses bersama untuk anggota keluarga.',
    audience: 'Anggota keluarga yang mengelola uang bersama',
    priority: 'Melihat saldo dan sisa anggaran bulan ini',
    roadmap: [
      {name: 'Pencatatan bersama', features: [0], goal: 'Semua anggota mencatat di satu tempat dan melihat saldo yang sama.',
        exit: ['Saldo sama dengan saldo awal ditambah semua transaksi.', 'Anggota yang dicabut aksesnya tidak bisa membuka data lagi.']},
      {name: 'Anggaran bulanan', features: [1], goal: 'Keluarga tahu sisa anggaran tiap kategori sebelum belanja, bukan sesudahnya.',
        exit: ['Pemakaian anggaran cocok dengan transaksi kategorinya.', 'Peringatan muncul satu kali untuk tiap ambang.']},
      {name: 'Tagihan rutin', features: [2], goal: 'Tagihan tidak terlewat, dan pembayarannya tercatat sekali.',
        exit: ['Tagihan tanggal 31 tetap muncul di bulan pendek.', 'Satu pembayaran menghasilkan satu transaksi.', 'Keluarga memakai aplikasi selama satu bulan penuh.']}
    ],
    subfeatures: [
      [
        ['Catat transaksi', 'Pemasukan dan pengeluaran dengan kategori serta pencatat.', ['Susun kategori dan aturan nominal', 'Bangun input cepat untuk ponsel', 'Simpan transaksi beserta nama pencatat']],
        ['Tren saldo', 'Perubahan saldo menurut minggu, bulan, atau tahun.', ['Tentukan saldo awal dan cara menghitungnya', 'Bangun grafik saldo dan tabel nilainya', 'Hitung saldo setelah transaksi diperbarui']],
        ['Akses anggota', 'Anggota diundang dengan hak lihat atau catat.', ['Tentukan peran anggota keluarga', 'Bangun undangan dan daftar anggota', 'Uji pencabutan akses anggota']]
      ],
      [
        ['Batas per kategori', 'Nilai anggaran bulanan untuk setiap kategori.', ['Tentukan awal periode anggaran', 'Bangun pengaturan batas per kategori', 'Simpan batas untuk bulan berjalan']],
        ['Pemakaian anggaran', 'Porsi terpakai dan sisa yang diperbarui otomatis.', ['Tentukan transaksi yang mengurangi anggaran', 'Bangun indikator yang tidak hanya memakai warna', 'Hitung pemakaian dari transaksi kategori']],
        ['Peringatan hampir habis', 'Pemberitahuan saat batas pilihan tercapai.', ['Tentukan ambang dan frekuensi peringatan', 'Bangun peringatan dengan sisa anggaran', 'Uji peringatan hanya muncul sekali per ambang']]
      ],
      [
        ['Daftar tagihan rutin', 'Nama, nominal, tanggal, dan pengulangan tagihan.', ['Tentukan pola tagihan bulanan dan tahunan', 'Bangun daftar tagihan terdekat', 'Buat jadwal tagihan berikutnya']],
        ['Jadwal pengingat', 'Pengingat beberapa hari sebelum jatuh tempo.', ['Tentukan pilihan waktu pengingat', 'Bangun pengaturan aktif dan nonaktif', 'Uji tanggal 29 sampai 31 pada bulan pendek']],
        ['Tandai sudah dibayar', 'Pembayaran tercatat sebagai transaksi tanpa duplikasi.', ['Tentukan hubungan tagihan dan transaksi', 'Bangun konfirmasi pembayaran', 'Catat satu transaksi untuk tiap pembayaran']]
      ]
    ]
  },
  konten: {
    title: 'Kalender Konten',
    idea: 'Buat kalender konten untuk tim media sosial: papan kanban Ide, Produksi, dan Terbit; label per platform (Instagram, TikTok, blog); tampilan jadwal mingguan; brief dan checklist untuk tiap konten; serta penanggung jawab per tugas.',
    audience: 'Tim media sosial kecil',
    priority: 'Memindahkan konten dari ide sampai terbit dengan penanggung jawab jelas',
    roadmap: [
      {name: 'Papan kerja', features: [0], goal: 'Tim melihat semua konten di satu papan dan tahu tahap masing-masing.',
        exit: ['Kartu bisa dipindah dengan tetikus dan keyboard.', 'Perpindahan kartu terlihat oleh anggota lain.']},
      {name: 'Jadwal terbit', features: [1], goal: 'Rencana terbit seminggu terbaca per platform dan mudah digeser.',
        exit: ['Jadwal tampil benar di zona waktu tim.', 'Mengubah tanggal terbit memperbarui papan dan kalender.']},
      {name: 'Brief dan kesiapan', features: [2], goal: 'Setiap konten punya brief, penanggung jawab, dan pemeriksaan sebelum terbit.',
        exit: ['Konten tanpa penanggung jawab atau dengan checklist belum selesai diberi peringatan.', 'Tim menjalankan satu minggu konten tanpa spreadsheet.']}
    ],
    subfeatures: [
      [
        ['Papan tiga tahap', 'Kolom Ide, Produksi, dan Terbit untuk semua konten.', ['Tentukan syarat pindah antar tahap', 'Bangun papan dan kartu konten', 'Simpan perpindahan tahap kartu']],
        ['Pindah tanpa seret', 'Kartu dapat dipindah dengan keyboard atau menu.', ['Tentukan aksi pindah yang wajib tersedia', 'Bangun menu pindah tahap di kartu', 'Uji perpindahan kartu dengan keyboard']],
        ['Pencarian konten', 'Temukan kartu menurut judul atau penanggung jawab.', ['Tentukan kolom yang dapat dicari', 'Bangun pencarian dan pesan tanpa hasil', 'Saring kartu tanpa mengubah urutan papan']]
      ],
      [
        ['Kalender mingguan', 'Rencana terbit tujuh hari dalam satu tampilan.', ['Tentukan awal minggu dan zona waktu', 'Bangun kalender untuk desktop dan ponsel', 'Tampilkan konten menurut waktu terbit']],
        ['Label platform', 'Instagram, TikTok, dan blog punya label tekstual.', ['Tentukan platform dan data khususnya', 'Bangun label yang terbaca tanpa warna', 'Filter kalender menurut platform']],
        ['Ubah jadwal', 'Pindahkan tanggal terbit dan lihat dampaknya.', ['Tentukan aturan mengubah konten terbit', 'Bangun pemilih tanggal dan waktu', 'Uji perubahan jadwal melewati pergantian minggu']]
      ],
      [
        ['Brief konten', 'Tujuan, pesan utama, format, dan referensi.', ['Susun kolom brief yang wajib diisi', 'Bangun halaman brief yang mudah dipindai', 'Simpan perubahan brief dengan waktu pembaruan']],
        ['Checklist kesiapan', 'Langkah pemeriksaan sebelum konten terbit.', ['Susun daftar periksa per platform', 'Bangun progres checklist di kartu', 'Peringatkan konten yang belum siap terbit']],
        ['Penanggung jawab', 'Setiap konten memiliki pemilik dan tenggat.', ['Tentukan aturan penugasan anggota', 'Bangun pemilih penanggung jawab', 'Uji konten saat anggota dinonaktifkan']]
      ]
    ]
  }
};
