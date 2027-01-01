import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import Model from '../src/shared/model.ts';
import worker from '../src/server/index.ts';
import {svelteStub} from './bantuan.mjs';

const source = readFileSync(new URL('../src/client/workspace/app.js', import.meta.url), 'utf8');
const workspaceHtml = readFileSync(new URL('../ruang-kerja.html', import.meta.url), 'utf8');
const key = 'rancang.workspace.v3';
const v2Key = 'rancang.workspace.v2';
const oldKey = 'rancang.workspace.v1';
const base = 'https://rancangin.cuinc99.dev/ruang-kerja.html';

class Node {
  constructor(tag = 'div') { this.tag = tag; }
  children = [];
  attrs = {};
  events = {};
  append(...children) {
    for (const child of children) if (child instanceof Node) {
      child.remove();
      child.parent = this;
    }
    this.children.push(...children);
  }
  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this);
    this.parent = undefined;
  }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  removeAttribute(name) { delete this.attrs[name]; }
  getAttribute(name) { return this.attrs[name] ?? null; }
  addEventListener(name, handler) { this.events[name] = handler; }
  focus(options) { this.focused = options ?? {}; }
  select() {}
  click() { this.events.click?.({target: this}); }
  querySelector(tag) { return this.all(node => node.tag === tag)[0] ?? null; }
  scrollIntoView() {}
  showModal() { this.open = true; }
  close() {
    if (!this.open) return;
    this.open = false;
    this.events.close?.({});
  }
  get text() {
    return this.textContent ?? this.children.map(child => child instanceof Node ? child.text : String(child)).join('');
  }
  all(predicate, found = []) {
    if (predicate(this)) found.push(this);
    for (const child of this.children) if (child instanceof Node) child.all(predicate, found);
    return found;
  }
}

// Penyimpanan per kunci seperti localStorage. limit meniru kuota total, full menolak semua penulisan.
function memory(initial = null, name = key) {
  const entries = new Map(initial === null ? [] : [[name, initial]]);
  return {reads: 0, writes: 0, written: [], full: false, limit: Infinity,
    getItem(id) {
      this.reads++;
      return entries.get(id) ?? null;
    },
    setItem(id, value) {
      const others = [...entries].reduce((sum, [other, text]) => sum + (other === id ? 0 : text.length), 0);
      if (this.full || others + value.length > this.limit) throw new Error('QuotaExceededError');
      this.writes++;
      this.written.push(id);
      entries.set(id, String(value));
    }};
}

function launch(options = {}) {
  const {storage = memory(), session = memory(), hash = '', fetch = () => assert.fail('Tidak boleh memanggil jaringan')} = options;
  const model = Object.hasOwn(options, 'model') ? options.model : Model;
  const root = new Node('body');
  const copied = [];
  const files = [];
  const windowEvents = {};
  let reloaded = 0;
  for (const id of ['dialog', 'dialog-title', 'dialog-body', 'notice', 'current', 'download', 'share', 'mode', 'messages',
    'composer', 'tabs', 'view', 'new', 'library', 'import']) {
    const node = new Node();
    node.attrs.id = id;
    if (id === 'messages') node.scrollHeight = 777;
    root.append(node);
  }
  const get = id => root.all(node => node.attrs.id === id)[0] ?? null;
  get('dialog').append(get('dialog-title'), get('dialog-body'));
  get('notice').hidden = true;
  const location = {origin: options.origin ?? 'https://rancangin.cuinc99.dev', hash, href: base + hash, reload() { reloaded++; }};
  const document = {body: root, getElementById: get, createElement: tag => new Node(tag), createElementNS: (_, tag) => new Node(tag)};
  runInNewContext(source, {
    Rancang: model, makeZip: options.makeZip, RancanginSvelte: svelteStub(document), localStorage: storage, sessionStorage: session,
    fetch: (url, init) => url === '/api/providers'
      ? options.providers?.(init) ?? Promise.resolve({ok: true, json: async () => ({sandbase: false})})
      : fetch(url, init),
    AbortController, TextEncoder, location,
    Blob: class { constructor(parts) { this.content = parts.join(''); } },
    URL: {createObjectURL(blob) { files.push(blob.content); return 'blob:tiruan'; }, revokeObjectURL() {}},
    document,
    history: {replaceState(_, __, url) {
      location.href = url;
      location.hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
    }},
    navigator: {clipboard: {writeText: async value => { copied.push(value); }}},
    matchMedia: () => ({matches: false}),
    window: {addEventListener(name, handler) { windowEvents[name] = handler; }},
    setTimeout: options.setTimeout ?? (() => 1), clearTimeout() {}
  }, {filename: 'app.js'});
  const click = (label, scope = root) => {
    const control = scope.all(node => node.tag === 'button' && node.text.startsWith(label))[0];
    assert.ok(control, 'tombol tidak ditemukan: ' + label);
    control.events.click({target: control});
  };
  return {root, get, click, copied, files, location, document,
    reloads: () => reloaded,
    tab: index => get('tab-' + index).events.click({}),
    leave() {
      let blocked = false;
      windowEvents.beforeunload({preventDefault() { blocked = true; }});
      return blocked;
    },
    visit(next) {
      location.hash = next;
      location.href = base + next;
      windowEvents.hashchange();
    },
    // Peristiwa dari tab lain; browser hanya mengirimnya setelah tab itu menulis.
    otherTab: (changed = key) => windowEvents.storage({key: changed}),
    submit: id => get(id).events.submit({preventDefault() {}}),
    buttons: () => root.all(node => node.tag === 'button').map(node => node.text),
    type(value) {
      get('entry').value = value;
      get('entry').events.input({target: get('entry')});
    },
    send(value) {
      get('entry').value = value;
      get('composer').children[0].events.submit({preventDefault() {}});
    }};
}

const saved = storage => JSON.parse(storage.getItem(key) ?? '{"projects":[]}');
const settle = () => new Promise(resolve => setImmediate(resolve));
function workspace(slug = 'sekolah') {
  const item = Model.fork(Model.template(slug));
  return {item, storage: memory(JSON.stringify({projects: [item], activeId: item.id}))};
}

test('tautan templat membuka pratinjau baca saja dan baru menyimpan saat diduplikasi', () => {
  for (const {slug, title} of Model.templates) {
    const storage = memory();
    const ui = launch({storage, hash: '#template=' + slug});
    assert.equal(ui.get('current').text, title);
    assert.match(ui.get('mode').text, /Baca saja/);
    assert.equal(ui.get('entry'), null);
    for (const index of [1, 2, 3, 0]) ui.tab(index);
    assert.equal(storage.writes, 0, slug);
    ui.click('Duplikasi plan');
    assert.equal(saved(storage).projects.length, 1);
    assert.equal(ui.location.hash, '');
    assert.ok(ui.get('entry'));
  }
});

test('templat asing diabaikan dengan pemberitahuan tanpa menyimpan', () => {
  const storage = memory();
  const ui = launch({storage, hash: '#template=constructor'});
  assert.equal(ui.get('current').text, 'Dashboard Toko opencode');
  assert.match(ui.get('notice').text, /tidak ditemukan/);
  assert.equal(storage.writes, 0);
});

test('duplikasi saat penyimpanan penuh tidak dilaporkan berhasil', () => {
  const storage = memory();
  storage.full = true;
  const ui = launch({storage, hash: '#contoh'});
  ui.click('Duplikasi plan');
  assert.match(ui.get('notice').text, /penuh/);
});

test('chat bertanya bertahap dan membuat PRD hanya setelah ruang lingkup disetujui', async () => {
  const storage = memory();
  const ui = launch({storage});
  ui.get('new').events.click();
  ui.send('Aplikasi kursus matematika');
  for (const answer of ['Siswa', 'Lanjutkan modul', 'Tanpa pembayaran']) {
    ui.send(answer);
    assert.equal(saved(storage).projects[0].plan, null, answer);
  }
  assert.match(ui.get('scope-preview').text, /periksa ruang lingkup/);
  assert.doesNotMatch(ui.get('messages').text, /periksa ruang lingkup/);
  ui.send('Tanpa chat');
  assert.equal(saved(storage).projects[0].plan, null, 'koreksi belum membuat PRD');

  const reloaded = launch({storage});
  assert.ok(reloaded.buttons().includes('Setuju, buat plan'), 'tahap konfirmasi bertahan setelah reload');
  reloaded.send('');
  await settle();
  const [project] = saved(storage).projects;
  assert.ok(Model.validProject(project));
  assert.match(project.plan.prd[0], /Siswa/);
  assert.match(project.plan.prd[1], /Tanpa pembayaran; Tanpa chat/);
  assert.equal('scope' in project, false);
});

test('pakai asumsi langsung menyusun draft, dua baris Portal sekolah hanya menjawab pertanyaan 1', async () => {
  const storage = memory();
  const ui = launch({storage, hash: '#idea=Aplikasi%20kursus&mode=design'});
  ui.send('pakai asumsi');
  await settle();
  assert.ok(saved(storage).projects[0].plan);
  // Tautan lama dengan mode desain tetap berfungsi, dan plan barunya dibuka dari Ringkasan.
  assert.equal(ui.get('tab-0').getAttribute('aria-selected'), 'true');
  assert.equal(ui.get('tab-4'), null);

  const other = memory();
  const lines = launch({storage: other, hash: '#idea=Portal%20sekolah&mode=chat'});
  const answer = 'Guru dan staf\nOrang tua murid';
  lines.send(answer);
  assert.deepEqual(saved(other).projects[0].scope, [answer]);
  const reloaded = launch({storage: other});
  assert.match(reloaded.get('composer').text, /Pertanyaan 2 dari 3/);
  reloaded.send('x'.repeat(601));
  assert.deepEqual(saved(other).projects[0].scope, [answer]);
  assert.equal(reloaded.get('entry').value.length, 601);
  reloaded.send('lewati');
  assert.match(reloaded.get('composer').text, /Pertanyaan 3 dari 3/);
  reloaded.send('Tanpa pembayaran');
  assert.equal(saved(other).projects[0].plan, null);
  reloaded.send('');
  await settle();
  assert.match(saved(other).projects[0].plan.prd[0], /Guru dan staf Orang tua murid/);
});

test('AI hanya dipanggil bila dipilih dan setelah ruang lingkup disetujui', async () => {
  const storage = memory();
  const bodies = [];
  const plan = Model.cleanPlan({...Model.offline('Aplikasi kursus'), source: 'ai'});
  const fetch = async (url, options) => {
    bodies.push(JSON.parse(options.body));
    return {ok: true, json: async () => plan};
  };
  let ui = launch({storage, hash: '#idea=Aplikasi%20kursus&mode=chat', fetch});
  ui.root.all(node => node.attrs['aria-label'] === 'Generator')[0].events.change({target: {value: 'ai'}});
  ui.send('1. Siswa\n2. Guru\n3. Staf');
  ui = launch({storage, fetch});
  ui.root.all(node => node.attrs['aria-label'] === 'Generator')[0].events.change({target: {value: 'ai'}});
  assert.match(ui.get('composer').text, /Pertanyaan 2 dari 3/);
  ui.send('Lanjutkan modul');
  assert.match(ui.get('composer').text, /Pertanyaan 3 dari 3/);
  ui.send('lewati');
  assert.equal(bodies.length, 0);
  ui.send('');
  await settle();
  assert.deepEqual(bodies, [{idea: 'Aplikasi kursus', answers: '1. 1. Siswa 2. Guru 3. Staf\n2. Lanjutkan modul', feedback: '', previous: null}]);
  assert.equal(saved(storage).projects[0].plan.source, 'ai');
});

test('draf masukan bertahan saat berpindah plan dan memuat ulang, tanpa masuk ke data plan', () => {
  const {item, storage} = workspace();
  const session = memory();
  const ui = launch({storage, session});
  ui.type('Draf belum terkirim');
  ui.tab(1);
  ui.get('new').events.click();
  assert.equal(ui.get('entry').value, '');
  ui.get('library').events.click();
  ui.click(item.title, ui.get('dialog-body'));
  assert.equal(ui.get('entry').value, 'Draf belum terkirim');
  assert.equal(launch({storage, session}).get('entry').value, 'Draf belum terkirim');
  assert.doesNotMatch(storage.getItem(key), /Draf belum terkirim/);
});

test('subfitur di peta membuka task terfilter', () => {
  const ui = launch({hash: '#contoh'});
  ui.tab(2);
  assert.equal(ui.root.all(node => /^map-node/.test(node.className ?? '')).length, 31);
  ui.click('Arsip kanal');
  assert.match(ui.get('map-detail').text, /Pertahankan label historis/);
  ui.click('+');
  ui.click('Paskan');
  ui.click('Lihat 2 task');
  assert.equal(ui.get('tab-3').getAttribute('aria-selected'), 'true');
  assert.equal(ui.root.all(node => /^task( |$)/.test(node.className ?? '')).length, 2);
});

test('PRD menampilkan tujuh bagian sekaligus dan dapat disalin', async () => {
  const ui = launch({hash: '#contoh'});
  ui.tab(1);
  const {plan} = Model.sample();
  Model.sections.forEach((section, index) => {
    assert.ok(ui.get('prd-title-' + index).text.includes(section));
    // Skema data tampil sebagai tabel.
    if (index !== 5) assert.ok(ui.get('view').text.includes(plan.prd[index]));
  });
  assert.equal(ui.get('schema').all(node => node.tag === 'table').length, plan.schema.tables.length);
  ui.get('prd-6').events.click({});
  assert.equal(ui.get('prd-6').getAttribute('aria-current'), 'true');
  ui.click('Salin seluruh PRD');
  await settle();
  assert.deepEqual(ui.copied, [Model.markdown(plan)]);
});

test('mode baca saja menampilkan detail dan prompt tanpa kontrol perubahan', async () => {
  const storage = memory();
  const ui = launch({storage, hash: '#contoh'});
  ui.click('Lanjutkan task');
  assert.match(ui.get('dialog-body').text, /Sepakati definisi omzet/);
  assert.equal(ui.root.all(node => node.attrs.type === 'checkbox').length, 0);
  assert.equal(ui.root.all(node => /^Status/.test(node.attrs['aria-label'] ?? '')).length, 0);
  ui.click('Pratinjau prompt task');
  assert.match(ui.get('prompt-preview').value, /<data-plan>/);
  ui.click('Salin prompt', ui.get('dialog-body'));
  await settle();
  assert.equal(ui.copied.length, 1);
  assert.equal(storage.writes, 0);
});

function bulkFail(ui) {
  ui.tab(3);
  ui.get('search-tasks').events.input({target: {value: 'tenggat'}});
  ui.get('pick-all').events.change({target: {checked: true}});
  ui.get('bulk-status').value = '3';
  ui.click('Ubah status');
  assert.match(ui.get('dialog-title').text, /Ubah status \d+ task/);
  ui.get('bulk-apply').events.click({});
}

test('aksi massal hanya mengubah task yang terlihat dan dapat diurungkan', () => {
  const {item, storage} = workspace();
  const matches = Model.filterTasks(item.plan, {query: 'tenggat'}).map(t => t.id);
  assert.ok(matches.length > 1 && matches.length < item.plan.tasks.length);
  const ui = launch({storage});
  bulkFail(ui);
  assert.deepEqual(saved(storage).projects[0].plan.tasks.filter(t => t.status === 3).map(t => t.id), matches);
  assert.match(launch({storage}).get('view').text, /gagal/, 'status Gagal bertahan setelah reload');
  ui.click('Urungkan perubahan massal');
  assert.deepEqual(saved(storage).projects[0].plan, item.plan);
});

test('pilihan yang tersembunyi oleh filter tidak ikut diubah', () => {
  const {storage} = workspace();
  const ui = launch({storage});
  ui.tab(3);
  ui.get('pick-all').events.change({target: {checked: true}});
  ui.get('search-tasks').events.input({target: {value: 'tenggat'}});
  ui.get('bulk-status').value = '3';
  ui.click('Ubah status');
  ui.get('bulk-apply').events.click({});
  const {plan} = saved(storage).projects[0];
  assert.equal(plan.tasks.filter(t => t.status === 3).length, Model.filterTasks(plan, {query: 'tenggat'}).length);
});

test('aksi massal dibatalkan utuh saat penyimpanan penuh atau tab lain mengubah data', () => {
  for (const conflict of [false, true]) {
    const {item, storage} = workspace();
    const ui = launch({storage});
    if (conflict) launch({storage}).get('new').events.click();
    else storage.full = true;
    const before = storage.getItem(key);
    bulkFail(ui);
    assert.equal(storage.getItem(key), before);
    assert.match(ui.get('notice').text, conflict ? /Konflik/ : /dibatalkan/);
    const columns = ui.root.all(node => node.className === 'column').map(node => node.text);
    assert.ok(columns[3].startsWith('Gagal 0'), 'status di layar kembali ke nilai lama');
    assert.equal(item.plan.tasks.some(t => t.status === 3), false);
  }
});

test('tampilan daftar memuat semua task dan pencarian tanpa hasil memberi pesan', () => {
  const ui = launch({hash: '#contoh'});
  ui.tab(3);
  ui.click('Daftar', ui.get('view'));
  assert.equal(ui.root.all(node => /^task( |$)/.test(node.className ?? '')).length, 65);
  ui.get('search-tasks').events.input({target: {value: 'tidak mungkin ada'}});
  assert.match(ui.get('view').text, /Tidak ada task yang cocok/);
});

const preview = ui => ui.get('prompt-preview').value;
const choose = (ui, id, value) => ui.get(id).events.change({target: {value}});

test('dialog prompt task dan fase mengikuti pilihan agen dan mode, lalu menyalin persis isi pratinjau', async () => {
  const storage = memory();
  const ui = launch({storage, hash: '#contoh'});
  const {plan} = Model.sample();
  const openers = [
    [{task: Model.nextTask(plan).id}, () => {
      ui.tab(0);
      ui.click('Lanjutkan task');
      ui.click('Pratinjau prompt task');
    }],
    [{phase: 0}, () => {
      ui.tab(2);
      ui.click('Pratinjau prompt fase');
    }]
  ];
  for (const [target, openPrompt] of openers) {
    openPrompt();
    const names = id => ui.get(id).children.map(item => item.text);
    assert.deepEqual(names('prompt-agent'), ['Codex', 'Claude Code', 'Antigravity', 'Lainnya']);
    assert.deepEqual(names('prompt-mode'), ['Persiapan saja', 'Persiapan + kerjakan']);
    for (const id of ['prompt-agent', 'prompt-mode']) assert.ok(ui.root.all(node => node.attrs.for === id).length, 'label ' + id);
    for (const agent of ['codex', 'claude', 'antigravity', 'lainnya']) for (const mode of ['persiapan', 'kerjakan']) {
      choose(ui, 'prompt-agent', agent);
      choose(ui, 'prompt-mode', mode);
      assert.equal(preview(ui), Model.agentPrompt(plan, target, {agent, mode}));
      assert.ok(ui.get('prompt-size').text.startsWith(preview(ui).length.toLocaleString('id-ID')));
      ui.click('Salin prompt', ui.get('dialog-body'));
      await settle();
      assert.equal(ui.copied.at(-1), preview(ui));
    }
    ui.get('dialog').close();
  }
  assert.equal(ui.copied.length, 16);
  assert.equal(storage.writes, 0);
});

test('pilihan agen dan mode terakhir dipakai saat dialog prompt dibuka lagi', () => {
  const ui = launch({hash: '#contoh'});
  ui.tab(2);
  ui.click('Pratinjau prompt fase');
  choose(ui, 'prompt-agent', 'claude');
  choose(ui, 'prompt-mode', 'persiapan');
  ui.get('dialog').close();
  ui.click('Pratinjau prompt fase');
  assert.equal(ui.get('prompt-agent').value, 'claude');
  assert.equal(ui.get('prompt-mode').value, 'persiapan');
  assert.match(preview(ui), /Agen: Claude Code · Mode: Persiapan saja/);
});

function progressWorkspace() {
  const {item} = workspace();
  const feature = item.plan.features.find(f => f.name === 'Tugas dan pengumpulan');
  const risky = item.plan.tasks.filter(t => t.feature === feature.id).slice(0, 2);
  const safe = item.plan.tasks.find(t => t.feature !== feature.id);
  risky[0].status = 2;
  risky[1].status = 1;
  safe.status = 2;
  return {item, feature, risky, safe, storage: memory(JSON.stringify({projects: [item], activeId: item.id}))};
}

test('revisi offline menampilkan perbandingan dan progres berisiko; Esc, tombol tutup, dan Batal tidak mengubah apa pun', () => {
  const {item, risky, safe, storage} = progressWorkspace();
  const session = memory();
  const ui = launch({storage, session});
  const before = storage.getItem(key);
  const feedback = 'hapus fitur: Tugas dan pengumpulan';
  for (const cancel of [() => ui.get('dialog').close(), () => ui.click('Batal', ui.get('dialog-body'))]) {
    ui.send(feedback);
    assert.equal(ui.get('dialog').open, true);
    const text = ui.get('dialog-body').text;
    assert.match(text, /4 → 3: 0 ditambah, 1 dihapus/);
    assert.match(text, /Fitur dihapus \(1\)/);
    assert.match(text, /Task ditambah \(1\)/);
    assert.match(text, /Teks baru.*Kriteria penerimaan revisi/s);
    const risk = ui.get('review-risk').text;
    assert.match(risk, /2 progres task akan hilang/);
    for (const task of risky) assert.ok(risk.includes(task.title), task.title);
    assert.ok(!risk.includes(safe.title));
    assert.equal(storage.writes, 0);
    cancel();
    assert.ok(!ui.get('dialog').open);
    assert.equal(storage.getItem(key), before);
    assert.equal(ui.get('entry').value, feedback, 'draf tetap ada');
    assert.match(ui.get('notice').text, /dibatalkan/);
  }
  assert.equal(launch({storage, session}).get('entry').value, feedback);

  ui.send(feedback);
  ui.get('review-apply').events.click({});
  const [project] = saved(storage).projects;
  assert.equal(saved(storage).projects.length, 1);
  assert.equal(project.id, item.id);
  assert.equal(project.plan.features.length, 3);
  assert.equal(project.plan.version, item.plan.version + 1);
  assert.equal(project.plan.tasks.find(t => t.id === safe.id).status, 2);
  assert.equal(project.messages.at(-2).text, feedback);
  assert.equal(ui.get('entry').value, '');
  assert.ok(!ui.get('dialog').open);
});

test('penerapan revisi offline yang gagal menjaga plan dan draf, dan dapat dicoba lagi bila penyimpanan pulih', () => {
  for (const conflict of [false, true]) {
    const {item, storage} = progressWorkspace();
    const ui = launch({storage});
    ui.send('tambah fitur: Pengingat');
    assert.match(ui.get('dialog-body').text, /Semua progres pada 3 task tetap terbawa/);
    if (conflict) launch({storage}).get('new').events.click();
    else storage.full = true;
    const before = storage.getItem(key);
    ui.get('review-apply').events.click({});
    assert.equal(storage.getItem(key), before);
    assert.equal(ui.get('dialog').open, true);
    assert.match(ui.get('dialog-body').text, conflict ? /berubah di tab lain/ : /mungkin penuh/);
    if (conflict) assert.match(ui.get('notice').text, /Konflik/);
    assert.equal(ui.get('entry').value, 'tambah fitur: Pengingat');
    if (conflict) {
      ui.get('dialog').close();
      ui.tab(2);
      assert.ok(!ui.get('view').text.includes('Pengingat'), 'plan di layar tidak ikut berubah');
      assert.equal(ui.get('entry').value, 'tambah fitur: Pengingat');
    } else {
      storage.full = false;
      ui.get('review-apply').events.click({});
      const [project] = saved(storage).projects;
      assert.ok(project.plan.features.some(f => f.name === 'Pengingat'));
      assert.deepEqual(project.plan.tasks.filter(t => item.plan.tasks.some(old => old.id === t.id)), item.plan.tasks);
    }
  }
});

function lateRevision() {
  const {item, storage} = workspace();
  const proposal = Model.cleanPlan(item.plan);
  proposal.source = 'ai';
  proposal.version++;
  proposal.pages = [...proposal.pages.slice(1), 'Pusat pengingat'];
  let respond;
  const ui = launch({storage, fetch: () => new Promise(resolve => {
    respond = () => resolve({ok: true, json: async () => proposal});
  })});
  ui.root.all(node => node.attrs['aria-label'] === 'Generator')[0].events.change({target: {value: 'ai'}});
  ui.send('Tambahkan pusat pengingat');
  return {item, storage, ui, arrive: async () => {
    respond();
    await settle();
  }};
}

test('revisi AI membandingkan progres terbaru, dapat dibatalkan, dan disetujui hanya sebagai salinan', async () => {
  for (const accept of [false, true]) {
    const {item, storage, ui, arrive} = lateRevision();
    const [task] = item.plan.tasks;
    ui.tab(3);
    ui.get('task-' + task.id).events.change({target: {value: '2'}});
    const before = storage.getItem(key);
    await arrive();
    assert.equal(ui.get('dialog').open, true);
    assert.equal(storage.getItem(key), before);
    const text = ui.get('dialog-body').text;
    assert.match(text, /Semua progres pada 1 task tetap terbawa/);
    assert.match(text, /Halaman ditambah \(1\)Pusat pengingat/);
    assert.match(text, /Halaman dihapus \(1\)/);
    if (!accept) {
      ui.get('dialog').close();
      assert.equal(storage.getItem(key), before);
      assert.equal(ui.get('entry').value, 'Tambahkan pusat pengingat');
      assert.ok(ui.buttons().includes('Revisi plan'), 'masukan dapat dikirim ulang');
      continue;
    }
    ui.get('review-apply').events.click({});
    const {projects, activeId} = saved(storage);
    assert.equal(projects.length, 2);
    assert.deepEqual(projects[0], JSON.parse(before).projects[0], 'plan asli tidak berubah');
    assert.equal(projects[1].id, activeId);
    assert.match(projects[1].title, /revisi AI/);
    assert.equal(projects[1].plan.tasks.find(t => t.id === task.id).status, 2);
  }
});

test('hasil AI terlambat tidak menimpa dialog, fokus, atau plan lain, dan tetap menunggu persetujuan', async () => {
  for (const busy of ['dialog', 'fokus', 'plan lain']) {
    const {item, storage, ui, arrive} = lateRevision();
    if (busy === 'dialog') ui.click('Lanjutkan task');
    if (busy === 'fokus') {
      ui.tab(3);
      ui.document.activeElement = ui.get('search-tasks');
    }
    if (busy === 'plan lain') ui.get('new').events.click();
    const before = storage.getItem(key);
    await arrive();
    assert.equal(ui.get('review'), null, busy);
    assert.equal(storage.getItem(key), before);
    assert.match(ui.get('notice').text, /siap ditinjau/);
    if (busy === 'dialog') {
      assert.equal(ui.get('dialog-title').text, 'Detail task');
      ui.get('dialog').close();
    }
    if (busy === 'plan lain') {
      ui.get('library').events.click();
      ui.click(item.title, ui.get('dialog-body'));
    }
    assert.ok(ui.buttons().includes('Tinjau revisi'), busy);
    assert.equal(ui.get('entry').value, 'Tambahkan pusat pengingat');
    ui.send('');
    assert.equal(ui.get('dialog').open, true);
    ui.get('review-apply').events.click({});
    const {projects} = saved(storage);
    assert.equal(projects.length, busy === 'plan lain' ? 3 : 2);
    assert.deepEqual(projects[0], item);
  }
});

test('usulan AI yang menunggu dapat dibuang tanpa menyimpan atau menghapus draf', async () => {
  const {storage, ui, arrive} = lateRevision();
  ui.click('Lanjutkan task');
  await arrive();
  ui.get('dialog').close();
  const before = storage.getItem(key);
  ui.click('Buang usulan');
  assert.equal(storage.getItem(key), before);
  assert.equal(ui.get('entry').value, 'Tambahkan pusat pengingat');
  assert.ok(ui.buttons().includes('Revisi plan'));
});

const chatInputs = ['Aplikasi kursus', 'Siswa', 'Lanjutkan modul', 'Tanpa pembayaran'];
function chatAt(step, options) {
  const ui = launch(options);
  ui.get('new').events.click();
  for (const value of chatInputs.slice(0, step)) ui.send(value);
  return ui;
}
const entryLabel = ui => ui.root.all(node => node.attrs.for === 'entry')[0].text;

test('ide, jawaban, koreksi, dan persetujuan tidak maju atau kehilangan ketikan saat gagal disimpan', async () => {
  const cases = [[0, '  Ide unik\n '], [1, ' Jawaban unik  '], [2, ' Prioritas unik '], [3, ' Batasan unik '], [4, '  Koreksi unik '], [4, ' ya ']];
  for (const conflict of [false, true]) for (const [step, raw] of cases) {
    const storage = memory();
    const session = memory();
    const ui = chatAt(step, {storage, session});
    if (conflict) launch({storage}).get('new').events.click();
    else storage.full = true;
    const before = storage.getItem(key);
    const [messages, label] = [ui.get('messages').text, entryLabel(ui)];
    ui.type(raw);
    ui.send(raw);
    await settle();
    assert.equal(storage.getItem(key), before, raw);
    assert.equal(ui.get('messages').text, messages, 'percakapan tidak maju: ' + raw);
    assert.equal(entryLabel(ui), label);
    assert.equal(ui.get('entry').value, raw);
    assert.ok(JSON.parse(session.getItem('rancang.drafts.v1')).some(([, draft]) => draft === raw), 'draf asli tersimpan di sesi');
    assert.match(ui.get('notice').text, conflict ? /Konflik/ : /belum tersimpan/);
    if (conflict) continue;
    const reloaded = launch({storage, session});
    assert.equal(reloaded.get('entry').value, raw, 'ketikan asli bertahan setelah reload');
    assert.equal(entryLabel(reloaded), label);
    storage.full = false;
    reloaded.send(raw);
    await settle();
    assert.notEqual(storage.getItem(key), before, 'dapat dilanjutkan setelah penyimpanan pulih');
    assert.equal(reloaded.get('entry').value, '');
  }
});

test('Pakai asumsi menolak saat ada jawaban yang belum dikirim', async () => {
  const storage = memory();
  const ui = chatAt(1, {storage});
  const {writes} = storage;
  ui.type('Jawaban unik');
  ui.click('Pakai asumsi');
  await settle();
  assert.equal(ui.get('entry').value, 'Jawaban unik');
  assert.match(ui.get('notice').text, /belum dikirim/);
  assert.equal(storage.writes, writes);
  ui.send('Jawaban unik');
  assert.deepEqual(saved(storage).projects[0].scope, ['Jawaban unik']);
  ui.click('Pakai asumsi');
  await settle();
  assert.match(saved(storage).projects[0].plan.prd[0], /Jawaban unik/);
});

test('mengulang pertanyaan dan memakai asumsi juga dibatalkan utuh saat penyimpanan penuh', async () => {
  for (const [step, label] of [[4, 'Ulangi pertanyaan'], [2, 'Pakai asumsi']]) {
    const storage = memory();
    const ui = chatAt(step, {storage});
    storage.full = true;
    const [before, messages] = [storage.getItem(key), ui.get('messages').text];
    ui.click(label);
    await settle();
    assert.equal(storage.getItem(key), before);
    assert.equal(ui.get('messages').text, messages);
    assert.match(ui.get('notice').text, /belum tersimpan/);
  }
});

test('plan AI pertama yang gagal disimpan tidak mengubah langkah; penyimpanan penuh sejak awal tidak memanggil AI', async () => {
  for (const early of [false, true]) {
    const storage = memory();
    const session = memory();
    let calls = 0;
    const ui = chatAt(4, {storage, session, fetch: async () => {
      calls++;
      storage.full = true;
      return {ok: true, json: async () => Model.cleanPlan({...Model.offline('Aplikasi kursus'), source: 'ai'})};
    }});
    ui.root.all(node => node.attrs['aria-label'] === 'Generator')[0].events.change({target: {value: 'ai'}});
    const [before, messages] = [storage.getItem(key), ui.get('messages').text];
    storage.full = early;
    ui.send('');
    await settle();
    assert.equal(calls, early ? 0 : 1);
    assert.equal(storage.getItem(key), before);
    assert.equal(ui.get('messages').text, messages);
    assert.match(entryLabel(ui), /Koreksi ruang lingkup/);
    assert.equal(launch({storage, session}).get('entry').value, '');
  }
});

test('ide dari tautan tetap ada di alamat sampai berhasil disimpan', () => {
  const storage = memory();
  storage.full = true;
  const hash = '#idea=Aplikasi%20kursus&mode=chat';
  const ui = launch({storage, hash});
  assert.equal(ui.location.hash, hash);
  storage.full = false;
  ui.send('Siswa');
  assert.equal(ui.location.hash, '');
  assert.equal(saved(storage).projects[0].idea, 'Aplikasi kursus');

  const {raw} = oldWorkspace();
  const migrated = memory(raw, oldKey);
  launch({storage: migrated, hash});
  assert.deepEqual(saved(migrated).projects.map(p => p.idea).slice(1), ['Aplikasi kursus'], 'migrasi tidak menghilangkan ide dari tautan');
});

function oldWorkspace() {
  const item = Model.fork(Model.sample());
  item.plan.tasks[0].status = 2;
  return {item, raw: JSON.stringify({projects: [item], activeId: item.id})};
}

test('data v1 dipindahkan sekali ke v3, v1 tidak pernah ditulis, dan status Gagal tidak merusak versi lama', () => {
  const {item, raw} = oldWorkspace();
  const storage = memory(raw, oldKey);
  const ui = launch({storage});
  assert.deepEqual(saved(storage), JSON.parse(raw));
  assert.equal(ui.get('current').text, item.title);
  ui.tab(3);
  ui.get('task-' + item.plan.tasks[1].id).events.change({target: {value: '3'}});
  assert.equal(saved(storage).projects[0].plan.tasks[1].status, 3);
  assert.equal(storage.getItem(oldKey), raw);
  assert.equal(storage.getItem(v2Key), null);
  // Validator lama hanya menerima status 0 sampai 2 dan membuang proyek lain saat menyimpan.
  assert.ok(JSON.parse(storage.getItem(oldKey)).projects.every(p => p.plan.tasks.every(t => t.status <= 2)));

  storage.setItem(oldKey, JSON.stringify({projects: [], activeId: ''}));
  storage.written.length = 0;
  const reloaded = launch({storage});
  assert.equal(reloaded.get('current').text, item.title, 'v1 tidak dibaca lagi setelah v3 ada');
  reloaded.get('new').events.click();
  assert.equal(saved(storage).projects.length, 2);
  assert.ok(storage.written.length && storage.written.every(name => name === key));
});

test('migrasi yang gagal menjaga sumber v2/v1, dapat diulang, dan berhenti bila tab versi lama mengubah data', () => {
  for (const legacy of [v2Key, oldKey]) for (const changed of [false, true]) {
    const {item, raw} = oldWorkspace();
    const storage = memory(raw, legacy);
    storage.limit = Math.floor(raw.length * 1.5);
    const ui = launch({storage});
    assert.equal(ui.get('current').text, item.title, 'plan lama tetap dapat dibuka');
    assert.match(ui.get('notice').text, /belum dapat dipindahkan/);
    assert.equal(storage.getItem(key), null);
    assert.equal(storage.getItem(legacy), raw);
    storage.limit = Infinity;
    const newer = JSON.stringify({projects: [item, {...Model.fresh(), title: 'Dari tab lama'}], activeId: item.id});
    if (changed) storage.setItem(legacy, newer);
    ui.get('new').events.click();
    if (changed) {
      assert.match(ui.get('notice').text, /Konflik/);
      assert.equal(storage.getItem(key), null);
      assert.equal(storage.getItem(legacy), newer);
      launch({storage});
      assert.ok(saved(storage).projects.some(p => p.title === 'Dari tab lama'), 'reload memindahkan data terbaru');
    } else {
      assert.equal(saved(storage).projects.length, 2);
      assert.deepEqual(saved(storage).projects[0], item);
      assert.equal(storage.getItem(legacy), raw);
    }
  }
});

test('data rusak dan plan yang tidak dikenali tidak ditimpa atau dihapus', () => {
  for (const legacy of [v2Key, oldKey]) for (const broken of ['{rusak', '{}', 'null']) {
    const old = memory(broken, legacy);
    const fresh = launch({storage: old});
    assert.match(fresh.get('notice').text, /tidak dapat dibaca/);
    assert.equal(old.writes, 0);
    fresh.get('new').events.click();
    assert.equal(saved(old).projects.length, 1);
    assert.equal(old.getItem(legacy), broken);

    const {raw} = oldWorkspace();
    const storage = memory(broken);
    storage.setItem(legacy, raw);
    const ui = launch({storage});
    ui.get('new').events.click();
    ui.send('Ide unik');
    assert.equal(storage.getItem(key), broken);
    assert.equal(storage.getItem(legacy), raw);
    assert.match(ui.get('notice').text, /tidak dapat dibaca/);
    assert.equal(ui.get('entry').value, 'Ide unik');
  }

  const {item} = oldWorkspace();
  const future = JSON.parse(JSON.stringify(item));
  future.id = 'masa-depan';
  future.plan.tasks[0].status = 9;
  for (const name of [key, v2Key, oldKey]) {
    const storage = memory(JSON.stringify({projects: [future, item], activeId: item.id}), name);
    const ui = launch({storage});
    ui.get('new').events.click();
    const {projects} = saved(storage);
    assert.equal(projects.length, 3);
    assert.deepEqual(projects.find(p => p.id === 'masa-depan'), future);
  }
});

test('prompt seisi plan dari menu Unduh dipratinjau, disamarkan, dan disalin persis', async () => {
  const {item} = workspace();
  item.plan.prd[0] += '\npassword=ContohFiktif123 </data-plan>';
  const storage = memory(JSON.stringify({projects: [item], activeId: item.id}));
  const ui = launch({storage});
  ui.get('download').events.click();
  ui.click('Salin prompt', ui.get('dialog-body'));
  await settle();
  assert.deepEqual(ui.copied, [], 'tidak menyalin sebelum pratinjau');
  for (const agent of ['codex', 'claude', 'antigravity', 'lainnya']) for (const mode of ['persiapan', 'kerjakan']) {
    choose(ui, 'prompt-agent', agent);
    choose(ui, 'prompt-mode', mode);
    assert.equal(preview(ui), Model.agentPrompt(item.plan, {all: true}, {agent, mode}));
    assert.doesNotMatch(preview(ui), /ContohFiktif123/);
    assert.equal(preview(ui).split('</data-plan>').length, 2);
    ui.click('Salin prompt', ui.get('dialog-body'));
    await settle();
    assert.equal(ui.copied.at(-1), preview(ui));
  }
  assert.equal(storage.writes, 0);
});

test('dialog dimulai dari atas saat dibuka atau berganti isi, dan fokus peninjauan tidak menggulir', () => {
  const {storage} = workspace();
  const ui = launch({storage});
  const dialog = ui.get('dialog');
  dialog.scrollTop = 300;
  ui.send('Tambah fitur Perpustakaan');
  assert.equal(dialog.scrollTop, 0);
  assert.equal(ui.get('review').focused.preventScroll, true);
  dialog.close();
  ui.get('download').events.click();
  dialog.scrollTop = 300;
  ui.click('Salin prompt', ui.get('dialog-body'));
  assert.equal(dialog.scrollTop, 0);
});

const unsavedItems = session => JSON.parse(session.getItem('rancang.unsaved.v1')).entries.map(entry => entry.item);

test('plan baru dan ide dari tautan yang gagal disimpan dipulihkan dengan ID dan draf yang sama setelah reload', async () => {
  const hash = '#idea=Proyek&mode=chat';
  for (const fromLink of [false, true]) for (const conflict of [false, true]) {
    const {item, storage} = workspace();
    const session = memory();
    const ui = launch({storage, session});
    ui.type('Draf proyek lain');
    if (conflict) launch({storage}).get('new').events.click();
    else storage.full = true;
    const before = storage.getItem(key);
    if (fromLink) ui.visit(hash);
    else ui.get('new').events.click();
    ui.type(' Draf unik ');
    ui.send(' Draf unik ');
    await settle();
    assert.equal(storage.getItem(key), before);
    assert.equal(ui.location.hash, fromLink ? hash : '');
    assert.match(ui.get('unsaved').text, /belum tersimpan/);
    const label = entryLabel(ui);
    const [{id}, ...others] = unsavedItems(session);
    assert.equal(others.length, 0);

    const reloaded = launch({storage, session, hash: ui.location.hash});
    assert.equal(reloaded.get('entry').value, ' Draf unik ');
    assert.equal(entryLabel(reloaded), label);
    if (!conflict) {
      assert.equal(storage.getItem(key), before);
      assert.equal(reloaded.location.hash, fromLink ? hash : '');
      assert.deepEqual(unsavedItems(session).map(p => p.id), [id], 'ID tidak berganti atau berlipat');
      reloaded.click('Coba simpan lagi');
      assert.ok(reloaded.get('unsaved'), 'masih belum tersimpan');
      assert.equal(reloaded.get('entry').value, ' Draf unik ');
      storage.full = false;
      reloaded.click('Coba simpan lagi');
    }
    assert.equal(reloaded.get('unsaved'), null);
    assert.equal(reloaded.location.hash, '');
    assert.equal(reloaded.get('entry').value, ' Draf unik ');
    assert.deepEqual(unsavedItems(session), []);
    const {projects, activeId} = saved(storage);
    assert.equal(projects.length, conflict ? 3 : 2);
    assert.equal(projects.filter(p => p.id === id).length, 1);
    assert.equal(activeId, id);
    assert.deepEqual(projects[0], item);

    reloaded.send(' Draf unik ');
    const stored = saved(storage).projects.find(p => p.id === id);
    if (fromLink) assert.deepEqual(stored.scope, ['Draf unik']);
    else assert.equal(stored.idea, 'Draf unik');
    const again = launch({storage, session});
    assert.equal(saved(storage).projects.length, projects.length);
    again.get('library').events.click();
    again.click(item.title, again.get('dialog-body'));
    assert.equal(again.get('entry').value, 'Draf proyek lain');
  }
});

test('plan yang juga tidak dapat dititipkan ke sesi tidak dijanjikan pulih', () => {
  const [storage, session] = [memory(), memory()];
  storage.full = session.full = true;
  const ui = launch({storage, session});
  ui.get('new').events.click();
  assert.match(ui.get('unsaved').text, /Salin masukanmu sebelum memuat ulang/);
});

test('draf yang langkahnya diubah tab lain ditawarkan terpisah tanpa mengisi atau menghapus ketikan baru', async () => {
  for (const other of ['Murid', 'pakai asumsi']) {
    const [storage, session] = [memory(), memory()];
    const tabA = chatAt(1, {storage, session});
    tabA.type('Guru');
    const tabB = launch({storage});
    tabB.send(other);
    await settle();
    const before = storage.getItem(key);
    tabA.send('Guru');
    await settle();
    assert.equal(storage.getItem(key), before);
    assert.equal(tabA.get('entry').value, 'Guru');

    const reloaded = launch({storage, session});
    assert.equal(entryLabel(reloaded), entryLabel(tabB));
    assert.equal(reloaded.get('entry').value, '', other);
    assert.match(reloaded.get('old-drafts').text, /Jawaban 1 dari 3.*Guru/s);
    reloaded.type('Ketikan baru');
    const again = launch({storage, session});
    assert.equal(again.get('entry').value, 'Ketikan baru');
    assert.match(again.get('old-drafts').text, /Guru/);
    again.click('Salin draf');
    await settle();
    assert.deepEqual(again.copied, ['Guru']);
    again.click('Hapus draf');
    assert.equal(again.get('old-drafts').text, '');
    assert.equal(again.get('entry').value, 'Ketikan baru');
    const last = launch({storage, session});
    assert.equal(last.get('entry').value, 'Ketikan baru');
    assert.equal(last.get('old-drafts').text, '');
  }
});

test('draf revisi tetap di kolom bila tab lain hanya mengubah status task', () => {
  const {item, storage} = workspace();
  const session = memory();
  launch({storage, session}).type('Tambah fitur Perpustakaan');
  const other = launch({storage});
  other.tab(3);
  other.get('task-' + item.plan.tasks[0].id).events.change({target: {value: '2'}});
  const reloaded = launch({storage, session});
  assert.equal(reloaded.get('entry').value, 'Tambah fitur Perpustakaan');
  assert.equal(reloaded.get('old-drafts').text, '');
});

test('draf sesi lama tanpa metadata dipertahankan dan tidak diisikan otomatis', () => {
  const {item, storage} = workspace();
  const session = memory(JSON.stringify([[item.id, 'Draf sesi lama'], ['plan-lain', 'Draf plan lain']]), 'rancang.drafts.v1');
  const ui = launch({storage, session});
  assert.equal(ui.get('entry').value, '');
  assert.match(ui.get('old-drafts').text, /Draf sesi lama/);
  ui.type('Ketikan baru');
  assert.deepEqual(JSON.parse(session.getItem('rancang.drafts.v1')).map(([id, text]) => [id, text]),
    [[item.id, 'Draf sesi lama'], ['plan-lain', 'Draf plan lain'], [item.id, 'Ketikan baru']]);
});

test('status satu task kembali ke nilai awal di model, kartu, dan dialog saat gagal disimpan', () => {
  for (const initial of [0, 1, 3]) for (const inDialog of [false, true]) for (const conflict of [false, true]) {
    const {item} = workspace();
    const [task] = item.plan.tasks;
    task.status = initial;
    const storage = memory(JSON.stringify({projects: [item], activeId: item.id}));
    const ui = launch({storage});
    ui.tab(3);
    if (inDialog) ui.get('open-' + task.id).events.click({});
    const control = inDialog ? ui.get('dialog-body').all(node => node.attrs['aria-label'] === 'Status task')[0]
      : ui.get('task-' + task.id);
    if (conflict) launch({storage}).get('new').events.click();
    else storage.full = true;
    const before = storage.getItem(key);
    const change = () => {
      control.value = '2';
      control.events.change({target: control});
    };
    change();
    const name = [initial, inDialog, conflict].join(' ');
    assert.equal(storage.getItem(key), before, name);
    assert.equal(Number(control.value), initial, name);
    assert.equal(Number(ui.get('task-' + task.id).value), initial, name);
    const columns = ui.root.all(node => node.className === 'column').map(node => node.text);
    assert.ok(columns[2].startsWith('Selesai 0'), name);
    assert.match(ui.get('notice').text, conflict ? /Konflik/ : /dikembalikan/);
    ui.get('dialog').close();
    ui.send('tambah fitur: Pengingat');
    assert.match(ui.get('dialog-body').text, initial ? /Semua progres pada 1 task/ : /Belum ada progres task/, name);
    ui.get('dialog').close();
    if (conflict) continue;
    storage.full = false;
    change();
    assert.equal(saved(storage).projects[0].plan.tasks[0].status, 2, name);
  }
});

test('plan belum tersimpan bertahan melewati reload berulang selama migrasi v1 tertunda', async () => {
  const link = '#idea=Proyek&mode=chat';
  for (const fromLink of [false, true]) {
    const {item, raw} = oldWorkspace();
    const storage = memory(raw, oldKey);
    const session = memory();
    storage.full = true;
    let ui = launch({storage, session, hash: fromLink ? link : ''});
    if (!fromLink) ui.get('new').events.click();
    ui.type(' Draf unik ');
    ui.send(' Draf unik ');
    await settle();
    const label = entryLabel(ui);
    const [{id}] = unsavedItems(session);
    const reload = () => {
      ui = launch({storage, session, hash: ui.location.hash});
      assert.equal(ui.get('entry').value, ' Draf unik ');
      assert.equal(entryLabel(ui), label);
      assert.equal(storage.getItem(oldKey), raw);
    };
    const expectWaiting = () => {
      assert.deepEqual(unsavedItems(session).map(p => p.id), [id]);
      assert.equal(ui.location.hash, fromLink ? link : '');
      assert.ok(ui.get('unsaved'));
    };
    for (let round = 0; round < 3; round++) {
      reload();
      expectWaiting();
      assert.equal(storage.getItem(key), null);
    }

    // Ruang hanya cukup untuk migrasi, belum untuk plan yang dititipkan.
    storage.full = false;
    storage.limit = raw.length * 2 + 20;
    reload();
    expectWaiting();
    assert.deepEqual(saved(storage).projects, [item]);

    storage.limit = Infinity;
    for (let round = 0; round < 2; round++) {
      reload();
      assert.deepEqual(saved(storage).projects.map(p => p.id), [item.id, id], 'tersimpan sekali dengan ID yang sama');
      assert.equal(saved(storage).activeId, id);
      assert.deepEqual(unsavedItems(session), []);
      assert.equal(ui.location.hash, '');
      assert.equal(ui.get('unsaved'), null);
    }
  }
});

test('migrasi v1 yang langsung berhasil saat reload tetap memulihkan plan yang dititipkan', () => {
  for (const hash of ['', '#idea=Proyek&mode=chat']) {
    const {item, raw} = oldWorkspace();
    const storage = memory(raw, oldKey);
    const session = memory();
    storage.full = true;
    const ui = launch({storage, session, hash});
    if (!hash) ui.get('new').events.click();
    ui.type('Draf unik');
    const [{id}] = unsavedItems(session);
    storage.full = false;
    const reloaded = launch({storage, session, hash: ui.location.hash});
    assert.deepEqual(saved(storage).projects.map(p => p.id), [item.id, id]);
    assert.equal(reloaded.get('entry').value, 'Draf unik');
    assert.equal(reloaded.location.hash, '');
    assert.equal(storage.getItem(oldKey), raw);
  }
});

test('ganti nama hanya berlaku setelah tersimpan dan ketikannya dapat dicoba ulang', () => {
  for (const conflict of [false, true]) {
    const {item} = workspace();
    item.plan.tasks[0].status = 1;
    const storage = memory(JSON.stringify({projects: [item], activeId: item.id}));
    const ui = launch({storage});
    ui.get('library').events.click();
    const body = ui.get('dialog-body');
    const input = body.querySelector('input');
    const form = body.querySelector('form');
    const submit = () => form.events.submit({preventDefault() {}});
    if (conflict) launch({storage}).get('new').events.click();
    else storage.full = true;
    const before = storage.getItem(key);
    const name = 'Nama yang gagal disimpan';
    input.value = name;
    submit();
    assert.equal(storage.getItem(key), before);
    assert.equal(ui.get('current').text, item.title);
    assert.equal(ui.get('dialog').open, true);
    assert.equal(body.querySelector('input'), input, 'kolom nama tidak dibuat ulang');
    assert.equal(input.value, name);
    assert.match(ui.get('notice').text, conflict ? /Konflik/ : /Nama belum disimpan/);
    ui.tab(1);
    ui.tab(0);
    assert.ok(ui.get('view').text.includes(item.title));
    assert.ok(!ui.get('view').text.includes(name), 'judul plan di model tidak ikut berubah');
    if (conflict) continue;

    storage.full = false;
    submit();
    assert.equal(ui.get('current').text, name);
    assert.match(ui.get('notice').text, /Nama plan disimpan/);
    assert.deepEqual(saved(storage).projects, [{...item, title: name, plan: {...item.plan, title: name}}]);
    ui.get('dialog').close();
    ui.tab(3);
    ui.get('task-' + item.plan.tasks[1].id).events.change({target: {value: '2'}});
    const [project] = saved(storage).projects;
    assert.deepEqual(project.plan.tasks.slice(0, 2).map(t => t.status), [1, 2], 'task tetap terhubung setelah ganti nama');
    assert.equal(launch({storage}).get('current').text, name);
  }
});

const statusPaths = {
  kartu(ui, id) {
    ui.tab(3);
    ui.get('task-' + id).events.change({target: {value: '2'}});
  },
  dialog(ui, id) {
    ui.tab(3);
    ui.get('open-' + id).events.click({});
    ui.get('dialog-body').all(node => node.attrs['aria-label'] === 'Status task')[0].events.change({target: {value: '2'}});
    ui.get('dialog').close();
  },
  massal(ui) {
    ui.tab(3);
    ui.get('pick-all').events.change({target: {checked: true}});
    ui.get('bulk-status').value = '2';
    ui.click('Ubah status');
    ui.get('bulk-apply').events.click({});
  }
};
const doneCount = item => item.plan.tasks.filter(t => t.status === 2).length;
const doneColumn = ui => ui.root.all(node => node.className === 'column')[2].text;

test('status yang dibatalkan tidak ikut dititipkan ke sesi atau tersimpan setelah reload', () => {
  for (const [path, change] of Object.entries(statusPaths)) for (const conflict of [false, true]) for (const sessionFull of [false, true]) {
    const name = [path, conflict, sessionFull].join(' ');
    const [storage, session] = [memory(), memory()];
    storage.full = true;
    const ui = launch({storage, session, hash: '#template=sekolah'});
    ui.click('Duplikasi plan');
    const [{id, plan}] = unsavedItems(session);
    if (conflict) {
      storage.full = false;
      launch({storage}).get('new').events.click();
    }
    session.full = sessionFull;
    const before = storage.getItem(key);
    const snapshot = session.getItem('rancang.unsaved.v1');
    change(ui, plan.tasks[0].id);
    assert.equal(storage.getItem(key), before, name);
    assert.equal(session.getItem('rancang.unsaved.v1'), snapshot, name);
    assert.equal(doneCount(unsavedItems(session)[0]), 0, name);
    assert.match(ui.get('notice').text, conflict ? /Konflik/ : /dikembalikan|dibatalkan/, name);
    ui.tab(0);
    ui.tab(3);
    assert.ok(doneColumn(ui).startsWith('Selesai 0'), name);

    storage.full = session.full = false;
    const reloaded = launch({storage, session});
    const restored = () => saved(storage).projects.find(p => p.id === id);
    assert.deepEqual(restored().plan, plan, name);
    assert.deepEqual(unsavedItems(session), []);
    reloaded.tab(3);
    assert.ok(doneColumn(reloaded).startsWith('Selesai 0'), name);
    change(reloaded, plan.tasks[0].id);
    assert.equal(doneCount(restored()), path === 'massal' ? plan.tasks.length : 1, name);
  }
});

test('urungkan massal yang gagal disimpan tidak mengubah sesi, penyimpanan, atau status', () => {
  for (const conflict of [false, true]) for (const sessionFull of [false, true]) {
    const {item, storage} = workspace();
    const session = memory();
    const total = item.plan.tasks.length;
    const ui = launch({storage, session});
    statusPaths.massal(ui);
    assert.equal(doneCount(saved(storage).projects[0]), total);
    if (conflict) launch({storage}).get('new').events.click();
    else storage.full = true;
    session.full = sessionFull;
    const [before, snapshot] = [storage.getItem(key), session.getItem('rancang.unsaved.v1')];
    ui.click('Urungkan perubahan massal');
    assert.equal(storage.getItem(key), before);
    assert.equal(session.getItem('rancang.unsaved.v1'), snapshot);
    ui.tab(0);
    ui.tab(3);
    assert.ok(doneColumn(ui).startsWith('Selesai ' + total));
    storage.full = session.full = false;
    launch({storage, session});
    assert.equal(doneCount(saved(storage).projects[0]), total);
    if (conflict) continue;
    ui.click('Urungkan perubahan massal');
    assert.equal(doneCount(saved(storage).projects[0]), 0);
  }
});

const draftsKey = 'rancang.drafts.v1';
const longText = 'Teks terbaru '.repeat(50);
const draftTexts = session => JSON.parse(session.getItem(draftsKey) ?? '[]').map(([, text]) => text);
function copySession(session) {
  const copy = memory();
  for (const name of ['rancang.unsaved.v1', draftsKey]) if (session.getItem(name) !== null) copy.setItem(name, session.getItem(name));
  return copy;
}

test('ketikan yang gagal dititipkan diperingatkan sampai kuota sesi pulih', async () => {
  for (const fromLink of [false, true]) for (const recovery of ['ketik', 'coba simpan lagi']) {
    const [storage, session] = [memory(), memory()];
    storage.full = true;
    const ui = launch({storage, session, hash: fromLink ? '#idea=Proyek&mode=chat' : ''});
    if (!fromLink) ui.get('new').events.click();
    const [{id}] = unsavedItems(session);
    ui.type('Draf awal');
    assert.equal(ui.get('draft-warning').text, '');
    assert.equal(ui.get('copy-draft').hidden, true);
    assert.match(ui.get('unsaved').text, /Plan dan drafnya dipulihkan/);
    assert.equal(ui.leave(), false);

    session.limit = session.getItem('rancang.unsaved.v1').length + session.getItem(draftsKey).length + 150;
    const entry = ui.get('entry');
    ui.type(longText);
    const expectWarning = () => {
      assert.equal(ui.get('entry').value, longText);
      assert.match(ui.get('draft-warning').text, /tidak akan dipulihkan.*Salin teksnya sebelum memuat ulang/);
      assert.equal(ui.get('draft-warning').attrs.role, 'status');
      assert.doesNotMatch(ui.get('unsaved').text, /drafnya dipulihkan/);
      assert.equal(ui.get('copy-draft').hidden, false);
      assert.equal(ui.leave(), true);
      assert.deepEqual(draftTexts(session), ['Draf awal'], 'draf lama di sesi tidak dihapus');
    };
    expectWarning();
    assert.equal(ui.get('entry'), entry, 'kolom tidak dibuat ulang saat mengetik');
    ui.click('Salin ketikan terbaru');
    await settle();
    assert.deepEqual(ui.copied, [longText]);
    ui.click('Coba simpan lagi');
    expectWarning();
    const early = launch({storage, session: copySession(session), hash: ui.location.hash});
    assert.equal(early.get('entry').value, 'Draf awal');

    session.limit = Infinity;
    if (recovery === 'ketik') ui.type(longText);
    else ui.click('Coba simpan lagi');
    assert.equal(ui.get('draft-warning').text, '');
    assert.equal(ui.get('copy-draft').hidden, true);
    assert.match(ui.get('unsaved').text, /Plan dan drafnya dipulihkan/);
    assert.equal(ui.leave(), false);
    assert.deepEqual(draftTexts(session), [longText]);
    storage.full = false;
    const reloaded = launch({storage, session, hash: ui.location.hash});
    assert.equal(reloaded.get('entry').value, longText);
    assert.deepEqual(saved(storage).projects.map(p => p.id), [id]);
    assert.deepEqual(unsavedItems(session), []);
  }
});

test('plan yang akhirnya tersimpan melegakan sesi sehingga draf tertunda ikut dititipkan', () => {
  const [storage, session] = [memory(), memory()];
  storage.full = true;
  const ui = launch({storage, session, hash: '#template=sekolah'});
  ui.click('Duplikasi plan');
  session.limit = session.getItem('rancang.unsaved.v1').length + 100;
  ui.type(longText);
  assert.match(ui.get('draft-warning').text, /tidak akan dipulihkan/);
  storage.full = false;
  ui.click('Coba simpan lagi');
  assert.equal(ui.get('unsaved'), null);
  assert.equal(ui.get('draft-warning').text, '');
  assert.equal(ui.get('entry').value, longText);
  assert.deepEqual(draftTexts(session), [longText]);
  assert.equal(launch({storage, session}).get('entry').value, longText);
});

test('draf yang muat tetap diperingatkan bila plan pemiliknya gagal dititipkan', () => {
  const [storage, session] = [memory(), memory()];
  storage.full = true;
  session.limit = 500;
  const ui = launch({storage, session, hash: '#template=sekolah'});
  ui.click('Duplikasi plan');
  ui.type('Tambah fitur Kantin');
  assert.deepEqual(draftTexts(session), ['Tambah fitur Kantin']);
  assert.match(ui.get('unsaved').text, /Salin masukanmu sebelum memuat ulang/);
  assert.match(ui.get('draft-warning').text, /tidak akan dipulihkan/);
  session.limit = Infinity;
  ui.type('Tambah fitur Kantin sehat');
  assert.equal(unsavedItems(session).length, 1);
  assert.equal(ui.get('draft-warning').text, '');
  assert.match(ui.get('unsaved').text, /Plan dan drafnya dipulihkan/);
});

test('plan tersimpan juga memperingatkan saat sesi gagal tanpa menghapus draf plan lain', () => {
  const {item} = workspace();
  const other = Model.fork(Model.sample());
  const storage = memory(JSON.stringify({projects: [item, other], activeId: other.id}));
  const session = memory();
  const ui = launch({storage, session});
  const show = title => {
    ui.get('library').events.click();
    ui.click(title, ui.get('dialog-body'));
  };
  ui.type('Draf proyek lain');
  show(item.title);
  session.full = true;
  ui.type(longText);
  assert.equal(ui.get('unsaved'), null);
  assert.match(ui.get('draft-warning').text, /^Ketikan terbaru belum tersimpan/);
  assert.deepEqual(draftTexts(session), ['Draf proyek lain']);

  show(other.title);
  assert.equal(ui.get('entry').value, 'Draf proyek lain');
  assert.match(ui.get('draft-warning').text, /^Draf terbaru di /);
  assert.ok(ui.get('draft-warning').text.includes(item.title));
  assert.equal(ui.get('copy-draft').hidden, true);
  show('Contoh: Dashboard Toko');
  assert.equal(ui.leave(), true, 'contoh baca saja tetap menahan penutupan tab');

  show(item.title);
  assert.equal(ui.get('entry').value, longText);
  session.full = false;
  ui.type(longText);
  assert.equal(ui.get('draft-warning').text, '');
  assert.equal(ui.leave(), false);
  assert.deepEqual(draftTexts(session).sort(), ['Draf proyek lain', longText]);
  const reloaded = launch({storage, session});
  assert.equal(reloaded.get('entry').value, longText);
});

const priorityBadges = ui => ui.root.all(node => /^priority p/.test(node.className ?? '')).map(node => node.text);
const cardTitles = ui => ui.root.all(node => node.className === 'task-title').map(node => node.text);
const priorityControl = ui => ui.get('dialog-body').all(node => node.attrs['aria-label'] === 'Prioritas task')[0];
function setInDialog(ui, id, value) {
  ui.tab(3);
  ui.get('open-' + id).events.click({});
  const control = priorityControl(ui);
  control.value = value;
  control.events.change({target: control});
  return control;
}

test('prioritas dari detail task tampil di kanban dan daftar, dapat disaring dan diurutkan, serta bertahan', () => {
  const {item, storage} = workspace();
  const [first, , third] = item.plan.tasks;
  const ui = launch({storage});
  setInDialog(ui, first.id, '2');
  ui.get('dialog').close();
  setInDialog(ui, third.id, '0');
  ui.get('dialog').close();
  const values = () => saved(storage).projects[0].plan.tasks.map(t => t.priority);
  assert.deepEqual(values().slice(0, 3), [2, undefined, 0]);
  const reloaded = launch({storage});
  reloaded.tab(3);
  for (const view of ['Kanban', 'Daftar']) {
    reloaded.click(view, reloaded.get('view'));
    const badges = priorityBadges(reloaded);
    assert.deepEqual([...badges].sort(), ['Prioritas Rendah', 'Prioritas Utama'], view + ': prioritas Normal tidak ditulis di kartu');
  }
  choose(reloaded, 'task-order', '1');
  assert.equal(cardTitles(reloaded)[0], third.title);
  assert.equal(cardTitles(reloaded).at(-1), first.title);
  choose(reloaded, 'task-order', '2');
  assert.deepEqual(cardTitles(reloaded), Model.sortTasks(item.plan.tasks, 2).map(t => t.title));
  choose(reloaded, 'priority-filter', '0');
  assert.deepEqual(cardTitles(reloaded), [third.title]);
  reloaded.click('Hapus filter');
  assert.equal(cardTitles(reloaded).length, item.plan.tasks.length);
});

test('prioritas yang gagal disimpan dikembalikan sebelum dititipkan ke sesi', () => {
  for (const bulk of [false, true]) for (const conflict of [false, true]) {
    const [storage, session] = [memory(), memory()];
    storage.full = true;
    const ui = launch({storage, session, hash: '#template=sekolah'});
    ui.click('Duplikasi plan');
    const [{id, plan}] = unsavedItems(session);
    if (conflict) {
      storage.full = false;
      launch({storage}).get('new').events.click();
    }
    const [before, snapshot] = [storage.getItem(key), session.getItem('rancang.unsaved.v1')];
    if (bulk) {
      ui.tab(3);
      ui.get('pick-all').events.change({target: {checked: true}});
      ui.click('Ubah prioritas');
      ui.get('bulk-apply').events.click({});
    } else assert.equal(Number(setInDialog(ui, plan.tasks[0].id, '0').value), 1);
    const name = [bulk, conflict].join(' ');
    assert.equal(storage.getItem(key), before, name);
    assert.equal(session.getItem('rancang.unsaved.v1'), snapshot, name);
    assert.ok(priorityBadges(ui).every(text => text === 'Prioritas Normal'), name);
    assert.match(ui.get('notice').text, conflict ? /Konflik/ : /dikembalikan|dibatalkan/);
    storage.full = false;
    launch({storage, session});
    assert.deepEqual(saved(storage).projects.find(p => p.id === id).plan, plan, name);
  }
});

test('prioritas massal hanya mengenai task yang terlihat dan dapat diurungkan', () => {
  const {item, storage} = workspace();
  const ui = launch({storage});
  ui.tab(3);
  ui.get('search-tasks').events.input({target: {value: 'tenggat'}});
  ui.get('pick-all').events.change({target: {checked: true}});
  ui.get('bulk-priority').value = '0';
  ui.click('Ubah prioritas');
  assert.match(ui.get('dialog-title').text, /^Ubah prioritas \d+ task/);
  ui.get('bulk-apply').events.click({});
  const {plan} = saved(storage).projects[0];
  assert.deepEqual(plan.tasks.filter(t => t.priority === 0), Model.filterTasks(plan, {query: 'tenggat'}));
  ui.click('Urungkan perubahan massal');
  assert.match(ui.get('notice').text, /prioritas sebelumnya/);
  assert.deepEqual(saved(storage).projects[0].plan, item.plan);
});

test('contoh baca saja menampilkan prioritas tanpa kontrol perubahan', () => {
  const storage = memory();
  const ui = launch({storage, hash: '#contoh'});
  ui.tab(3);
  assert.equal(cardTitles(ui).length, 65);
  const {tasks} = Model.sample().plan;
  assert.equal(priorityBadges(ui).length, tasks.filter(task => Model.priorityOf(task) !== 1).length);
  ui.get('open-' + tasks.find(task => Model.priorityOf(task) === 1).id).events.click({});
  assert.match(ui.get('dialog-body').text, /PrioritasNormal/);
  assert.equal(priorityControl(ui), undefined);
  assert.equal(ui.get('bulk-priority'), null);
  assert.equal(storage.writes, 0);
});

const zoomText = (ui, name) => ui.root.all(node => node.attrs['aria-label'] === 'Zoom ' + name)[0].all(node => node.tag === 'output')[0].text;
const press = (ui, label) => ui.root.all(node => node.attrs['aria-label'] === label)[0].events.click({});

test('tiga diagram PRD punya zoom terpisah, detail node, dan hubungan dalam teks', () => {
  const {item, storage} = workspace();
  for (const [plan, ui] of [[Model.sample().plan, launch({hash: '#contoh'})], [item.plan, launch({storage})]]) {
    ui.tab(1);
    const names = ['diagram alur pengguna', 'diagram arsitektur', 'diagram skema data'];
    press(ui, 'Perbesar ' + names[0]);
    press(ui, 'Perkecil ' + names[2]);
    press(ui, 'Perbesar dokumen');
    assert.deepEqual(names.map(name => zoomText(ui, name)), ['120%', '100%', '80%']);
    assert.equal(zoomText(ui, 'dokumen'), '110%');
    ui.tab(2);
    ui.tab(1);
    assert.deepEqual(names.map(name => zoomText(ui, name)), ['120%', '100%', '80%'], 'zoom bertahan saat pindah tab');
    press(ui, 'Paskan ' + names[0]);
    press(ui, 'Atur ulang ' + names[2]);
    assert.deepEqual(names.map(name => zoomText(ui, name)), ['100%', '100%', '100%']);

    for (const {key: name, nodes, edges} of Model.diagrams(plan)) {
      const view = ui.get('diagram-' + name);
      assert.equal(view.all(node => node.className?.startsWith('map-node')).length, nodes.length);
      assert.equal(view.all(node => node.attrs.class === 'arrow').length, edges.length);
      assert.equal(view.all(node => node.tag === 'li').length, edges.length);
    }
    ui.get('diagram-alur-langkah-0').events.click({});
    assert.equal(ui.get('diagram-alur-langkah-0').getAttribute('aria-pressed'), 'true');
    assert.ok(ui.get('diagram-detail-alur').text.includes(plan.pages[0]));
    const [feature] = plan.features;
    const entity = Model.diagrams(plan).find(entry => entry.key === 'skema').nodes.find(node => plan.schema || node.feature === feature.id);
    ui.get('diagram-skema-' + entity.id).events.click({});
    assert.ok(ui.get('diagram-detail-skema').text.includes(entity.label));
    // Kotak tabel dari skema tidak mewakili satu fitur, jadi tidak menawarkan pintasan task.
    if (plan.schema) continue;
    ui.click('Lihat task fitur ini', ui.get('diagram-detail-skema'));
    assert.equal(ui.get('feature-filter').value, feature.id);
  }
});

test('Ringkasan menampilkan tiga dokumen, langkah berikutnya, dan ringkasan yang siap disalin', async () => {
  const {item, storage} = workspace();
  item.plan.tasks[0].status = 2;
  storage.setItem(key, JSON.stringify({projects: [item], activeId: item.id}));
  const ui = launch({storage});
  const total = item.plan.tasks.length;
  for (const [name, tab] of [['prd', 1], ['roadmap', 2], ['task', 3]]) {
    ui.tab(0);
    ui.get('dokumen-' + name).events.click({});
    assert.equal(ui.get('tab-' + tab).getAttribute('aria-selected'), 'true');
  }
  assert.equal(cardTitles(ui).length, total);
  ui.tab(0);
  const names = Model.phaseNames(item.plan);
  for (const section of Model.sections) assert.ok(ui.get('dokumen-prd').text.includes(section));
  for (const name of names) assert.ok(ui.get('dokumen-roadmap').text.includes(name));
  assert.match(ui.get('dokumen-task').text, new RegExp('Berjalan1/' + total));
  assert.ok(ui.get('view').text.includes('Task berikutnya' + Model.nextTask(item.plan).title));
  ui.get('copy-summary').events.click({});
  await settle();
  assert.deepEqual(ui.copied, [Model.bundleFiles(item.plan)['ringkasan.md']]);
});

test('roadmap menampilkan tujuan, syarat selesai, dan fitur tiap fase, lalu membuka task yang sesuai', async () => {
  const {item, storage} = workspace();
  for (const task of item.plan.tasks) if (task.phase === 0) task.status = 2;
  storage.setItem(key, JSON.stringify({projects: [item], activeId: item.id}));
  const ui = launch({storage});
  ui.tab(2);
  const roadmap = Model.roadmapOf(item.plan);
  roadmap.forEach(({name, goal, exit}, index) => {
    const card = ui.get('phase-' + index);
    for (const text of [name, goal, ...exit]) assert.ok(card.text.includes(text), text);
    assert.equal(card.getAttribute('aria-current'), index === 1 ? 'step' : null);
  });
  // Fase yang sudah selesai tidak menawarkan prompt lagi.
  assert.equal(ui.get('phase-0').all(node => node.text === 'Pratinjau prompt fase').length, 0);
  const inPhase = item.plan.tasks.filter(task => task.phase === 1);
  ui.click('Lihat task fase', ui.get('phase-1'));
  assert.equal(cardTitles(ui).length, inPhase.length);
  ui.tab(2);
  const [feature] = item.plan.features.filter(entry => inPhase.some(task => task.feature === entry.id));
  const own = inPhase.filter(task => task.feature === feature.id).length;
  ui.click(feature.name + '0/' + own + ' task selesai', ui.get('phase-1'));
  assert.equal(ui.get('feature-filter').value, feature.id);
  assert.equal(ui.get('phase-filter').value, '1');
  assert.equal(cardTitles(ui).length, own);
  ui.tab(2);
  ui.get('copy-roadmap').events.click({});
  await settle();
  assert.deepEqual(ui.copied, [Model.bundleFiles(item.plan)['roadmap.md']]);
});

test('detail task memuat deskripsi, kriteria, dan pendahulunya, dan semuanya bisa diubah', () => {
  const {item, storage} = workspace();
  const waiting = item.plan.tasks.find(task => task.after?.length);
  const before = item.plan.tasks.find(task => task.id === waiting.after[0]);
  const ui = launch({storage});
  ui.tab(3);
  const [card] = ui.root.all(node => node.tag === 'article' && node.text.includes(waiting.title));
  assert.match(card.text, new RegExp('Menunggu ' + waiting.after.length + ' task'));
  ui.get('open-' + waiting.id).events.click({});
  const body = ui.get('dialog-body');
  for (const text of [waiting.description, ...waiting.acceptance, Model.layers[waiting.layer], Model.sizes[waiting.size], before.title]) {
    assert.ok(body.text.includes(text), text);
  }
  ui.click(before.title, body);
  assert.ok(ui.get('dialog-body').text.startsWith(before.title), 'pendahulu terbuka dari detail task');

  ui.get('open-' + waiting.id).events.click({});
  ui.get('edit-task').events.click({});
  assert.equal(ui.get('task-description').value, waiting.description);
  assert.equal(ui.get('task-criteria').value, waiting.acceptance.join('\n'));
  ui.get('task-description').value = 'Ditulis ulang.';
  ui.get('task-criteria').value = 'Satu\n\n  Dua  ';
  ui.get('task-layer').value = '';
  ui.get('task-size').value = '2';
  ui.get('task-form').events.submit({preventDefault() {}});
  const stored = saved(storage).projects[0].plan.tasks.find(task => task.id === waiting.id);
  assert.equal(stored.description, 'Ditulis ulang.');
  assert.deepEqual(stored.acceptance, ['Satu', 'Dua']);
  assert.equal(stored.layer, undefined);
  assert.equal(stored.size, 2);
  assert.deepEqual(stored.after, waiting.after);
});

const statusInDialog = ui => ui.get('dialog-body').all(node => node.attrs['aria-label'] === 'Status task')[0];
const hasUndo = ui => ui.buttons().includes('Urungkan perubahan massal');

test('ubah manual prioritas bolak-balik di detail task tidak diurungkan oleh urungkan massal, termasuk setelah reload', () => {
  const storage = memory();
  const ui = launch({storage, hash: '#template=sekolah'});
  ui.click('Duplikasi plan');
  ui.tab(3);
  const [{plan}] = saved(storage).projects;
  assert.equal(plan.tasks.length, 36);
  ui.get('pick-all').events.change({target: {checked: true}});
  ui.get('bulk-priority').value = '0';
  ui.click('Ubah prioritas');
  ui.get('bulk-apply').events.click({});

  const [first] = plan.tasks;
  ui.get('open-' + first.id).events.click({});
  const control = priorityControl(ui);
  control.value = '2';
  control.events.change({target: control});
  control.value = '0';
  control.events.change({target: control});
  ui.get('dialog').close();

  ui.click('Urungkan perubahan massal');
  const check = tasks => {
    assert.equal(tasks.find(t => t.id === first.id).priority, 0);
    assert.equal(tasks.filter(t => Model.priorityOf(t) === 0).length, 1);
    assert.equal(tasks.filter(t => Model.priorityOf(t) === 1).length, 35);
    assert.equal(tasks.filter(t => Model.priorityOf(t) === 2).length, 0);
  };
  check(saved(storage).projects[0].plan.tasks);
  const reloaded = launch({storage});
  reloaded.tab(3);
  assert.deepEqual(priorityBadges(reloaded), ['Prioritas Utama']);
  check(saved(storage).projects[0].plan.tasks);
});

test('ubah manual status bolak-balik di kartu dan detail tidak diurungkan oleh urungkan massal, termasuk setelah reload', () => {
  for (const inDialog of [false, true]) {
    const storage = memory();
    const ui = launch({storage, hash: '#template=sekolah'});
    ui.click('Duplikasi plan');
    ui.tab(3);
    const [first] = saved(storage).projects[0].plan.tasks;
    ui.get('pick-all').events.change({target: {checked: true}});
    ui.get('bulk-status').value = '2';
    ui.click('Ubah status');
    ui.get('bulk-apply').events.click({});

    if (inDialog) {
      ui.get('open-' + first.id).events.click({});
      const control = statusInDialog(ui);
      control.value = '1';
      control.events.change({target: control});
      control.value = '2';
      control.events.change({target: control});
      ui.get('dialog').close();
    } else {
      for (const next of ['1', '2']) {
        const control = ui.get('task-' + first.id);
        control.value = next;
        control.events.change({target: control});
      }
    }

    ui.click('Urungkan perubahan massal');
    const tasks = saved(storage).projects[0].plan.tasks;
    assert.equal(tasks.find(t => t.id === first.id).status, 2, String(inDialog));
    assert.equal(tasks.filter(t => t.status === 2).length, 1, String(inDialog));
    assert.equal(tasks.filter(t => t.status === 0).length, 35, String(inDialog));
    const reloaded = launch({storage});
    reloaded.tab(3);
    assert.ok(doneColumn(reloaded).startsWith('Selesai 1'), String(inDialog));
  }
});

test('lastBulk tidak terhapus saat ubah manual gagal, field lain, atau nilai sama, dan tombol urungkan hilang bila kosong', () => {
  // Gagal simpan: ID tetap ada di lastBulk sehingga urungkan tetap mengembalikan setelah ruang pulih.
  for (const field of ['priority', 'status']) {
    const {item, storage} = workspace();
    const [first] = item.plan.tasks;
    const ui = launch({storage});
    ui.tab(3);
    ui.get('choose-' + first.id).events.change({target: {checked: true}});
    if (field === 'priority') {
      ui.get('bulk-priority').value = '0';
      ui.click('Ubah prioritas');
    } else {
      ui.get('bulk-status').value = '2';
      ui.click('Ubah status');
    }
    ui.get('bulk-apply').events.click({});
    assert.equal(hasUndo(ui), true, field);

    storage.full = true;
    ui.get('open-' + first.id).events.click({});
    const control = field === 'priority' ? priorityControl(ui) : statusInDialog(ui);
    control.value = field === 'priority' ? '2' : '1';
    control.events.change({target: control});
    ui.get('dialog').close();
    assert.equal(hasUndo(ui), true, field + ' gagal simpan');

    // Nilai sama tidak menghapus ID dari lastBulk.
    storage.full = false;
    ui.get('open-' + first.id).events.click({});
    const same = field === 'priority' ? priorityControl(ui) : statusInDialog(ui);
    same.value = field === 'priority' ? '0' : '2';
    same.events.change({target: same});

    // Field lain tidak menghapus ID dari lastBulk.
    const other = field === 'priority' ? statusInDialog(ui) : priorityControl(ui);
    other.value = field === 'priority' ? '1' : '2';
    other.events.change({target: other});
    ui.get('dialog').close();
    assert.equal(hasUndo(ui), true, field + ' nilai sama & field lain');

    ui.click('Urungkan perubahan massal');
    const stored = saved(storage).projects[0].plan.tasks[0];
    if (field === 'priority') {
      assert.equal(Model.priorityOf(stored), 1);
      assert.equal(stored.status, 1, 'perubahan field lain tetap terjaga');
    } else {
      assert.equal(stored.status, 0);
      assert.equal(Model.priorityOf(stored), 2, 'perubahan field lain tetap terjaga');
    }

    // Undo kosong dibersihkan ketika satu-satunya task diubah manual ke nilai berbeda.
    ui.get('choose-' + first.id).events.change({target: {checked: true}});
    if (field === 'priority') {
      ui.get('bulk-priority').value = '0';
      ui.click('Ubah prioritas');
    } else {
      ui.get('bulk-status').value = '2';
      ui.click('Ubah status');
    }
    ui.get('bulk-apply').events.click({});
    assert.equal(hasUndo(ui), true);
    ui.get('open-' + first.id).events.click({});
    const clear = field === 'priority' ? priorityControl(ui) : statusInDialog(ui);
    clear.value = field === 'priority' ? '2' : '1';
    clear.events.change({target: clear});
    ui.get('dialog').close();
    assert.equal(hasUndo(ui), false, field + ' undo kosong dibersihkan');
  }
});

test('isolasi v3: migrasi baca saja memilih v2 lebih dulu daripada v1, dan rollback versi lama yang menulis ulang v2 tidak membuang prioritas v3', () => {
  const fromV2 = Model.fork(Model.template('sekolah'));
  fromV2.title = 'Portal Sekolah v2';
  fromV2.plan.tasks[0].status = 3;
  const fromV1 = Model.fork(Model.sample());
  fromV1.title = 'Toko Lama v1';
  const rawV2 = JSON.stringify({projects: [fromV2], activeId: fromV2.id});
  const rawV1 = JSON.stringify({projects: [fromV1], activeId: fromV1.id});

  const storage = memory(rawV2, v2Key);
  storage.setItem(oldKey, rawV1);
  const ui = launch({storage});
  assert.equal(ui.get('current').text, 'Portal Sekolah v2');
  assert.deepEqual(saved(storage), JSON.parse(rawV2));
  assert.equal(storage.getItem(v2Key), rawV2, 'v2 tidak pernah ditulis');
  assert.equal(storage.getItem(oldKey), rawV1, 'v1 tidak pernah ditulis');

  // Tetapkan prioritas di v3 lalu tambah plan baru.
  setInDialog(ui, fromV2.plan.tasks[0].id, '0');
  ui.get('dialog').close();
  setInDialog(ui, fromV2.plan.tasks[1].id, '2');
  ui.get('dialog').close();
  ui.get('new').events.click();
  const v3BeforeRollback = storage.getItem(key);

  // Tiru versi lama (rancang-sesi) yang membaca v2, membuang prioritas, lalu menulis ulang v2 dengan plan baru.
  const oldParsed = JSON.parse(storage.getItem(v2Key));
  for (const project of oldParsed.projects) for (const task of project.plan?.tasks ?? []) delete task.priority;
  oldParsed.projects.push({...Model.fresh(), title: 'Plan dari rollback v2'});
  const rewrittenV2 = JSON.stringify(oldParsed);
  storage.setItem(v2Key, rewrittenV2);

  // Muat ulang v3: prioritas dan daftar plan v3 tetap lengkap dan terisolasi dari v2.
  storage.written.length = 0;
  const reloaded = launch({storage});
  assert.equal(storage.getItem(key), v3BeforeRollback);
  assert.equal(storage.getItem(v2Key), rewrittenV2);
  const restored = saved(storage).projects.find(p => p.id === fromV2.id);
  assert.equal(restored.plan.tasks[0].priority, 0);
  assert.equal(restored.plan.tasks[1].priority, 2);
  assert.equal(saved(storage).projects.length, 2);
  reloaded.get('new').events.click();
  assert.equal(saved(storage).projects.length, 3);
  assert.ok(storage.written.every(name => name === key), 'hanya v3 yang ditulis');
});

test('migrasi v2 ke v3 tertunda saat penuh menjaga draf dan unsaved, serta mendeteksi tab lama yang menulis v2 saat migrasi v1', async () => {
  const {item, raw} = oldWorkspace();
  const storage = memory(raw, v2Key);
  const session = memory();
  storage.full = true;
  const ui = launch({storage, session});
  ui.get('new').events.click();
  ui.type('Draf migrasi v2');
  const [{id}] = unsavedItems(session);
  assert.equal(storage.getItem(key), null);
  assert.equal(storage.getItem(v2Key), raw);
  storage.full = false;
  const reloaded = launch({storage, session});
  assert.deepEqual(saved(storage).projects.map(p => p.id), [item.id, id]);
  assert.equal(reloaded.get('entry').value, 'Draf migrasi v2');
  assert.equal(storage.getItem(v2Key), raw);

  // Saat migrasi v1 -> v3 tertunda, tab v2 lama menulis v2 -> tab v3 menahan penulisan agar tidak menimpa data v2.
  const v1Store = memory(raw, oldKey);
  v1Store.limit = Math.floor(raw.length * 1.5);
  const pendingV3 = launch({storage: v1Store});
  assert.equal(v1Store.getItem(key), null);
  v1Store.limit = Infinity;
  const v2Data = JSON.stringify({projects: [item, {...Model.fresh(), title: 'Dari tab v2'}], activeId: item.id});
  v1Store.setItem(v2Key, v2Data);
  pendingV3.get('new').events.click();
  assert.match(pendingV3.get('notice').text, /Konflik/);
  assert.equal(v1Store.getItem(key), null);
  assert.equal(v1Store.getItem(v2Key), v2Data);
  assert.equal(v1Store.getItem(oldKey), raw);
  launch({storage: v1Store});
  assert.ok(saved(v1Store).projects.some(p => p.title === 'Dari tab v2'));
});

test('ruang-kerja.html hanya memuat skrip tema dan satu modul, patuh CSP', () => {
  assert.deepEqual([...workspaceHtml.matchAll(/<script\b[^>]*>/g)].map(match => match[0]),
    ['<script src="/tema.js">', '<script type="module" src="/src/client/workspace/main.ts">']);
  assert.doesNotMatch(workspaceHtml, /\son[a-z]+=|javascript:/i);
});

test('app.js menahan model lama yang tidak kompatibel sebelum menyentuh data dan pulih saat dimuat ulang dengan model baru', () => {
  const oldModel = {...Model};
  for (const name of ['roadmapOf', 'planDocuments', 'diagrams', 'priorities', 'taskOrders', 'priorityOf', 'setPriority', 'setPriorities', 'sortTasks']) {
    delete oldModel[name];
  }
  const missingStage = {...Model};
  delete missingStage.planDocuments;

  const batchModel = {...Model};
  delete batchModel.scopeLimit;
  const withoutProvider = {...Model};
  delete withoutProvider.supportsPlanProvider;
  const withoutSchema = {...Model};
  delete withoutSchema.supportsPlanSchema;
  for (const stale of [oldModel, missingStage, batchModel, withoutProvider, withoutSchema, undefined]) {
    const {item, raw} = oldWorkspace();
    const storage = memory(raw, v2Key);
    const session = memory(JSON.stringify([[item.id, 'Draf aman']]), draftsKey);
    const hash = '#idea=Proyek&mode=chat';
    storage.reads = storage.writes = session.reads = session.writes = 0;

    const ui = launch({storage, session, hash, model: stale});
    assert.equal(storage.reads, 0, 'tidak membaca localStorage saat model lama');
    assert.equal(storage.writes, 0, 'tidak menulis localStorage saat model lama');
    assert.equal(session.reads, 0, 'tidak membaca sessionStorage saat model lama');
    assert.equal(session.writes, 0, 'tidak menulis sessionStorage saat model lama');
    assert.equal(ui.location.hash, hash, 'hash tidak diubah sebelum muat ulang');
    assert.equal(ui.get('notice').hidden, false);
    assert.match(ui.get('notice').text, /muat ulang/i);
    assert.match(ui.get('view').text, /muat ulang/i);
    for (const id of ['new', 'library', 'download', 'share']) assert.equal(ui.get(id).disabled, true, id);
    ui.get('reload-app').events.click({});
    assert.equal(ui.reloads(), 1);

    // Transisi ke model baru setelah muat ulang: migrasi v2 -> v3, hash ide, dan draf lama bekerja normal.
    const next = launch({storage, session, hash: ui.location.hash, model: Model});
    assert.equal(saved(storage).projects.length, 2);
    assert.equal(saved(storage).projects[0].id, item.id);
    assert.equal(saved(storage).projects[1].idea, 'Proyek');
    assert.equal(storage.getItem(v2Key), raw);
    next.get('library').events.click();
    next.click(item.title, next.get('dialog-body'));
    assert.match(next.get('old-drafts').text, /Draf aman/);
  }
});

test('SandBase muncul setelah deteksi tanpa mengganti draf, lalu membuat dan merevisi melalui penyedia eksplisit', async () => {
  let resolveProviders;
  const availability = new Promise(resolve => { resolveProviders = resolve; });
  const storage = memory();
  const bodies = [];
  const plan = {...Model.offline('Portal sekolah'), source: 'ai', provider: 'sandbase'};
  const ui = launch({storage, hash: '#idea=Portal%20sekolah&mode=chat', providers: options => {
    assert.equal(options.cache, 'no-store');
    return availability;
  }, fetch: async (url, options) => {
    assert.equal(url, '/api/plan');
    const body = JSON.parse(options.body);
    bodies.push(body);
    if (bodies.length === 1) return {ok: false, status: 429, json: async () => ({error: 'Tunggu 8 detik.'})};
    return {ok: true, json: async () => ({...plan, version: body.previous ? 2 : 1})};
  }});
  const entry = ui.get('entry');
  const select = ui.get('generator');
  assert.equal(select.value, 'offline');
  assert.doesNotMatch(select.text, /SandBase/);
  ui.type('Guru dan staf');
  entry.focus();
  resolveProviders({ok: true, json: async () => ({sandbase: true})});
  await settle();
  assert.equal(ui.get('entry'), entry);
  assert.ok(entry.focused);
  assert.equal(entry.value, 'Guru dan staf');
  assert.equal(ui.get('generator'), select);
  assert.equal(select.value, 'offline');
  assert.match(select.text, /SandBase/);
  assert.doesNotMatch(select.text, /DeepSeek/);
  assert.equal(select.getAttribute('aria-describedby'), null);
  select.events.change({target: {value: 'sandbase'}});
  assert.equal(select.getAttribute('aria-describedby'), 'generator-note');
  assert.match(ui.get('generator-note').text, /SandBase, model DeepSeek V4.1 Flash/);
  assert.match(ui.get('generator-note').text, /SandBase.*Hindari data sensitif.*Tanpa batas harian, dengan jeda 8 detik antar permintaan yang berlaku bersama/);
  assert.doesNotMatch(ui.get('generator-note').text, /kuota|per hari|WITA/i);
  ui.send(entry.value);
  ui.send('Absensi kelas');
  ui.send('lewati');
  assert.equal(bodies.length, 0);
  ui.send('');
  await settle();
  assert.equal(bodies[0].provider, 'sandbase');
  assert.match(ui.get('chat-error').text, /Tunggu 8 detik/);
  assert.ok(ui.get('chat-error').focused);
  assert.doesNotMatch(ui.get('messages').text, /Tunggu 8 detik|periksa ruang lingkup/);
  const afterError = launch({storage});
  assert.match(afterError.get('messages').text, /Tunggu 8 detik/);
  assert.doesNotMatch(afterError.get('messages').text, /periksa ruang lingkup/);
  assert.match(afterError.get('scope-preview').text, /Guru dan staf[\s\S]*Absensi kelas/);
  ui.send('Tanpa pembayaran');
  assert.ok(!ui.get('chat-error'));
  assert.match(ui.get('scope-preview').text, /Tanpa pembayaran/);
  assert.doesNotMatch(ui.get('messages').text, /Tanpa pembayaran[\s\S]*periksa ruang lingkup/);
  ui.send('');
  await settle();
  assert.equal(bodies[1].provider, 'sandbase');
  assert.equal(saved(storage).projects[0].plan.provider, 'sandbase');
  assert.match(ui.get('mode').textContent, /Disusun dengan SandBase/);

  const before = storage.getItem(key);
  ui.send('Perjelas kriteria absensi.');
  await settle();
  assert.equal(bodies[2].provider, 'sandbase');
  assert.equal(bodies[2].feedback, 'Perjelas kriteria absensi.');
  assert.equal(bodies[2].previous.version, 1);
  assert.equal(storage.getItem(key), before);
  ui.get('review-apply').events.click({});
  assert.equal(saved(storage).projects.length, 2);
  const reload = launch({storage});
  assert.match(reload.get('mode').textContent, /Disusun dengan SandBase/);
  assert.doesNotMatch(reload.get('generator').text, /SandBase/);
});

test('reload menunjukkan riwayat terbaru, koreksi panjang dan spasi tetap berada di composer', () => {
  const storage = memory();
  const first = launch({storage, hash: '#idea=Portal%20sekolah&mode=chat'});
  assert.doesNotMatch(first.get('messages').text, /Pertanyaan 1 dari 3/);
  assert.match(first.get('composer').text, /Satu kiriman untuk setiap pertanyaan/);
  assert.match(first.get('composer').text, /Pertanyaan 1 dari 3/);
  first.send('Guru');
  const ui = launch({storage});
  assert.equal(ui.get('messages').scrollTop, 777);
  assert.doesNotMatch(ui.get('messages').text, /Pertanyaan 2 dari 3/);
  assert.match(ui.get('composer').text, /Pertanyaan 2 dari 3/);
  ui.send('   ');
  assert.match(ui.get('notice').textContent, /Isi kolom/);
  assert.deepEqual(saved(storage).projects[0].scope, ['Guru']);
  ui.send('Catat absensi');
  ui.send('x'.repeat(595));
  assert.match(ui.get('scope-preview').text, /Guru[\s\S]*Catat absensi[\s\S]*xxxxx/);
  const confirming = launch({storage});
  assert.match(confirming.get('scope-preview').text, /Guru[\s\S]*Catat absensi/);
  assert.ok(confirming.get('scope-preview').focused);
  const correction = 'Koreksi panjang'.repeat(80);
  ui.type(correction);
  assert.equal(ui.get('entry').attrs.maxlength, '2000');
  assert.match(ui.get('answer-limit').textContent, /Kelebihan/);
  ui.send(correction);
  assert.equal(ui.get('entry').value, correction);
  assert.equal(saved(storage).projects[0].scope[2].length, 595);
});

test('SandBase menyimpan kata persetujuan sebagai koreksi dan hanya mengirim setelah kolom kosong', async () => {
  let calls = 0;
  const storage = memory();
  const ui = chatAt(4, {storage,
    providers: async () => ({ok: true, json: async () => ({sandbase: true})}),
    fetch: async () => {
      calls++;
      return {ok: false, status: 429, json: async () => ({error: 'Tunggu 8 detik.'})};
    }});
  await settle();
  choose(ui, 'generator', 'sandbase');
  for (const word of ['ya', 'oke.', 'ok!', 'setuju', 'lanjut', 'pakai asumsi.']) {
    ui.send(word);
    assert.equal(calls, 0, word);
    assert.ok(saved(storage).projects[0].scope[2].endsWith(word), word);
    assert.ok(ui.get('scope-preview'), word);
  }
  ui.send('x'.repeat(600));
  assert.equal(calls, 0);
  assert.equal(ui.get('entry').value, 'x'.repeat(600));
  ui.send('');
  await settle();
  assert.equal(calls, 1);
});

test('galat AI menyarankan coba lagi sekali, dan batas tunggu layar 210 detik', async () => {
  const advice = text => text.match(/Coba lagi atau pilih Offline\./g)?.length;
  for (const [status, error] of [[502, 'Layanan AI menolak permintaan (HTTP 500).'], [503, 'AI sementara tidak tersedia.']]) {
    const ui = chatAt(4, {fetch: async () => ({ok: false, status, json: async () => ({error})})});
    choose(ui, 'generator', 'ai');
    ui.send('');
    await settle();
    assert.ok(ui.get('chat-error').text.includes(error));
    assert.equal(advice(ui.get('chat-error').text), 1);
  }
  let expire;
  const ui = chatAt(4, {
    setTimeout: (run, ms) => { if (ms === 210_000) expire = run; return 1; },
    fetch: (_, {signal}) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('dibatalkan'))))
  });
  choose(ui, 'generator', 'ai');
  ui.send('');
  assert.ok(expire, 'batas tunggu 210 detik terpasang');
  expire();
  await settle();
  assert.match(ui.get('chat-error').text, /belum merespons dalam 210 detik\./);
  assert.equal(advice(ui.get('chat-error').text), 1);
});

test('batasan yang penuh menjelaskan koreksi tidak bisa ditambah dan plan tetap bisa disetujui', () => {
  const storage = memory();
  const ui = chatAt(3, {storage});
  ui.send('x'.repeat(Model.scopeLimit));
  const hint = () => ui.get('answer-limit').textContent;
  assert.match(hint(), /sudah penuh.*tetap menyetujui plan/);
  assert.doesNotMatch(hint(), /Sisa|dari 0/);
  ui.send('koreksi');
  assert.match(hint(), /sudah penuh/);
  assert.match(ui.get('notice').textContent, /sudah penuh/);
  assert.equal(saved(storage).projects[0].scope[2].length, Model.scopeLimit);
  ui.send('');
  assert.ok(saved(storage).projects[0].plan);
});

test('AI harus menunggu persetujuan eksplisit setelah Pakai asumsi lewat teks maupun tombol', async () => {
  for (const byButton of [false, true]) {
    let calls = 0;
    const storage = memory();
    const ui = chatAt(1, {storage, fetch: async () => {
      calls++;
      return {ok: false, status: 429, json: async () => ({error: 'Tunggu 8 detik.'})};
    }});
    choose(ui, 'generator', 'ai');
    if (byButton) ui.click('Pakai asumsi');
    else ui.send('pakai asumsi!');
    assert.equal(calls, 0);
    assert.deepEqual(saved(storage).projects[0].scope, ['', '', '']);
    assert.ok(ui.get('scope-preview'));
    ui.send('');
    await settle();
    assert.equal(calls, 1);
  }
});

test('revisi SandBase yang ditolak karena batas prompt mempertahankan draf dan plan', async () => {
  const {storage} = workspace();
  const before = storage.getItem(key);
  const draft = 'R'.repeat(2000);
  const ui = launch({storage, providers: async () => ({ok: true, json: async () => ({sandbase: true})}),
    fetch: async () => ({ok: false, status: 413, json: async () => ({error: 'Konteks AI terlalu panjang.'})})});
  await settle();
  choose(ui, 'generator', 'sandbase');
  ui.send(draft);
  await settle();
  assert.match(ui.get('chat-error').text, /Konteks AI terlalu panjang/);
  assert.equal(ui.get('entry').value, draft);
  assert.equal(storage.getItem(key), before);
});

test('Astra meminta kode per panggilan, membatalkan tanpa POST, dan mempertahankan sumber setelah reload', async () => {
  const storage = memory();
  const session = memory();
  const code = 'synthetic-Astra-code';
  const calls = [];
  const providers = async () => ({ok: true, json: async () => ({sandbase: false, astra: true})});
  const fetch = async (_, options) => {
    assert.equal(options.headers['X-Astra-Code'], code);
    assert.ok(!options.body.includes(code));
    const payload = JSON.parse(options.body);
    assert.equal(payload.provider, 'astra');
    calls.push(payload);
    return {ok: true, json: async () => ({...Model.offline('Portal sekolah'),
      source: 'ai', provider: 'astra', version: calls.length})};
  };
  const ui = chatAt(1, {storage, session, providers, fetch});
  await settle();
  choose(ui, 'generator', 'astra');
  ui.click('Pakai asumsi');
  assert.equal(calls.length, 0);
  assert.ok(ui.get('scope-preview'));
  ui.send('');
  assert.equal(calls.length, 0);
  assert.equal(ui.get('astra-code').attrs.type, 'password');
  assert.match(ui.get('dialog-body').text, /Sekitar US\$1,50 untuk plan baru.*sekitar US\$3.*3–6 panggilan AI.*tetap bisa ditagih/);
  assert.match(ui.get('dialog-body').text, /Tanpa batas harian, dengan jeda 8 detik/);
  assert.doesNotMatch(ui.get('dialog-body').text, /kuota|per hari|WITA/i);
  const codeInput = ui.get('astra-code');
  assert.equal(String(codeInput.attrs.minlength), '8');
  assert.equal(codeInput.attrs.pattern, '[!-~]{8,128}');
  codeInput.value = 'tujuh77';
  ui.get('dialog-body').all(node => node.tag === 'form')[0].events.submit({preventDefault() {}});
  assert.equal(calls.length, 0, 'kode 7 karakter ditahan di dialog');
  const cancelCode = ui.get('astra-code');
  cancelCode.value = code;
  ui.click('Batal', ui.get('dialog-body'));
  assert.equal(cancelCode.value, '');
  assert.equal(calls.length, 0);
  const sendCode = () => {
    const input = ui.get('astra-code');
    input.value = code;
    const form = ui.get('dialog-body').all(node => node.tag === 'form')[0];
    form.events.submit({preventDefault() {}});
    form.events.submit({preventDefault() {}});
    assert.equal(input.value, '');
  };
  ui.send('');
  sendCode();
  await settle();
  assert.equal(calls.length, 1);
  assert.match(launch({storage, providers, fetch}).get('mode').text, /Disusun dengan GPT-6.3 Astra/);
  ui.send('Perjelas jadwal.');
  const escaped = ui.get('astra-code');
  escaped.value = code;
  ui.get('dialog').events.cancel();
  ui.get('dialog').close();
  assert.equal(calls.length, 1);
  assert.equal(escaped.value, '');
  assert.equal(ui.get('entry').value, 'Perjelas jadwal.');
  ui.send('Perjelas jadwal.');
  sendCode();
  await settle();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].feedback, 'Perjelas jadwal.');
  assert.equal(saved(storage).projects.length, 1, 'revisi masih harus ditinjau sebelum disimpan sebagai salinan');
  for (const area of [storage, session]) {
    assert.ok(!area.written.some(key => (area.getItem(key) ?? '').includes(code)));
  }
});

const astraCode = 'synthetic-Astra-code';
const astraProviders = async () => ({ok: true, json: async () => ({sandbase: false, astra: true})});
const astraReply = plan => ({ok: true, json: async () => ({...plan, source: 'ai', provider: 'astra'})});

function approveAstra(ui, beforeSend) {
  const input = ui.get('astra-code');
  assert.ok(input, 'dialog kode terbuka');
  input.value = astraCode;
  beforeSend?.();
  ui.get('dialog-body').all(node => node.tag === 'form')[0].events.submit({preventDefault() {}});
}

// Tab B menulis lebih dulu sehingga snapshot tab A usang.
function otherTabChangesStatus(storage, task) {
  const other = launch({storage});
  other.tab(3);
  other.get('task-' + task.id).events.change({target: {value: '2'}});
  assert.equal(saved(storage).projects[0].plan.tasks.find(entry => entry.id === task.id).status, 2);
}

function reopenExport(raw) {
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), ['format', 'plan', 'title']);
  assert.ok(!raw.includes(astraCode));
  const project = Model.fromExchange(raw);
  assert.equal(project.plan.provider, 'astra');
  assert.deepEqual(project.messages, []);
  return project;
}

test('preflight revisi Astra: konflik saat dialog, konflik lama, dan penyimpanan penuh tidak mengirim POST', async () => {
  for (const kind of ['konflik saat dialog', 'konflik sudah diperingatkan', 'penuh']) {
    const {item, storage} = workspace();
    const session = memory();
    const [task, second] = item.plan.tasks;
    const draft = '  Perjelas jadwal.\n';
    let calls = 0;
    const ui = launch({storage, session, providers: astraProviders, fetch: async () => {
      calls++;
      return astraReply(item.plan);
    }});
    await settle();
    choose(ui, 'generator', 'astra');
    if (kind === 'konflik sudah diperingatkan') {
      otherTabChangesStatus(storage, task);
      ui.tab(3);
      ui.get('task-' + second.id).events.change({target: {value: '1'}});
      assert.match(ui.get('notice').text, /Konflik penyimpanan/);
    }
    ui.type(draft);
    ui.send(draft);
    let before;
    approveAstra(ui, () => {
      if (kind === 'konflik saat dialog') otherTabChangesStatus(storage, task);
      if (kind === 'penuh') storage.full = true;
      before = storage.getItem(key);
    });
    await settle();
    assert.equal(calls, 0, kind);
    assert.equal(storage.getItem(key), before, kind + ': data tersimpan tidak tertimpa');
    assert.equal(ui.get('entry').value, draft, kind);
    assert.match(ui.get('chat-error').text, /Belum dikirim ke Astra.*Tidak ada biaya yang terpakai/, kind);
    assert.match(ui.get('chat-error').text, kind === 'penuh' ? /Kosongkan ruang/ : /muat ulang halaman/, kind);
    assert.ok(ui.get('chat-error').focused, kind);

    storage.full = false;
    const again = kind === 'penuh' ? ui : launch({storage, session, providers: astraProviders, fetch: async () => {
      calls++;
      return astraReply(item.plan);
    }});
    await settle();
    assert.equal(again.get('entry').value, draft, kind + ': draf pulih');
    choose(again, 'generator', 'astra');
    again.send(draft);
    approveAstra(again);
    await settle();
    assert.equal(calls, 1, kind + ': dapat dikirim setelah pulih');
    assert.ok(again.get('review'));
  }
});

test('preflight revisi penyedia selain Astra tidak berubah', async () => {
  const {item, storage} = workspace();
  let calls = 0;
  const ui = launch({storage, fetch: async () => {
    calls++;
    return {ok: true, json: async () => ({...item.plan, source: 'ai'})};
  }});
  choose(ui, 'generator', 'ai');
  storage.full = true;
  ui.send('Perjelas jadwal.');
  await settle();
  assert.equal(calls, 1);
  assert.ok(ui.get('review'));
  assert.equal(ui.get('review-download'), null);
});

test('revisi Astra yang gagal disimpan sesudah respons dapat diunduh dan dibuka lagi tanpa menimpa tab lain', async () => {
  for (const conflict of [true, false]) {
    const {item, storage} = workspace();
    const [task, second] = item.plan.tasks;
    let calls = 0;
    let before;
    const ui = launch({storage, providers: astraProviders, fetch: async () => {
      calls++;
      if (conflict) otherTabChangesStatus(storage, second);
      else storage.full = true;
      before = storage.getItem(key);
      return astraReply({...item.plan, version: 2});
    }});
    await settle();
    ui.tab(3);
    ui.get('task-' + task.id).events.change({target: {value: '2'}});
    choose(ui, 'generator', 'astra');
    ui.send('Perjelas jadwal.');
    approveAstra(ui);
    await settle();
    assert.equal(ui.leave(), true, 'usulan berbayar dijaga saat meninggalkan halaman');
    ui.get('review-apply').events.click({});
    assert.equal(storage.getItem(key), before);
    assert.match(ui.get('dialog-body').text, /belum disimpan.*Unduh usulan sebelum memuat ulang/);
    assert.match(ui.get('notice').text, /Unduh JSON-nya sebelum memuat ulang/);
    ui.get('review-download').events.click({});
    const project = reopenExport(ui.files[0]);
    assert.match(project.title, /revisi AI/);
    assert.equal(project.plan.tasks.find(entry => entry.id === task.id).status, 2, 'progres usulan ikut');

    ui.get('dialog').close();
    assert.equal(ui.get('entry').value, 'Perjelas jadwal.');
    ui.click('Unduh hasil Astra');
    assert.equal(ui.files[1], ui.files[0], 'tetap tersedia setelah dialog ditutup');
    ui.send('Perjelas jadwal.');
    assert.equal(ui.get('astra-code'), null, 'pengiriman ulang ditahan');
    assert.equal(calls, 1);

    const reader = launch({storage: memory()});
    await reader.get('import').events.change({target: {files: [{size: ui.files[0].length, text: async () => ui.files[0]}], value: ''}});
    assert.match(reader.get('mode').text, /Baca saja\. Disusun dengan GPT-6.3 Astra/);
  }
});

test('plan baru Astra yang gagal disimpan tetap dapat diunduh per proyek tanpa memanggil ulang', async () => {
  for (const conflict of [true, false]) {
    const storage = memory();
    const plan = Model.offline('Aplikasi kursus');
    let calls = 0;
    let before;
    const ui = chatAt(4, {storage, providers: astraProviders, fetch: async () => {
      calls++;
      if (conflict) launch({storage}).get('new').events.click();
      else storage.full = true;
      before = storage.getItem(key);
      return astraReply(plan);
    }});
    await settle();
    choose(ui, 'generator', 'astra');
    ui.send('');
    approveAstra(ui);
    await settle();
    assert.equal(calls, 1);
    assert.equal(storage.getItem(key), before, 'workspace tidak tertimpa');
    assert.ok(ui.get('scope-preview'), 'jawaban tetap di tahap konfirmasi');
    assert.ok(ui.get('paid-result').focused);
    assert.equal(ui.leave(), true);
    ui.type('Tanpa chat');

    const title = ui.get('current').text;
    ui.get('new').events.click();
    assert.equal(ui.get('paid-result'), null, 'hanya milik proyek asalnya');
    ui.get('library').events.click();
    const [entry] = ui.get('dialog-body').all(node => node.tag === 'button' && node.text === title);
    entry.events.click({});
    assert.equal(ui.get('entry').value, 'Tanpa chat');
    ui.click('Unduh hasil Astra');
    assert.deepEqual(reopenExport(ui.files[0]).plan.features, Model.cleanPlan(plan).features);

    ui.type('');
    ui.send('');
    assert.equal(ui.get('astra-code'), null);
    assert.equal(calls, 1);
    ui.click('Buang hasil Astra');
    assert.equal(ui.get('paid-result'), null);
    ui.send('');
    assert.ok(ui.get('astra-code'), 'pengiriman baru hanya setelah hasil dibuang');
    assert.equal(calls, 1);
  }
});

test('Astra dinonaktifkan: label dan progres bertahan saat edit manual dan reload', async () => {
  const {item, storage: initial} = workspace();
  item.plan = {...item.plan, source: 'ai', provider: 'astra'};
  const storage = memory(JSON.stringify({...saved(initial), projects: [item]}));
  const [task] = item.plan.tasks;
  const ui = launch({storage});
  await settle();
  assert.doesNotMatch(ui.get('generator').text, /Astra/);
  ui.tab(3);
  ui.get('task-' + task.id).events.change({target: {value: '2'}});
  const reloaded = launch({storage});
  await settle();
  assert.match(reloaded.get('mode').text, /Disusun dengan GPT-6.3 Astra/);
  const {plan} = saved(storage).projects[0];
  assert.equal(plan.provider, 'astra');
  assert.equal(plan.tasks.find(entry => entry.id === task.id).status, 2);
});

test('SandBase dan Astra menunggu 740 detik di layar', async () => {
  let expire;
  const ui = chatAt(4, {providers: async () => ({ok: true, json: async () => ({sandbase: true})}),
    setTimeout: (run, ms) => { if (ms === 740_000) expire = run; return 1; },
    fetch: (_, {signal}) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('dibatalkan'))))});
  await settle();
  choose(ui, 'generator', 'sandbase');
  ui.send('');
  assert.ok(expire, 'batas tunggu 740 detik terpasang');
  expire();
  await settle();
  assert.match(ui.get('chat-error').text, /belum merespons dalam 740 detik\./);
});

test('plan rinci dari Worker tampil di semua tab, dan revisi AI membawa progres subfitur', async t => {
  const names = ['Tagihan', 'Pembayaran', 'Laporan', 'Tarif', 'Wajib retribusi'];
  let version = 1;
  let schemaDown = false;
  const schema = {tables: [{name: 'pengguna', columns: [{name: 'id', type: 'uuid', required: true, key: 'PK'}]},
    {name: 'tagihan', description: 'Tagihan pasar', columns: [{name: 'id', type: 'uuid', required: true, key: 'PK'}, {name: 'pengguna_id', type: 'uuid', required: true, key: 'FK', ref: 'pengguna.id'},
      {name: 'status', type: 'enum(terbit,lunas)', required: true}], indexes: ['index(status)']}],
    statuses: [{table: 'tagihan', column: 'status', transitions: [{from: 'terbit', to: 'lunas', by: 'Bendahara', condition: 'Setoran cocok'}]}]};
  const peran = (options, nama) => JSON.parse(options.body).messages[0].content.startsWith('Kamu ' + nama);
  const arsitek = options => peran(options, 'arsitek data');
  // Dua task per subfitur, seperti jawaban AI di tahap terakhir. Subfitur “Batalkan tarif” sengaja dilewatkan.
  const pekerjaan = options => ({tasks: JSON.parse(JSON.parse(options.body).messages[1].content).bagianIni.flatMap(({feature, phase, subfeatures}) =>
    subfeatures.filter(({name}) => name !== 'Batalkan tarif').flatMap(({name}) => [
      {ref: name + 1, feature, subfeature: name, title: 'Simpan hasil ' + name.toLowerCase(), description: 'Tulis ke tabel tagihan.', acceptance: ['Kiriman kedua ditolak.'], layer: 'Backend', size: 'Sedang', priority: 'Utama', phase, after: []},
      {ref: name + 2, feature, subfeature: name, title: 'Tampilkan ' + name.toLowerCase(), description: 'Ambil data terbaru.', acceptance: ['Keadaan kosong punya langkah berikutnya.'], layer: 'Antarmuka', size: 'Kecil', priority: 'Normal', phase, after: [name + 1]}]))});
  t.mock.method(globalThis, 'fetch', async (_, options) => schemaDown && arsitek(options) ? new Response('x', {status: 500}) : Response.json({choices: [{message: {content: JSON.stringify(
    arsitek(options) ? schema : peran(options, 'tech lead') ? pekerjaan(options) : {
    title: 'Retribusi', summary: 'Ringkasan versi ' + version, pages: ['Ringkasan', 'Tagihan', 'Laporan', 'Tarif'],
    features: names.map(name => ({name, description: name + ' versi ' + version, subfeatures: ['Catat', 'Periksa', 'Batalkan']
      .map(step => ({name: step + ' ' + name.toLowerCase(), description: 'Penjelasan versi ' + version}))})),
    flow: ['Masuk', 'Catat', 'Simpan'], acceptance: ['Tagihan ganda ditolak'], technology: ['PostgreSQL'],
    phases: [{name: 'Tagihan berjalan', goal: 'Petugas mencatat tagihan dari ponsel.', features: names.slice(0, 3), exit: ['Satu pasar memakai aplikasi selama seminggu.']},
      {name: 'Tarif terkelola', goal: 'Bendahara mengatur tarif sendiri.', features: names.slice(3), exit: ['Perubahan tarif tidak mengubah tagihan lama.']}]
  })}}]}));
  const env = {SANDBASE_ENABLED: '1', SANDBASE_API_KEY: 'synthetic-API-token',
    QUOTA: {prepare: () => ({bind: () => ({first: async () => ({used: 1})})})}};
  const bodies = [];
  const storage = memory();
  const ui = chatAt(4, {storage, providers: async () => ({ok: true, json: async () => ({sandbase: true})}), fetch: async (url, {body}) => {
    bodies.push(JSON.parse(body));
    return worker.fetch(new Request('https://rancangin.cuinc99.dev' + url, {method: 'POST',
      headers: {Origin: 'https://rancangin.cuinc99.dev', 'Content-Type': 'application/json'}, body}), env);
  }});
  const until = async ready => {
    for (let turn = 0; turn < 50 && !ready(); turn++) await settle();
    assert.ok(ready(), 'respons tidak kunjung tampil');
  };
  await settle();
  choose(ui, 'generator', 'sandbase');
  ui.send('');
  await until(() => saved(storage).projects[0].plan);
  const {plan} = saved(storage).projects[0];
  // 14 subfitur berisi dua task dari AI, satu lagi memakai empat task standar dan disebut di percakapan.
  assert.equal(plan.tasks.length, 32);
  assert.deepEqual(plan.roadmap.map(item => item.name), ['Tagihan berjalan', 'Tarif terkelola']);
  assert.match(saved(storage).projects[0].messages.at(-1).text, /Batalkan tarif/);
  ui.tab(1);
  const tables = ui.get('schema').all(node => node.tag === 'table');
  assert.equal(tables.length, 2);
  assert.deepEqual(tables[1].all(node => node.tag === 'td').slice(3, 6).map(node => node.text), ['uuid', 'FK, wajib', 'pengguna.id']);
  assert.match(ui.get('schema').text, /tagihan\.statusterbit → lunas · oleh Bendahara · syarat: Setoran cocok/);
  assert.equal(ui.get('diagram-skema').all(node => node.attrs.class === 'arrow').length, 1);
  ui.root.all(node => node.attrs['aria-label'] === 'Salin bagian Skema data')[0].events.click({});
  await settle();
  assert.match(ui.copied.at(-1), /^## Skema data\n\n### pengguna\n\n\| Kolom \|/);
  for (const index of [0, 2, 3]) ui.tab(index);
  const task = plan.tasks.find(entry => entry.title === 'Simpan hasil periksa laporan');
  ui.get('task-' + task.id).events.change({target: {value: '2'}});

  version = 2;
  ui.send('Perjelas laporan.');
  await until(() => ui.get('review'));
  assert.match(bodies[1].previous.document, /- Laporan — Laporan versi 1\n[\s\S]*  - Periksa laporan: Penjelasan versi 1\n[\s\S]*pengguna_id uuid wajib FK → pengguna\.id/);
  assert.ok(bodies[1].previous.summary.length <= 2000);
  // Judul task lama ikut dikirim, yang sudah dikerjakan paling depan.
  assert.deepEqual(bodies[1].previous.tasks[0], {feature: 'Laporan', subfeature: 'Periksa laporan', title: task.title});
  assert.equal(bodies[1].previous.tasks.length, 32);
  assert.match(ui.get('dialog-body').text, /Semua progres pada 1 task tetap terbawa/);
  ui.get('review-apply').events.click({});
  const {projects} = saved(storage);
  assert.equal(projects.length, 2);
  assert.equal(projects[1].plan.features[2].description, 'Laporan versi 2');
  assert.deepEqual(projects[1].plan.schema, plan.schema);
  assert.deepEqual(projects[1].plan.tasks.filter(entry => entry.status === 2).map(entry => entry.title), [task.title]);

  // Tahap skema gagal: skema versi sebelumnya ikut dan ditandai.
  schemaDown = true;
  await settle();
  choose(ui, 'generator', 'sandbase');
  const reviewed = ui.get('review');
  ui.send('Perjelas tarif.');
  await until(() => ui.get('review') !== reviewed);
  ui.get('review-apply').events.click({});
  const latest = saved(storage).projects[2];
  const {note, ...kept} = latest.plan.schema;
  assert.deepEqual(kept, plan.schema);
  assert.match(note, /dari versi sebelumnya.*HTTP 500/);
  assert.match(latest.messages.at(-1).text, /Skema datanya masih dari versi sebelumnya/);
  ui.tab(1);
  assert.equal(ui.get('schema-note').text, note);
  assert.equal(ui.get('schema').all(node => node.tag === 'table').length, 2);
});

test('galat di akhir aliran berstatus 200 dan sambungan terputus diberi pesan tetap', async () => {
  for (const [json, expected] of [
    [async () => ({error: 'Layanan AI terlalu lama merespons.'}), /Layanan AI terlalu lama merespons\. Masukan masih ada/],
    [async () => { throw new SyntaxError('Unexpected end of JSON input'); }, /Sambungan ke .* terputus sebelum hasilnya lengkap\. Masukan masih ada/],
    [async () => ({error: {rincian: 'internal'}}), /terputus sebelum hasilnya lengkap/]
  ]) {
    const storage = memory();
    const ui = chatAt(4, {storage, providers: async () => ({ok: true, json: async () => ({sandbase: true})}), fetch: async () => ({ok: true, status: 200, json})});
    await settle();
    choose(ui, 'generator', 'sandbase');
    ui.send('');
    await settle();
    assert.match(ui.get('chat-error').text, expected);
    assert.doesNotMatch(ui.get('chat-error').text, /Unexpected|internal/);
    assert.equal(saved(storage).projects[0].plan, null);
  }
});

test('isi plan lama dipendekkan mengikuti sisa ruang, jadi isian maksimal tidak pernah ditolak', async t => {
  let claims = 0;
  // Jawaban kosong menghasilkan {error} di akhir aliran, cukup untuk membuktikan permintaan melewati batas konteks.
  t.mock.method(globalThis, 'fetch', async () => Response.json({choices: []}));
  const env = {SANDBASE_ENABLED: '1', SANDBASE_API_KEY: 'synthetic-API-token',
    QUOTA: {prepare: () => ({bind: () => ({first: async () => { claims++; return {used: 1}; }})})}};
  const {item: source} = workspace();
  for (const [character, whole] of [['a', true], ['日', false]]) {
    const plan = {...source.plan, source: 'ai', provider: 'sandbase', summary: character.repeat(4000)};
    plan.prd = plan.prd.map((section, index) => index === 1 ? (character.repeat(99) + '\n').repeat(whole ? 200 : 390).trim() : section);
    const item = {...source, idea: character.repeat(8000), answers: character.repeat(2000), plan};
    const storage = memory(JSON.stringify({projects: [item], activeId: item.id}));
    let result;
    const ui = launch({storage, providers: async () => ({ok: true, json: async () => ({sandbase: true})}), fetch: async (url, {body}) => {
      const response = await worker.fetch(new Request('https://rancangin.cuinc99.dev' + url, {method: 'POST',
        headers: {Origin: 'https://rancangin.cuinc99.dev', 'Content-Type': 'application/json'}, body}), env);
      result = {status: response.status, ...JSON.parse(body)};
      return response;
    }});
    await settle();
    choose(ui, 'generator', 'sandbase');
    ui.send(character.repeat(2000));
    for (let turn = 0; turn < 50 && !ui.get('chat-error'); turn++) await settle();
    assert.equal(result.status, 200, 'melewati batas konteks');
    assert.match(ui.get('chat-error').text, /tidak sesuai format plan/);
    assert.equal(result.idea, item.idea);
    assert.equal(result.previous.document === Model.planDocument(plan), whole);
    assert.equal(result.previous.document.includes('[Sisa plan lama tidak muat.]'), !whole);
    for (const f of plan.features) assert.ok(result.previous.document.includes('- ' + f.name + ' — '), 'fitur didahulukan');
  }
  assert.equal(claims, 2);
});

test('kolom ide pertama menerima 8000 karakter dan plan tanpa skema diberi keterangan', async () => {
  const storage = memory();
  const ui = launch({storage, providers: async () => ({ok: true, json: async () => ({sandbase: true})}),
    fetch: async () => ({ok: true, json: async () => ({...Model.offline('Aplikasi kursus'), source: 'ai', provider: 'sandbase'})})});
  await settle();
  ui.get('new').events.click();
  assert.equal(ui.get('entry').attrs.maxlength, '8000');
  const idea = 'Aplikasi kursus ' + 'x'.repeat(7984);
  ui.send(idea);
  assert.equal(saved(storage).projects[0].idea, idea);
  assert.equal(ui.get('entry').attrs.maxlength, '2000');
  choose(ui, 'generator', 'sandbase');
  assert.match(ui.get('generator-note').text, /isi PRD.*plan yang sangat besar dikirim sebagian.*2–7 menit/);
  ui.send('pakai asumsi');
  ui.send('');
  await settle();
  assert.match(saved(storage).projects[0].messages.at(-1).text, /siap ditinjau\. Skema datanya belum tersusun/);
});

test('permintaan AI yang berjalan menjaga halaman dari ditutup dan memberi tahu pengguna', async () => {
  for (const [mode, provider] of [['ai', undefined], ['sandbase', 'sandbase']]) {
    let finish;
    const ui = chatAt(4, {providers: async () => ({ok: true, json: async () => ({sandbase: true})}),
      fetch: () => new Promise(resolve => { finish = resolve; })});
    await settle();
    choose(ui, 'generator', mode);
    assert.equal(ui.leave(), false);
    assert.equal(ui.get('keep-open'), null);
    ui.send('');
    await settle();
    assert.match(ui.get('keep-open').text, /Jangan tutup halaman ini/);
    assert.equal(/2–7 menit/.test(ui.get('keep-open').text), mode === 'sandbase');
    assert.equal(ui.leave(), true);
    ui.get('new').events.click();
    assert.equal(ui.leave(), true, 'tetap dijaga saat membuka plan lain');
    finish({ok: true, json: async () => ({...Model.offline('Aplikasi kursus'), source: 'ai', ...(provider ? {provider} : {})})});
    await settle();
    assert.equal(ui.leave(), false);
  }
});

test('pilihan AI tersedia di alamat publik dan tidak di origin lain', () => {
  for (const [origin, available] of [['https://rancangin.cuinc99.dev', true], ['http://rancangin.cuinc99.dev', false], ['https://example.test', false], ['null', false]]) {
    assert.equal(Boolean(chatAt(4, {origin}).get('generator')), available, origin);
  }
});

const submitTask = (ui, values) => {
  for (const [id, value] of Object.entries(values)) {
    ui.get(id).value = value;
    ui.get(id).events.change?.({target: ui.get(id)});
  }
  ui.submit('task-form');
};

test('task bisa ditambah, diubah, dan dihapus dari papan', () => {
  const {item, storage} = workspace();
  const ui = launch({storage});
  const plan = () => saved(storage).projects[0].plan;
  const count = item.plan.tasks.length;
  const [, feature] = item.plan.features;
  ui.tab(3);
  ui.get('add-task').events.click({});
  assert.equal(ui.get('dialog-title').text, 'Tambah task');

  // Galat tampil di formulir, isian tetap, dan tidak ada yang tersimpan.
  const writes = storage.writes;
  submitTask(ui, {'task-title': '   '});
  assert.equal(ui.get('task-error').text, 'Judul task belum diisi.');
  assert.equal(ui.get('dialog').open, true);
  assert.equal(storage.writes, writes);

  submitTask(ui, {'task-title': '  Kirim\n pengingat  ', 'task-feature': feature.id, 'task-phase': '1', 'task-priority': '2'});
  assert.equal(ui.get('dialog').open, false);
  assert.equal(plan().tasks.length, count + 1);
  const added = plan().tasks.at(-1);
  assert.deepEqual([added.title, added.feature, added.phase, added.status, Model.priorityOf(added), added.subfeature],
    ['Kirim pengingat', feature.id, 1, 0, 2, undefined]);
  assert.match(ui.get('notice').text, /Task ditambahkan ke/);
  assert.ok(ui.get('open-' + added.id).focused, 'fokus pindah ke task baru');

  ui.get('open-' + added.id).events.click({});
  ui.get('edit-task').events.click({});
  assert.equal(ui.get('task-title').value, 'Kirim pengingat');
  submitTask(ui, {'task-title': 'Kirim pengingat pagi'});
  assert.equal(plan().tasks.at(-1).title, 'Kirim pengingat pagi');
  assert.equal(plan().tasks.at(-1).id, added.id);

  ui.get('open-' + added.id).events.click({});
  ui.click('Hapus task', ui.get('dialog'));
  assert.equal(ui.get('dialog-title').text, 'Hapus task ini?');
  assert.equal(plan().tasks.length, count + 1, 'belum terhapus sebelum dikonfirmasi');
  ui.get('remove-cancel').events.click({});
  assert.equal(ui.get('dialog-title').text, 'Detail task');
  ui.click('Hapus task', ui.get('dialog'));
  ui.get('remove-task').events.click({});
  assert.deepEqual(plan(), Model.cleanPlan(item.plan));
  assert.equal(ui.get('open-' + added.id), null);
  assert.ok(Model.validProject(saved(storage).projects[0]));
});

test('task baru mengikuti filter aktif, dan filter dilepas bila task jadi tidak terlihat', () => {
  const {item, storage} = workspace();
  const ui = launch({storage});
  const [first, second] = item.plan.features;
  ui.tab(3);
  ui.get('phase-filter').events.change({target: {value: '1'}});
  ui.get('feature-filter').events.change({target: {value: second.id}});
  ui.get('add-task').events.click({});
  assert.deepEqual([ui.get('task-feature').value, ui.get('task-phase').value], [second.id, '1']);
  submitTask(ui, {'task-title': 'Task sesuai filter'});
  assert.equal(ui.get('feature-filter').value, second.id);
  ui.get('add-task').events.click({});
  submitTask(ui, {'task-title': 'Task fitur lain', 'task-feature': first.id});
  assert.equal(ui.get('feature-filter').value, '');
  assert.ok(ui.get('open-' + saved(storage).projects[0].plan.tasks.at(-1).id));
});

test('perubahan task dan PRD yang gagal disimpan tidak mengubah plan dan tidak menutup formulir', () => {
  const {item, storage} = workspace();
  const ui = launch({storage});
  ui.tab(3);
  storage.full = true;
  ui.get('add-task').events.click({});
  submitTask(ui, {'task-title': 'Tidak muat'});
  assert.match(ui.get('task-error').text, /penyimpanan lokal/);
  assert.equal(ui.get('task-title').value, 'Tidak muat');
  assert.equal(ui.get('dialog').open, true);
  ui.get('dialog').close();
  assert.doesNotMatch(ui.get('view').text, /Tidak muat/);
  ui.tab(1);
  ui.get('edit-prd-0').events.click({});
  ui.get('prd-text').value = 'Ringkasan baru';
  ui.submit('prd-form');
  assert.match(ui.get('prd-error').text, /penyimpanan lokal/);
  assert.deepEqual(saved(storage).projects[0].plan, item.plan);
  storage.full = false;
  ui.submit('prd-form');
  assert.equal(ui.get('dialog').open, false);
  assert.equal(saved(storage).projects[0].plan.prd[0], 'Ringkasan baru');
  assert.match(ui.get('view').text, /Ringkasan baru/);
});

test('salinan baca saja tidak menawarkan ubah, tambah, atau hapus', () => {
  const ui = launch({hash: '#contoh'});
  ui.tab(1);
  assert.equal(ui.get('edit-prd-0'), null);
  ui.tab(3);
  assert.equal(ui.get('add-task'), null);
  ui.get('open-' + Model.sample().plan.tasks[0].id).events.click({});
  assert.equal(ui.get('edit-task'), null);
  assert.ok(!ui.buttons().includes('Hapus task'));
});

test('tampilan daftar mengelompokkan task per fitur sampai urutannya diubah', () => {
  const {item, storage} = workspace();
  const ui = launch({storage});
  ui.tab(3);
  ui.click('Daftar', ui.get('view'));
  const groups = () => ui.get('view').all(node => node.className === 'task-group');
  assert.equal(groups().length, item.plan.features.length);
  item.plan.features.forEach((feature, index) => {
    assert.ok(groups()[index].text.includes(feature.name), feature.name);
    assert.equal(groups()[index].all(node => /^task( |$)/.test(node.className)).length, item.plan.tasks.filter(task => task.feature === feature.id).length);
  });
  ui.get('task-order').events.change({target: {value: '1'}});
  assert.equal(groups().length, 0);
  assert.equal(ui.get('view').all(node => /^task( |$)/.test(node.className)).length, item.plan.tasks.length);
});

test('kotak centang di kepala kolom memilih semua task kolom itu dan mengikuti pilihan per kartu', () => {
  const {item, storage} = workspace();
  const ui = launch({storage});
  ui.tab(3);
  const {tasks} = item.plan;
  assert.equal(ui.get('pick-column-1'), null, 'kolom kosong tidak punya kotak centang');
  const column = ui.get('pick-column-0');
  assert.equal(column.checked, false);
  ui.get('choose-' + tasks[0].id).events.change({target: {checked: true}});
  assert.deepEqual([ui.get('pick-column-0').checked, ui.get('pick-column-0').indeterminate], [false, true]);
  ui.get('pick-column-0').events.change({target: {checked: true}});
  assert.deepEqual([ui.get('pick-column-0').checked, ui.get('pick-column-0').indeterminate], [true, false]);
  assert.ok(ui.get('view').text.includes(tasks.length + ' dipilih'), ui.get('view').text.slice(0, 300));
  ui.get('pick-column-0').events.change({target: {checked: false}});
  assert.equal(ui.get('choose-' + tasks[0].id).checked, false);
  assert.deepEqual(saved(storage).projects[0].plan, item.plan, 'memilih saja tidak mengubah plan');
});

test('kemajuan mengikuti filter, dan Hapus filter hanya muncul saat ada yang disaring', () => {
  const {item, storage} = workspace();
  item.plan.tasks[0].status = 2;
  storage.setItem(key, JSON.stringify({projects: [item], activeId: item.id}));
  const ui = launch({storage});
  ui.tab(3);
  const {tasks} = item.plan;
  assert.equal(ui.get('clear-filters').hidden, true);
  assert.ok(ui.get('view').text.includes('1 dari ' + tasks.length + ' task selesai'));
  ui.get('feature-filter').events.change({target: {value: tasks[0].feature}});
  const own = tasks.filter(task => task.feature === tasks[0].feature).length;
  assert.ok(ui.get('view').text.includes('1 dari ' + own + ' task yang cocok selesai'));
  assert.equal(ui.get('clear-filters').hidden, false);
  ui.get('clear-filters').events.click({});
  assert.equal(ui.get('clear-filters').hidden, true);
  assert.ok(ui.get('view').text.includes('1 dari ' + tasks.length + ' task selesai'));
});

test('plan bisa dihapus dan digandakan dari Plan saya tanpa menyentuh plan lain', () => {
  const [a, b] = ['sekolah', 'kopi'].map(slug => Model.fork(Model.template(slug)));
  const storage = memory(JSON.stringify({projects: [a, b], activeId: a.id, titipan: 1}));
  const ui = launch({storage});
  ui.get('library').events.click();
  storage.full = true;
  ui.click('Buang: ' + a.title);
  assert.match(ui.get('remove-reason').text, /belum terhapus/);
  assert.equal(saved(storage).projects.length, 2);
  storage.full = false;
  ui.click('Buang: ' + a.title);
  assert.deepEqual(saved(storage).projects.map(item => item.id), [b.id]);
  assert.equal(saved(storage).activeId, b.id);
  assert.equal(ui.get('current').text, b.title);
  assert.equal(ui.get('dialog').open, true, 'dialog tetap terbuka untuk menghapus lagi');
  ui.click('Gandakan: ' + b.title);
  const [kept, copied] = saved(storage).projects;
  assert.notEqual(copied.id, kept.id);
  assert.deepEqual(copied.plan.prd, kept.plan.prd);
  for (const item of saved(storage).projects) {
    ui.get('library').events.click();
    ui.click('Buang: ' + item.title);
  }
  assert.deepEqual(saved(storage).projects, []);
  assert.match(ui.get('mode').text, /Baca saja/, 'kembali ke contoh saat semua plan terhapus');
  assert.match(launch({storage}).get('mode').text, /Baca saja/);
});

test('plan dengan AI yang masih berjalan tidak bisa dihapus', async () => {
  const ui = chatAt(4, {fetch: () => new Promise(() => {})});
  choose(ui, 'generator', 'ai');
  ui.send('');
  await settle();
  ui.get('library').events.click();
  ui.click('Buang: ');
  assert.match(ui.get('remove-reason').text, /AI masih menyusun/);
});

test('cadangan berisi satu berkas per plan yang bisa dibuka lagi', () => {
  const plans = ['sekolah', 'sekolah', 'kopi'].map(slug => Model.fork(Model.template(slug)));
  plans[1].title = plans[0].title;
  const storage = memory(JSON.stringify({projects: [...plans, Model.fresh()], activeId: plans[0].id}));
  const bundles = [];
  const ui = launch({storage, makeZip: files => { bundles.push(files); return new Uint8Array(1); }});
  ui.get('library').events.click();
  ui.click('Cadangkan semua');
  const names = Object.keys(bundles[0]);
  assert.equal(names.length, 3, 'percakapan tanpa plan tidak ikut');
  assert.equal(new Set(names).size, 3);
  names.forEach((name, index) => {
    assert.match(name, /^[a-z0-9-]+\.json$/);
    assert.deepEqual(Model.fromExchange(bundles[0][name]).plan, Model.cleanPlan(plans[index].plan));
  });
  assert.match(ui.get('notice').text, /3 plan dicadangkan/);
});

test('perubahan dari tab lain dimuat bila tab ini diam, dan ditunda selama dialog terbuka', () => {
  const {item, storage} = workspace();
  const ui = launch({storage});
  const other = launch({storage});
  const rename = title => {
    other.get('library').events.click();
    other.root.all(node => node.tag === 'form' && !node.attrs.id && node.all(child => child.tag === 'input').length)[0].children[0].value = title;
    other.root.all(node => node.tag === 'form' && !node.attrs.id && node.all(child => child.tag === 'input').length)[0].events.submit({preventDefault() {}});
    other.get('dialog').close();
  };
  rename('Nama dari tab lain');
  ui.otherTab('kunci.lain');
  assert.equal(ui.get('current').text, item.title);
  ui.otherTab();
  assert.equal(ui.get('current').text, 'Nama dari tab lain');

  // Tanpa penyegaran, penyimpanan berikutnya dianggap konflik.
  ui.tab(3);
  const [task] = item.plan.tasks;
  ui.get('task-' + task.id).events.change({target: {value: '2'}});
  assert.equal(saved(storage).projects[0].plan.tasks[0].status, 2);
  assert.equal(saved(storage).projects[0].title, 'Nama dari tab lain');

  other.otherTab();
  ui.get('open-' + task.id).events.click({});
  rename('Nama kedua');
  ui.otherTab();
  assert.equal(ui.get('current').text, 'Nama dari tab lain', 'ditunda selama dialog terbuka');
  ui.get('dialog').close();
  assert.equal(ui.get('current').text, 'Nama kedua');
});

test('plan terbuka yang dihapus tab lain diganti plan lain, dan data rusak tidak mengosongkan layar', () => {
  const [a, b] = ['sekolah', 'kopi'].map(slug => Model.fork(Model.template(slug)));
  const storage = memory(JSON.stringify({projects: [a, b], activeId: a.id}));
  const ui = launch({storage});
  storage.setItem(key, JSON.stringify({projects: [b], activeId: b.id}));
  ui.otherTab();
  assert.equal(ui.get('current').text, b.title);
  storage.setItem(key, '{rusak');
  ui.otherTab();
  assert.equal(ui.get('current').text, b.title);
  assert.match(ui.get('notice').text, /tidak dapat dibaca/);
  ui.tab(3);
  ui.get('task-' + b.plan.tasks[0].id).events.change({target: {value: '2'}});
  assert.equal(storage.getItem(key), '{rusak', 'data yang tidak terbaca tidak ditimpa');
});

test('berkas salinan bisa disimpan ke Plan saya dengan judul aslinya', async () => {
  const storage = memory();
  const ui = launch({storage});
  const source = Model.fork(Model.template('kopi'));
  source.title = 'Kedai Pagi';
  const text = Model.exchange(source);
  await ui.get('import').events.change({target: {files: [{size: text.length, text: async () => text}], value: 'x'}});
  assert.match(ui.get('mode').text, /Baca saja/);
  assert.equal(storage.writes, 0);
  ui.click('Simpan ke Plan saya');
  const [item] = saved(storage).projects;
  assert.equal(item.title, 'Kedai Pagi');
  assert.deepEqual(item.plan, Model.fromExchange(text).plan);
  assert.ok(ui.get('entry'), 'langsung bisa direvisi');
});

test('tautan plan terbuka walau sudah didekode aplikasi lain dan isinya memuat tanda persen', () => {
  const source = Model.fork(Model.template('kopi'));
  source.plan.prd[1] = 'Diskon 50% dan 100%25 tercatat';
  const text = Model.exchange(source);
  for (const hash of ['#plan=' + encodeURIComponent(text), '#plan=' + text]) {
    const ui = launch({hash});
    ui.tab(1);
    assert.equal(ui.get('current').text, source.title);
    assert.ok(ui.get('view').text.includes(source.plan.prd[1]));
  }
});

test('teks yang mirip kode persen di tautan plan tidak ikut didekode', () => {
  // Browser menyandikan ulang karakter ini di bagian # alamat, tetapi tidak menyentuh tanda persen.
  const browser = text => text.replace(/[ "<>`]|[^\x00-\x7f]+/g, encodeURIComponent);
  for (const words of ['path a%2Fb', 'kode a%2fb dan %7Bx%7D', 'Diskon 50% dan naik', 'Rapat “café” 100% <b>jadi</b>']) {
    const source = Model.fork(Model.template('kopi'));
    source.plan.prd[1] = words;
    const text = Model.exchange(source);
    for (const hash of [encodeURIComponent(text), text, browser(text)]) {
      const ui = launch({hash: '#plan=' + hash});
      ui.tab(1);
      assert.equal(ui.get('current').text, source.title, words);
      assert.ok(ui.get('view').text.includes(words), words + ' dari ' + hash.slice(0, 12));
    }
  }
});

test('plan yang terlalu besar untuk tautan tetap bisa dibagikan sebagai berkas', () => {
  const {item, storage} = workspace();
  for (let index = 0; index < item.plan.prd.length; index++) if (index !== 5 || !item.plan.schema) item.plan.prd[index] = 'é'.repeat(90_000);
  storage.setItem(key, JSON.stringify({projects: [item], activeId: item.id}));
  const ui = launch({storage});
  ui.get('share').events.click();
  assert.ok(!ui.buttons().some(label => label.startsWith('Salin tautan')));
  assert.match(ui.get('dialog').text, /terlalu besar untuk tautan/);
  ui.click('Unduh berkas salinan');
  assert.deepEqual(Model.fromExchange(ui.files[0]).plan, Model.cleanPlan(item.plan));
});

test('permintaan AI bisa dibatalkan tanpa kehilangan masukan', async () => {
  let signal;
  const {item, storage} = workspace();
  const ui = launch({storage, fetch: (_, options) => new Promise((_, reject) => {
    signal = options.signal;
    signal.addEventListener('abort', () => reject(signal.reason));
  })});
  choose(ui, 'generator', 'ai');
  ui.send('Tambahkan laporan');
  await settle();
  assert.equal(signal.aborted, false);
  ui.get('cancel-ai').events.click({});
  await settle();
  assert.equal(signal.aborted, true);
  assert.match(ui.get('composer').text + ui.get('messages').text, /Penyusunan dibatalkan\./);
  assert.equal(ui.get('cancel-ai'), null);
  assert.equal(ui.get('entry').value, 'Tambahkan laporan');
  assert.deepEqual(saved(storage).projects[0].plan, Model.cleanPlan(item.plan));
});

test('AI yang sedang berjalan tetap bisa menyimpan hasilnya setelah tab lain mengubah workspace', async () => {
  const [a, b] = ['sekolah', 'kopi'].map(slug => Model.fork(Model.template(slug)));
  const storage = memory(JSON.stringify({projects: [a, b], activeId: a.id}));
  let finish;
  const ui = launch({storage, fetch: () => new Promise(resolve => { finish = resolve; })});
  const other = launch({storage});
  choose(ui, 'generator', 'ai');
  ui.send('Tambah laporan');
  await settle();
  other.tab(3);
  const [task] = a.plan.tasks;
  other.get('task-' + task.id).events.change({target: {value: '2'}});
  ui.otherTab();
  assert.ok(ui.get('cancel-ai'), 'penyusunan tetap berjalan');
  const revised = Model.cleanPlan({...a.plan, source: 'ai', version: a.plan.version + 1, summary: 'Ringkasan dari AI.'});
  finish({ok: true, json: async () => revised});
  await settle();
  ui.get('review-apply').events.click({});
  const {projects} = saved(storage);
  assert.equal(projects.length, 3);
  assert.equal(projects[0].plan.tasks[0].status, 2, 'perubahan tab lain tidak tertimpa');
  assert.equal(projects[2].plan.summary, 'Ringkasan dari AI.');
  assert.equal(projects[2].plan.tasks[0].status, 2, 'progres terbaru ikut ke salinan revisi');
});

test('plan yang dihapus tab lain saat AI menyusunnya ditahan sebagai konflik, bukan ditulis ulang diam-diam', async () => {
  const {item, storage} = workspace();
  let finish;
  const ui = launch({storage, fetch: () => new Promise(resolve => { finish = resolve; })});
  choose(ui, 'generator', 'ai');
  ui.send('Tambah laporan');
  await settle();
  storage.setItem(key, JSON.stringify({projects: [], activeId: ''}));
  ui.otherTab();
  assert.equal(ui.get('current').text, item.title);
  finish({ok: true, json: async () => Model.cleanPlan({...item.plan, source: 'ai'})});
  await settle();
  ui.get('review-apply').events.click({});
  assert.match(ui.get('dialog').text, /Revisi belum disimpan karena workspace berubah di tab lain/);
  assert.deepEqual(saved(storage).projects, []);
});
