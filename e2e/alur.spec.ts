import {expect, test as base} from '@playwright/test';
import type {Page} from '@playwright/test';

// Setiap tes gagal bila halaman melempar galat atau melanggar CSP.
const test = base.extend<{page: Page}>({
  page: async ({page}, use) => {
    const problems: string[] = [];
    page.on('pageerror', error => problems.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') problems.push(message.text());
    });
    await use(page);
    expect(problems).toEqual([]);
  }
});

const aiPlan = {
  title: 'Portal Sekolah', summary: 'Kelola kelas.', source: 'ai', version: 1, prdSchema: 2, pages: ['Kelas', 'Jadwal'],
  prd: ['Ringkas', 'Kriteria', 'Fitur', 'Pilih kelas', 'Web', 'Kelas', 'Web'],
  features: [{id: 'f0', name: 'Absensi', description: 'Catat kehadiran'}],
  roadmap: [
    {name: 'Fondasi kelas', goal: 'Data kelas siap dipakai.', exit: ['Guru bisa membuka daftar kelas.']},
    {name: 'Absensi harian', goal: 'Guru mencatat kehadiran.', exit: ['Absensi tersimpan per tanggal.']}
  ],
  tasks: [
    {id: 't0', title: 'Siapkan tabel kelas', feature: 'f0', phase: 0, status: 0, layer: 0, size: 0, description: 'Buat tabel kelas.', acceptance: ['Kelas tersimpan.']},
    {id: 't1', title: 'Bangun absensi dari AI', feature: 'f0', phase: 1, status: 0, layer: 1, size: 1, after: ['t0'],
      description: 'Buat formulir absensi per kelas.', acceptance: ['Guru memilih hadir, izin, atau alpa.', 'Tanggal yang sama tidak tercatat dua kali.']}
  ]
};

const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.tema);
/** Warna hasil hitung sebagai kecerahan 0 (hitam) sampai 255 (putih). */
const lightness = (page: Page, selector: string, property: 'backgroundColor' | 'color') =>
  page.locator(selector).first().evaluate((node, name) => {
    let current: Element | null = node;
    const canvas = document.createElement('canvas').getContext('2d', {willReadFrequently: true})!;
    while (current) {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = getComputedStyle(current)[name];
      canvas.fillRect(0, 0, 1, 1);
      const [red = 0, green = 0, blue = 0, alpha = 0] = canvas.getImageData(0, 0, 1, 1).data;
      if (alpha > 200) return (red + green + blue) / 3;
      current = current.parentElement;
    }
    return 255;
  }, property);

async function sendMessages(page: Page, ...messages: string[]) {
  for (const message of messages) {
    await page.locator('#entry').fill(message);
    await page.locator('#composer button[type=submit]').click();
  }
}

test('beranda membawa ide ke ruang kerja', async ({page}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', {level: 1})).toBeVisible();
  await page.locator('#idea').fill('Portal sekolah untuk absensi');
  await page.locator('#send').click();
  await expect(page).toHaveURL(/ruang-kerja\.html/);
  await expect(page.locator('#messages')).toContainText('Portal sekolah untuk absensi');
});

test('contoh plan tampil di semua tab', async ({page}) => {
  await page.goto('/ruang-kerja.html#contoh');
  await expect(page.locator('#current')).toContainText('Dashboard Toko opencode');
  for (const index of [1, 2, 3, 0]) {
    await page.locator('#tab-' + index).click();
    await expect(page.locator('#view')).not.toBeEmpty();
  }
  await expect(page.getByRole('tab')).toHaveText(['Ringkasan', 'PRD', 'Roadmap', 'Task']);
});

test('plan offline dibuat, diganti namanya lewat komponen Svelte, dan bertahan setelah dimuat ulang', async ({page}) => {
  await page.goto('/ruang-kerja.html');
  await page.locator('#new').click();
  await sendMessages(page, 'Aplikasi kursus memasak');
  await page.locator('#generator').selectOption('offline');
  await sendMessages(page, 'pakai asumsi', '');
  await expect(page.locator('#tab-3')).toBeVisible();

  await page.locator('#library').click();
  const dialog = page.getByRole('dialog', {name: 'Plan saya'});
  const name = dialog.getByLabel('Nama plan');
  await name.fill('   ');
  await dialog.getByRole('button', {name: 'Ganti nama'}).click();
  await expect(page.locator('#current')).not.toHaveText('');
  await name.fill('Kursus Dapur');
  await dialog.getByRole('button', {name: 'Ganti nama'}).click();
  await expect(name).toBeFocused();
  await expect(dialog.getByRole('button', {name: 'Kursus Dapur', exact: true})).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#notice')).toHaveText('Nama plan disimpan.');

  await page.reload();
  await expect(page.locator('#current')).toContainText('Kursus Dapur');
  await page.locator('#library').click();
  await dialog.getByRole('button', {name: 'Contoh: Portal Sekolah'}).click();
  await expect(page.locator('#current')).toContainText('Portal Sekolah');
  await page.locator('#library').click();
  await expect(dialog.getByLabel('Nama plan')).toHaveCount(0);
});

test('plan dari Cloudflare AI ditampilkan', async ({page}) => {
  await page.route('**/api/plan', route => route.fulfill({json: aiPlan}));
  await page.goto('/ruang-kerja.html');
  await page.locator('#new').click();
  await sendMessages(page, 'Portal sekolah');
  await page.locator('#generator').selectOption('ai');
  await sendMessages(page, 'pakai asumsi', '');
  await page.locator('#tab-3').click();
  const card = page.locator('.task', {hasText: 'Bangun absensi dari AI'});
  await expect(card).toContainText('Fase 2');
  await card.locator('button.link').click();
  const dialog = page.locator('#dialog');
  await expect(dialog).toContainText('Absensi harian');
  await expect(dialog).toContainText('Buat formulir absensi per kelas.');
  await expect(dialog).toContainText('Tanggal yang sama tidak tercatat dua kali.');
  await expect(dialog.locator('#task-before')).toContainText('Siapkan tabel kelas');
  await dialog.getByRole('button', {name: 'Tutup'}).first().click();
  await page.locator('#tab-2').click();
  await expect(page.locator('#phase-0')).toContainText('Fondasi kelas');
  await expect(page.locator('#phase-1')).toContainText('Absensi tersimpan per tanggal.');
});

test('mode terang dan gelap berlaku di kedua halaman dan di semua tab', async ({page}) => {
  await page.emulateMedia({colorScheme: 'dark', reducedMotion: 'reduce'});
  await page.goto('/');
  expect(await theme(page)).toBe('gelap');
  expect(await lightness(page, 'body', 'backgroundColor')).toBeLessThan(60);
  await page.locator('[data-ganti-tema]').click();
  expect(await theme(page)).toBe('terang');
  expect(await lightness(page, 'body', 'backgroundColor')).toBeGreaterThan(220);

  // Pilihan ikut terbawa ke ruang kerja, tanpa sisa permukaan dari mode sebelumnya.
  await page.goto('/ruang-kerja.html#contoh');
  for (const mode of ['terang', 'gelap']) {
    expect(await theme(page)).toBe(mode);
    for (const index of [0, 1, 2, 3]) {
      await page.locator('#tab-' + index).click();
      for (const selector of ['#conversation', '#view', '#view h2']) {
        const surface = await lightness(page, selector, 'backgroundColor');
        const text = await lightness(page, selector, 'color');
        if (mode === 'terang') expect(surface - text, `${selector} tab ${index} terang`).toBeGreaterThan(120);
        else expect(text - surface, `${selector} tab ${index} gelap`).toBeGreaterThan(120);
      }
    }
    await page.locator('[data-ganti-tema]').click();
  }
  await page.reload();
  expect(await theme(page)).toBe('terang');
});

test('mode mengikuti perangkat selama belum dipilih', async ({page}) => {
  await page.emulateMedia({colorScheme: 'light'});
  await page.goto('/ruang-kerja.html');
  expect(await theme(page)).toBe('terang');
  await page.emulateMedia({colorScheme: 'dark'});
  await expect.poll(() => theme(page)).toBe('gelap');
});

test('dialog impor di beranda setinggi isinya dan pemilih berkasnya berbahasa Indonesia', async ({page}) => {
  await page.goto('/');
  await page.locator('[data-context]').last().click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(/pilih berkas/i);
  await expect.poll(async () => dialog.evaluate(node => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
  expect((await dialog.boundingBox())!.height).toBeLessThan(page.viewportSize()!.height * .8);
});

test('perpindahan halaman selalu beranimasi, kecuali bila perangkat meminta gerak dikurangi', async ({page}) => {
  await page.addInitScript(() => addEventListener('pagereveal', event => {
    const {viewTransition} = event as Event & {viewTransition?: {ready: Promise<void>}};
    viewTransition?.ready.then(() => document.documentElement.setAttribute('data-beranimasi', ''), () => {});
  }));
  for (let round = 0; round < 6; round++) {
    await page.goto('/');
    await page.getByRole('link', {name: 'Buka ruang kerja'}).click();
    await expect(page).toHaveURL(/ruang-kerja/);
    await expect(page.locator('html')).toHaveAttribute('data-beranimasi', '');
    await page.getByRole('link', {name: 'Rancangin, buka beranda'}).click();
    await expect(page.locator('#idea')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-beranimasi', '');
  }
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.getByRole('link', {name: 'Buka ruang kerja'}).click();
  await expect(page.locator('#tab-0')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-beranimasi', '');
});

test('klik tepat setelah dialog ditutup sampai ke tombol di belakangnya', async ({page}) => {
  await page.goto('/ruang-kerja.html#contoh');
  const box = (await page.locator('#library').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.locator('#library').click();
  await page.keyboard.press('Escape');
  const hit = await page.evaluate(([left, top]) => Boolean(document.elementFromPoint(left!, top!)?.closest('#library')), [x, y]);
  expect(hit).toBe(true);
});

test('tautan lama ke fitur desain tetap membuka plan', async ({page}) => {
  await page.goto('/ruang-kerja.html#template=kopi&mode=design');
  await expect(page.locator('#tab-0')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#view')).not.toBeEmpty();
  await expect(page.getByRole('tab')).toHaveCount(4);
});

test('unduhan ZIP berfungsi', async ({page}) => {
  await page.goto('/ruang-kerja.html#contoh');
  await page.locator('#download').click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: /^ZIP/}).click();
  expect((await download).suggestedFilename()).toBe('rancangin-plan.zip');
});

test('server hasil build: header, cache, dan penolakan', async ({request}) => {
  const page = await request.get('/ruang-kerja.html');
  expect(page.headers()['content-security-policy']).toContain("script-src 'self'");
  expect(page.headers()['cache-control']).toBe('public, max-age=0, must-revalidate');
  const html = await page.text();
  const script = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
  expect(script).toBeTruthy();
  const asset = await request.get(script!);
  expect(asset.headers()['content-type']).toContain('javascript');
  expect(asset.headers()['cache-control']).toContain('immutable');
  expect((await request.get('/.dev.vars')).status()).toBe(404);
  expect((await request.get('/wrangler.jsonc')).status()).toBe(404);
  expect((await request.get('/api/providers')).status()).toBe(200);
  expect((await request.post('/api/plan', {data: {idea: 'x'}, headers: {Origin: 'https://example.test'}})).status()).toBe(403);
});

/** Membuka salinan contoh yang bisa diedit. */
async function openCopy(page: Page) {
  await page.goto('/ruang-kerja.html#template=kopi');
  // Di layar ponsel percakapan ada di panel terpisah.
  if (await page.locator('#conversation').isHidden()) await page.locator('#panel-chat').click();
  await page.getByRole('button', {name: 'Duplikasi plan'}).click();
  await expect(page.locator('#mode')).not.toContainText('Baca saja');
}

test('task ditambah, diubah, diseret antar kolom, dan dihapus', async ({page}) => {
  await openCopy(page);
  await page.locator('#tab-3').click();
  await page.locator('#add-task').click();
  const dialog = page.locator('#dialog');
  await dialog.locator('#task-save').click();
  await expect(dialog.locator('#task-error')).toHaveText('Judul task belum diisi.');
  await expect(dialog.getByLabel('Judul')).toBeFocused();
  await dialog.getByLabel('Judul').fill('Kirim struk lewat email');
  // Enter di judul mengirim formulir, bukan membuat baris baru.
  await dialog.getByLabel('Judul').press('Enter');
  await expect(dialog).toBeHidden();
  const card = page.locator('.task', {hasText: 'Kirim struk lewat email'});
  await expect(card).toHaveAttribute('data-status', '0');
  await expect(card.locator('button.link')).toBeFocused();

  await page.getByLabel('Cari', {exact: true}).fill('struk lewat');
  await card.dragTo(page.locator('.column[data-status="2"]'));
  await expect(page.locator('.column[data-status="2"]')).toContainText('Kirim struk lewat email');
  await page.reload();
  await page.locator('#tab-3').click();
  await expect(card).toHaveAttribute('data-status', '2');

  await card.locator('button.link').click();
  await dialog.getByRole('button', {name: 'Ubah task'}).click();
  await dialog.getByLabel('Judul').fill('Kirim struk lewat pesan');
  await dialog.locator('#task-save').click();
  const renamed = page.locator('.task', {hasText: 'Kirim struk lewat pesan'});
  await expect(renamed).toHaveAttribute('data-status', '2');
  await renamed.locator('button.link').click();
  await dialog.getByRole('button', {name: 'Hapus task'}).click();
  await expect(dialog.getByRole('button', {name: 'Batal'})).toBeFocused();
  await dialog.getByRole('button', {name: 'Hapus task'}).click();
  await expect(renamed).toHaveCount(0);
  await expect(page.locator('#notice')).toHaveText('Task dihapus.');
});

test('status diganti cepat berturut-turut dan satu kolom dipilih sekaligus', async ({page}) => {
  await openCopy(page);
  await page.locator('#tab-3').click();
  const count = (status: number) => page.locator(`.column[data-status="${status}"] .task`).count();
  const total = await count(0);
  const ids = await page.locator('.column[data-status="0"] .task select').evaluateAll(items => items.slice(0, 3).map(item => item.id));
  // Animasi pindah kolom yang terpotong tidak boleh melempar galat atau kehilangan perubahan.
  await page.evaluate(list => {
    for (const id of list) {
      const select = document.getElementById(id) as HTMLSelectElement;
      select.value = '1';
      select.dispatchEvent(new Event('change', {bubbles: true}));
    }
  }, ids);
  await expect(page.locator('.column[data-status="1"] .task')).toHaveCount(3);
  expect(await count(0)).toBe(total - 3);
  await page.locator('#pick-column-1').check();
  await page.locator('#bulk-status').selectOption('2');
  await page.getByRole('button', {name: 'Ubah status', exact: true}).click();
  await page.locator('#bulk-apply').click();
  await expect(page.locator('.column[data-status="2"] .task')).toHaveCount(3);
});

test('memindahkan fase task ikut menggeser task yang menunggunya', async ({page}) => {
  await page.goto('/ruang-kerja.html#template=sekolah');
  await page.getByRole('button', {name: 'Duplikasi plan'}).first().click();
  await page.locator('#tab-3').click();
  const dialog = page.locator('#dialog');
  await page.locator('#open-t0-0').click();
  await dialog.getByRole('button', {name: 'Ubah task'}).click();
  await dialog.locator('#task-phase').selectOption('1');
  await dialog.locator('#task-save').click();
  await expect(page.locator('#notice')).toContainText(/Task diperbarui\. \d+ task yang menunggunya ikut pindah ke Fase 2: /);

  await page.locator('#open-t0-1').click();
  await dialog.getByRole('button', {name: 'Ubah task'}).click();
  await expect(dialog.locator('#task-phase')).toHaveValue('1');
  await dialog.locator('#task-phase').selectOption('0');
  await dialog.locator('#task-save').click();
  await expect(dialog.locator('#task-error')).toContainText(/Task ini menunggu “.+” di Fase 2/);
});

test('bagian PRD diubah dan bertahan setelah dimuat ulang', async ({page}) => {
  await openCopy(page);
  await page.locator('#tab-1').click();
  await page.locator('#edit-prd-0').click();
  await page.getByLabel('Isi bagian').fill('Toko kopi yang mengantar sebelum jam tujuh.');
  await page.locator('#prd-save').click();
  await page.reload();
  await page.locator('#tab-1').click();
  await expect(page.locator('#view')).toContainText('mengantar sebelum jam tujuh');
});

test('plan dihapus dari Plan saya setelah konfirmasi, dan dicadangkan sebagai ZIP', async ({page}) => {
  await openCopy(page);
  await page.locator('#library').click();
  const dialog = page.getByRole('dialog', {name: 'Plan saya'});
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', {name: /cadang/i}).click();
  expect((await download).suggestedFilename()).toBe('rancangin-cadangan.zip');

  const remove = dialog.getByRole('button', {name: /^Hapus /});
  await remove.click();
  const confirm = dialog.getByRole('group', {name: /^Konfirmasi hapus/});
  await expect(confirm.getByRole('button').first()).toBeFocused();
  await confirm.getByRole('button', {name: 'Batal'}).click();
  await expect(remove).toBeFocused();
  await remove.click();
  await confirm.getByRole('button', {name: 'Hapus plan'}).click();
  await expect(dialog).toContainText('Belum ada plan.');
  await expect(page.locator('#mode')).toContainText('Baca saja');
  await page.reload();
  await page.locator('#library').click();
  await expect(dialog).toContainText('Belum ada plan.');
});

test('fokus kembali ke nama plan setelah diganti, juga saat ada kolom pencarian', async ({page}) => {
  await openCopy(page);
  const dialog = page.getByRole('dialog', {name: 'Plan saya'});
  await page.locator('#library').click();
  for (let count = 1; count < 6; count++) {
    // Atribut open, bukan isVisible: dialog yang sedang beranimasi menutup masih terlihat sesaat.
    if (!await page.locator('#dialog[open]').count()) await page.locator('#library').click();
    await expect(dialog.locator('.library-list > li')).toHaveCount(count);
    await dialog.getByRole('button', {name: /^Duplikat /}).first().click();
  }
  if (!await page.locator('#dialog[open]').count()) await page.locator('#library').click();
  await expect(dialog.getByLabel('Cari plan')).toBeVisible();
  await dialog.getByLabel('Nama plan', {exact: true}).fill('Kopi pagi');
  await dialog.getByRole('button', {name: 'Ganti nama'}).click();
  await expect(page.locator('#current')).toHaveText('Kopi pagi');
  await expect(dialog.getByLabel('Nama plan', {exact: true})).toBeFocused();
});

test('tautan plan yang sudah didekode aplikasi chat membuka isi yang sama', async ({page, context}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openCopy(page);
  await page.locator('#tab-1').click();
  await page.locator('#edit-prd-0').click();
  const words = 'Folder a%2Fb, diskon 50% dan “kafé” <baru>.';
  await page.getByLabel('Isi bagian').fill(words);
  await page.locator('#prd-save').click();
  await page.locator('#share').click();
  await page.getByRole('button', {name: /^Salin tautan/}).click();
  await expect(page.locator('#notice')).toHaveText('Disalin ke papan klip.');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  for (const address of [link, link.split('#plan=')[0] + '#plan=' + decodeURIComponent(link.split('#plan=')[1]!)]) {
    await page.goto('about:blank');
    await page.goto(address);
    await expect(page.locator('#mode')).toContainText('Baca saja');
    await page.locator('#tab-1').click();
    await expect(page.locator('#view')).toContainText(words);
  }
});

test('perubahan di satu tab muncul di tab lain', async ({page, context}) => {
  await openCopy(page);
  const other = await context.newPage();
  await other.goto('/ruang-kerja.html');
  await other.locator('#tab-3').click();
  await page.locator('#tab-3').click();
  const status = page.locator('.task select').first();
  const id = await status.getAttribute('id');
  await status.selectOption('1');
  await expect(other.locator('#' + id)).toHaveValue('1');
  await other.locator('#' + id).selectOption('2');
  await expect(page.locator('#' + id)).toHaveValue('2');
});

test('penyusunan AI bisa dibatalkan', async ({page}) => {
  await page.route('**/api/plan', () => {});
  await openCopy(page);
  await page.locator('#generator').selectOption('ai');
  await sendMessages(page, 'Tambahkan laporan penjualan');
  await page.locator('#cancel-ai').click();
  await expect(page.locator('#conversation')).toContainText('Penyusunan dibatalkan.');
  await expect(page.locator('#entry')).toHaveValue('Tambahkan laporan penjualan');
});

test('percakapan bisa ditutup di layar lebar', async ({page}) => {
  await openCopy(page);
  const width = async () => (await page.locator('#view').boundingBox())!.width;
  const before = await width();
  await page.locator('#hide-chat').click();
  await expect(page.locator('#conversation')).toBeHidden();
  await expect(page.locator('#panel-chat')).toBeFocused();
  expect(await width()).toBeGreaterThan(before + 200);
  await page.locator('#panel-chat').click();
  await expect(page.locator('#conversation')).toBeVisible();
});

test('peta fitur digeser dengan tetikus dan di-zoom ke arah kursor', async ({page}) => {
  await page.goto('/ruang-kerja.html#contoh');
  await page.locator('#tab-2').click();
  const map = page.locator('#map-viewport');
  await map.scrollIntoViewIfNeeded();
  const read = () => map.evaluate(node => ({top: node.scrollTop, height: node.scrollHeight}));
  const start = await read();
  // Titik kosong di kanvas, supaya tidak menekan simpul fitur.
  const [x, y] = await map.evaluate(node => {
    const edge = node.getBoundingClientRect();
    for (let top = edge.top + 60; top < Math.min(edge.bottom, innerHeight) - 60; top += 10) {
      for (let left = edge.left + 60; left < edge.right - 60; left += 10) {
        const found = document.elementFromPoint(left, top);
        if (found && node.contains(found) && !found.closest('button')) return [left, top];
      }
    }
    throw new Error('Tidak ada area kosong di peta.');
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + (start.top > 40 ? 30 : -30), {steps: 4});
  await page.mouse.up();
  expect(Math.abs((await read()).top - start.top)).toBeGreaterThan(20);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect.poll(async () => (await read()).height).toBeGreaterThan(start.height);
});

test.describe('ponsel', () => {
  test.use({viewport: {width: 390, height: 844}, hasTouch: true});

  test('satu panel tampil bergantian dan halaman tidak melebar', async ({page}) => {
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    await page.goto('/');
    expect(await fits()).toBe(true);
    await page.goto('/ruang-kerja.html#template=kopi');
    await expect(page.locator('#keep-bar').getByRole('button', {name: 'Duplikasi plan'})).toBeVisible();
    await openCopy(page);
    await expect(page.locator('#keep-bar')).toBeHidden();
    await expect(page.locator('#view')).toBeVisible();
    await expect(page.locator('#conversation')).toBeHidden();
    for (const index of [1, 2, 3, 0]) {
      await page.locator('#tab-' + index).click();
      expect(await fits(), 'tab ' + index).toBe(true);
    }
    await page.locator('#panel-chat').click();
    await expect(page.locator('#entry')).toBeVisible();
    await expect(page.locator('#view')).toBeHidden();
    await page.locator('#tab-1').click();
    await expect(page.locator('#view')).toBeVisible();
  });
});

test('fon dimuat dari situs sendiri di kedua halaman', async ({page}) => {
  for (const path of ['/', '/ruang-kerja.html#contoh']) {
    await page.goto(path);
    expect(await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].some(font => font.family === 'Jakarta' && font.status === 'loaded');
    }), path).toBe(true);
  }
});
