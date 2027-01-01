import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/server/index.ts';

const site = 'https://rancangin.cuinc99.dev';
const setup = (reply = () => new Response('isi', {headers: {'Content-Type': 'text/html; charset=utf-8', ETag: '"a1"', 'Set-Cookie': 'a=1'}})) => {
  const calls = [];
  const env = {ASSETS: {fetch: async request => {
    calls.push(request);
    return reply(request);
  }}};
  return {calls, get: (url, init) => worker.fetch(new Request(url.startsWith('http') ? url : site + url, init), env)};
};

test('halaman dan aset disajikan dengan header keamanan, tanpa query dan data klien', async () => {
  const {calls, get} = setup();
  for (const [path, target] of [['/', '/index.html'], ['/index.html', '/index.html'], ['/beranda.html', '/index.html'],
    ['/ruang-kerja.html', '/ruang-kerja.html'], ['/favicon.svg', '/favicon.svg'], ['/tema.js', '/tema.js'], ['/assets/app-Ab_1-x.js', '/assets/app-Ab_1-x.js']]) {
    const page = await get(path + '?q=1', {headers: {Cookie: 'a=1', Authorization: 'mock', 'If-None-Match': '"b"'}});
    assert.equal(page.status, 200, path);
    assert.equal(await page.text(), 'isi');
    assert.equal(page.headers.has('Set-Cookie'), false);
    assert.equal(page.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(page.headers.get('X-Frame-Options'), 'DENY');
    assert.equal(page.headers.get('Referrer-Policy'), 'no-referrer');
    assert.match(page.headers.get('Content-Security-Policy'), /script-src 'self';.*connect-src 'self';.*frame-ancestors 'none'/);
    assert.equal(page.headers.get('Cache-Control'), path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate');
    const sent = calls.pop();
    assert.equal(sent.url, site + target);
    assert.deepEqual([...sent.headers], [['if-none-match', '"b"']]);
  }
});

test('304 dan HEAD diteruskan tanpa isi', async () => {
  const cached = await setup(() => new Response(null, {status: 304, headers: {ETag: '"a1"'}})).get('/', {headers: {'If-None-Match': '"a1"'}});
  assert.equal(cached.status, 304);
  assert.equal(cached.headers.get('ETag'), '"a1"');
  const {calls, get} = setup(() => new Response(null, {headers: {'Content-Type': 'text/html'}}));
  const head = await get('/', {method: 'HEAD'});
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal(calls[0].method, 'HEAD');
});

test('jalur, metode, dan host lain ditolak sebelum menyentuh aset', async () => {
  const {calls, get} = setup();
  for (const path of ['/reference.png', '/app.js', '/index.html/', '/%69ndex.html', '/assets/', '/assets/a/b.js', '/src/server/index.ts',
    'https://example.test/', 'https://rancangin.cuinc99.dev:8443/', 'https://localhost/', 'http://localhost.evil.example/']) {
    const response = await get(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  }
  assert.equal((await get('/', {method: 'POST', body: 'abaikan'})).status, 404);
  assert.equal(calls.length, 0);
  assert.equal((await setup(() => new Response('x', {status: 404})).get('/assets/lama.js')).status, 404);
});

test('HTTP dialihkan ke HTTPS di alamat publik, tetapi tidak di mesin pengembang', async () => {
  const {get} = setup();
  const upgrade = await get('http://rancangin.cuinc99.dev/beranda.html?q=1');
  assert.equal(upgrade.status, 308);
  assert.equal(upgrade.headers.get('Location'), 'https://rancangin.cuinc99.dev/beranda.html');
  assert.equal((await get('http://localhost:5173/')).status, 200);
  assert.equal((await get('http://localhost:5173/api/providers')).status, 200);
});

test('API yang tidak dikenal dijawab JSON 404', async () => {
  const {get} = setup();
  for (const [path, method] of [['/api/lain', 'GET'], ['/api/plan', 'GET'], ['/api/providers', 'POST'], ['/api/providers', 'HEAD'], ['/api/providers?q=1', 'GET']]) {
    const response = await get(path, {method});
    assert.equal(response.status, 404, method + ' ' + path);
    if (method !== 'HEAD') assert.deepEqual(await response.json(), {error: 'Tidak ditemukan.'});
  }
});
