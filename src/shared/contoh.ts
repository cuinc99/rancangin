// Data contoh, profil topik, dan templat galeri.

/** Judul task, atau pasangan [judul, fase]. */
export type Step = string | [title: string, phase: number];
/** Nama, deskripsi, dan indeks task di fitur yang sama. */
export type SubfeatureGroup = [name: string, description: string, members: number[]];
export type FeatureSpec = [name: string, description: string, steps?: Step[], groups?: SubfeatureGroup[]];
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
}

export interface Template {
  title: string;
  idea: string;
  audience: string;
  priority: string;
  subfeatures: SubfeatureSpec[][];
}

export const shop: PlanSpec = {
  title: 'Dashboard Toko opencode',
  summary: 'Catat penjualan dari Tokopedia, Shopee, dan toko offline. Pantau omzet, tren, dan kontribusi tiap kanal dalam satu dashboard pribadi.',
  audience: 'Pemilik toko yang mencatat transaksi dan meninjau performa sendiri',
  priority: 'Ringkasan omzet hari ini dan bulan berjalan',
  pages: ['Ringkasan penjualan', 'Catat transaksi', 'Laporan kanal'],
  features: [
    ['Ringkasan omzet', 'Lihat omzet dan jumlah transaksi hari ini serta bulan berjalan.', [
      'Sepakati definisi omzet dan zona waktu pelaporan', 'Tentukan metrik dan label periode', 'Rancang kartu omzet dan jumlah transaksi', 'Rancang tampilan saat data kosong', 'Hitung omzet bersih setelah pembatalan', 'Hitung transaksi hari ini berdasarkan zona waktu toko', 'Hitung transaksi bulan berjalan', 'Tampilkan perbandingan dengan bulan sebelumnya', 'Tautkan kartu ringkasan ke daftar transaksi', 'Uji batas tengah malam dan pergantian bulan', 'Uji ringkasan setelah transaksi diperbarui']],
    ['Pencatatan transaksi', 'Simpan tanggal, nilai, kanal, dan catatan transaksi.', [
      'Tentukan kolom wajib dan aturan nominal', 'Definisikan kapan transaksi boleh diubah atau dibatalkan', 'Rancang formulir dengan tanggal hari ini', 'Rancang konfirmasi sebelum pembatalan', 'Bangun formulir input penjualan', 'Validasi tanggal dan nominal positif', 'Simpan transaksi dengan ID unik', 'Tampilkan riwayat pencatatan terbaru', 'Sediakan edit nilai dan catatan transaksi', 'Sediakan pembatalan tanpa menghapus riwayat', 'Uji input kosong, nominal invalid, dan edit berulang']],
    ['Pengelompokan kanal', 'Pisahkan penjualan marketplace dan toko offline.', [
      'Petakan Tokopedia, Shopee, dan toko offline', 'Tentukan penanganan kanal yang dinonaktifkan', 'Rancang pemilih kanal di formulir', 'Rancang indikator kanal di tabel', 'Simpan referensi kanal pada transaksi', 'Isi konfigurasi tiga kanal awal', 'Sediakan filter transaksi per kanal', 'Tampilkan kontribusi omzet tiap kanal', 'Pertahankan label historis untuk kanal yang diarsipkan', 'Uji pergantian kanal dan kombinasi filter', 'Uji penanganan kanal yang tidak dikenal']],
    ['Grafik tren', 'Bandingkan pola penjualan harian dan bulanan.', [
      'Tentukan interval harian dan bulanan', 'Sepakati aturan perbandingan periode', 'Rancang grafik dan label sumbu', 'Rancang tooltip untuk nilai per tanggal', 'Kelompokkan penjualan menurut interval', 'Isi tanggal tanpa transaksi dengan nilai nol', 'Bangun sakelar harian dan bulanan', 'Hubungkan grafik dengan filter kanal', 'Sediakan tabel nilai alternatif yang ramah keyboard', 'Uji rentang satu hari dan beberapa bulan', 'Verifikasi angka grafik terhadap transaksi sumber']],
    ['Laporan penjualan', 'Tinjau transaksi menurut rentang tanggal dan kanal.', [
      'Tentukan kolom dan urutan laporan', 'Tentukan rumus subtotal menurut kanal', 'Rancang pemilih rentang dan tabel laporan', 'Rancang pesan saat filter tidak menghasilkan data', 'Validasi urutan tanggal awal dan akhir', 'Terapkan filter tanggal dan kanal secara bersamaan', 'Urutkan transaksi berdasarkan tanggal dan ID', 'Hitung subtotal dari hasil filter', 'Tampilkan detail transaksi dari baris laporan', 'Uji rentang yang mencakup pergantian bulan', 'Uji konsistensi subtotal dengan ringkasan']],
    ['Ekspor CSV', 'Unduh transaksi terfilter untuk pencatatan lanjutan.', [
      'Sepakati susunan kolom CSV', 'Tentukan format tanggal dan nilai rupiah', 'Rancang aksi ekspor di laporan', 'Rancang pesan untuk ekspor tanpa baris', 'Ubah transaksi terfilter menjadi baris CSV', 'Tangani koma, tanda kutip, dan baris baru', 'Netralisasi nilai yang dapat dibaca sebagai formula', 'Beri nama berkas berdasarkan rentang tanggal', 'Uji ekspor untuk setiap kanal', 'Buka hasil ekspor di pembaca CSV dan cocokkan subtotal']]
  ]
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
shop.features.forEach((feature, index) => feature.push(shopSubfeatures[index]!));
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
    subfeatures: [
      [
        ['Jadwal harian per kelas', 'Urutan pelajaran, jam, guru, dan ruang untuk satu hari.', ['Tentukan data jam, mapel, guru, dan ruang', 'Rancang tampilan jadwal hari ini di layar ponsel', 'Tampilkan jadwal menurut kelas dan tanggal']],
        ['Perubahan jadwal', 'Penggantian guru atau jam yang terlihat jelas.', ['Tentukan siapa yang boleh mengubah jadwal', 'Rancang penanda pelajaran yang dipindah atau diganti', 'Simpan perubahan tanpa menimpa jadwal rutin']],
        ['Pencegahan bentrok', 'Guru dan ruang tidak terpakai dua kali pada jam yang sama.', ['Definisikan aturan bentrok guru dan ruang', 'Rancang pesan bentrok yang menyebut jadwal terkait', 'Uji penolakan jadwal bentrok pada batas jam']]
      ],
      [
        ['Pencatatan kehadiran', 'Guru menandai hadir, izin, sakit, atau alpa.', ['Tentukan status kehadiran dan batas waktu koreksi', 'Rancang daftar siswa yang cepat ditandai', 'Simpan absensi satu kelas dalam satu tindakan']],
        ['Rekap per kelas', 'Jumlah kehadiran menurut siswa dan rentang tanggal.', ['Sepakati rumus persentase kehadiran', 'Rancang tabel rekap dan pemilih tanggal', 'Hitung rekap dari catatan absensi terbaru']],
        ['Akses orang tua', 'Orang tua hanya melihat catatan anaknya.', ['Petakan hubungan orang tua dan siswa', 'Rancang ringkasan kehadiran untuk orang tua', 'Uji penolakan akses ke data siswa lain']]
      ],
      [
        ['Daftar tugas dan tenggat', 'Tugas menurut mapel dengan tenggat terdekat di atas.', ['Tentukan isi tugas dan aturan tenggat', 'Rancang daftar tugas untuk guru dan siswa', 'Urutkan tugas aktif menurut tenggat']],
        ['Pengumpulan tugas', 'Siswa menandai atau mengirim hasil tugas.', ['Tentukan bentuk dan batas ukuran pengumpulan', 'Rancang konfirmasi sebelum tugas dikirim', 'Catat waktu kumpul dan tandai keterlambatan']],
        ['Progres kelas', 'Guru melihat siapa yang sudah dan belum mengumpulkan.', ['Tentukan status progres yang dibutuhkan guru', 'Rancang ringkasan progres per tugas', 'Uji hitungan saat siswa pindah kelas']]
      ],
      [
        ['Penulisan pengumuman', 'Guru menulis kabar untuk kelas pilihan.', ['Tentukan peran yang boleh menerbitkan pengumuman', 'Rancang editor dan pratinjau pengumuman', 'Terbitkan pengumuman hanya ke kelas tujuan']],
        ['Daftar kabar kelas', 'Kabar terbaru dan penting mudah ditemukan.', ['Tentukan urutan dan masa tampil kabar', 'Rancang daftar kabar dan keadaan kosong', 'Tampilkan kabar sesuai kelas pengguna']],
        ['Status dibaca', 'Penanda kabar baru untuk setiap pengguna.', ['Tentukan kapan kabar dianggap sudah dibaca', 'Rancang penanda kabar belum dibaca', 'Uji status baca pada dua perangkat']]
      ]
    ]
  },
  studio: {
    title: 'Booking Studio',
    idea: 'Buat aplikasi booking studio foto: kalender ketersediaan, pilihan paket dan slot jam, ringkasan pesanan sebelum konfirmasi, email konfirmasi, pengingat otomatis sehari sebelum jadwal, dan dasbor jadwal untuk pemilik studio.',
    audience: 'Pelanggan studio foto dan pemilik studio',
    priority: 'Pelanggan memilih paket dan slot kosong tanpa jadwal ganda',
    subfeatures: [
      [
        ['Kalender slot', 'Tanggal dan jam kosong menurut jam operasional.', ['Tentukan jam operasional, hari libur, dan zona waktu', 'Rancang kalender dengan slot kosong dan penuh', 'Hitung slot tersedia dari jadwal dan reservasi']],
        ['Pilihan paket', 'Durasi, harga, dan jumlah orang per paket.', ['Susun data paket, durasi, dan harga', 'Rancang kartu perbandingan paket', 'Sesuaikan slot dengan durasi paket pilihan']],
        ['Penutupan jadwal', 'Pemilik menutup slot untuk libur atau perawatan.', ['Tentukan aturan menutup slot yang sudah dipesan', 'Rancang kontrol tutup slot untuk pemilik', 'Uji slot tertutup tidak dapat dipesan']]
      ],
      [
        ['Formulir pemesanan', 'Data kontak dan kebutuhan sesi yang ringkas.', ['Tentukan data kontak minimum', 'Rancang formulir dengan pesan validasi', 'Validasi kontak, jumlah orang, dan paket']],
        ['Ringkasan dan konfirmasi', 'Paket, waktu, dan harga diperiksa sebelum disetujui.', ['Tentukan kapan reservasi dianggap pasti', 'Rancang halaman ringkasan pesanan', 'Kunci slot secara atomik saat dikonfirmasi']],
        ['Email konfirmasi', 'Bukti reservasi berisi waktu, lokasi, dan cara mengubah jadwal.', ['Tentukan isi email dan penyedia pengiriman', 'Rancang templat email yang terbaca di ponsel', 'Uji pengiriman ulang tanpa membuat pesanan ganda']]
      ],
      [
        ['Agenda pemilik', 'Jadwal harian dan mingguan dengan detail pelanggan.', ['Tentukan informasi agenda untuk pemilik', 'Rancang agenda harian dan mingguan', 'Tampilkan reservasi terbaru dan statusnya']],
        ['Pengingat sehari sebelum sesi', 'Pelanggan menerima pengingat pada waktu yang tepat.', ['Tentukan jam kirim dan persetujuan penerima', 'Rancang isi pengingat dan status kirim', 'Jadwalkan pengingat dan hentikan saat batal']],
        ['Ubah dan batalkan sesi', 'Slot lama dilepas ketika jadwal berubah.', ['Tentukan batas waktu perubahan dan pembatalan', 'Rancang alur pindah jadwal', 'Uji pelepasan slot lama saat sesi dipindah']]
      ]
    ]
  },
  kopi: {
    title: 'Toko Kopi Senja',
    idea: 'Buat toko online untuk kedai kopi lokal: katalog biji kopi dengan filter asal daerah dan tingkat sangrai, halaman detail produk, keranjang belanja, checkout lewat WhatsApp, dan halaman admin untuk mengelola stok serta pesanan.',
    audience: 'Pembeli kopi dan pengelola kedai',
    priority: 'Pembeli menemukan biji kopi dan mengirim pesanan lewat WhatsApp',
    subfeatures: [
      [
        ['Katalog biji kopi', 'Nama, asal, sangrai, berat, harga, dan ketersediaan.', ['Susun data produk, varian berat, dan harga', 'Rancang kartu produk dengan penanda stok', 'Tampilkan katalog dari data produk aktif']],
        ['Filter asal dan sangrai', 'Gabungkan daerah asal dengan tingkat sangrai.', ['Tentukan daftar asal dan tingkat sangrai', 'Rancang filter yang mudah dihapus', 'Uji kombinasi filter tanpa hasil']],
        ['Detail produk', 'Catatan rasa, pilihan berat, dan saran seduh.', ['Tentukan isi catatan rasa dan saran seduh', 'Rancang halaman detail untuk layar kecil', 'Perbarui harga saat varian berat dipilih']]
      ],
      [
        ['Isi keranjang', 'Ubah jumlah atau hapus produk tanpa kehilangan pilihan lain.', ['Tentukan batas jumlah per produk', 'Rancang keranjang dan keadaan kosong', 'Simpan keranjang di perangkat pembeli']],
        ['Ringkasan pesanan', 'Subtotal dan data pengiriman diperiksa sebelum dikirim.', ['Tentukan data pengiriman yang diperlukan', 'Rancang ringkasan biaya yang jelas', 'Hitung ulang subtotal dari harga terbaru']],
        ['Pesan WhatsApp', 'Rincian pesanan disusun sebagai pesan siap kirim.', ['Tentukan format pesan dan nomor kedai', 'Rancang pratinjau pesan sebelum WhatsApp dibuka', 'Uji karakter khusus dalam tautan pesan']]
      ],
      [
        ['Kelola persediaan', 'Pengelola memperbarui stok tiap varian.', ['Tentukan kapan stok dikurangi', 'Rancang tabel stok dan batas menipis', 'Cegah stok bernilai negatif']],
        ['Daftar pesanan', 'Pesanan dicatat dengan status yang konsisten.', ['Tentukan status dari baru hingga selesai', 'Rancang daftar dan detail pesanan', 'Catat pesanan setelah pengelola mengonfirmasi']],
        ['Akses admin', 'Halaman pengelola terpisah dari toko publik.', ['Tentukan peran dan aturan masuk pengelola', 'Rancang alur masuk dan sesi berakhir', 'Uji penolakan akses admin tanpa izin']]
      ]
    ]
  },
  keluarga: {
    title: 'Dompet Keluarga',
    idea: 'Buat aplikasi keuangan keluarga: catat pemasukan dan pengeluaran, anggaran bulanan per kategori dengan peringatan saat hampir habis, grafik tren saldo, pengingat tagihan rutin, dan akses bersama untuk anggota keluarga.',
    audience: 'Anggota keluarga yang mengelola uang bersama',
    priority: 'Melihat saldo dan sisa anggaran bulan ini',
    subfeatures: [
      [
        ['Catat transaksi', 'Pemasukan dan pengeluaran dengan kategori serta pencatat.', ['Susun kategori dan aturan nominal', 'Rancang input cepat untuk ponsel', 'Simpan transaksi beserta nama pencatat']],
        ['Tren saldo', 'Perubahan saldo menurut minggu, bulan, atau tahun.', ['Tentukan saldo awal dan cara menghitungnya', 'Rancang grafik saldo dan tabel nilainya', 'Hitung saldo setelah transaksi diperbarui']],
        ['Akses anggota', 'Anggota diundang dengan hak lihat atau catat.', ['Tentukan peran anggota keluarga', 'Rancang undangan dan daftar anggota', 'Uji pencabutan akses anggota']]
      ],
      [
        ['Batas per kategori', 'Nilai anggaran bulanan untuk setiap kategori.', ['Tentukan awal periode anggaran', 'Rancang pengaturan batas per kategori', 'Simpan batas untuk bulan berjalan']],
        ['Pemakaian anggaran', 'Porsi terpakai dan sisa yang diperbarui otomatis.', ['Tentukan transaksi yang mengurangi anggaran', 'Rancang indikator yang tidak hanya memakai warna', 'Hitung pemakaian dari transaksi kategori']],
        ['Peringatan hampir habis', 'Pemberitahuan saat batas pilihan tercapai.', ['Tentukan ambang dan frekuensi peringatan', 'Rancang peringatan dengan sisa anggaran', 'Uji peringatan hanya muncul sekali per ambang']]
      ],
      [
        ['Daftar tagihan rutin', 'Nama, nominal, tanggal, dan pengulangan tagihan.', ['Tentukan pola tagihan bulanan dan tahunan', 'Rancang daftar tagihan terdekat', 'Buat jadwal tagihan berikutnya']],
        ['Jadwal pengingat', 'Pengingat beberapa hari sebelum jatuh tempo.', ['Tentukan pilihan waktu pengingat', 'Rancang pengaturan aktif dan nonaktif', 'Uji tanggal 29 sampai 31 pada bulan pendek']],
        ['Tandai sudah dibayar', 'Pembayaran tercatat sebagai transaksi tanpa duplikasi.', ['Tentukan hubungan tagihan dan transaksi', 'Rancang konfirmasi pembayaran', 'Catat satu transaksi untuk tiap pembayaran']]
      ]
    ]
  },
  konten: {
    title: 'Kalender Konten',
    idea: 'Buat kalender konten untuk tim media sosial: papan kanban Ide, Produksi, dan Terbit; label per platform (Instagram, TikTok, blog); tampilan jadwal mingguan; brief dan checklist untuk tiap konten; serta penanggung jawab per tugas.',
    audience: 'Tim media sosial kecil',
    priority: 'Memindahkan konten dari ide sampai terbit dengan penanggung jawab jelas',
    subfeatures: [
      [
        ['Papan tiga tahap', 'Kolom Ide, Produksi, dan Terbit untuk semua konten.', ['Tentukan syarat pindah antar tahap', 'Rancang papan dan kartu konten', 'Simpan perpindahan tahap kartu']],
        ['Pindah tanpa seret', 'Kartu dapat dipindah dengan keyboard atau menu.', ['Tentukan aksi pindah yang wajib tersedia', 'Rancang menu pindah tahap di kartu', 'Uji perpindahan kartu dengan keyboard']],
        ['Pencarian konten', 'Temukan kartu menurut judul atau penanggung jawab.', ['Tentukan kolom yang dapat dicari', 'Rancang pencarian dan pesan tanpa hasil', 'Saring kartu tanpa mengubah urutan papan']]
      ],
      [
        ['Kalender mingguan', 'Rencana terbit tujuh hari dalam satu tampilan.', ['Tentukan awal minggu dan zona waktu', 'Rancang kalender untuk desktop dan ponsel', 'Tampilkan konten menurut waktu terbit']],
        ['Label platform', 'Instagram, TikTok, dan blog punya label tekstual.', ['Tentukan platform dan data khususnya', 'Rancang label yang terbaca tanpa warna', 'Filter kalender menurut platform']],
        ['Ubah jadwal', 'Pindahkan tanggal terbit dan lihat dampaknya.', ['Tentukan aturan mengubah konten terbit', 'Rancang pemilih tanggal dan waktu', 'Uji perubahan jadwal melewati pergantian minggu']]
      ],
      [
        ['Brief konten', 'Tujuan, pesan utama, format, dan referensi.', ['Susun kolom brief yang wajib diisi', 'Rancang halaman brief yang mudah dipindai', 'Simpan perubahan brief dengan waktu pembaruan']],
        ['Checklist kesiapan', 'Langkah pemeriksaan sebelum konten terbit.', ['Susun daftar periksa per platform', 'Rancang progres checklist di kartu', 'Peringatkan konten yang belum siap terbit']],
        ['Penanggung jawab', 'Setiap konten memiliki pemilik dan tenggat.', ['Tentukan aturan penugasan anggota', 'Rancang pemilih penanggung jawab', 'Uji konten saat anggota dinonaktifkan']]
      ]
    ]
  }
};
