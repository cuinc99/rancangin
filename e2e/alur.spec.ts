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
  tasks: [{id: 't0', title: 'Bangun absensi dari AI', feature: 'f0', phase: 2, status: 0}]
};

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
  for (const index of [1, 2, 3, 4, 0]) {
    await page.locator('#tab-' + index).click();
    await expect(page.locator('#view')).not.toBeEmpty();
  }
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
  await dialog.getByRole('button', {name: 'Contoh · Portal Sekolah'}).click();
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
  await expect(page.locator('#view')).toContainText('Bangun absensi dari AI');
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
