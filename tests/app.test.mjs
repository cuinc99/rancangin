import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import Model from '../src/shared/model.ts';

const source = readFileSync(new URL('../src/client/workspace/app.js', import.meta.url), 'utf8');
const key = 'rancang.workspace.v3';

class Node {
  children = [];
  attrs = {};
  events = {};
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attrs[name] = value; }
  addEventListener(name, handler) { this.events[name] = handler; }
  focus() {}
  remove() {}
  showModal() { this.open = true; }
  close() {
    if (!this.open) return;
    this.open = false;
    this.events.close?.({});
  }
  find(predicate) {
    if (predicate(this)) return this;
    for (const child of this.children) {
      const match = child instanceof Node && child.find(predicate);
      if (match) return match;
    }
  }
}

function launch(storage, fetch) {
  const root = new Node();
  const ids = new Map();
  const timers = new Map();
  let timerId = 0;
  const get = id => root.find(node => node.attrs.id === id) ?? ids.get(id);
  for (const id of ['dialog', 'dialog-title', 'dialog-body', 'notice', 'current', 'download', 'share', 'mode', 'messages',
    'composer', 'tabs', 'view', 'new', 'library', 'import']) {
    const node = new Node();
    ids.set(id, node);
    root.append(node);
  }
  const document = {body: root, getElementById: get, createElement: () => new Node(), createElementNS: () => new Node()};
  runInNewContext(source, {
    document, Rancang: Model, localStorage: storage,
    fetch: (url, options) => url === '/api/providers' ? Promise.resolve({ok: false}) : fetch(url, options), AbortController,
    location: {origin: 'https://rancangin.cuinc99.dev', hash: ''},
    window: {addEventListener() {}},
    setTimeout(callback, delay) {
      timers.set(++timerId, {callback, delay});
      return timerId;
    },
    clearTimeout(id) { timers.delete(id); }
  }, {filename: 'app.js'});
  return {get, root, elapseNotice() {
    for (const [id, timer] of timers) {
      if (timer.delay > 10_000) continue;
      timers.delete(id);
      timer.callback();
    }
  }};
}

function fixture() {
  const idea = 'Portal sekolah: jadwal pelajaran dan absensi kelas';
  const original = {...Model.fresh(), idea, title: 'Portal sekolah', plan: Model.offline(idea)};
  const feature = original.plan.features.find(item => item.name === 'Jadwal pelajaran');
  const task = original.plan.tasks.find(item => item.feature === feature.id);
  task.status = 2;
  const returned = Model.cleanPlan(original.plan);
  returned.source = 'ai';
  returned.version++;
  returned.tasks.forEach(item => { item.title = 'Judul AI: ' + item.title; item.status = 0; });
  const other = {...Model.fresh(), title: 'Plan lain'};
  let state = JSON.stringify({projects: [original, other], activeId: original.id});
  let full = false;
  return {original, other, task, returned, storage: {
    getItem(name) { assert.equal(name, key); return state; },
    setItem(name, value) {
      assert.equal(name, key);
      if (full) throw new Error('QuotaExceededError');
      state = value;
    }
  }, fill() { full = true; }};
}

function submitRevision(ui, value) {
  const select = ui.root.find(node => node.attrs['aria-label'] === 'Generator');
  select.events.change({target: {value: 'ai'}});
  const badge = ui.get('mode').textContent;
  ui.get('entry').value = value;
  ui.get('composer').children[0].events.submit({preventDefault() {}});
  return badge;
}

const settle = () => new Promise(resolve => setImmediate(resolve));

function approve(ui, storage, before) {
  assert.equal(ui.get('dialog').open, true, 'perbandingan tampil sebelum revisi disimpan');
  assert.equal(storage.getItem(key), before, 'usulan belum disimpan sebelum disetujui');
  ui.get('review-apply').events.click({});
}

async function revise(ui, storage, succeeds = true) {
  const before = storage.getItem(key);
  const badge = submitRevision(ui, 'Perjelas kriteria absensi.');
  await settle();
  if (succeeds) approve(ui, storage, before);
  else assert.ok(!ui.get('dialog').open, 'kegagalan AI tidak membuka perbandingan');
  return badge;
}

for (const matchTitle of [false, true]) {
  test('revisi Portal sekolah mempertahankan plan asli setelah reload; judul cocok=' + matchTitle, async () => {
    const {original, other, task, returned, storage} = fixture();
    if (matchTitle) returned.tasks.find(item => item.id === task.id).title = task.title;
    const ui = launch(storage, async () => ({ok: true, json: async () => returned}));
    const badge = await revise(ui, storage);
    const reloaded = launch(storage, () => assert.fail('Reload tidak boleh memanggil AI'));
    const saved = JSON.parse(storage.getItem(key));
    const savedOriginal = saved.projects.find(item => item.id === original.id);
    assert.equal(savedOriginal.plan.tasks.find(item => item.id === task.id).status, 2, 'status tugas asli setelah reload');
    assert.deepEqual(savedOriginal, original);
    assert.deepEqual(saved.projects.find(item => item.id === other.id), other);
    assert.equal(saved.projects.length, 3);
    const copy = saved.projects.find(item => item.id === saved.activeId);
    assert.notEqual(copy.id, original.id);
    assert.match(copy.title, /revisi AI/i);
    assert.equal(reloaded.get('current').textContent, copy.title);
    assert.equal(copy.plan.tasks.find(item => item.id === task.id).status, matchTitle ? 2 : 0);
    assert.match(badge, /Pilihan: Cloudflare AI/);
    assert.match(badge, /Hasil: Generator offline/);
  });
}

for (const failStorage of [false, true]) {
  test('kegagalan revisi AI tidak mengubah proyek atau masukan; penyimpanan penuh=' + failStorage, async () => {
    const {returned, storage, fill} = fixture();
    const before = storage.getItem(key);
    const ui = launch(storage, async () => {
      if (!failStorage) return {ok: false, json: async () => ({error: 'Kuota habis'})};
      fill();
      return {ok: true, json: async () => returned};
    });
    await revise(ui, storage, failStorage);
    assert.equal(storage.getItem(key), before);
    assert.equal(ui.get('current').textContent, 'Portal sekolah');
    assert.equal(ui.get('entry').value, 'Perjelas kriteria absensi.');
  });
}

function expectPersistentConflict(ui) {
  ui.elapseNotice();
  const notice = ui.get('notice');
  assert.ok(!notice.hidden && /konflik|tab lain/i.test(notice.textContent ?? ''),
    'penyimpanan yang ditolak menampilkan peringatan konflik yang tetap terlihat');
}

for (const lateRevision of [false, true]) {
  test('dua tab: salinan AI tab B tetap utuh setelah ' +
    (lateRevision ? 'respons revisi tab A yang terlambat' : 'Plan baru di tab A'), async () => {
    const {original, other, returned, storage} = fixture();
    const feedback = 'Tambahkan catatan untuk orang tua.';
    const responseA = {...returned, summary: 'Hasil revisi dari tab A'};
    const responseB = {...returned, summary: 'Hasil revisi dari tab B'};
    let resolveA;
    const pendingA = new Promise(resolve => { resolveA = resolve; });
    let callsA = 0;
    const tabA = launch(storage, () => {
      callsA++;
      return pendingA;
    });
    const tabB = launch(storage, async () => ({ok: true, json: async () => responseB}));
    if (lateRevision) {
      submitRevision(tabA, feedback);
      assert.equal(callsA, 1, 'permintaan tab A masih menunggu ketika tab B menyimpan');
    }

    await revise(tabB, storage);
    const afterB = JSON.parse(storage.getItem(key));
    const copyB = afterB.projects.find(item => item.id === afterB.activeId);
    assert.notEqual(copyB?.id, original.id);
    assert.equal(copyB?.plan?.summary, responseB.summary, 'tab B terlebih dahulu menyimpan salinannya');

    if (lateRevision) {
      const beforeA = storage.getItem(key);
      resolveA({ok: true, json: async () => responseA});
      await settle();
      approve(tabA, storage, beforeA);
    } else {
      tabA.get('new').events.click();
      assert.equal(callsA, 0, 'Plan baru tidak memanggil AI');
    }

    const finalState = JSON.parse(storage.getItem(key));
    const reloaded = launch(storage, () => assert.fail('Reload tidak boleh memanggil AI'));
    assert.equal(reloaded.get('current').textContent,
      finalState.projects.find(item => item.id === finalState.activeId)?.title);
    assert.deepEqual(finalState.projects.find(item => item.id === copyB.id), copyB,
      'salinan AI tab B hilang atau berubah setelah penulisan tab A dan reload');
    assert.deepEqual(finalState.projects.find(item => item.id === original.id), original);
    assert.deepEqual(finalState.projects.find(item => item.id === other.id), other);

    const savedA = finalState.projects.find(item => !afterB.projects.some(previous => previous.id === item.id));
    if (savedA) {
      if (lateRevision) assert.equal(savedA.plan?.summary, responseA.summary);
      else assert.equal(savedA.plan, null);
    } else {
      expectPersistentConflict(tabA);
      if (lateRevision) assert.equal(tabA.get('entry').value, feedback, 'draft revisi tab A tetap dapat dicoba ulang');
    }
  });
}
