# Rancangin

Ruang perencanaan produk berbahasa Indonesia. Alamat: https://rancangin.cuinc99.dev. Berjalan di Cloudflare Workers.

Satu ide menjadi empat dokumen: Ringkasan, PRD, Roadmap, dan Task. Fitur desain (mockup, prototipe, token warna) dihapus dulu dan belum dijadwalkan lagi.

## Mulai

Butuh Node.js 24 atau lebih baru.

```sh
npm install
npx playwright install chromium   # sekali saja, untuk tes browser
npm run dev                       # http://localhost:5173
```

`npm run dev` memakai D1 lokal. Generator Offline langsung bisa dipakai. Untuk mencoba Cloudflare AI sungguhan, jalankan `npx wrangler login` sekali, lalu `npm run dev:ai` (pemakaiannya masuk tagihan akun). Untuk SandBase atau Astra, salin `.dev.vars.example` menjadi `.dev.vars`.

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server pengembangan |
| `npm run check` | Cek tipe, tes unit, dan tes browser. Jalankan sebelum selesai |
| `npm test` | Tes unit saja (`node --test`) |
| `npm run test:e2e` | Tes browser pada hasil build (Playwright) |
| `npm run preview` | Menjalankan hasil build secara lokal |
| `npm run types` | Memperbarui tipe binding setelah `wrangler.jsonc` berubah |
| `npm run db:generate` | Membuat migrasi setelah skema database berubah |
| `npm run db:migrate` | Menerapkan migrasi ke database yang tayang |
| `npm run deploy` | Cek lengkap, build, lalu tayang |

## Isi folder

| Lokasi | Isi |
|---|---|
| `index.html`, `src/client/beranda/` | Beranda, HTML dan JavaScript biasa |
| `ruang-kerja.html`, `src/client/workspace/` | Ruang kerja |
| `src/client/dasar.css` | Huruf, warna, ukuran, dan gerak bersama. Warna baru ditambahkan di sini, bukan di tiap halaman |
| `public/tema.js` | Memasang mode terang atau gelap sebelum halaman digambar |
| `src/shared/` | Model plan dan tipe data, dipakai browser dan server |
| `src/server/` | Worker: Hono, Zod, dan Drizzle |
| `migrations/` | Migrasi D1 |
| `tests/`, `e2e/` | Tes unit dan tes browser |

## Menambah fitur

**Tampilan.** Tulis komponen Svelte di `src/client/workspace/`, daftarkan di `svelte-views.ts`, lalu pasang dari `app.js` dengan `RancanginSvelte.mount(nama, target, props)`. Contohnya `PlanSaya.svelte`. `app.js` masih skrip lama dan dipindahkan bertahap: bagian yang sedang diubah saja.

**Gaya.** Warna utama (pink, `--utama`) hanya untuk aksi utama, fokus, dan penanda posisi. Warna status task selalu ditemani tulisan. Latar kisi hanya di kanvas yang bisa digeser. Di bawah 680 px ruang kerja menampilkan satu panel bergantian lewat `data-panel`, jadi periksa tampilan baru di 390 px juga. Huruf Plus Jakarta Sans ikut di hasil build (`font-src 'self'`); aset dari situs lain ditolak CSP.

**Mode terang dan gelap.** Setiap warna di `dasar.css` ditulis `light-dark(terang, gelap)`, jadi halaman tidak menulis warna langsung. Modenya mengikuti perangkat sampai pengguna menekan tombol mode; pilihannya disimpan di peramban. Periksa tampilan baru di kedua mode.

**Gerak.** Cincin cahaya yang terus berputar hanya untuk tombol utama (`.accent`); kartu yang bisa ditekan mendapatkannya saat disorot. Perpindahan halaman dan mode memakai View Transitions. Semua gerak mati bila perangkat meminta gerak dikurangi, aturannya ada di `dasar.css`.

**Data plan.** Perubahan manual pada task dan PRD lewat `editPlan()` di `app.js`, yang memakai `addTask`, `editTask`, `removeTask`, atau `editSection` dari `model.ts`. Jalur itu menyimpan dulu, baru mengubah layar. Bila tab lain menulis, `syncTabs()` memuat ulang plan, atau menundanya selama dialog terbuka.

**Isi dokumen AI.** Instruksinya ada di `src/server/plan/prompts.ts`. Plan rinci disusun bertahap di `detailed.ts`: PRD dan fase roadmap, skema data, lalu task per kelompok fitur di `tasks.ts`. Satu permintaan bisa memakan beberapa menit; batas waktunya 720 detik di server dan 740 detik di peramban, jadi keduanya diubah bersama. SandBase yang sedang sibuk dicoba lagi sampai lima kali per tahap. Cloudflare AI memakai satu panggilan ringkas di `brief.ts` (model gpt-oss-120b, sekitar 200 neuron per plan dari jatah gratis 10.000 per hari); layar menunggunya 210 detik. Plan lama tanpa `roadmap` tetap dibaca dengan tiga fase bawaan.

**API.** Buat rute Hono di `src/server/`, validasi masukannya dengan Zod, lalu pasang di `index.ts` dengan `app.route('/api/...', rute)`. Header keamanan dan penolakan host asing berlaku otomatis. Rute yang mengubah data juga harus memeriksa `Origin` seperti `plan/route.ts`.

**Database.** Ubah `src/server/db/schema.ts`, jalankan `npm run db:generate`, lalu `npm run dev`. Di rute, pakai `createDb(c.env.QUOTA)`.

Impor antarberkas memakai akhiran `.ts` karena tes menjalankan TypeScript langsung di Node.

## Penayangan

Penayangan butuh izin pemilik dan review.

Sebelum penayangan pertama dengan susunan ini, isi `wrangler.jsonc`:

1. `name`: nama Worker yang sekarang tayang.
2. `database_name` dan `database_id`: dari `npx wrangler d1 list`.

`npm run deploy` dan `npm run db:migrate` menolak berjalan selama `database_id` masih kosong. Migrasi pertama aman untuk database yang sudah punya tabel `ai_quota`.

`@cloudflare/vite-plugin` sengaja di versi 1. Versi 2 belum mendukung `keep_vars`, sehingga variabel yang diatur di dashboard bisa terhapus saat deploy.
