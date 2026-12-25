import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/server/index.ts';

const site = 'https://rancangin.cuinc99.dev';
const env = {ASSETS: {fetch: async () => new Response('<html>isi</html>', {headers: {'Content-Type': 'text/html'}})}};
const raw = (path, init, config = env) => worker.fetch(new Request(site + path, init), config);
// SandBase dan Astra mengirim status 200 lebih dulu, lalu plan atau {error} di akhir aliran. Agar tes ringkas, pembantu ini
// menunggu aliran selesai dan menandai {error} sebagai 502. Bentuk aslinya diperiksa di tes "aliran".
const request = async (path, init, config) => {
  const response = await raw(path, init, config);
  if (!response.headers.get('Cache-Control')?.includes('no-transform')) return response;
  assert.equal(response.status, 200);
  const body = (await response.text()).trim();
  return new Response(body, {status: JSON.parse(body).error ? 502 : 200, headers: response.headers});
};

test('API Cloudflare: validasi, kuota atomik, dan plan sesuai skema lokal', async () => {
  const {default: Model} = await import('../src/shared/model.ts');
  const payload = {idea: 'Portal sekolah', answers: 'Guru', feedback: '', previous: null, history: ['jangan kirim']};
  const spec = {title: 'Portal sekolah', summary: 'Kelola kebutuhan kelas.',
    features: ['Absensi', 'Jadwal', 'Tugas'].map(name => ({name, description: 'Kelola ' + name})),
    pages: ['Ringkasan', 'Kelas'], flow: 'Pilih kelas, lalu catat.', technology: 'Web',
    data: 'Kelas dan siswa', acceptance: 'Guru dapat mencatat absensi.'};
  let calls = 0;
  let quotaCalls = 0;
  let result = {response: JSON.stringify(spec)};
  let allowed = true;
  const bindings = {
    QUOTA: {prepare(sql) {
      quotaCalls++;
      assert.match(sql, /ON CONFLICT\(id\) DO UPDATE/);
      assert.doesNotMatch(sql, /used </);
      assert.match(sql, />= 8000/);
      assert.match(sql, /RETURNING used/);
      return {bind(day, now) {
        assert.equal(day, new Date(now).toISOString().slice(0, 10));
        return {first: async () => allowed ? {used: 1} : null};
      }};
    }},
    AI: {async run(model, options) {
      calls++;
      assert.equal(model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
      assert.equal(options.max_tokens, 1300);
      assert.equal(options.response_format.type, 'json_schema');
      assert.ok(Buffer.byteLength(JSON.stringify(options.messages)) <= 7000);
      assert.doesNotMatch(options.messages[1].content, /jangan kirim/);
      return result;
    }}
  };
  const post = (data = payload, headers = {}, config = bindings) => request('/api/plan', {
    method: 'POST', headers: {Origin: site, 'Content-Type': 'application/json', ...headers},
    body: JSON.stringify(data)
  }, config);
  assert.equal((await post(payload, {Origin: 'https://other.example'})).status, 403);
  assert.equal((await post(payload, {'Content-Type': 'text/plain'})).status, 415);
  assert.equal((await post({...payload, extra: 'x'.repeat(140_000)})).status, 400);
  assert.equal((await post({...payload, idea: []})).status, 400);
  assert.equal((await post(payload, {}, {AI: bindings.AI})).status, 503);
  assert.equal(quotaCalls, 0);
  assert.equal(calls, 0);

  const response = await post();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.has('Access-Control-Allow-Origin'), false);
  const plan = await response.json();
  assert.ok(Model.validPlan(plan));
  assert.deepEqual(Model.cleanPlan(plan), plan);
  assert.equal(plan.source, 'ai');
  assert.equal(plan.version, 1);
  result = spec;
  const revision = await post({...payload, feedback: '🌱'.repeat(600),
    previous: {summary: '🌱'.repeat(600), version: 3}});
  assert.equal(revision.status, 200);
  assert.equal((await revision.json()).version, 4);
  allowed = false;
  assert.equal((await post()).status, 429);
  assert.equal(calls, 2);
  allowed = true;
  result = {response: {title: 'Tidak lengkap'}};
  assert.equal((await post()).status, 502);
  assert.equal(calls, 3);
  assert.equal(quotaCalls, 4);
});

test('SandBase opsional mengklaim kuota sebelum satu fetch model gratis dan menyaring galat', async t => {
  const secret = 'fake-sandbase-secret-for-test';
  const events = [];
  let allowed = true;
  const config = {SANDBASE_ENABLED: '1', SANDBASE_API_KEY: secret,
    QUOTA: {prepare(sql) {
      events.push('quota');
      assert.doesNotMatch(sql, /used </);
      assert.match(sql, />= 8000/);
      return {bind: () => ({first: async () => allowed ? {used: 1} : null})};
    }},
    AI: {run() { assert.fail('Tidak boleh berpindah provider'); }}
  };
  const spec = {title: 'Portal sekolah', summary: 'Guru mencatat absensi.',
    features: ['Absensi', 'Jadwal', 'Tugas'].map(name => ({name, description: 'Kelola ' + name})),
    pages: ['Ringkasan', 'Kelas'], flow: 'Pilih kelas.', technology: 'Web',
    data: 'Kelas dan siswa', acceptance: 'Guru dapat menyimpan absensi satu kelas.'};
  let content = JSON.stringify(spec);
  const upstream = t.mock.method(globalThis, 'fetch', async (url, options) => {
    events.push('fetch');
    assert.equal(url, 'https://api.sandbase.ai/v1/chat/completions');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.signal.aborted, false);
    assert.equal(options.headers.Authorization, 'Bearer ' + secret);
    const body = JSON.parse(options.body);
    assert.deepEqual({...body, messages: undefined}, {model: 'deepseek/deepseek-v4.1-flash:free',
      messages: undefined, max_tokens: 8000, temperature: 0.15, thinking: {type: 'disabled'}, response_format: {type: 'json_object'}});
    assert.match(body.messages[1].content, /Guru/);
    assert.doesNotMatch(options.body, /fake-sandbase-secret|evil\.example/);
    if (schemaStage(options)) {
      events[events.length - 1] = 'skema';
      assert.match(body.messages[0].content, /snake_case.*decimal\(15,2\).*sesi perangkat, jejak audit, dan riwayat tarif.*A wajib punya FK ke B.*langkah antara.*jangan membuat tabel bernama statuses.*"tables"/);
      return Response.json({choices: [{message: {content: JSON.stringify(schemaSpec())}}]});
    }
    assert.match(body.messages[0].content, /target waktu, kinerja, kapasitas.*\[ISI\].*SETIAP kebutuhan.*pages, tidak boleh lebih dari 8, dahulukan layar inti.*nama halaman singkat maksimal 60 karakter.*Semua kunci dari title sampai summary wajib diisi.*summary ditulis paling akhir.*\{"title":"","roles".*"subfeatures".*"security":\[""\],"summary":""\}$/);
    assert.doesNotMatch(body.messages[0].content, /entities/);
    return Response.json({choices: [{message: {content}}]});
  });
  const payload = {provider: 'sandbase', idea: 'Portal sekolah', answers: '1. Guru\n2. Absensi\n3. Tanpa chat',
    feedback: 'Perjelas absensi', previous: {summary: 'Portal kelas', version: 3},
    model: 'paid', max_tokens: 99, url: 'https://evil.example'};
  const post = (body = payload, bindings = config) => request('/api/plan', {method: 'POST',
    headers: {Origin: site, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}, bindings);

  for (const bindings of [{}, {...config, SANDBASE_ENABLED: '0'}, {...config, SANDBASE_API_KEY: ''}, {...config, QUOTA: null}, config]) {
    const result = await request('/api/providers', {}, bindings);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await result.json(), {sandbase: bindings === config});
  }
  assert.equal((await request('/api/providers', {headers: {Origin: 'https://evil.example'}}, config)).status, 403);
  assert.equal((await worker.fetch(new Request('https://evil.example/api/providers'), config)).status, 404);
  assert.equal((await post({...payload, provider: 'unknown'})).status, 400);
  assert.equal((await post(payload, {...config, SANDBASE_ENABLED: '0'})).status, 503);
  assert.deepEqual(events, []);

  allowed = false;
  assert.equal((await post()).status, 429);
  assert.deepEqual(events, ['quota']);
  allowed = true;
  const response = await post();
  const plan = await response.json();
  assert.equal(response.status, 200);
  assert.equal(plan.source, 'ai');
  assert.equal(plan.provider, 'sandbase');
  assert.equal(plan.version, 4);
  assert.deepEqual(events, ['quota', 'quota', 'fetch', 'skema'], 'dua tahap memakai satu slot kuota');
  content = JSON.stringify({...spec, acceptance: 'a'.repeat(301)});
  const longer = await post();
  assert.equal(longer.status, 200);
  assert.equal((await longer.json()).prd[1], 'Kriteria penerimaan: ' + 'a'.repeat(301));
  content = JSON.stringify({...spec, acceptance: 'a'.repeat(601)});
  assert.equal((await post()).status, 200, 'teks panjang tidak menggagalkan hasil');
  for (const invalid of ['upstream memuat ' + secret, JSON.stringify({...spec, acceptance: ' '})]) {
    content = invalid;
    const error = await post();
    assert.equal(error.status, 502);
    assert.deepEqual(await error.json(), {error: 'Jawaban AI tidak sesuai format plan.'});
  }
  assert.equal(upstream.mock.callCount(), 10, 'isi berahasia tidak diulang, bidang kosong dicoba tiga kali, tahap skema tidak dipanggil');
});

test('prompt besar ditolak sebelum kuota pada kedua penyedia, dan prompt kecil tetap utuh', async t => {
  let claims = 0;
  let calls = 0;
  const spec = {title: 'Sekolah', summary: 'Kelola kelas', pages: ['Kelas', 'Jadwal'],
    features: ['Absensi', 'Jadwal', 'Tugas'].map(name => ({name, description: name})),
    flow: 'Pilih kelas.', technology: 'Web', data: 'Kelas', acceptance: 'Guru bisa mencatat.'};
  const short = {idea: 'Portal sekolah', answers: '1. Guru\n2. Rekap\n3. Batasan: Jangan aktifkan pembayaran.',
    feedback: 'Tambahkan rekap.', previous: {summary: 'Fitur saat ini: jadwal', version: 1}};
  function check(messages) {
    calls++;
    const {spesifikasi, ...context} = JSON.parse(messages[1].content);
    assert.deepEqual(context, {
      ide: short.idea, klarifikasi: short.answers, revisi: short.feedback, ringkasanSebelumnya: short.previous.summary
    });
  }
  const env = {SANDBASE_ENABLED: '1', SANDBASE_API_KEY: 'mock',
    QUOTA: {prepare() {
      claims++;
      return {bind: () => ({first: async () => ({used: 1})})};
    }},
    AI: {run: async (_, {messages}) => { check(messages); return spec; }}};
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    check(JSON.parse(options.body).messages);
    return Response.json({choices: [{message: {content: JSON.stringify(schemaStage(options) ? schemaSpec() : spec)}}]});
  });
  const post = payload => request('/api/plan', {
    method: 'POST', headers: {Origin: site, 'Content-Type': 'application/json'}, body: JSON.stringify(payload)
  }, env);
  for (const [provider, document] of [[undefined, undefined], ['sandbase', '日'.repeat(36000)]]) {
    for (const character of ['a', '日']) {
      const payload = {provider, idea: 'Portal ' + character.repeat(1993),
        answers: 'A'.repeat(1790) + '\nJangan aktifkan pembayaran.', feedback: 'R'.repeat(2000),
        previous: {summary: 'S'.repeat(1900), version: 1, document}};
      const response = await post(payload);
      assert.equal(response.status, 413);
      assert.doesNotMatch(await response.text(), /Jangan aktifkan pembayaran/);
    }
  }
  assert.equal(claims, 0);
  assert.equal(calls, 0);
  for (const provider of [undefined, 'sandbase']) assert.equal((await post({...short, provider})).status, 200);
  assert.equal(claims, 2);
  assert.equal(calls, 3, 'SandBase memakai dua tahap');
});

test('Astra opsional: autentikasi sebelum kuota, row 2, model tetap, tanpa kebocoran atau fallback', async t => {
  const code = 'synthetic-Astra-code';
  const secret = 'synthetic-API-token';
  let claims = 0;
  let outbound = 0;
  let upstreamStatus = 200;
  let allowed = true;
  const spec = {title: 'Portal', summary: 'Kelola kelas', pages: ['Kelas', 'Jadwal'],
    features: ['Absensi', 'Jadwal', 'Tugas'].map(name => ({name, description: name})),
    flow: 'Pilih kelas.', technology: 'Web', data: 'Kelas', acceptance: 'Guru bisa mencatat.'};
  const env = {ASTRA_TEST_CODE: code, SANDBASE_API_KEY: secret, QUOTA: {prepare(sql) {
    claims++;
    assert.match(sql, /VALUES \(2, \?, 1, \?\)/);
    assert.doesNotMatch(sql, /used </);
    assert.match(sql, />= 8000/);
    return {bind: (day, now) => {
      assert.equal(day, new Date(now).toISOString().slice(0, 10));
      return {first: async () => allowed ? {used: claims} : null};
    }};
  }}};
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    outbound++;
    assert.equal(url, 'https://api.sandbase.ai/v1/chat/completions');
    assert.equal(options.redirect, 'manual');
    assert.deepEqual(options.headers, {'Content-Type': 'application/json', Authorization: 'Bearer ' + secret});
    assert.ok(!options.body.includes(code));
    const {messages, ...settings} = JSON.parse(options.body);
    assert.equal(JSON.parse(messages[1].content).ide, 'Portal sekolah');
    const content = JSON.stringify(schemaStage(options) ? schemaSpec() : spec);
    assert.deepEqual(settings, {model: 'openai/gpt-6.3-astra', reasoning_effort: 'low',
      max_completion_tokens: 8000, response_format: {type: 'json_object'}});
    return Response.json({choices: [{message: {content}}]}, {status: upstreamStatus});
  });
  for (const bad of ['', 'tujuh77', 'kode dengan spasi', secret]) {
    assert.deepEqual(await (await request('/api/providers', {}, {...env, ASTRA_TEST_CODE: bad})).json(), {sandbase: false});
  }
  assert.deepEqual(await (await request('/api/providers', {}, env)).json(), {sandbase: false, astra: true});
  const post = (credential, fields = {}) => request('/api/plan', {method: 'POST',
    headers: {Origin: site, 'Content-Type': 'application/json', ...(credential ? {'X-Astra-Code': credential} : {})},
    body: JSON.stringify({provider: 'astra', idea: 'Portal sekolah', answers: '', feedback: '', previous: null, ...fields})
  }, env);
  assert.equal((await post()).status, 403);
  assert.equal((await post('synthetic-wrong-code')).status, 403);
  assert.equal((await post(code, {feedback: code})).status, 400);
  assert.equal((await post(code, {previous: {summary: 'S', version: 1, document: '日'.repeat(40000)}})).status, 413);
  assert.equal(claims, 0);
  assert.equal(outbound, 0);
  const response = await post(code, {model: 'ignored'});
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.equal(JSON.parse(body).provider, 'astra');
  assert.ok(!body.includes(code) && !body.includes(secret));
  upstreamStatus = 502;
  assert.equal((await post(code)).status, 502);
  allowed = false;
  assert.equal((await post(code)).status, 429);
  assert.equal(claims, 3);
  assert.equal(outbound, 3, 'dua tahap yang berhasil dan satu yang ditolak');

  env.ASTRA_DISABLED = '1';
  assert.deepEqual(await (await request('/api/providers', {}, env)).json(), {sandbase: false});
  assert.equal((await post(code)).status, 503);
  assert.equal((await post('synthetic-wrong-code')).status, 503);
  assert.equal(claims, 3, 'kuota tidak disentuh saat dinonaktifkan');
  assert.equal(outbound, 3);
  env.ASTRA_DISABLED = '0';
  assert.deepEqual(await (await request('/api/providers', {}, env)).json(), {sandbase: false, astra: true});
});

// Jeda ulang langsung selesai dan dicatat; pengatur batas waktu 180 detik tidak pernah berbunyi.
function skipPauses(t, onPause = () => {}) {
  const waits = [];
  const timer = t.mock.method(globalThis, 'setTimeout', (done, ms) => {
    if (ms >= 180_000) return;
    waits.push(ms);
    onPause(ms);
    queueMicrotask(done);
  });
  return {waits, restore: () => timer.mock.restore()};
}

test('502 SandBase membedakan sebab dengan teks tetap, menolak 3xx, dan menunggu 180 detik', async t => {
  const secret = 'synthetic-API-token';
  const code = 'synthetic-Astra-code';
  const leak = 'rincian-internal ' + secret;
  const env = {SANDBASE_ENABLED: '1', SANDBASE_API_KEY: secret, ASTRA_TEST_CODE: code,
    QUOTA: {prepare: () => ({bind: () => ({first: async () => ({used: 1})})})}};
  let reply;
  const upstream = t.mock.method(globalThis, 'fetch', (_, options) => reply(options));
  const post = provider => request('/api/plan', {method: 'POST',
    headers: {Origin: site, 'Content-Type': 'application/json', 'X-Astra-Code': code},
    body: JSON.stringify({provider, idea: 'Portal sekolah', answers: '', feedback: '', previous: null})}, env);
  const unreachable = 'Layanan AI tidak bisa dihubungi atau menolak permintaan.';
  const format = 'Jawaban AI tidak sesuai format plan.';
  const cases = [
    [async () => { throw new TypeError(leak); }, unreachable],
    [async () => ({ok: true, status: 200, text: async () => { throw new Error(leak); }}), unreachable],
    ...[301, 302, 303, 307, 308].map(status => [async () => new Response(leak, {status, headers: {Location: 'https://evil.example/' + secret}}),
      'Layanan AI menolak permintaan (HTTP ' + status + ').']),
    [async () => new Response(leak, {status: 429}), 'Layanan AI menolak permintaan (HTTP 429).', 3],
    [async () => new Response(leak), format, 3],
    [async () => Response.json({choices: []}), format, 3],
    [async () => Response.json({choices: [{message: {content: leak}}]}), format],
    [async () => Response.json({choices: [{message: {content: '{"title":"Terpotong'}}]}), format, 3]
  ];
  const pauses = skipPauses(t);
  for (const provider of ['sandbase', 'astra']) {
    for (const [next, error, tries = 1] of cases) {
      reply = next;
      const before = upstream.mock.callCount();
      const response = await post(provider);
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), {error});
      assert.equal(upstream.mock.callCount(), before + (provider === 'astra' ? 1 : tries), 'hanya jawaban rusak dan layanan sibuk SandBase yang diulang, redirect tidak diikuti');
    }
  }
  pauses.restore();

  t.mock.timers.enable({apis: ['setTimeout']});
  let signal;
  let started;
  const sent = new Promise(resolve => { started = resolve; });
  reply = options => new Promise((_, reject) => {
    signal = options.signal;
    signal.addEventListener('abort', () => reject(new Error(leak)));
    started();
  });
  const slow = post('astra');
  await sent;
  t.mock.timers.tick(179_999);
  assert.equal(signal.aborted, false);
  t.mock.timers.tick(1);
  assert.deepEqual(await (await slow).json(), {error: 'Layanan AI terlalu lama merespons.'});
});

test('502 Cloudflare AI membedakan layanan gagal, format salah, dan galat kuota', async () => {
  const quota = {prepare: () => ({bind: () => ({first: async () => ({used: 1})})})};
  const cases = [
    [{QUOTA: quota, AI: {run: async () => { throw new Error('rincian-internal'); }}}, 'Layanan AI tidak bisa dihubungi atau menolak permintaan.'],
    [{QUOTA: quota, AI: {run: async () => ({response: 'bukan JSON'})}}, 'Jawaban AI tidak sesuai format plan.'],
    [{QUOTA: {prepare() { throw new Error('rincian-internal'); }}, AI: {run: () => assert.fail('AI tidak boleh dipanggil')}}, 'AI tidak dapat menyusun plan.']
  ];
  for (const [env, error] of cases) {
    const response = await request('/api/plan', {method: 'POST', headers: {Origin: site, 'Content-Type': 'application/json'},
      body: JSON.stringify({idea: 'Portal sekolah', answers: '', feedback: '', previous: null})}, env);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), {error});
  }
});

const feature = (name, subfeatures) => ({name, description: 'Kelola ' + name.toLowerCase() + ' daerah.',
  subfeatures: subfeatures.map(item => ({name: item, description: 'Petugas menjalankan ' + item.toLowerCase() + ' lalu sistem mencatat hasilnya.'}))});
const detailedSpec = () => ({title: 'Sistem Retribusi Daerah', summary: 'Petugas menagih retribusi pasar.\nBendahara mencocokkan setoran.',
  roles: [{name: 'Petugas', description: 'Mencatat pembayaran di lapangan', flow: ['Masuk', 'Pilih objek', 'Catat bayar']},
    {name: 'Bendahara', description: 'Memeriksa setoran harian', flow: ['Buka rekap', 'Cocokkan setoran']}],
  features: [feature('Wajib retribusi', ['Pendaftaran wajib', 'Pencarian wajib', 'Riwayat perubahan']),
    feature('Tarif', ['Daftar tarif', 'Masa berlaku tarif', 'Persetujuan tarif']),
    feature('Tagihan', ['Terbit tagihan', 'Denda terlambat', 'Pembatalan tagihan']),
    feature('Pembayaran', ['Catat pembayaran', 'Bukti bayar', 'Koreksi pembayaran']),
    feature('Laporan', ['Rekap harian', 'Tunggakan', 'Ekspor laporan'])],
  pages: ['Ringkasan', 'Wajib retribusi', 'Tagihan', 'Laporan'], flow: ['Daftarkan wajib', 'Terbitkan tagihan', 'Catat pembayaran'],
  acceptance: ['Tagihan ganda pada periode sama ditolak', 'Rekap harian sama dengan jumlah bukti bayar'],
  rules: ['Denda [ISI] persen per bulan'], failures: ['Koneksi putus: simpan draf lalu kirim ulang'], outOfScope: ['Pembayaran daring'],
  architecture: ['Web petugas: input dan bukti bayar', 'API penagihan: aturan tarif dan denda'],
  technology: ['PostgreSQL: transaksi konsisten'], security: ['Bendahara tidak dapat mengubah bukti bayar']});

const schemaStage = options => JSON.parse(options.body).messages[0].content.startsWith('Kamu arsitek data');
const id = {name: 'id', type: 'uuid', required: true, key: 'PK'};
const schemaSpec = () => ({tables: [
  {name: 'pengguna', description: 'Akun petugas dan bendahara', columns: [id, {name: 'nama', type: 'varchar(150)', required: true}, {name: 'pin_hash', type: 'text', required: true, note: 'Hanya hash'}], indexes: ['unique(nama)']},
  {name: 'tagihan', description: 'Tagihan per periode', columns: [id, {name: 'jumlah', type: 'decimal(15,2)', required: true},
    {name: 'status', type: 'enum(belum_bayar,diterima_petugas,lunas)', required: true}]},
  {name: 'pembayaran', description: 'Penerimaan uang', columns: [id, {name: 'tagihan_id', type: 'uuid', required: true, key: 'FK', ref: 'tagihan.id'},
    {name: 'pengguna_id', type: 'uuid', required: true, key: 'FK', ref: 'pengguna.id'}], indexes: ['index(tagihan_id)']}
], statuses: [{table: 'tagihan', column: 'status', transitions: [{from: '', to: 'belum_bayar', by: 'Sistem', condition: 'Tagihan terbit'},
  {from: 'belum_bayar', to: 'diterima_petugas', by: 'Petugas', condition: 'Uang diterima; tagihan terkunci'}]}]});

function detailedApi(t) {
  const secret = 'fake-sandbase-secret-for-test';
  // schemas berisi jawaban tahap 2 secara berurutan; jawaban terakhir dipakai ulang. Fungsi dijalankan apa adanya.
  const state = {spec: detailedSpec(), schemas: [schemaSpec()], sent: [], claims: 0, secret};
  const env = {SANDBASE_ENABLED: '1', SANDBASE_API_KEY: secret, ASTRA_TEST_CODE: 'synthetic-Astra-code',
    QUOTA: {prepare() { state.claims++; return {bind: () => ({first: async () => ({used: 1})})}; }},
    AI: {run: async () => state.spec}};
  state.env = env;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const second = schemaStage(options);
    state.sent.push({schema: second, messages: JSON.parse(options.body).messages});
    const reply = !second ? state.spec : state.schemas.length > 1 ? state.schemas.shift() : state.schemas[0];
    if (typeof reply === 'function') return reply();
    return Response.json({choices: [{finish_reason: state.finish ?? 'stop', message: {content: typeof reply === 'string' ? reply : JSON.stringify(reply)}}]});
  });
  state.post = (fields = {}) => request('/api/plan', {method: 'POST',
    headers: {Origin: site, 'Content-Type': 'application/json', 'X-Astra-Code': env.ASTRA_TEST_CODE},
    body: JSON.stringify({provider: 'sandbase', idea: 'Retribusi daerah', answers: '', feedback: '', previous: null, ...fields})}, env);
  state.plan = async fields => {
    const response = await state.post(fields);
    assert.equal(response.status, 200);
    return response.json();
  };
  return state;
}

test('tanpa batas harian: SQL asli hanya menahan jeda 8 detik, terpisah untuk Astra', async t => {
  const {DatabaseSync} = await import('node:sqlite');
  const {readFileSync} = await import('node:fs');
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../migrations/0000_awal.sql', import.meta.url), 'utf8'));
  const code = 'synthetic-Astra-code';
  const spec = {title: 'Portal', summary: 'Kelola kelas', pages: ['Kelas', 'Jadwal'],
    features: ['Absensi', 'Jadwal', 'Tugas'].map(name => ({name, description: name})),
    flow: 'Pilih kelas.', technology: 'Web', data: 'Kelas', acceptance: 'Guru bisa mencatat.'};
  const env = {SANDBASE_ENABLED: '1', SANDBASE_API_KEY: 'synthetic-API-token', ASTRA_TEST_CODE: code,
    QUOTA: {prepare: sql => ({bind: (...values) => ({first: async () => db.prepare(sql).get(...values) ?? null})})},
    AI: {run: async () => spec}};
  t.mock.method(globalThis, 'fetch', async () => Response.json({choices: [{message: {content: JSON.stringify(spec)}}]}));
  let now = Date.UTC(2026, 11, 24, 1);
  t.mock.method(Date, 'now', () => now);
  const post = provider => request('/api/plan', {method: 'POST',
    headers: {Origin: site, 'Content-Type': 'application/json', 'X-Astra-Code': code},
    body: JSON.stringify({provider, idea: 'Portal sekolah', answers: '', feedback: '', previous: null})}, env);
  const row = id => ({...db.prepare('SELECT day, used FROM ai_quota WHERE id = ?').get(id)});
  for (let i = 1; i <= 20; i++) {
    assert.equal((await post(i % 2 ? 'cloudflare' : 'sandbase')).status, 200, 'permintaan bersama ke-' + i);
    assert.equal((await post('astra')).status, 200, 'permintaan Astra ke-' + i);
    now += 7999;
    for (const provider of ['cloudflare', 'sandbase', 'astra']) {
      const early = await post(provider);
      assert.equal(early.status, 429);
      assert.deepEqual(await early.json(), {error: 'Tunggu 8 detik lalu coba lagi.'});
    }
    now += 1;
  }
  for (const id of [1, 2]) assert.deepEqual(row(id), {day: '2026-12-24', used: 20});
  now += 24 * 60 * 60 * 1000;
  assert.equal((await post('astra')).status, 200);
  assert.deepEqual(row(2), {day: '2026-12-25', used: 1});
});

test('kode uji pendek berupa kata umum tidak menolak masukan atau plan; kode panjang dan kunci tetap disaring', async t => {
  const key = 'synthetic-API-token';
  let spec;
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({choices: [{message: {content: JSON.stringify(spec)}}]}));
  const run = (code, provider, word, fields = {}) => {
    spec = {...detailedSpec(), summary: 'Ringkasan memuat ' + word + ' untuk petugas.'};
    return request('/api/plan', {method: 'POST',
      headers: {Origin: site, 'Content-Type': 'application/json', 'X-Astra-Code': code},
      body: JSON.stringify({provider, idea: 'Retribusi daerah', answers: '', feedback: '', previous: null, ...fields})
    }, {SANDBASE_ENABLED: '1', SANDBASE_API_KEY: key, ASTRA_TEST_CODE: code,
      QUOTA: {prepare: () => ({bind: () => ({first: async () => ({used: 99})})})}});
  };
  const inputs = word => [{idea: 'Buat ' + word}, {answers: word}, {feedback: word}, {previous: {summary: word, version: 1}}];
  for (const provider of ['sandbase', 'astra']) {
    // 8 dan 15 karakter tidak disaring.
    for (const code of ['aplikasi', 'pengelolaankota']) {
      const response = await run(code, provider, code);
      assert.equal(response.status, 200);
      assert.ok((await response.json()).summary.includes(code));
      for (const fields of inputs(code)) assert.equal((await run(code, provider, code, fields)).status, 200);
    }
    // 16 karakter dan kunci SandBase tetap disaring, juga saat kode ujinya pendek.
    for (const [code, secret] of [['pengelolaankota1', 'pengelolaankota1'], ['aplikasi', key]]) {
      assert.equal((await run(code, provider, secret)).status, 502);
      const before = upstream.mock.callCount();
      for (const fields of inputs(secret)) assert.equal((await run(code, provider, 'biasa', fields)).status, 400);
      assert.equal(upstream.mock.callCount(), before);
    }
  }
  assert.equal((await run('tujuh77', 'astra', 'biasa')).status, 503, 'kode di bawah 8 karakter tidak mengaktifkan Astra');
});

test('hasil rinci mengisi tujuh bagian PRD, subfitur, dan task yang terhubung', async t => {
  const {default: Model} = await import('../src/shared/model.ts');
  const api = detailedApi(t);
  for (const provider of ['sandbase', 'astra']) {
    const plan = await api.plan({provider});
    assert.ok(Model.validPlan(plan));
    assert.deepEqual(Model.cleanPlan(plan), plan, 'tidak ada subfitur atau tautan task yang dibuang');
    assert.equal(plan.provider, provider);
    assert.equal(plan.features.length, 5);
    assert.equal(plan.tasks.length, 15 * 4);
    for (const f of plan.features) for (const item of f.subfeatures) {
      const tasks = plan.tasks.filter(task => task.subfeature === item.id);
      assert.deepEqual(tasks.map(task => task.phase), [0, 1, 2, 2]);
      assert.ok(tasks.every(task => task.feature === f.id && task.title.includes(item.name)));
    }
    const [overview, needs, features, flow, architecture, data, technology] = plan.prd;
    assert.match(overview, /Pengguna utama: Petugas, Bendahara\.[\s\S]*• Bendahara: Memeriksa setoran/);
    assert.match(needs, /Kriteria penerimaan:\n• Tagihan ganda[\s\S]*Aturan bisnis: Denda \[ISI\][\s\S]*Kasus gagal: Koneksi[\s\S]*Di luar versi pertama: Pembayaran daring/);
    assert.match(features, /• Denda terlambat: /);
    assert.match(flow, /^Daftarkan wajib → Terbitkan tagihan → Catat pembayaran\n\nAlur per peran:\n• Petugas: Masuk → Pilih objek/);
    assert.match(architecture, /API penagihan[\s\S]*Keamanan: Bendahara/);
    assert.doesNotMatch(architecture, /Pisahkan antarmuka/);
    assert.match(data, /^pengguna — Akun petugas dan bendahara\n• pengguna\.id — uuid; wajib; PK\n/);
    assert.match(data, /• pembayaran\.tagihan_id — uuid; wajib; FK; → tagihan\.id\n/);
    assert.match(data, /Perubahan status tagihan\.status:\n• \(awal\) → belum_bayar; oleh Sistem; syarat: Tagihan terbit\n• belum_bayar → diterima_petugas/);
    assert.equal(plan.schema.tables.length, 3);
    assert.equal(technology, 'PostgreSQL: transaksi konsisten');
    assert.deepEqual(Model.diagrams(plan)[0].nodes.slice(1, -1).map(node => node.label), detailedSpec().flow);
  }
});

test('PRD panjang tidak dipotong dan tetap bisa dipakai di semua ekspor', async t => {
  const {default: Model} = await import('../src/shared/model.ts');
  const {default: makeZip} = await import('../src/shared/zip.ts');
  const api = detailedApi(t);
  const long = (label, size = 900) => (label + ' ' + 'rincian aturan '.repeat(100)).slice(0, size - 1) + '.';
  const many = label => Array.from({length: 9}, (_, i) => long(label + i));
  api.spec = {title: 'Retribusi', summary: long('ringkasan', 1500), roles: [{name: 'Petugas', description: long('peran'), flow: ['Buka', 'Simpan']}],
    features: Array.from({length: 10}, () => ({name: 'Tagihan 🌱 ' + 'n'.repeat(120), description: long('fitur', 300),
      subfeatures: Array.from({length: 4}, (_, i) => ({name: 'Denda ' + i, description: long('subfitur' + i, 500)}))})),
    pages: ['Ringkasan', 'Tagihan'], flow: ['Buka', 'Simpan'], acceptance: many('kriteria'), rules: many('aturan'), failures: many('gagal'),
    outOfScope: ['Chat'], architecture: ['API'], technology: ['PostgreSQL'], security: ['TLS']};
  assert.ok(Buffer.byteLength(JSON.stringify(api.spec)) < 65536);
  const plan = await api.plan();
  assert.ok(Model.validPlan(plan));
  for (const key of ['acceptance', 'rules', 'failures']) for (const item of api.spec[key]) assert.ok(plan.prd[1].includes('• ' + item), item.slice(0, 20));
  assert.ok(plan.prd[0].startsWith(api.spec.summary));
  assert.ok(plan.prd[0].includes(api.spec.roles[0].description));
  assert.equal(plan.prd[2].split(api.spec.features[0].subfeatures[3].description).length - 1, 10);
  assert.ok(plan.prd[1].length > 24000);
  assert.doesNotMatch(plan.prd[1] + plan.prd[0], /…/);
  assert.equal(plan.features.length, 10);
  assert.equal(new Set(plan.features.map(f => f.name.toLowerCase())).size, 10);
  assert.equal(plan.tasks.length, 160);

  const project = {...Model.fresh(), title: plan.title, plan};
  const raw = Model.exchange(project);
  assert.ok(encodeURIComponent(raw).length < 3900000);
  assert.deepEqual(Model.fromExchange(raw).plan, plan);
  assert.ok(Model.validProject(JSON.parse(JSON.stringify(project))));
  assert.ok(JSON.stringify(project).length < 250000, 'jauh di bawah ruang penyimpanan browser');
  const files = Model.bundleFiles(plan);
  assert.equal(JSON.parse(files['tasks.json']).tasks.length, plan.tasks.length);
  assert.ok(makeZip(files) instanceof Uint8Array);
  assert.match(files['PRD.md'], /\| Kolom \| Tipe \|/);
  assert.equal(Model.roadmapLayout(plan).nodes.length, 1 + 10 + 40);
  assert.ok(Model.agentPrompt(plan, {phase: 2}).length <= Model.promptLimit);

  const revised = Model.offline('Retribusi', '', 'Tambah fitur Notifikasi', plan);
  assert.ok(Model.validPlan(revised));
  assert.ok(revised.prd[1].startsWith(plan.prd[1]) && revised.prd[2].startsWith(plan.prd[2]), 'revisi offline tidak memotong isi');
  assert.deepEqual(revised.schema, plan.schema);
});

test('ref yang salah memicu satu perbaikan dengan daftar masalah, lalu skema yang benar dipakai', async t => {
  const api = detailedApi(t);
  const broken = schemaSpec();
  broken.tables[2].columns[1].ref = 'setoran.id';
  api.schemas = [broken, schemaSpec()];
  const plan = await api.plan();
  assert.equal(api.claims, 1);
  assert.deepEqual(api.sent.map(item => item.schema), [false, true, true]);
  const {messages} = api.sent[2];
  assert.deepEqual(messages.map(message => message.role), ['system', 'user', 'assistant', 'user']);
  assert.equal(messages[2].content, JSON.stringify(broken));
  assert.match(messages[3].content, /Kolom pembayaran\.tagihan_id merujuk setoran\.id yang tidak ada di tables/);
  assert.equal(plan.schema.tables[2].columns[1].ref, 'tagihan.id');
  assert.doesNotMatch(plan.prd[5], /belum ada/);
  const context = JSON.parse(api.sent[1].messages[1].content);
  assert.equal(context.ide, 'Retribusi daerah');
  assert.deepEqual(Object.keys(context.spesifikasi).filter(key => ['roles', 'features', 'rules', 'flow'].includes(key)), ['roles', 'features', 'flow', 'rules']);
});

test('perbaikan skema yang membuang tabel atau menambah masalah tidak menggantikan skema lengkap', async t => {
  const api = detailedApi(t);
  const table = name => ({name, description: '', columns: [id]});
  const full = () => ({tables: Array.from({length: 17}, (_, i) => table('tabel_' + i)), statuses: []});
  const broken = full();
  broken.tables[3].columns = [id, {name: 'setoran_id', type: 'uuid', required: true, key: 'FK', ref: 'setoran.id'}];
  const worse = structuredClone(broken);
  worse.tables[4].columns = [id, {name: 'jumlah'}];
  const fixed = full();
  fixed.tables.push(table('setoran'));
  fixed.tables[3].columns = broken.tables[3].columns;
  for (const [name, provider, repair, count, ref] of [
    ['satu tabel', 'sandbase', {tables: [table('tabel_3')], statuses: []}, 17, ''],
    ['satu tabel', 'astra', {tables: [table('tabel_3')], statuses: []}, 17, ''],
    ['kurang satu', 'sandbase', {tables: full().tables.slice(1), statuses: []}, 17, ''],
    ['masalah bertambah', 'sandbase', worse, 17, ''],
    ['lengkap', 'sandbase', fixed, 18, 'setoran.id']
  ]) {
    api.schemas = [broken, repair];
    api.sent.length = 0;
    const {schema} = await api.plan({provider});
    assert.equal(api.sent.length, 3, name);
    assert.equal(schema.tables.length, count, name);
    assert.equal(schema.tables[3].columns[1].ref, ref, name);
    if (!ref) assert.equal(schema.tables[4].columns.length, 1, name);
  }
  // Menghapus tabel kembar bukan kehilangan tabel.
  const twice = full();
  twice.tables.push(table('tabel_0'));
  api.schemas = [twice, full()];
  assert.equal((await api.plan()).schema.tables.length, 17);
});

test('perbaikan skema yang membuang kolom atau statuses tidak menggantikan skema pertama, yang lengkap tetap menang', async t => {
  const api = detailedApi(t);
  const broken = schemaSpec();
  broken.tables[2].columns[1].ref = 'setoran.id';
  const withoutColumn = schemaSpec();
  withoutColumn.tables[1].columns = withoutColumn.tables[1].columns.filter(column => column.name !== 'jumlah');
  for (const [name, repair, ref] of [
    ['kolom hilang', withoutColumn, ''],
    ['statuses hilang', {...schemaSpec(), statuses: []}, ''],
    ['lengkap', schemaSpec(), 'tagihan.id']
  ]) {
    api.schemas = [broken, repair];
    api.sent.length = 0;
    const {schema} = await api.plan();
    assert.equal(api.sent.length, 3, name);
    assert.deepEqual(schema.tables[1].columns.map(column => column.name), ['id', 'jumlah', 'status'], name);
    assert.equal(schema.statuses.length, 1, name);
    assert.equal(schema.statuses[0].transitions.length, 2, name);
    assert.equal(schema.tables[2].columns[1].ref, ref, name);
  }
});

test('aliran: status 200 dan byte pertama segera, baris baru tiap 10 detik, lalu plan atau {error}', async t => {
  t.mock.timers.enable({apis: ['setInterval']});
  const api = detailedApi(t);
  const decoder = new TextDecoder();
  const start = provider => {
    let finish;
    const reply = new Promise(resolve => { finish = resolve; });
    api.spec = () => reply;
    return raw('/api/plan', {method: 'POST',
      headers: {Origin: site, 'Content-Type': 'application/json', 'X-Astra-Code': 'synthetic-Astra-code'},
      body: JSON.stringify({provider, idea: 'Retribusi daerah', answers: '', feedback: '', previous: null})}, api.env)
      .then(response => ({response, finish}));
  };
  const answer = Response.json({choices: [{message: {content: JSON.stringify(detailedSpec())}}]});
  for (const [provider, upstream, check] of [
    ['sandbase', answer, body => assert.equal(body.features.length, 5)],
    ['astra', new Response('rincian-internal', {status: 500}), body => assert.deepEqual(body, {error: 'Layanan AI menolak permintaan (HTTP 500).'})]
  ]) {
    const {response, finish} = await start(provider);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'application/json; charset=utf-8');
    assert.equal(response.headers.get('Cache-Control'), 'no-store, no-transform');
    const reader = response.body.getReader();
    assert.equal(decoder.decode((await reader.read()).value), '\n');
    let text = '';
    for (let beat = 0; beat < 3; beat++) {
      t.mock.timers.tick(10_000);
      text += decoder.decode((await reader.read()).value);
    }
    assert.equal(text, '\n\n\n');
    finish(upstream);
    for (let part = await reader.read(); !part.done; part = await reader.read()) text += decoder.decode(part.value);
    check(JSON.parse(text));
    t.mock.timers.tick(60_000);
  }

  // Halaman ditutup: penulisan berhenti dan hasil yang datang kemudian tidak menimbulkan galat.
  const {response, finish} = await start('sandbase');
  await response.body.cancel();
  t.mock.timers.tick(60_000);
  finish(new Response('x', {status: 500}));
  await new Promise(resolve => setImmediate(resolve));

  // Pemeriksaan murah tetap memakai status HTTP biasa dan tidak dialirkan.
  const refused = await raw('/api/plan', {method: 'POST', headers: {Origin: site, 'Content-Type': 'application/json', 'X-Astra-Code': 'kode-yang-salah'},
    body: JSON.stringify({provider: 'astra', idea: 'Retribusi', answers: '', feedback: '', previous: null})}, api.env);
  assert.equal(refused.status, 403);
  assert.equal(refused.headers.get('Cache-Control'), 'no-store');
  const waiting = await raw('/api/plan', {method: 'POST', headers: {Origin: site, 'Content-Type': 'application/json'},
    body: JSON.stringify({provider: 'sandbase', idea: 'Retribusi', answers: '', feedback: '', previous: null})},
  {...api.env, QUOTA: {prepare: () => ({bind: () => ({first: async () => null})})}});
  assert.equal(waiting.status, 429);
});

test('pembatalan dari browser memutus panggilan AI yang berjalan dan mencegah panggilan berikutnya', async t => {
  const api = detailedApi(t);
  const signals = [];
  const respond = globalThis.fetch;
  // Meniru fetch asli: permintaan yang dibatalkan ditolak dengan alasan sinyalnya.
  t.mock.method(globalThis, 'fetch', (url, options) => {
    signals.push(options.signal);
    return new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(options.signal.reason));
      respond(url, options).then(resolve, reject);
    });
  });
  for (const provider of ['sandbase', 'astra']) {
    for (const stage of [1, 2]) {
      signals.length = 0;
      const never = () => new Promise(() => {});
      api.spec = stage === 1 ? never : detailedSpec();
      api.schemas = [never];
      const response = await raw('/api/plan', {method: 'POST',
        headers: {Origin: site, 'Content-Type': 'application/json', 'X-Astra-Code': 'synthetic-Astra-code'},
        body: JSON.stringify({provider, idea: 'Retribusi daerah', answers: '', feedback: '', previous: null})}, api.env);
      while (signals.length < stage) await new Promise(resolve => setImmediate(resolve));
      assert.equal(signals.at(-1).aborted, false);
      await response.body.cancel();
      for (let turn = 0; turn < 5; turn++) await new Promise(resolve => setImmediate(resolve));
      assert.equal(signals.at(-1).aborted, true, provider + ' tahap ' + stage);
      assert.equal(signals.length, stage, provider + ' tidak mengulang setelah dibatalkan');
    }
  }
});

test('pembatalan mengakhiri jeda coba ulang SandBase tanpa panggilan baru', async t => {
  const api = detailedApi(t);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return new Response('', {status: 503});
  });
  const pauses = [];
  const [start, stop] = [globalThis.setTimeout, globalThis.clearTimeout];
  t.mock.method(globalThis, 'setTimeout', (done, ms) => {
    const timer = start(done, ms);
    if (ms === 5000) pauses.push(timer);
    return timer;
  });
  const cleared = [];
  t.mock.method(globalThis, 'clearTimeout', timer => {
    cleared.push(timer);
    stop(timer);
  });
  const response = await raw('/api/plan', {method: 'POST', headers: {Origin: site, 'Content-Type': 'application/json'},
    body: JSON.stringify({provider: 'sandbase', idea: 'Retribusi daerah', answers: '', feedback: '', previous: null})}, api.env);
  while (!pauses.length) await new Promise(resolve => setImmediate(resolve));
  await response.body.cancel();
  for (let turn = 0; turn < 5; turn++) await new Promise(resolve => setImmediate(resolve));
  assert.ok(cleared.includes(pauses[0]), 'jeda dihentikan');
  assert.equal(calls, 1);
});

test('Cloudflare AI menerima sinyal pembatalan dari permintaan', async () => {
  const leaving = new AbortController();
  let signal;
  const reply = raw('/api/plan', {method: 'POST', signal: leaving.signal, headers: {Origin: site, 'Content-Type': 'application/json'},
    body: JSON.stringify({provider: 'cloudflare', idea: 'Portal sekolah', answers: '', feedback: '', previous: null})},
  {QUOTA: {prepare: () => ({bind: () => ({first: async () => ({used: 1})})})}, AI: {run: (_, __, options) => {
    signal = options.signal;
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  }}});
  while (!signal) await new Promise(resolve => setImmediate(resolve));
  assert.equal(signal.aborted, false);
  leaving.abort();
  assert.equal((await reply).status, 502);
  assert.equal(signal.aborted, true);
});

test('ref yang tetap salah ditandai di catatan tanpa menebak, dan tahap skema berhenti setelah dua kali', async t => {
  const {default: Model} = await import('../src/shared/model.ts');
  const api = detailedApi(t);
  const broken = schemaSpec();
  broken.tables[2].columns[1].ref = 'setoran.id';
  broken.tables[2].columns[2].ref = '';
  api.schemas = [broken];
  const plan = await api.plan();
  assert.equal(api.sent.length, 3);
  const [, first, second] = plan.schema.tables[2].columns;
  assert.deepEqual([first.ref, first.key, first.note], ['', 'FK', 'Tujuan relasi belum ada di skema: setoran.id.']);
  assert.deepEqual([second.ref, second.note], ['', 'Tujuan relasi belum disebutkan.']);
  assert.match(plan.prd[5], /tagihan_id — uuid; wajib; FK; Tujuan relasi belum ada di skema: setoran\.id\./);
  assert.ok(Model.validPlan(plan));
  assert.equal(Model.diagrams(plan)[2].edges.length, 0);
});

test('pemeriksaan skema menemukan tabel kembar, PK hilang, tipe kosong, dan status di luar enum', async t => {
  const {default: Model} = await import('../src/shared/model.ts');
  const cases = [
    [spec => spec.tables.push(structuredClone(spec.tables[0])), /Nama tabel pengguna dipakai lebih dari sekali/, plan => assert.equal(plan.schema.tables[3].name, 'pengguna_2')],
    [spec => { delete spec.tables[1].columns[0]; spec.tables[1].columns = spec.tables[1].columns.filter(Boolean); }, /Tabel tagihan belum punya PK/, plan => assert.match(plan.schema.tables[1].description, /^Kunci utama belum ditentukan\./)],
    [spec => { delete spec.tables[1].columns[1].type; }, /tagihan\.jumlah belum punya tipe/, plan => assert.equal(plan.schema.tables[1].columns[1].type, '[ISI]')],
    [spec => { spec.statuses[0].transitions[1].to = 'disetor'; }, /Nilai disetor tidak ada di enum tagihan\.status/, plan => assert.match(plan.schema.statuses[0].transitions[1].condition, /^Belum ada di enum kolom: disetor\. Uang diterima/)],
    [spec => { spec.statuses[0].column = 'keadaan'; }, /kolom tagihan\.keadaan yang tidak ada/, plan => assert.match(plan.schema.statuses[0].transitions[0].condition, /^Kolom status ini belum ada/)],
    [spec => { spec.tables[1].columns[2].type = 'text'; }, /tagihan\.status harus bertipe enum/, plan => assert.match(plan.prd[5], /Nilai status belum tercantum/)]
  ];
  const api = detailedApi(t);
  for (const [change, problem, check] of cases) {
    const spec = schemaSpec();
    change(spec);
    api.schemas = [spec];
    api.sent.length = 0;
    const plan = await api.plan();
    assert.equal(api.sent.length, 3, String(problem));
    assert.match(api.sent[2].messages.at(-1).content, problem);
    assert.ok(Model.validPlan(plan), String(problem));
    check(plan);
  }
  // Penulisan yang berbeda gaya disamakan tanpa panggilan tambahan.
  const styled = schemaSpec();
  styled.tables[1].name = 'Tagihan';
  styled.tables[2].columns[1] = {name: 'tagihanId', type: 'uuid', required: true, key: 'fk', ref: 'Tagihan(id)'};
  api.schemas = [styled];
  api.sent.length = 0;
  const plan = await api.plan();
  assert.equal(api.sent.length, 2);
  assert.deepEqual(plan.schema.tables[2].columns[1], {name: 'tagihan_id', type: 'uuid', required: true, key: 'FK', ref: 'tagihan.id', note: ''});
});

test('kegagalan tahap skema tidak membuang spesifikasi yang sudah ditagih', async t => {
  const {default: Model} = await import('../src/shared/model.ts');
  const api = detailedApi(t);
  const down = () => new Response('rincian-internal', {status: 500});
  const leak = JSON.stringify({...schemaSpec(), abaikan: 'RAHASIA'}).replace('RAHASIA', '\\u0066' + api.secret.slice(1));
  for (const [schemas, calls, reason] of [
    [[down], 2, 'Layanan AI menolak permintaan (HTTP 500).'],
    [['bukan JSON'], 3, 'Jawaban AI tidak sesuai format plan.'],
    [[{tables: []}], 3, 'Jawaban AI tidak sesuai format plan.'],
    [[leak], 2, 'Jawaban AI tidak sesuai format plan.']
  ]) {
    api.schemas = schemas;
    api.sent.length = 0;
    const plan = await api.plan({provider: 'astra'});
    assert.equal(api.sent.length, calls, reason);
    assert.equal(plan.schema, undefined);
    assert.ok(plan.prd[5].startsWith('Skema data belum tersusun. ' + reason), plan.prd[5]);
    assert.ok(Model.validPlan(plan));
    assert.equal(plan.features.length, 5);
    assert.ok(!JSON.stringify([plan, api.sent]).includes(api.secret));
  }
  const broken = schemaSpec();
  broken.tables[2].columns[1].ref = 'setoran.id';
  api.schemas = [broken, down];
  assert.equal((await api.plan()).schema.tables.length, 3, 'skema pertama dipakai bila perbaikannya gagal');
});

test('spesifikasi SandBase yang rusak atau tidak lengkap diulang sampai dua kali dalam satu slot, Astra tidak', async t => {
  const api = detailedApi(t);
  const good = detailedSpec();
  const partial = JSON.stringify({title: good.title, summary: good.summary});
  const envelope = content => () => Response.json({choices: [{finish_reason: 'stop', message: {content}}]});
  const run = async (replies, provider) => {
    api.sent.length = api.claims = 0;
    api.spec = () => replies.shift()();
    const response = await api.post({provider});
    assert.equal(api.claims, 1);
    return {status: response.status, stages: api.sent.map(item => item.schema), body: await response.json()};
  };
  const ok = envelope(JSON.stringify(good));
  let result = await run([envelope(partial), envelope('{"title":"Terpotong'), ok], 'sandbase');
  assert.equal(result.status, 200);
  assert.deepEqual(result.stages, [false, false, false, true]);
  assert.equal(result.body.features.length, 5);
  assert.deepEqual(api.sent.slice(0, 3).map(item => item.messages.length), [2, 3, 3]);
  assert.match(api.sent[1].messages[2].content, /semua kunci dari title sampai summary terisi; summary ditulis paling akhir/);

  result = await run([envelope(partial), envelope(partial), envelope(partial), ok], 'sandbase');
  assert.deepEqual([result.status, result.stages.length, result.body.error], [502, 3, 'Jawaban AI tidak sesuai format plan.']);
  result = await run([envelope(partial), ok], 'astra');
  assert.deepEqual([result.status, result.stages.length], [502, 1]);

  // Rahasia, termasuk yang ditulis dengan escape JSON, dan galat HTTP menghentikan percobaan.
  const escaped = JSON.stringify({title: 'RAHASIA'}).replace('RAHASIA', '\\u0066' + api.secret.slice(1));
  for (const stop of [envelope('{"title":"' + api.secret), envelope(escaped), () => new Response('x', {status: 500})]) {
    result = await run([stop, ok], 'sandbase');
    assert.deepEqual([result.status, result.stages.length], [502, 1]);
    result = await run([envelope(partial), stop, ok], 'sandbase');
    assert.deepEqual([result.status, result.stages.length], [502, 2]);
  }
});

test('tahap skema SandBase tanpa tabel diulang sampai dua kali, tetapi rahasia tidak', async t => {
  const api = detailedApi(t);
  const broken = schemaSpec();
  broken.tables[2].columns[1].ref = 'setoran.id';
  const leak = JSON.stringify({...schemaSpec(), abaikan: api.secret});
  for (const [schemas, calls, tables] of [
    [[{tables: []}, 'bukan JSON', schemaSpec()], 4, 3],
    [[{tables: []}], 4, undefined],
    [[{tables: []}, broken, schemaSpec()], 4, 3],
    [[broken, {tables: []}, schemaSpec()], 3, 3],
    [[leak, schemaSpec()], 2, undefined]
  ]) {
    api.schemas = schemas;
    api.sent.length = api.claims = 0;
    const plan = await api.plan();
    assert.equal(api.sent.length, calls);
    assert.equal(api.claims, 1);
    assert.equal(plan.schema?.tables.length, tables);
  }
});

test('panggilan ulang tidak dimulai bila bisa melewati waktu tunggu layar', async t => {
  const api = detailedApi(t);
  let now = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => now);
  const slow = (reply, seconds) => () => {
    now += seconds * 1000;
    return Response.json({choices: [{message: {content: JSON.stringify(reply)}}]});
  };
  for (const [seconds, calls] of [[180, 2], [181, 1]]) {
    api.sent.length = 0;
    const replies = [slow({title: 'x', summary: 'y'}, seconds), slow({title: 'x', summary: 'y'}, 1)];
    api.spec = () => replies.shift()();
    assert.equal((await api.post()).status, 502);
    assert.equal(api.sent.length, calls, seconds + ' detik');
  }
  // Tahap 1 selesai pada detik 180. Ulangan skema hanya dimulai sampai detik 360.
  for (const [seconds, calls] of [[180, 3], [181, 2]]) {
    api.sent.length = 0;
    api.spec = slow(detailedSpec(), 180);
    api.schemas = [slow({tables: []}, seconds), slow(schemaSpec(), 1)];
    await api.plan();
    assert.equal(api.sent.length, calls, seconds + ' detik');
  }
});

test('SandBase yang sibuk dicoba lagi dengan jeda di tiap tahap dalam satu slot, Astra tidak', async t => {
  const api = detailedApi(t);
  const {waits} = skipPauses(t);
  const http = status => () => new Response('rincian-internal', {status});
  const send = value => () => Response.json({choices: [{message: {content: JSON.stringify(value)}}]});
  const spec = send(detailedSpec());
  const partial = send({title: 'x', summary: 'y'});
  const schema = send(schemaSpec());
  const broken = schemaSpec();
  broken.tables[2].columns[1].ref = 'setoran.id';
  const run = async (specs, schemas, provider = 'sandbase') => {
    api.sent.length = waits.length = api.claims = 0;
    api.spec = () => specs.shift()();
    api.schemas = schemas;
    const response = await api.post({provider});
    assert.equal(api.claims, 1);
    const body = await response.json();
    assert.doesNotMatch(JSON.stringify(body), /rincian-internal/);
    return {status: response.status, calls: api.sent.length, waits: [...waits], tables: body.schema?.tables.length, body};
  };
  for (const [name, specs, schemas, status, calls, expected, tables] of [
    ['kedua tahap pulih', [http(503), http(429), spec], [http(502), http(503), schema], 200, 6, [5000, 15000, 5000, 15000], 3],
    ['tahap 1 tetap sibuk', [http(503), http(503), http(503), spec], [schema], 502, 3, [5000, 15000], undefined],
    ['tahap 2 tetap sibuk', [spec], [http(503), http(503), http(503), schema], 200, 4, [5000, 15000], undefined],
    ['jatah jeda dihitung per tahap', [http(503), partial, http(503), partial, http(503), spec], [schema], 502, 5, [5000, 15000], undefined],
    ['sibuk saat perbaikan skema', [spec], [send(broken), http(503), schema], 200, 4, [5000], 3],
    ['galat lain tidak diulang', [http(500), spec], [schema], 502, 1, [], undefined]
  ]) {
    const result = await run(specs, schemas);
    assert.deepEqual([result.status, result.calls, result.waits, result.tables], [status, calls, expected, tables], name);
    if (name === 'tahap 1 tetap sibuk') assert.equal(result.body.error, 'Layanan AI menolak permintaan (HTTP 503).');
    if (name === 'tahap 2 tetap sibuk') assert.match(result.body.prd[5], /^Skema data belum tersusun\. Layanan AI menolak permintaan \(HTTP 503\)\./);
  }
  for (const status of [429, 502, 503]) {
    let result = await run([http(status), spec], [schema], 'astra');
    assert.deepEqual([result.status, result.calls, result.waits], [502, 1, []]);
    result = await run([spec], [http(status), schema], 'astra');
    assert.deepEqual([result.status, result.calls, result.waits, result.tables], [200, 2, [], undefined]);
  }
});

test('jeda saat SandBase sibuk ikut dihitung dalam batas 540 detik', async t => {
  const api = detailedApi(t);
  let now = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => now);
  skipPauses(t, ms => { now += ms; });
  const after = (seconds, reply) => () => {
    now += seconds * 1000;
    return reply ? Response.json({choices: [{message: {content: JSON.stringify(reply)}}]}) : new Response('x', {status: 503});
  };
  // Tahap 1 harus menyisakan dua panggilan: ulangan dimulai paling lambat detik 180, termasuk jeda 5 detik.
  for (const [seconds, status, calls] of [[175, 200, 3], [176, 502, 1]]) {
    api.sent.length = 0;
    const replies = [after(seconds), after(1, detailedSpec())];
    api.spec = () => replies.shift()();
    api.schemas = [schemaSpec()];
    assert.equal((await api.post()).status, status);
    assert.equal(api.sent.length, calls, seconds + ' detik');
  }
  // Tahap 2 cukup menyisakan satu panggilan: ulangan dimulai paling lambat detik 360.
  for (const [seconds, calls] of [[175, 3], [176, 2]]) {
    api.sent.length = 0;
    api.spec = after(180, detailedSpec());
    api.schemas = [after(seconds), after(1, schemaSpec())];
    const plan = await api.plan();
    assert.equal(api.sent.length, calls, seconds + ' detik');
    assert.equal(Boolean(plan.schema), calls === 3);
  }
});

test('nama halaman yang kepanjangan diringkas tanpa elipsis dan rinciannya tetap ada di PRD', async t => {
  const {default: Model} = await import('../src/shared/model.ts');
  const api = detailedApi(t);
  const contents = 'daftar tagihan hari ini, status setoran, pencarian pedagang, dan ringkasan penerimaan setiap pasar';
  const pages = ['Beranda petugas: ' + contents, 'Rekap setoran (' + contents + ')', 'Tagihan: daftar', 'x'.repeat(120)];
  api.spec = {...detailedSpec(), pages};
  const plan = await api.plan();
  assert.deepEqual(plan.pages.slice(0, 3), ['Beranda petugas', 'Rekap setoran', 'Tagihan: daftar']);
  assert.ok(plan.pages[3].length <= 100);
  for (const page of [pages[0], pages[1], pages[3]]) assert.ok(plan.prd[3].includes('• ' + page));
  assert.ok(Model.validPlan(plan));
  assert.deepEqual(Model.diagrams(plan)[0].nodes.slice(1, -1).map(node => node.label), detailedSpec().flow);
});

test('tabel tiruan bernama statuses dibuang kecuali ada ref yang menunjuknya', async t => {
  const api = detailedApi(t);
  const copy = {name: 'statuses', description: 'Status', columns: [{name: 'table', type: 'text'}]};
  const spec = schemaSpec();
  spec.tables.push(copy);
  api.schemas = [spec];
  let plan = await api.plan();
  assert.equal(api.sent.length, 2, 'tidak memicu perbaikan');
  assert.deepEqual(plan.schema.tables.map(table => table.name), ['pengguna', 'tagihan', 'pembayaran']);
  assert.equal(plan.schema.statuses.length, 1);

  const used = schemaSpec();
  used.tables.push({...copy, columns: [id]});
  used.tables[1].columns.push({name: 'statuses_id', type: 'uuid', required: true, key: 'FK', ref: 'statuses.id'});
  api.schemas = [used];
  plan = await api.plan();
  assert.equal(plan.schema.tables.length, 4);
  assert.equal(plan.schema.tables[1].columns.at(-1).ref, 'statuses.id');
});

test('revisi mengirim isi plan lama ke kedua tahap dan menyaring rahasia di dalamnya', async t => {
  const api = detailedApi(t);
  const document = 'Aturan bisnis:\nTunggakan ditagih sekali per periode.';
  const plan = await api.plan({feedback: 'Tambah QRIS', previous: {summary: 'Retribusi', version: 4, document}});
  assert.equal(plan.version, 5);
  assert.equal(api.sent.length, 2);
  for (const {messages} of api.sent) {
    assert.match(messages[0].content, /pertahankan semua yang tidak diminta berubah/);
    const context = JSON.parse(messages[1].content);
    assert.equal(context.planLama, document);
    assert.equal(context.revisi, 'Tambah QRIS');
  }
  const before = api.claims;
  const rejected = await api.post({feedback: 'x', previous: {summary: 'Retribusi', version: 4, document: 'kunci ' + api.secret}});
  assert.equal(rejected.status, 400);
  assert.equal((await api.post({previous: {summary: 'Retribusi', version: 4, document: 'x'.repeat(40001)}})).status, 400);
  assert.equal((await api.post({previous: {summary: 'Retribusi', version: 4, document: ['x']}})).status, 400);
  assert.equal(api.claims, before);
});

test('format pendek lama menghasilkan plan yang sama dengan jalur Cloudflare, dan bidang rinci boleh kosong', async t => {
  const api = detailedApi(t);
  api.spec = {title: 'Portal sekolah', summary: 'Kelola kelas.', pages: ['Kelas', 'Jadwal'],
    features: ['Absensi', 'Jadwal', 'Tugas'].map(name => ({name, description: 'Kelola ' + name})),
    flow: 'Pilih kelas. Lalu catat.', technology: 'Web', data: 'Kelas dan siswa', acceptance: 'Guru bisa mencatat.'};
  const {provider, schema, ...plan} = await api.plan();
  assert.equal(provider, 'sandbase');
  assert.ok(schema);
  const cloudflare = await api.plan({provider: 'cloudflare'});
  assert.equal(cloudflare.schema, undefined);
  plan.prd[5] = cloudflare.prd[5];
  assert.deepEqual(plan, cloudflare, 'selain skema, hasilnya sama');

  const {roles, rules, failures, outOfScope, architecture, security, ...core} = detailedSpec();
  api.spec = core;
  const partial = await api.plan();
  assert.match(partial.prd[4], /^Pisahkan antarmuka/);
  assert.ok(partial.features.every(f => f.subfeatures.length === 3));
});

test('hasil rinci tetap ditolak bila rusak, bidang inti kosong, terlalu besar, atau memuat rahasia', async t => {
  const api = detailedApi(t);
  const {secret} = api;
  const bad = [
    '{"title":"Terpotong', '[]',
    ...['title', 'summary', 'features', 'pages', 'acceptance', 'technology'].map(key => ({...detailedSpec(), [key]: Array.isArray(detailedSpec()[key]) ? [] : ' '})),
    {...detailedSpec(), flow: [], roles: []},
    {...detailedSpec(), abaikan: 'x'.repeat(64 * 1024)},
    // Ditulis dengan escape JSON sehingga hanya terlihat setelah diurai, dan berada di titik potong.
    JSON.stringify({...detailedSpec(), title: 'x'.repeat(90) + ' RAHASIA'}).replace('RAHASIA', '\\u0066' + secret.slice(1)),
    JSON.stringify({...detailedSpec(), abaikan: ['RAHASIA']}).replace('RAHASIA', '\\u0066' + secret.slice(1))
  ];
  for (const [index, spec] of bad.entries()) {
    api.spec = spec;
    const response = await api.post();
    assert.equal(response.status, 502, 'kasus ' + index);
    assert.deepEqual(await response.json(), {error: 'Jawaban AI tidak sesuai format plan.'});
  }
});

test('ide 8000 karakter diterima jalur rinci dan ditolak jelas oleh Cloudflare AI sebelum kuota', async t => {
  const api = detailedApi(t);
  const idea = 'i'.repeat(8000);
  await api.plan({idea, answers: 'j'.repeat(2000), feedback: 'r'.repeat(2000), previous: {summary: 's'.repeat(2000), version: 1, document: 'd\n'.repeat(20000)}});
  for (const {messages} of api.sent) assert.equal(JSON.parse(messages[1].content).ide, idea);
  assert.equal((await api.post({idea: idea + 'i'})).status, 400);
  const response = await api.post({provider: 'cloudflare', idea});
  assert.equal(response.status, 413);
  assert.match((await response.json()).error, /terlalu panjang untuk Cloudflare AI.*Pilih SandBase/);
  assert.equal(api.claims, 1);
});

test('bungkus blok kode dikupas dan jawaban yang terpotong diberi pesan khusus', async t => {
  const api = detailedApi(t);
  const short = {title: 'Portal sekolah', summary: 'Kelola kelas.', pages: ['Kelas', 'Jadwal'],
    features: ['Absensi', 'Jadwal', 'Tugas'].map(name => ({name, description: 'Kelola ' + name})),
    flow: 'Pilih kelas.', technology: 'Web', data: 'Kelas', acceptance: 'Guru bisa mencatat.'};
  const fence = '`'.repeat(3);
  for (const provider of ['sandbase', 'astra']) {
    for (const spec of [detailedSpec(), short]) {
      api.finish = 'stop';
      api.spec = spec;
      const expected = await api.plan({provider});
      for (const wrapped of [fence + 'json\n' + JSON.stringify(spec) + '\n' + fence, '\n' + fence + '\n' + JSON.stringify(spec, null, 2) + '\n' + fence + '\n']) {
        api.spec = wrapped;
        assert.deepEqual(await api.plan({provider}), expected);
      }
      api.finish = 'length';
      api.spec = spec;
      assert.deepEqual(await api.plan({provider}), expected, 'JSON yang sudah utuh tetap dipakai');
    }
    for (const content of ['', '{"title":"Terpotong', fence + 'json\n{"title":"Terpotong']) {
      api.spec = content;
      const response = await api.post({provider});
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), {error: 'Jawaban AI terpotong karena terlalu panjang.'});
    }
  }
});

test('alamat publik dilayani penuh, sedangkan host lain dan Origin silang ditolak', async t => {
  const {default: Model} = await import('../src/shared/model.ts');
  let runs = 0;
  const config = {...env,
    QUOTA: {prepare: () => ({bind: () => ({first: async () => ({used: 1})})})},
    AI: {run: async () => {
      runs++;
      return {response: {title: 'Portal Sekolah', summary: 'Kelola kelas',
        features: ['Absensi', 'Jadwal', 'Tugas'].map(name => ({name, description: 'Kelola ' + name})),
        pages: ['Kelas', 'Jadwal'], flow: 'Pilih kelas.', technology: 'Web',
        data: 'Kelas dan siswa', acceptance: 'Guru dapat mencatat absensi.'}};
    }}};
  const get = (url, headers = {}) => worker.fetch(new Request(url, {headers}), config);
  const post = (base, from) => worker.fetch(new Request(base + '/api/plan', {method: 'POST',
    headers: {'Content-Type': 'application/json', ...(from ? {Origin: from} : {})},
    body: JSON.stringify({idea: 'Portal sekolah', answers: '', feedback: '', previous: null})}), config);

  for (const path of ['/', '/ruang-kerja.html']) {
    const page = await get(site + path);
    assert.equal(page.status, 200, site + path);
    assert.equal(page.headers.has('Location'), false);
  }
  const upgrade = await get(site.replace('https:', 'http:') + '/ruang-kerja.html?q=1');
  assert.equal(upgrade.status, 308);
  assert.equal(upgrade.headers.get('Location'), site + '/ruang-kerja.html');

  assert.equal((await get(site + '/api/providers')).status, 200);
  assert.equal((await get(site + '/api/providers', {Origin: site})).status, 200);
  assert.equal((await get(site + '/api/providers', {Origin: 'https://example.test'})).status, 403);
  assert.equal((await get(site.replace('https:', 'http:') + '/api/providers')).status, 404);

  runs = 0;
  for (const from of ['https://example.test', site.replace('https:', 'http:'), site + '.evil.example', 'null', undefined]) {
    assert.equal((await post(site, from)).status, 403, String(from));
  }
  assert.equal(runs, 0);
  const response = await post(site, site);
  assert.equal(response.status, 200);
  assert.ok(Model.validPlan(await response.json()));
  assert.equal(runs, 1);

  runs = 0;
  for (const host of ['cuinc99.dev', 'www.rancangin.cuinc99.dev', 'rancangin.cuinc99.dev.evil.example', 'rancangin.cuinc99.dev:8443', 'xrancangin.cuinc99.dev']) {
    const base = 'https://' + host;
    assert.equal((await get(base + '/')).status, 404, host);
    assert.equal((await get(base.replace('https:', 'http:') + '/')).status, 404, host);
    assert.equal((await get(base + '/api/providers')).status, 404, host);
    assert.equal((await post(base, base)).status, 404, host);
  }
  assert.equal(runs, 0);
});
