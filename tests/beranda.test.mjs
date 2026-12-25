import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as B from '../src/client/beranda/logika.js';
import Model from '../src/shared/model.ts';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const html = read('index.html');
const manifest = data => B.detectStack('package.json', JSON.stringify(data));

test('beranda patuh CSP dan tanpa aset eksternal', () => {
  assert.deepEqual([...html.matchAll(/<script\b[^>]*>/g)].map(m => m[0]), ['<script type="module" src="/src/client/beranda/beranda.js">']);
  assert.doesNotMatch(html, /https?:\/\/|\son[a-z]+=|javascript:/i);
  for (const name of ['beranda.js', 'logika.js']) assert.doesNotMatch(read('src/client/beranda/' + name), /\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket|localStorage|\beval\b/);
});

test('id unik dan rujukan aksesibilitas tersedia', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, refs] of html.matchAll(/\s(?:for|aria-(?:controls|labelledby|describedby))="([^"]+)"/g)) {
    for (const ref of refs.split(' ')) assert.ok(ids.includes(ref), ref);
  }
});

test('lima kartu dan tautan memakai satu slug yang dikenal', () => {
  const slugs = [...html.matchAll(/data-slug="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(slugs.sort(), [...B.SLUGS].sort());
  const links = [...html.matchAll(/#template=([^"]*)"/g)].map(m => m[1]);
  assert.deepEqual([...new Set(links)].sort(), [...B.SLUGS].sort());
  for (const [, idea] of html.matchAll(/data-idea="([^"]+)"/g)) assert.ok(idea.length <= B.MAX);
});

test('hash ide tetap kompatibel dengan ruang kerja dan tidak memotong teks', () => {
  const idea = 'Aplikasi A & B + 100%\nbaris #2 🙂';
  for (const mode of ['chat', 'design']) {
    const hash = B.ideaHash('  ' + idea + '  ', mode);
    assert.equal(hash, '#idea=' + encodeURIComponent(idea) + '&mode=' + mode);
    const project = Model.fromIdeaHash(hash);
    assert.equal(project.idea, idea);
    assert.equal(project.designFirst, mode === 'design');
  }
  assert.equal(Model.fromIdeaHash(B.ideaHash('字'.repeat(8000), 'design')).idea.length, 8000);
  assert.equal(B.ideaHash('x'.repeat(8001), 'chat'), null);
  assert.equal(B.MAX, Model.ideaLimit);
  assert.ok(html.includes('id="count">0/' + B.MAX + '<'));
  assert.equal(B.ideaHash(' \n ', 'chat'), null);
  assert.doesNotThrow(() => B.ideaHash('rusak \ud800', 'chat'));
});

test('beranda hanya meneruskan hash ruang kerja yang dikenal', () => {
  for (const hash of ['#contoh', '#idea=a', '#plan=a', ...B.SLUGS.map(slug => '#template=' + slug)]) {
    assert.equal(B.isWorkspaceHash(hash), true, hash);
  }
  for (const hash of ['', '#galeri', '#template', '#showcase', '#template=', '#template=lain', '#template=kopi&x=1']) {
    assert.equal(B.isWorkspaceHash(hash), false, hash);
  }
});

test('nama dan ukuran berkas dibatasi pada 128 KiB', () => {
  assert.deepEqual(B.manifestKind('package.json', 131072), {kind: 'package.json'});
  assert.deepEqual(B.manifestKind('composer.json', 1), {kind: 'composer.json'});
  for (const [name, size] of [['package.json', 131073], ['package.json', 0], ['.env', 10], ['package-lock.json', 10], ['__proto__', 10]]) {
    assert.ok(B.manifestKind(name, size).error, name);
  }
});

test('hanya label whitelist yang keluar dari manifest', () => {
  const secret = 'RAHASIA-123';
  const result = manifest({
    name: secret, scripts: {build: secret}, config: {token: secret}, repository: '/home/' + secret,
    dependencies: {react: 'file:../' + secret, ['@privat/' + secret]: '1', pg: secret},
    devDependencies: {typescript: secret, prisma: '1', '@prisma/client': '1'}
  });
  assert.deepEqual(result, {labels: ['React', 'TypeScript', 'Prisma', 'PostgreSQL']});
  assert.doesNotMatch(B.contextLine(result.labels), /RAHASIA/);
  assert.deepEqual(B.detectStack('composer.json', '{"require":{"php":"^8.3","laravel/framework":"x"},"require-dev":{"pestphp/pest":"x"}}'),
    {labels: ['PHP', 'Laravel', 'Pest']});
});

test('manifest rusak atau tanpa stack ditolak tanpa mengulang isinya', () => {
  for (const text of ['RAHASIA', 'null', '[]', '"react"', '{}', '{"dependencies":["react"]}', '{"dependencies":"react"}',
    '{"react":"1"}', '{"__proto__":{"dependencies":{"react":"1"}}}']) {
    const result = B.detectStack('package.json', text);
    assert.ok(result.error, text);
    assert.equal(result.labels, undefined);
    assert.doesNotMatch(result.error, /RAHASIA/);
  }
});

test('konteks mempertahankan draf, menolak duplikat dan kelebihan karakter', () => {
  const line = B.contextLine(['React']);
  const added = B.appendContext('Draf saya', ['React']);
  assert.equal(added.ok, true);
  assert.equal(added.text, 'Draf saya\n\n' + line);
  assert.equal(B.appendContext('', ['React']).text, line);
  assert.equal(B.appendContext(added.text, ['Vue']).ok, false);
  assert.equal(B.appendContext('Draf', []).ok, false);
  const space = B.MAX - line.length - 2;
  assert.equal(B.appendContext('x'.repeat(space), ['React']).ok, true);
  const over = B.appendContext('x'.repeat(space + 1), ['React']);
  assert.equal(over.ok, false);
  assert.equal(over.over, 1);
  assert.ok(over.text.endsWith(line));
});

test('nama stack tidak mengubah topik generator offline', () => {
  const idea = 'Aplikasi pencatat tanaman';
  const labels = Object.values(B.STACKS).flatMap(stack => stack.known.map(entry => entry[1]));
  const plain = Model.offline(idea);
  const enriched = Model.offline(idea + '\n\n' + B.contextLine([...new Set(labels)]));
  assert.equal(enriched.title, plain.title);
  assert.deepEqual(enriched.pages, plain.pages);
  assert.deepEqual(enriched.features, plain.features);
});

test('format rupiah memakai pemisah ribuan', () => {
  assert.equal(B.rupiah(58000), 'Rp58.000');
  assert.equal(B.rupiah(-1450000), '−Rp1.450.000');
});

// Kontrak beranda dan template ruang kerja.
const gallery = new Map([...html.matchAll(/<li class="card" data-slug="([^"]+)" data-title="([^"]+)" data-idea="([^"]+)"/g)]
  .map(([, slug, title, idea]) => [slug, {title, idea}]));
const planCards = new Map(html.split('<li class="pcard">').slice(1).flatMap(part => {
  const slug = part.match(/#template=([^"]+)"/)?.[1];
  if (!slug) return [];
  const stack = part.match(/<ul class="stack"[^>]*>(.*?)<\/ul>/s)?.[1] || '';
  return [[slug, {
    title: part.match(/<h3>([^<]+)<\/h3>/)[1],
    pages: part.match(/<dt>Halaman<\/dt><dd>([^<]+)<\/dd>/)?.[1],
    stack: [...stack.matchAll(/<li>([^<]+)<\/li>/g)].map(m => m[1])
  }]];
}));
const freeze = value => {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(freeze);
  return value;
};

test('slug template sama di beranda dan model', () => {
  const slugs = [...B.SLUGS].sort();
  assert.deepEqual(Model.templates.map(item => item.slug).sort(), slugs);
  assert.deepEqual([...gallery.keys()].sort(), slugs);
  assert.deepEqual([...planCards.keys()].sort(), slugs);
  for (const slug of ['', 'lain', 'Kopi', '__proto__', 'constructor']) assert.equal(Model.template(slug), null, slug);
});

for (const slug of B.SLUGS) {
  test('template ' + slug + ': galeri, kartu, dan plan sesuai', () => {
    const project = Model.template(slug);
    const {plan} = project;
    const card = gallery.get(slug);
    assert.ok(Model.validProject(project));
    assert.equal(project.title, card.title);
    assert.equal(plan.title, card.title);
    assert.equal(project.idea, card.idea);
    assert.equal(plan.summary, card.idea);
    const {title, pages} = planCards.get(slug);
    assert.ok(title.toLowerCase().startsWith(plan.title.toLowerCase()), title);
    if (pages) assert.equal(pages.toLowerCase(), plan.pages.join(', ').toLowerCase() + '.');

    // Pakai ide dari galeri harus menghasilkan rincian yang sama dengan Lihat plan.
    const idea = Model.fromIdeaHash(B.ideaHash(card.idea, 'design')).idea;
    const draft = Model.offline(idea);
    for (const key of ['pages', 'features', 'tasks']) assert.deepEqual(draft[key], plan[key], key);
  });

  test('template ' + slug + ': fitur, grup, dan task terhubung', () => {
    const {plan} = Model.template(slug);
    assert.ok(Model.validPlan(plan));
    assert.ok(plan.features.length >= 3);
    assert.equal(new Set(plan.features.map(f => f.name)).size, plan.features.length);
    const linked = [];
    for (const feature of plan.features) {
      const groups = Model.groups(plan, feature.id);
      assert.deepEqual(groups.map(group => group.name), feature.subfeatures.map(item => item.name));
      assert.ok(groups.length >= 3, feature.name);
      for (const [index, group] of groups.entries()) {
        assert.equal(group.derived, false, group.name);
        // Tiap grup bergerak dari perencanaan, prototipe, sampai implementasi.
        assert.deepEqual([...new Set(group.tasks.map(t => t.phase))], [0, 1, 2], group.name);
        for (const task of group.tasks) {
          assert.equal(task.feature, feature.id);
          assert.equal(task.subfeature, feature.subfeatures[index].id);
          linked.push(task.id);
        }
      }
    }
    assert.deepEqual(linked.sort(), plan.tasks.map(t => t.id).sort());
    assert.ok(plan.tasks.every(t => t.status === 0));
  });

  test('template ' + slug + ': bundleFiles lengkap tanpa mengubah plan', () => {
    const original = Model.template(slug).plan;
    const plan = freeze(structuredClone(original));
    const files = Model.bundleFiles(plan);
    assert.deepEqual(plan, original);
    const perFeature = Object.keys(files).filter(name => name.startsWith('fitur/'));
    assert.deepEqual(Object.keys(files).filter(name => !name.startsWith('fitur/')).sort(),
      ['DESIGN.md', 'PRD.md', 'fitur.md', 'roadmap.md', 'task.md', 'tasks.json']);
    assert.equal(perFeature.length, plan.features.length);
    for (const name of perFeature) assert.match(name, /^fitur\/\d\d-[a-z0-9-]+\.md$/);
    for (const [name, text] of Object.entries(files)) {
      assert.ok(typeof text === 'string' && text.trim(), name);
      assert.doesNotMatch(text, /\bundefined\b|\[object Object\]/, name);
    }

    const data = JSON.parse(files['tasks.json']);
    assert.equal(data.format, 'rancang-tasks-1');
    assert.equal(data.title, plan.title);
    assert.deepEqual(data.features, plan.features.map(f => ({id: f.id, name: f.name,
      subfeatures: f.subfeatures.map(item => ({id: item.id, name: item.name}))})));
    assert.deepEqual(data.tasks, plan.tasks.map(t => ({id: t.id, title: t.title, feature: t.feature, subfeature: t.subfeature,
      phase: Model.phases[t.phase], status: Model.statuses[t.status]})));

    // Escape Markdown tidak memengaruhi pencocokan nama.
    const plain = name => files[name].replaceAll('\\', '');
    for (const page of plan.pages) assert.ok(plain('DESIGN.md').includes('. ' + page + '\n'), page);
    for (const feature of plan.features) {
      for (const name of ['PRD.md', 'fitur.md', 'DESIGN.md', 'roadmap.md']) {
        for (const label of [feature.name, ...feature.subfeatures.map(item => item.name)]) {
          assert.ok(plain(name).includes(label), name + ': ' + label);
        }
      }
    }
    // Tiap berkas fitur memuat task fiturnya sendiri saja.
    for (const [index, feature] of plan.features.entries()) {
      const text = plain(perFeature[index]);
      assert.ok(text.startsWith('# ' + feature.name + '\n'), perFeature[index]);
      const own = plan.tasks.filter(t => t.feature === feature.id);
      assert.equal(text.match(/^- \[[ x]\] /gm)?.length ?? 0, own.length, perFeature[index]);
      for (const task of own) assert.ok(text.includes('- [ ] ' + task.title + ' ('), task.title);
      assert.equal(text.includes('## Kriteria selesai'), own.length > 0);
    }
    const names = new Map(plan.features.map(f => [f.id, f.name]));
    for (const task of plan.tasks) {
      assert.ok(plain('task.md').includes('- [ ] ' + task.title + ' · ' + names.get(task.feature) + ' · Belum mulai'), task.title);
    }
    for (const [phase, name] of Model.phases.entries()) {
      const total = plan.tasks.filter(t => t.phase === phase).length;
      const section = plain('roadmap.md').split('\n## ' + name + '\n')[1];
      assert.ok(section?.split('\n## ')[0].includes('0/' + total + ' selesai'), name);
    }
  });
}

test('saran stack kartu tidak bertentangan dengan plan', t => {
  const known = Object.values(B.STACKS).flatMap(stack => stack.known.map(entry => entry[1]));
  const mentions = (text, label) => new RegExp('(?<!\\w)' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?!\\w)').test(text);
  const suggested = [...planCards].filter(([, card]) => card.stack.length);
  assert.deepEqual(suggested.map(([slug]) => slug).sort(), ['keluarga', 'sekolah', 'studio']);
  for (const [slug, {stack}] of suggested) {
    const {prd} = Model.template(slug).plan;
    const text = prd[4] + '\n' + prd[6];
    const missing = stack.filter(label => !mentions(text, label));
    if ([...known, ...stack].some(label => mentions(text, label))) {
      assert.deepEqual(missing, [], slug + ': stack di plan berbeda dari kartu');
    } else {
      // Plan sengaja belum memilih stack. Kartu harus tetap menyebutnya sebagai saran.
      assert.match(html, /Stack di atas adalah saran awal\./);
      t.diagnostic(slug + ': kartu menyarankan ' + stack.join(', ') + '; plan belum menetapkan stack');
    }
  }
});

// Reproduksi: konteks stack yang disetujui di beranda membuat rincian template hilang di ruang kerja.
const viaWorkspace = text => {
  const {idea} = Model.fromIdeaHash(B.ideaHash(text, 'chat'));
  const next = Model.clarify([], 'pakai asumsi');
  assert.equal(next.direct, true);
  return Model.offline(idea, Model.composeAnswers(next.scope));
};
const withStack = idea => {
  const added = B.appendContext(idea, ['React', 'Next.js']);
  assert.equal(added.ok, true);
  return added.text;
};

for (const slug of B.SLUGS) {
  test('detail galeri ' + slug + ' bertahan dengan konteks stack', () => {
    const {idea, plan: expected} = Model.template(slug);
    const plan = viaWorkspace(withStack(idea));
    assert.ok(plan.summary.includes(idea));
    assert.ok(plan.summary.includes(B.contextLine(['React', 'Next.js'])));
    const names = value => value.features.map(f => (f.subfeatures || []).map(item => item.name));
    assert.deepEqual(names(plan), names(expected));
    assert.deepEqual(plan.features, expected.features);
    assert.deepEqual(plan.tasks, expected.tasks);
  });
}

test('pembanding detail galeri: ide tanpa konteks tetap rinci', () => {
  for (const slug of B.SLUGS) {
    const {idea, plan: expected} = Model.template(slug);
    const plan = viaWorkspace(idea);
    assert.equal(plan.summary, idea);
    assert.deepEqual(plan.features, expected.features, slug);
    assert.deepEqual(plan.tasks, expected.tasks, slug);
  }
});

test('pembanding detail galeri: ide bebas tidak mendapat rincian template', () => {
  // Ide pertama memakai profil topik yang sama dengan galeri kopi, tetapi bukan ide galeri.
  for (const idea of ['Buat toko online untuk pakaian anak', 'Aplikasi pencatat tanaman']) {
    const plain = viaWorkspace(idea);
    const enriched = viaWorkspace(withStack(idea));
    assert.ok(plain.features.every(f => !f.subfeatures), idea);
    assert.deepEqual(enriched.features, plain.features, idea);
    assert.deepEqual(enriched.tasks, plain.tasks, idea);
    assert.ok(enriched.summary.includes(B.contextLine(['React', 'Next.js'])), idea);
  }
});
