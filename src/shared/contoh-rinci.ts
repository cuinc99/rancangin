// Rincian contoh utama (Dashboard Toko opencode): PRD, skema, roadmap, dan 65 task. Ditulis tangan sebagai patokan isi plan yang siap dipakai.
import type {DataSchema, Phase, Prd, SchemaColumn} from './types.ts';

/** Judul, lapisan, ukuran, deskripsi, kriteria selesai, dan ID task pendahulu. Prioritas 0 berarti Utama, 2 berarti Rendah. */
export type DetailedTask = [title: string, layer: number, size: number, description: string, acceptance: string[], after?: string[], priority?: number];

export const shopRoadmap: (Phase & {features: number[]})[] = [
  {name: 'Pencatatan dan omzet', features: [0, 1, 2],
    goal: 'Pemilik toko berhenti menghitung dari tiga tempat. Semua penjualan dicatat di satu formulir, dan omzet hari ini serta bulan berjalan langsung terbaca.',
    exit: ['Satu minggu penjualan dari Tokopedia, Shopee, dan toko offline tercatat tanpa spreadsheet pendamping.',
      'Omzet hari ini dan bulan berjalan sama dengan hitungan manual dari transaksi yang sama.',
      'Transaksi yang dibatalkan tetap terlihat di riwayat dan tidak masuk omzet.']},
  {name: 'Tren dan laporan', features: [3, 4],
    goal: 'Pemilik toko bisa membandingkan periode dan kanal, lalu menelusuri angka sampai ke transaksi asalnya.',
    exit: ['Jumlah di grafik, laporan, dan kartu ringkasan sama untuk rentang dan kanal yang sama.',
      'Filter tanggal dan kanal bisa dipakai bersamaan, termasuk saat hasilnya kosong.']},
  {name: 'Ekspor dan serah terima', features: [5],
    goal: 'Data bisa dibawa keluar dengan aman untuk pembukuan, dan dashboard siap dipakai tanpa pendampingan.',
    exit: ['Berkas CSV terbuka rapi di Excel dan Google Sheets, dengan subtotal yang cocok dengan laporan.',
      'Pemilik toko menjalankan alur catat, koreksi, laporan, dan ekspor sendiri tanpa bantuan.']}
];

export const shopPrd: Prd = [
  `Catat penjualan dari Tokopedia, Shopee, dan toko offline. Pantau omzet, tren, dan kontribusi tiap kanal dalam satu dashboard pribadi.
Pengguna utama: Pemilik toko yang mencatat transaksi dan meninjau performa sendiri.

Masalah: Penjualan tersebar di dua marketplace dan buku kas toko. Untuk tahu omzet hari ini, pemilik membuka tiga tempat dan menjumlahkannya sendiri, sehingga pesanan yang dibatalkan sering ikut terhitung.

Tujuan:
• Semua penjualan tercatat di satu tempat pada hari yang sama.
• Omzet hari ini dan bulan berjalan terbaca begitu dashboard dibuka.
• Setiap angka bisa ditelusuri sampai ke transaksi asalnya.

Prioritas pertama: Ringkasan omzet hari ini dan bulan berjalan.

Ukuran keberhasilan:
• Waktu mencatat satu transaksi dari membuka formulir sampai tersimpan. Target: [ISI] detik.
• Selisih omzet dashboard dengan hitungan manual per minggu. Target: 0 rupiah.
• Hari dengan pencatatan lengkap dalam satu bulan. Target: [ISI] hari.

Asumsi yang perlu dikonfirmasi:
• Transaksi diketik manual. Belum ada sambungan otomatis ke Tokopedia atau Shopee.
• Zona waktu toko adalah Asia/Jakarta.
• Potongan biaya marketplace belum dihitung, jadi omzet adalah nilai jual sebelum biaya kanal.`,
  `Kebutuhan fungsional:
• KF-1 Catat transaksi: simpan tanggal, nilai, kanal, dan catatan. Tanggal hari ini terisi otomatis.
• KF-2 Koreksi: nilai, tanggal, kanal, dan catatan bisa diubah. Nilai lama disimpan di riwayat.
• KF-3 Pembatalan: transaksi dibatalkan dengan alasan, tidak dihapus.
• KF-4 Ringkasan: omzet dan jumlah transaksi untuk hari ini dan bulan berjalan, dengan pembanding bulan lalu.
• KF-5 Tren: grafik harian dan bulanan yang bisa disaring per kanal.
• KF-6 Laporan: daftar transaksi menurut rentang tanggal dan kanal, dengan subtotal per kanal.
• KF-7 Ekspor: unduh hasil laporan sebagai CSV.

Aturan bisnis:
• Omzet adalah jumlah nilai transaksi berstatus tercatat. Transaksi berstatus dibatalkan selalu dikecualikan.
• Hari dan bulan dihitung dengan zona waktu toko, bukan zona waktu perangkat.
• Kanal yang diarsipkan tidak muncul di formulir, tetapi tetap muncul di laporan lama.
• Perubahan nilai pada transaksi lama ikut mengubah ringkasan periode transaksi itu.

Kriteria penerimaan:
• Transaksi Rp150.000 yang disimpan hari ini menambah omzet hari ini dan bulan berjalan sebesar Rp150.000.
• Nilai nol, negatif, atau bukan angka ditolak dengan pesan di dekat kolom nilai.
• Transaksi pukul 23.59 dan 00.01 WIB masuk ke dua hari yang berbeda.
• Membatalkan transaksi menurunkan omzet sebesar nilainya dan menyisakan satu catatan riwayat.

Kasus gagal:
• Koneksi putus saat menyimpan: isian tetap ada di formulir, dan pengiriman ulang tidak membuat transaksi ganda.
• Filter tanpa hasil: tampilkan rentang yang dipakai dan tombol untuk menghapus filter.

Di luar versi pertama:
• Sinkronisasi otomatis dari marketplace.
• Stok barang, laba bersih, dan pembukuan pajak.
• Akun tambahan untuk karyawan.`,
  '',
  `Ringkasan penjualan → Catat transaksi → Laporan kanal. Pengguna dapat kembali tanpa kehilangan data yang sudah disimpan.

Alur mencatat penjualan: Buka dashboard → pilih Catat transaksi → isi nilai dan kanal → simpan → kartu omzet berubah dan transaksi muncul paling atas di riwayat.

Alur memperbaiki kesalahan: Buka riwayat → pilih transaksi → ubah nilai atau pilih Batalkan → isi alasan → simpan → ringkasan periode terkait dihitung ulang.

Alur menutup bulan: Buka laporan → pilih bulan lalu → periksa subtotal per kanal → buka transaksi yang janggal → unduh CSV untuk pembukuan.`,
  `• Antarmuka web: tiga halaman yang membaca data lewat API. Tidak ada hitungan omzet di browser.
• API transaksi: satu-satunya jalan untuk mencatat, mengubah, dan membatalkan. Semua validasi ada di sini.
• Layanan ringkasan: menghitung omzet, tren, dan subtotal dari tabel transaksi dengan satu rumus yang sama.
• Database: menyimpan transaksi, kanal, dan riwayat perubahan dalam satu transaksi database.

Aliran data: formulir mengirim transaksi beserta kunci unik → API memeriksa isi dan hak akses → transaksi dan riwayatnya disimpan bersamaan → ringkasan dibaca ulang.

Keamanan:
• Semua halaman membutuhkan login, dan setiap baris data terikat ke satu toko.
• Kunci unik dari formulir mencegah transaksi ganda saat tombol ditekan dua kali.
• Nilai di berkas CSV yang diawali =, +, -, atau @ dinetralkan sebelum ditulis.`,
  '',
  `• Antarmuka: kerangka web yang sudah dikuasai tim. Halamannya sedikit, jadi tidak perlu aplikasi ponsel terpisah.
• Database: PostgreSQL, karena omzet membutuhkan nilai desimal yang tepat dan agregasi per tanggal menurut zona waktu.
• Grafik: pustaka kecil yang menghasilkan SVG, dengan tabel pendamping untuk pembaca layar.
• Uji otomatis: tes unit untuk rumus omzet dan periode, serta satu tes browser untuk alur catat sampai ekspor.

Keputusan yang masih terbuka: tempat hosting dan jadwal cadangan database. Pilih sebelum fase pertama ditutup.`
];

const column = (name: string, type: string, note = '', key = '', ref = '', required = true): SchemaColumn => ({name, type, required, key, ref, note});
export const shopSchema: DataSchema = {
  tables: [
    {name: 'toko', description: 'Satu baris untuk tiap toko. Versi pertama hanya berisi satu toko.', columns: [
      column('id', 'uuid', '', 'PK'), column('nama', 'varchar(120)'), column('zona_waktu', 'varchar(40)', 'Bawaan: Asia/Jakarta'), column('dibuat_pada', 'timestamptz')
    ], indexes: []},
    {name: 'kanal', description: 'Sumber penjualan yang bisa dipilih di formulir.', columns: [
      column('id', 'uuid', '', 'PK'), column('toko_id', 'uuid', '', 'FK', 'toko.id'), column('nama', 'varchar(60)', 'Unik per toko'),
      column('diarsipkan_pada', 'timestamptz', 'Terisi berarti tidak muncul di formulir', '', '', false)
    ], indexes: ['unik (toko_id, nama)']},
    {name: 'transaksi', description: 'Satu penjualan. Omzet hanya menjumlahkan baris berstatus tercatat.', columns: [
      column('id', 'uuid', '', 'PK'), column('toko_id', 'uuid', '', 'FK', 'toko.id'), column('kanal_id', 'uuid', '', 'FK', 'kanal.id'),
      column('terjadi_pada', 'timestamptz', 'Waktu penjualan, bukan waktu input'), column('nilai', 'decimal(15,2)', 'Lebih dari 0'),
      column('status', 'enum(tercatat,dibatalkan)'), column('catatan', 'varchar(300)', '', '', '', false),
      column('kunci_kirim', 'uuid', 'Mencegah transaksi ganda', 'UK'), column('dibuat_pada', 'timestamptz'), column('diubah_pada', 'timestamptz')
    ], indexes: ['(toko_id, terjadi_pada)', '(toko_id, kanal_id, terjadi_pada)']},
    {name: 'riwayat_transaksi', description: 'Nilai sebelum dan sesudah tiap koreksi atau pembatalan.', columns: [
      column('id', 'uuid', '', 'PK'), column('transaksi_id', 'uuid', '', 'FK', 'transaksi.id'), column('aksi', 'enum(ubah,batal)'),
      column('sebelum', 'jsonb'), column('sesudah', 'jsonb'), column('alasan', 'varchar(300)', 'Wajib untuk aksi batal', '', '', false), column('dibuat_pada', 'timestamptz')
    ], indexes: ['(transaksi_id, dibuat_pada)']}
  ],
  statuses: [{table: 'transaksi', column: 'status', transitions: [
    {from: '', to: 'tercatat', by: 'Pemilik toko', condition: 'nilai lebih dari 0 dan kanal aktif'},
    {from: 'tercatat', to: 'dibatalkan', by: 'Pemilik toko', condition: 'alasan terisi; transaksi keluar dari omzet'}
  ]}]
};

export const shopTasks: DetailedTask[][] = [
  [
    ['Sepakati definisi omzet dan zona waktu pelaporan', 0, 0, 'Tulis rumus omzet bersih dan zona waktu yang dipakai semua halaman, lalu minta persetujuan pemilik toko. Semua hitungan lain mengacu ke catatan ini.',
      ['Rumusnya menyebut status transaksi yang dihitung dan yang dikecualikan.', 'Ada satu contoh hitungan dengan tiga transaksi, termasuk satu yang dibatalkan.'], [], 0],
    ['Tentukan metrik dan label periode', 0, 0, 'Tetapkan angka yang tampil di kartu ringkasan beserta labelnya: hari ini, bulan berjalan, dan bulan lalu.',
      ['Tiap metrik punya label, satuan, dan rentang tanggal yang tertulis.', 'Label bulan berjalan menyebut tanggal mulainya.'], ['t0-0']],
    ['Bangun kartu omzet dan jumlah transaksi', 3, 1, 'Buat dua kartu di halaman Ringkasan penjualan: omzet dan jumlah transaksi, masing-masing untuk hari ini dan bulan berjalan.',
      ['Nilai rupiah memakai pemisah ribuan dan tidak terpotong pada lebar 360 px.', 'Kartu menampilkan keadaan memuat dan gagal dengan tombol coba lagi.'], ['t0-5', 't0-6'], 0],
    ['Tampilkan petunjuk saat data masih kosong', 3, 0, 'Untuk toko yang belum punya transaksi, ganti kartu nol dengan ajakan mencatat penjualan pertama.',
      ['Tombolnya membuka formulir Catat transaksi.', 'Petunjuk hilang setelah transaksi pertama tersimpan.'], ['t0-2']],
    ['Hitung omzet bersih setelah pembatalan', 2, 1, 'Buat satu fungsi omzet yang menjumlahkan transaksi.nilai dengan status tercatat. Fungsi ini dipakai ringkasan, grafik, dan laporan.',
      ['Transaksi berstatus dibatalkan tidak pernah ikut terjumlah.', 'Hasilnya decimal, tanpa pembulatan floating point.'], ['t0-0', 't1-6'], 0],
    ['Hitung transaksi hari ini berdasarkan zona waktu toko', 2, 1, 'Ubah batas awal dan akhir hari dari toko.zona_waktu menjadi rentang UTC sebelum mengueri transaksi.terjadi_pada.',
      ['Transaksi pukul 00.01 WIB masuk hari yang baru, walau server memakai UTC.', 'Kueri memakai indeks (toko_id, terjadi_pada).'], ['t0-4'], 0],
    ['Hitung transaksi bulan berjalan', 2, 0, 'Pakai fungsi periode yang sama untuk rentang tanggal 1 sampai sekarang menurut zona waktu toko.',
      ['Hasil tanggal 1 pukul 00.00 dimulai dari nol.', 'Jumlahnya sama dengan penjumlahan omzet harian di bulan itu.'], ['t0-5'], 0],
    ['Tampilkan perbandingan dengan bulan sebelumnya', 3, 1, 'Tampilkan selisih terhadap rentang tanggal yang sama di bulan lalu, bukan terhadap satu bulan penuh.',
      ['Kenaikan dan penurunan dibedakan dengan tulisan, bukan hanya warna.', 'Bila bulan lalu nol, tampilkan “belum ada pembanding”, bukan persen tak hingga.'], ['t0-6'], 2],
    ['Tautkan kartu ringkasan ke daftar transaksi', 3, 0, 'Klik pada kartu membuka laporan dengan rentang tanggal yang sama, supaya angkanya bisa ditelusuri.',
      ['Jumlah di laporan yang terbuka sama dengan angka di kartu.', 'Kartu bisa dibuka dengan tombol Enter.'], ['t0-2', 't4-5']],
    ['Uji batas tengah malam dan pergantian bulan', 5, 0, 'Tulis tes untuk transaksi pukul 23.59 dan 00.01 WIB serta tanggal 31 ke tanggal 1.',
      ['Tes berjalan dengan jam server UTC dan Asia/Jakarta.', 'Februari dan tahun kabisat ikut diuji.'], ['t0-5', 't0-6']],
    ['Uji ringkasan setelah transaksi diperbarui', 5, 0, 'Pastikan koreksi dan pembatalan transaksi lama mengubah omzet periode asalnya.',
      ['Mengubah Rp100.000 menjadi Rp80.000 menurunkan omzet periodenya sebesar Rp20.000.', 'Memindahkan tanggal ke bulan lain mengubah kedua bulan.'], ['t0-7', 't1-8']]
  ],
  [
    ['Tentukan kolom wajib dan aturan nominal', 0, 0, 'Tetapkan kolom wajib, batas nilai terbesar, dan jumlah desimal untuk transaksi.',
      ['Nilai terkecil, nilai terbesar, dan format rupiah tertulis beserta contohnya.', 'Kolom catatan dinyatakan opsional dengan batas 300 karakter.'], [], 0],
    ['Definisikan kapan transaksi boleh diubah atau dibatalkan', 0, 0, 'Tulis batas waktu koreksi, alasan yang wajib diisi, dan akibatnya pada laporan bulan yang sudah lewat.',
      ['Ada aturan tertulis untuk transaksi bulan lalu.', 'Transaksi yang sudah dibatalkan dinyatakan tidak bisa diaktifkan lagi.'], ['t1-0']],
    ['Isi tanggal hari ini secara otomatis di formulir', 3, 0, 'Saat formulir dibuka, tanggal dan jam terisi menurut zona waktu toko dan tetap bisa diubah.',
      ['Tanggal yang terisi mengikuti toko, bukan perangkat.', 'Tanggal di masa depan ditolak dengan pesan yang jelas.'], ['t1-4']],
    ['Minta konfirmasi dan alasan sebelum pembatalan', 3, 0, 'Tampilkan dialog berisi nilai, kanal, dan tanggal transaksi sebelum dibatalkan, dengan kolom alasan.',
      ['Tombol Batalkan transaksi baru aktif setelah alasan terisi.', 'Esc menutup dialog tanpa mengubah apa pun.'], ['t1-9']],
    ['Bangun formulir input penjualan', 3, 1, 'Buat formulir berisi tanggal, nilai, kanal, dan catatan. Setelah disimpan, formulir siap untuk transaksi berikutnya.',
      ['Satu transaksi bisa dicatat hanya dengan keyboard.', 'Isian tidak hilang saat penyimpanan gagal.', 'Tombol simpan tidak bisa ditekan dua kali selama mengirim.'], ['t1-0', 't2-2'], 0],
    ['Validasi tanggal dan nominal positif', 2, 0, 'Terapkan aturan kolom di API. Layar hanya menampilkan pesan yang dikirim API.',
      ['Nilai 0, -5000, dan “abc” ditolak dengan status 422 dan nama kolomnya.', 'Permintaan langsung ke API tanpa lewat layar juga ditolak.'], ['t1-0'], 0],
    ['Simpan transaksi dengan ID unik', 1, 1, 'Buat migrasi tabel transaksi dan riwayat_transaksi, lalu simpan transaksi memakai kunci_kirim sebagai penjaga kiriman ganda.',
      ['Mengirim permintaan yang sama dua kali menghasilkan satu baris.', 'Migrasi bisa dijalankan dan dibatalkan di database kosong.'], ['t1-5'], 0],
    ['Tampilkan riwayat pencatatan terbaru', 3, 1, 'Tampilkan 20 transaksi terakhir di bawah formulir, lengkap dengan kanal, nilai, dan status.',
      ['Transaksi yang baru disimpan muncul paling atas tanpa memuat ulang halaman.', 'Transaksi dibatalkan diberi tulisan, bukan hanya dicoret.'], ['t1-6']],
    ['Sediakan edit nilai dan catatan transaksi', 2, 1, 'Tambahkan ubah transaksi yang menulis nilai sebelum dan sesudah ke riwayat_transaksi dalam satu transaksi database.',
      ['Tiap perubahan menghasilkan satu baris riwayat.', 'Bila penulisan riwayat gagal, perubahan nilainya ikut dibatalkan.'], ['t1-6', 't1-1']],
    ['Sediakan pembatalan tanpa menghapus riwayat', 2, 0, 'Ubah status menjadi dibatalkan dan simpan alasannya. Baris transaksi tidak pernah dihapus.',
      ['Transaksi dibatalkan hilang dari omzet, tetapi tetap ada di riwayat.', 'Pembatalan kedua pada transaksi yang sama ditolak.'], ['t1-8']],
    ['Uji input kosong, nominal invalid, dan edit berulang', 5, 0, 'Tulis tes API untuk setiap aturan validasi dan untuk dua koreksi berturut-turut pada transaksi yang sama.',
      ['Tiap kolom wajib punya satu tes saat dikosongkan.', 'Dua koreksi menghasilkan dua baris riwayat dengan urutan yang benar.'], ['t1-5', 't1-9']]
  ],
  [
    ['Petakan Tokopedia, Shopee, dan toko offline', 0, 0, 'Tetapkan nama kanal yang tampil, urutannya, dan contoh transaksi untuk masing-masing.',
      ['Ada keputusan untuk pesanan lewat chat atau kurir pribadi.', 'Nama kanal sama persis di formulir, grafik, dan laporan.'], []],
    ['Tentukan penanganan kanal yang dinonaktifkan', 0, 0, 'Tulis apa yang terjadi pada formulir, filter, dan laporan saat sebuah kanal tidak dipakai lagi.',
      ['Transaksi lama dinyatakan tetap memakai nama kanal aslinya.', 'Kanal yang masih punya transaksi tidak bisa dihapus.'], ['t2-0'], 2],
    ['Bangun pemilih kanal di formulir', 3, 0, 'Tampilkan kanal aktif sebagai pilihan. Kanal terakhir yang dipakai terpilih lebih dulu.',
      ['Hanya kanal yang belum diarsipkan yang tampil.', 'Pilihan bisa diganti dengan tombol panah.'], ['t2-5']],
    ['Tampilkan nama kanal di tiap baris transaksi', 3, 0, 'Tambahkan nama kanal di riwayat dan laporan, dengan penanda warna yang selalu ditemani tulisan.',
      ['Kanal terbaca saat halaman dicetak hitam putih.', 'Kanal yang diarsipkan diberi keterangan “arsip”.'], ['t2-4']],
    ['Simpan referensi kanal pada transaksi', 1, 0, 'Jadikan transaksi.kanal_id wajib dan terhubung ke kanal.id milik toko yang sama.',
      ['Transaksi tanpa kanal atau dengan kanal toko lain ditolak.', 'Mengubah nama kanal ikut mengubah tampilan transaksi lama.'], ['t1-6', 't2-5']],
    ['Isi konfigurasi tiga kanal awal', 1, 0, 'Buat tabel kanal dan isi Tokopedia, Shopee, dan Toko offline saat toko dibuat.',
      ['Menjalankan pengisian dua kali tidak membuat kanal ganda.', 'Ketiga kanal langsung muncul di formulir.'], ['t2-0']],
    ['Sediakan filter transaksi per kanal', 2, 0, 'Tambahkan parameter kanal pada API daftar transaksi dan ringkasan.',
      ['Filter bisa menerima satu atau beberapa kanal.', 'Kanal yang tidak dikenal menghasilkan pesan kesalahan, bukan daftar kosong.'], ['t2-4']],
    ['Tampilkan kontribusi omzet tiap kanal', 3, 1, 'Tampilkan porsi omzet per kanal untuk periode yang dipilih, dalam rupiah dan persen.',
      ['Jumlah persennya 100, dengan aturan pembulatan yang tertulis.', 'Kanal tanpa penjualan tetap tampil dengan nilai nol.'], ['t2-6', 't0-4']],
    ['Pertahankan label historis untuk kanal yang diarsipkan', 2, 0, 'Isi diarsipkan_pada saat kanal dinonaktifkan dan pastikan laporan lama tetap menampilkannya.',
      ['Laporan bulan lalu tidak berubah setelah kanal diarsipkan.', 'Kanal arsip bisa diaktifkan kembali.'], ['t2-1', 't2-4'], 2],
    ['Uji pergantian kanal dan kombinasi filter', 5, 0, 'Uji transaksi yang kanalnya dikoreksi, lalu periksa kontribusi dan filter sesudahnya.',
      ['Omzet berpindah dari kanal lama ke kanal baru dengan jumlah yang sama.', 'Filter dua kanal sama dengan jumlah keduanya saat difilter terpisah.'], ['t2-6', 't1-8']],
    ['Uji penanganan kanal yang tidak dikenal', 5, 0, 'Kirim ID kanal acak dan ID kanal milik toko lain ke API transaksi.',
      ['Keduanya ditolak tanpa menyimpan transaksi.', 'Pesannya tidak membocorkan bahwa kanal itu milik toko lain.'], ['t2-4'], 2]
  ],
  [
    ['Tentukan interval harian dan bulanan', 0, 0, 'Tetapkan rentang bawaan tiap interval: 30 hari terakhir untuk harian dan 12 bulan terakhir untuk bulanan.',
      ['Batas rentang terpanjang untuk tampilan harian tertulis.', 'Hari dan bulan yang belum selesai diberi penanda.'], ['t0-0']],
    ['Sepakati aturan perbandingan periode', 0, 0, 'Tentukan pembanding untuk tiap interval dan cara menampilkan periode yang belum lengkap.',
      ['Ada contoh pembanding untuk tanggal 31.', 'Aturannya sama dengan yang dipakai kartu ringkasan.'], ['t3-0']],
    ['Bangun grafik penjualan dengan label sumbu', 3, 1, 'Tampilkan omzet per titik waktu sebagai grafik SVG dengan sumbu rupiah yang diringkas.',
      ['Label sumbu tidak bertumpuk pada lebar 360 px.', 'Grafik terbaca di mode terang dan gelap.'], ['t3-4'], 0],
    ['Tampilkan nilai per tanggal saat titik dipilih', 3, 0, 'Arahkan kursor, sentuh, atau pakai tombol panah untuk melihat tanggal, omzet, dan jumlah transaksi.',
      ['Nilai yang sama bisa dijangkau tanpa tetikus.', 'Keterangan tidak keluar dari tepi layar.'], ['t3-2']],
    ['Kelompokkan penjualan menurut interval', 2, 1, 'Buat API tren yang mengelompokkan transaksi per hari atau per bulan menurut zona waktu toko.',
      ['Hasilnya memakai fungsi omzet yang sama dengan kartu ringkasan.', 'Rentang 12 bulan dikembalikan dalam satu permintaan.'], ['t3-0', 't0-4'], 0],
    ['Isi tanggal tanpa transaksi dengan nilai nol', 2, 0, 'Lengkapi deret tanggal di API supaya hari libur toko tampil sebagai nol, bukan hilang dari grafik.',
      ['Rentang 30 hari selalu menghasilkan 30 titik.', 'Tanggal sebelum toko mulai mencatat tidak ikut diisi.'], ['t3-4']],
    ['Bangun sakelar harian dan bulanan', 3, 0, 'Sediakan pilihan interval di atas grafik dan simpan pilihan terakhir di alamat halaman.',
      ['Membuka ulang tautannya menampilkan interval yang sama.', 'Pilihan aktif terbaca oleh pembaca layar.'], ['t3-2']],
    ['Hubungkan grafik dengan filter kanal', 3, 0, 'Saat kanal dipilih, grafik memuat ulang data untuk kanal itu dan judulnya ikut berubah.',
      ['Judul grafik menyebut kanal yang sedang ditampilkan.', 'Permintaan lama dibatalkan saat filter diganti cepat.'], ['t3-2', 't2-6']],
    ['Sediakan tabel nilai alternatif yang ramah keyboard', 3, 0, 'Tampilkan isi grafik sebagai tabel yang bisa dibuka di bawahnya.',
      ['Isi tabel sama persis dengan titik di grafik.', 'Kepala kolom dibacakan oleh pembaca layar.'], ['t3-5'], 2],
    ['Uji rentang satu hari dan beberapa bulan', 5, 0, 'Uji API tren untuk rentang satu hari, 30 hari, dan 12 bulan.',
      ['Jumlah titik sesuai rentang, termasuk Februari.', 'Rentang terbalik ditolak dengan pesan yang jelas.'], ['t3-5']],
    ['Verifikasi angka grafik terhadap transaksi sumber', 5, 0, 'Bandingkan total grafik dengan penjumlahan transaksi mentah untuk data uji yang sama.',
      ['Selisihnya nol untuk tiap kanal dan gabungannya.', 'Transaksi yang dibatalkan ada di data uji.'], ['t3-5', 't3-7']]
  ],
  [
    ['Tentukan kolom dan urutan laporan', 0, 0, 'Tetapkan kolom, urutan bawaan, dan jumlah baris per halaman laporan.',
      ['Urutan kolom sama dengan urutan kolom CSV.', 'Ada keputusan apakah transaksi dibatalkan ikut tampil.'], ['t1-0']],
    ['Tentukan rumus subtotal menurut kanal', 0, 0, 'Tulis cara menghitung subtotal per kanal dan total akhir dari hasil filter.',
      ['Rumusnya mengacu ke definisi omzet yang sudah disepakati.', 'Ada contoh dengan dua kanal dan satu pembatalan.'], ['t0-0', 't4-0']],
    ['Bangun halaman laporan dengan pemilih rentang', 3, 1, 'Buat halaman Laporan kanal berisi pilihan cepat (hari ini, bulan ini, bulan lalu), rentang bebas, dan tabel hasil.',
      ['Rentang yang aktif tertulis di atas tabel.', 'Tabel bisa digulir ke samping di ponsel tanpa menggeser halaman.'], ['t4-5'], 0],
    ['Tampilkan pesan saat filter tidak menghasilkan data', 3, 0, 'Sebutkan rentang dan kanal yang dipakai, lalu sediakan tombol untuk menghapus filter.',
      ['Pesannya berbeda antara belum ada transaksi dan tidak ada yang cocok.', 'Tombol hapus filter mengembalikan rentang bulan ini.'], ['t4-2']],
    ['Validasi urutan tanggal awal dan akhir', 2, 0, 'Tolak rentang terbalik dan rentang yang lebih panjang dari batas.',
      ['Rentang satu hari diterima.', 'Pesan kesalahan muncul di dekat kolom tanggal akhir.'], ['t4-0']],
    ['Terapkan filter tanggal dan kanal secara bersamaan', 2, 1, 'Buat API laporan yang menerima rentang tanggal dan daftar kanal, dengan halaman hasil.',
      ['Kedua filter digabung dengan “dan”, bukan “atau”.', 'Kueri memakai indeks (toko_id, kanal_id, terjadi_pada).'], ['t4-4', 't2-6'], 0],
    ['Urutkan transaksi berdasarkan tanggal dan ID', 2, 0, 'Urutkan dari yang terbaru, dengan ID sebagai pembeda untuk waktu yang sama.',
      ['Tidak ada baris yang terlewat atau terulang saat pindah halaman.', 'Urutannya sama di layar dan CSV.'], ['t4-5']],
    ['Hitung subtotal dari hasil filter', 2, 0, 'Hitung subtotal per kanal dari seluruh hasil filter, bukan hanya halaman yang tampil.',
      ['Subtotal tidak berubah saat pindah halaman.', 'Total akhir sama dengan jumlah subtotal.'], ['t4-1', 't4-5']],
    ['Tampilkan detail transaksi dari baris laporan', 3, 0, 'Pilih baris untuk melihat catatan, riwayat koreksi, dan tombol ubah.',
      ['Setelah koreksi, baris dan subtotal diperbarui.', 'Fokus kembali ke baris yang tadi dipilih saat detail ditutup.'], ['t4-2', 't1-8']],
    ['Uji rentang yang mencakup pergantian bulan', 5, 0, 'Uji laporan 28 Februari sampai 3 Maret dan 30 Desember sampai 2 Januari.',
      ['Transaksi di kedua ujung rentang ikut terhitung.', 'Hasilnya sama untuk jam server UTC dan Asia/Jakarta.'], ['t4-5']],
    ['Uji konsistensi subtotal dengan ringkasan', 5, 0, 'Bandingkan total laporan bulan berjalan dengan kartu omzet bulan berjalan.',
      ['Keduanya sama setelah koreksi dan pembatalan.', 'Tes gagal bila salah satu memakai rumus lain.'], ['t4-7', 't0-6'], 0]
  ],
  [
    ['Sepakati susunan kolom CSV', 0, 0, 'Tetapkan nama dan urutan kolom bersama orang yang mengerjakan pembukuan.',
      ['Ada berkas contoh yang sudah disetujui.', 'Nama kolom tidak memuat koma atau baris baru.'], ['t4-0']],
    ['Tentukan format tanggal dan nilai rupiah', 0, 0, 'Pilih format yang dibaca sebagai tanggal dan angka oleh Excel berbahasa Indonesia dan Inggris.',
      ['Tanggal memakai format YYYY-MM-DD.', 'Nilai ditulis tanpa “Rp” dan tanpa pemisah ribuan.'], ['t5-0']],
    ['Tambahkan tombol ekspor di laporan', 3, 0, 'Letakkan tombol Unduh CSV di atas tabel. Jumlah baris yang akan diunduh tertulis di dekatnya.',
      ['Yang diunduh selalu hasil filter yang sedang tampil.', 'Tombol memberi tahu saat berkas sedang disiapkan.'], ['t5-4']],
    ['Cegah ekspor tanpa baris', 3, 0, 'Nonaktifkan tombol saat hasil filter kosong dan jelaskan alasannya di dekat tombol.',
      ['Tidak ada berkas kosong yang terunduh.', 'Alasannya terbaca oleh pembaca layar.'], ['t5-2'], 2],
    ['Ubah transaksi terfilter menjadi baris CSV', 2, 1, 'Buat API ekspor yang memakai filter dan urutan yang sama dengan laporan, dikirim bertahap untuk data besar.',
      ['Seluruh hasil filter ikut, bukan hanya halaman pertama.', '10.000 baris terunduh tanpa memuat semuanya ke memori.'], ['t5-1', 't4-6'], 0],
    ['Tangani koma, tanda kutip, dan baris baru', 2, 0, 'Kutip isi kolom sesuai RFC 4180 dan tulis berkas dalam UTF-8 dengan BOM.',
      ['Catatan berisi koma dan tanda kutip tetap berada di satu sel.', 'Huruf beraksen terbaca benar di Excel.'], ['t5-4']],
    ['Netralisasi nilai yang dapat dibaca sebagai formula', 2, 0, 'Tambahkan tanda petik di depan teks yang diawali =, +, -, @, tab, atau baris baru.',
      ['Catatan “=HYPERLINK(…)” tampil sebagai teks biasa.', 'Nilai angka tidak ikut diubah.'], ['t5-4'], 0],
    ['Beri nama berkas berdasarkan rentang tanggal', 2, 0, 'Pakai pola penjualan_2026-10-01_2026-10-31.csv dan tambahkan nama kanal bila difilter.',
      ['Nama berkas hanya memuat huruf, angka, garis bawah, dan tanda hubung.', 'Dua ekspor dengan rentang berbeda tidak saling menimpa.'], ['t5-4'], 2],
    ['Uji ekspor untuk setiap kanal', 5, 0, 'Unduh CSV untuk tiap kanal dan gabungannya, lalu hitung ulang jumlah barisnya.',
      ['Jumlah baris gabungan sama dengan jumlah ketiga kanal.', 'Kanal yang diarsipkan ikut diuji.'], ['t5-5', 't5-6']],
    ['Buka hasil ekspor di pembaca CSV dan cocokkan subtotal', 5, 0, 'Buka berkas di Excel dan Google Sheets, lalu cocokkan jumlah kolom nilai dengan subtotal laporan.',
      ['Kedua aplikasi membaca tanggal dan nilai tanpa pengaturan tambahan.', 'Selisih subtotalnya nol.'], ['t5-8']]
  ]
];
