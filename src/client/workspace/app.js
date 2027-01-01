(() => {
  'use strict';
  const M = globalThis.Rancang;
  const $ = id => document.getElementById(id);
  const requiredModelFns = [
    'activePhase', 'addTask', 'agentPrompt', 'blockers', 'bundleFiles', 'carryProgress', 'clarify', 'cleanPlan', 'comparePlans',
    'composeAnswers', 'criteria', 'diagrams', 'editSection', 'editTask', 'exchange', 'filterTasks', 'fork', 'fresh',
    'fromExchange', 'fromIdeaHash', 'groups', 'keepSchema', 'markdown', 'nextTask', 'offline', 'phaseLabel', 'phaseNames', 'phaseState',
    'planDocuments', 'priorityOf', 'question', 'removeTask', 'roadmapLayout', 'roadmapOf', 'safeScope', 'sample',
    'planDocument', 'scopeSummary', 'sectionMarkdown', 'setPriorities', 'setPriority', 'setStatuses', 'sortTasks', 'template',
    'transitionText', 'validProject'
  ];
  const requiredModelLists = [
    'layers', 'priorities', 'promptAgents', 'promptModes', 'questions', 'sections', 'sizeNotes', 'sizes', 'statuses',
    'taskOrders', 'templates'
  ];
  const modelReady = Boolean(M) &&
    requiredModelFns.every(name => typeof M[name] === 'function') &&
    requiredModelLists.every(name => Array.isArray(M[name])) &&
    M.supportsPlanProvider === true && M.supportsAstra === true && M.supportsPlanSchema === true && M.ideaLimit === 8000 && M.scopeLimit === 600 && typeof M.clarification === 'string' && typeof M.promptLimit === 'number';
  if (!modelReady) {
    const text = 'Sebagian skrip Rancangin masih memakai cache versi lama sehingga ruang kerja dihentikan sebelum menyentuh data tersimpan. Muat ulang halaman ini (atau muat ulang paksa) untuk memuat versi terbaru.';
    for (const id of ['new', 'library', 'download', 'share']) {
      const control = $(id);
      if (control) control.disabled = true;
    }
    if ($('current')) $('current').textContent = 'Perlu muat ulang';
    if ($('mode')) $('mode').textContent = 'Cache versi lama';
    if ($('notice')) {
      $('notice').textContent = text;
      $('notice').hidden = false;
    }
    if ($('view')) {
      const box = document.createElement('section');
      box.className = 'empty';
      const title = document.createElement('h1');
      title.textContent = 'Versi skrip belum selaras';
      const note = document.createElement('p');
      note.textContent = text;
      const reload = document.createElement('button');
      reload.setAttribute('type', 'button');
      reload.setAttribute('id', 'reload-app');
      reload.className = 'accent';
      reload.textContent = 'Muat ulang halaman';
      reload.addEventListener('click', () => location.reload?.());
      box.append(title, note, reload);
      $('view').replaceChildren(box);
    }
    return;
  }
  const storeKey = 'rancang.workspace.v3';
  // Hanya dibaca. Versi lama (v2 membuang prioritas task; v1 membuang status Gagal) tidak boleh berbagi kunci dengan v3.
  const legacyKeys = ['rancang.workspace.v2', 'rancang.workspace.v1'];
  const tabs = ['Ringkasan', 'PRD', 'Roadmap', 'Task'];
  const icons = [
    'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6',
    'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15',
    'M4 4h16v16H4z M8 12l3 3 5-6'
  ];
  const dialog = $('dialog');
  const pending = new Set();
  // Pengendali permintaan AI yang berjalan, per plan, supaya bisa dibatalkan.
  const requests = new Map();
  // Usulan revisi AI yang belum disetujui. Hanya ada di memori sampai pengguna menerapkannya.
  const reviews = new Map();
  // Hasil Astra berbayar yang gagal disimpan. Bertahan selama tab terbuka sampai dibuang atau tersimpan.
  const paidResults = new Map();
  let activeReview = null;
  const aiModes = new Map();
  const chatErrors = new Map();
  let sandbaseAvailable = false;
  let astraAvailable = false;
  let astraInput;
  const draftKey = 'rancang.drafts.v1';
  // Tiap draf: [id plan, teks, konteks langkah, nama langkah]. Sesi versi lama hanya punya dua nilai pertama.
  const drafts = readDrafts();
  // Draf yang isinya sudah pasti ada di sesi tab; draf lain hilang bila halaman dimuat ulang.
  let keptDrafts = new Set(drafts.map(entry => JSON.stringify(entry)));
  const unsavedKey = 'rancang.unsaved.v1';
  const cloudAvailable = location.origin === 'https://rancangin.cuinc99.dev' || globalThis.RancanginLokal === true;
  const sourceLabel = {ai: 'Cloudflare AI', offline: 'Generator offline', contoh: 'Contoh'};
  const scopeFull = 'Jawaban batasan sudah penuh, jadi koreksi tidak bisa ditambahkan. Kosongkan kolom ini untuk tetap menyetujui plan, atau pilih Ulangi pertanyaan untuk menulis ulang jawaban.';
  const generatorLabel = {offline: 'Offline', ai: 'Cloudflare AI', sandbase: 'SandBase', astra: 'GPT-6.3 Astra'};
  const planSource = plan => plan?.source === 'ai' && ['sandbase', 'astra'].includes(plan.provider)
    ? generatorLabel[plan.provider] : sourceLabel[plan?.source];
  let projects = [];
  let activeId = '';
  let project;
  let readOnly;
  let tab = 0;
  let prdSection = 0;
  let prdZoom = 100;
  // Zoom tiap kanvas (peta dan diagram) disimpan terpisah selama plan terbuka.
  let scales = {};
  let mapNode = 'root';
  let featureFilter = '';
  let phaseFilter = '';
  let groupFilter = '';
  let priorityFilter = '';
  let taskOrder = '0';
  let taskQuery = '';
  let taskView = 'papan';
  // Hanya berpengaruh di ponsel; di layar lebar semua filter selalu tampil.
  let filtersOpen = false;
  let lastBulk = null;
  // Kartu yang sedang diseret di papan.
  let dragged = null;
  let panel = 'plan';
  // Plan dari berkas yang belum disimpan ke Plan saya.
  let imported = null;
  // Perubahan tab lain yang ditunda karena dialog atau AI sedang dipakai.
  let syncLater = false;
  let refreshTasks = null;
  let afterRender = null;
  let viewCleanup = null;
  // Memusatkan ulang kanvas setelah lebar panel berubah.
  let refreshCanvas = null;
  let dialogReturn = '';
  // Melepas komponen Svelte di dialog sebelum isinya diganti.
  let dialogCleanup = null;
  let promptAgent = 'lainnya';
  let promptMode = 'kerjakan';
  const selected = new Set();
  let noticeTimer;
  let storageSnapshot;
  // Isi kunci lama yang diawasi selama v3 belum pernah ditulis.
  let legacySnapshots = null;
  // Alasan penulisan ditahan sampai halaman dimuat ulang; kosong bila aman.
  let storageConflict = '';
  // Plan di luar daftar ini belum pernah tersimpan dan dititipkan ke sesi tab.
  let savedIds = new Set();
  let unsavedKept = true;
  // Migrasi di load() ikut menyimpan; titipan sesi tidak boleh ditimpa sebelum dibaca restoreUnsaved().
  let sessionRead = false;
  // Tautan asal ide yang belum tersimpan; alamatnya dipertahankan sampai penyimpanan berhasil.
  const ideaHashes = new Map();
  // Entri yang tidak dikenali versi ini ikut ditulis kembali apa adanya.
  const unreadable = [];

  // Draf masukan hanya disimpan di sesi tab ini, terpisah dari data plan.
  function readDrafts() {
    try {
      const entries = JSON.parse(globalThis.sessionStorage.getItem(draftKey) || '[]');
      return entries.filter(entry => Array.isArray(entry) && [2, 4].includes(entry.length) &&
        entry.every(value => typeof value === 'string') && entry[1].length <= M.ideaLimit);
    } catch {
      return [];
    }
  }

  function stageLabel(item) {
    if (item.plan) return 'Masukan revisi';
    if (!item.idea) return 'Ide aplikasi';
    const step = M.safeScope(item.scope).length;
    return step === M.questions.length ? 'Koreksi ruang lingkup (opsional)'
      : 'Jawaban ' + (step + 1) + ' dari ' + M.questions.length + ': ' + M.questions[step][0];
  }

  // Draf hanya kembali ke kolom bila langkah dan isi yang mendasarinya masih sama.
  function draftContext(item) {
    return JSON.stringify(item.plan ? ['revisi', item.plan.version] : item.idea ? ['lingkup', item.idea, M.safeScope(item.scope)] : ['ide']);
  }

  function currentDraft(item) {
    const context = draftContext(item);
    return drafts.find(entry => entry[0] === item.id && entry[2] === context)?.[1] ?? '';
  }

  function setDraft(item, value, context = draftContext(item)) {
    const index = drafts.findIndex(entry => entry[0] === item.id && entry[2] === context);
    if (index >= 0) drafts.splice(index, 1);
    if (value) drafts.push([item.id, value, context, stageLabel(item)]);
    storeDrafts();
    if (!unsavedKept) keepUnsaved();
  }

  // Bila gagal, isi lama di sesi tidak berubah.
  function keepInSession(name, value) {
    try {
      const session = globalThis.sessionStorage;
      if (session.getItem(name) !== value) session.setItem(name, value);
      return true;
    } catch {
      return false;
    }
  }

  function storeDrafts() {
    if (keepInSession(draftKey, JSON.stringify(drafts))) keptDrafts = new Set(drafts.map(entry => JSON.stringify(entry)));
    updateWarnings();
  }

  const draftLost = entry => !keptDrafts.has(JSON.stringify(entry));

  // Draf juga hilang bila plan pemiliknya belum tersimpan dan gagal dititipkan.
  function draftsAtRisk() {
    return drafts.filter(entry => draftLost(entry) ||
      (!unsavedKept && !savedIds.has(entry[0]) && projects.some(item => item.id === entry[0])));
  }

  function unsavedText(item) {
    return 'Plan ini belum tersimpan. ' + (!unsavedKept ? 'Salin masukanmu sebelum memuat ulang atau menutup tab ini.'
      : drafts.some(entry => entry[0] === item.id && draftLost(entry))
        ? 'Plan dipulihkan bila tab ini dimuat ulang, tetapi ketikan terbarumu tidak.'
        : 'Plan dan drafnya dipulihkan bila tab ini dimuat ulang, tetapi hilang bila tab ditutup.');
  }

  function draftWarning(item) {
    const risky = new Set(draftsAtRisk().map(entry => entry[0]));
    const own = risky.delete(item.id);
    const others = projects.filter(entry => risky.has(entry.id)).map(entry => '“' + entry.title + '”');
    return [own ? 'Ketikan terbaru belum tersimpan di sesi tab ini dan tidak akan dipulihkan. Salin teksnya sebelum memuat ulang atau menutup tab.' : '',
      others.length ? 'Draf terbaru di ' + others.join(', ') + ' juga bisa hilang. Buka plan itu dan salin teksnya.' : ''].filter(Boolean).join(' ');
  }

  // Dipanggil saat mengetik, jadi hanya teks peringatan yang diubah; kolom dan fokus tidak dibuat ulang.
  function updateWarnings() {
    const note = $('unsaved-text');
    if (note) note.textContent = unsavedText(project);
    const warning = $('draft-warning');
    if (!warning) return;
    const text = draftWarning(project);
    if (warning.textContent !== text) warning.textContent = text;
    $('copy-draft').hidden = !currentDraft(project) || !draftsAtRisk().some(entry => entry[0] === project.id);
  }

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null) continue;
      if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (key === 'class') node.className = value;
      else node.setAttribute(key, value);
    }
    node.append(...children.flat(Infinity).filter(child => child != null));
    return node;
  }

  const button = (text, onclick, attrs = {}) => el('button', {type: 'button', onclick, ...attrs}, text);
  const muted = text => el('p', {class: 'muted'}, text);
  // Tiap baris menjadi elemen sendiri. Baris baru ikut disimpan di dalamnya agar teks yang diseleksi tetap utuh.
  function prose(text) {
    const lines = text.split('\n');
    return el('p', {class: 'prose'}, lines.map((line, index) => {
      const end = index < lines.length - 1 ? '\n' : '';
      // Yang ditebalkan hanya label di awal baris, misalnya “Masalah: …” atau “Tujuan:”, bukan kalimat yang kebetulan memuat titik dua.
      const [, mark = '', lead, rest] = /^(• )?([^:—.!?]{2,70}?(?= —)|[^\s:—.!?,]+(?: [^\s:—.!?,]+){0,4}(?=:))((?: —|:) .*|:)$/.exec(line) ?? [];
      const name = 'line' + (line.startsWith('• ') ? ' point' : rest === ':' ? ' head' : '');
      return lead ? el('span', {class: name}, mark, el('strong', {}, lead), rest + end) : el('span', {class: name}, line + end);
    }));
  }
  function icon(path) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const line = document.createElementNS(svg.namespaceURI, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'line-icon icon');
    svg.setAttribute('aria-hidden', 'true');
    line.setAttribute('d', path);
    svg.append(line);
    return svg;
  }
  function svgNode(tag, attrs, ...children) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    node.append(...children);
    return node;
  }
  const box = ({x, y, width, height}) => 'left:' + x + 'px;top:' + y + 'px;width:' + width + 'px;height:' + height + 'px';
  const option = (label, value) => el('option', {value}, label);

  function notify(text) {
    if (storageConflict) return;
    clearTimeout(noticeTimer);
    placeNotice();
    $('notice').textContent = text;
    $('notice').hidden = false;
    noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 4700);
  }

  // Dialog modal membuat isi di luarnya inert, jadi pemberitahuan ikut pindah ke dalam dialog.
  function placeNotice() {
    if (dialog.open) dialog.append($('notice'));
  }

  function load() {
    let legacy;
    try {
      const stored = localStorage.getItem(storeKey);
      let watched = null;
      if (stored === null) {
        watched = [];
        for (const name of legacyKeys) {
          const value = localStorage.getItem(name);
          watched.push([name, value]);
          if (value !== null) {
            legacy = value;
            break;
          }
        }
      }
      storageSnapshot = stored;
      legacySnapshots = watched;
    } catch {
      notify('Penyimpanan lokal tidak dapat dibaca.');
      return;
    }
    const raw = storageSnapshot ?? legacy;
    if (raw == null) return;
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      // Diperlakukan sama dengan bentuk data yang salah.
    }
    if (!Array.isArray(data?.projects)) {
      if (storageSnapshot === null) notify('Data workspace versi lama tidak dapat dibaca. Data itu dibiarkan utuh dan tidak ditimpa.');
      else holdStorage('data tersimpan tidak dapat dibaca',
        'Data workspace tersimpan tidak dapat dibaca, jadi Rancangin tidak menimpanya. Perubahan di halaman ini tidak akan tersimpan. Unduh plan yang penting.');
      return;
    }
    for (const item of data.projects) {
      if (M.validProject(item)) projects.push({...item, plan: item.plan ? M.cleanPlan(item.plan) : null});
      else unreadable.push(item);
    }
    savedIds = new Set(projects.map(item => item.id));
    if (typeof data.activeId === 'string') activeId = data.activeId;
    if (legacy !== undefined && !persist(projects, activeId,
      'Data lama belum dapat dipindahkan karena penyimpanan tidak tersedia atau penuh. Data lama tetap utuh. Unduh salinan sebelum mengubah plan.')) return;
    if (unreadable.length) notify(unreadable.length + ' plan tidak dikenali versi ini. Datanya tetap disimpan.');
  }

  // Benar bila plan yang sedang dikerjakan AI masih ada dan tahapnya sama, jadi hasilnya tetap bisa disimpan ke sana.
  function keepsBusyPlans(stored) {
    const busy = projects.filter(({id}) => pending.has(id) || reviews.has(id) || paidResults.has(id));
    if (!busy.length) return true;
    try {
      const incoming = JSON.parse(stored).projects;
      return busy.every(item => incoming.some(entry => entry?.id === item.id && !entry.plan === !item.plan));
    } catch {
      return false;
    }
  }

  // Tab lain baru saja menyimpan. Dimuat langsung bila tidak ada pekerjaan di tab ini yang bisa tertimpa;
  // selain itu ditunda, dan penyimpanan berikutnya tetap dijaga oleh pemeriksaan konflik di writeWorkspace().
  function syncTabs() {
    let stored;
    try {
      stored = localStorage.getItem(storeKey);
    } catch {
      return;
    }
    syncLater = false;
    if (storageConflict || stored === null || stored === storageSnapshot) return;
    if (dialog.open || projects.some(item => !savedIds.has(item.id)) || !keepsBusyPlans(stored)) {
      syncLater = true;
      return;
    }
    const typing = document.activeElement === $('entry');
    const top = $('view').scrollTop;
    const own = activeId;
    const before = projects;
    projects = [];
    unreadable.length = 0;
    load();
    if (storageConflict) {
      projects = before;
      return;
    }
    // Objek lama tetap dipakai karena permintaan AI yang berjalan memegangnya.
    projects = projects.map(item => {
      const mine = before.find(entry => entry.id === item.id);
      return mine ? overwrite(mine, item) : item;
    });
    const found = projects.find(item => item.id === project.id);
    if (!readOnly && !found) {
      const next = projects.find(item => item.id === activeId);
      open(next ?? M.sample(), !next, false);
      notify('Plan yang terbuka dihapus di tab lain.');
      return;
    }
    // Tiap tab tetap membuka plan miliknya sendiri.
    if (!readOnly) {
      activeId = own;
      project = found;
    }
    // Kartu yang sedang diseret milik papan yang akan digambar ulang.
    dragged = null;
    lastBulk = null;
    for (const id of selected) if (!project.plan?.tasks.some(task => task.id === id)) selected.delete(id);
    if (featureFilter && !project.plan?.features.some(feature => feature.id === featureFilter)) featureFilter = groupFilter = '';
    render();
    $('view').scrollTop = top;
    if (typing) $('entry')?.focus();
    if (!readOnly) notify('Perubahan dari tab lain sudah dimuat.');
  }

  function holdStorage(reason, text) {
    storageConflict = reason;
    clearTimeout(noticeTimer);
    placeNotice();
    $('notice').textContent = text;
    $('notice').hidden = false;
  }

  function writeWorkspace(nextProjects, nextActiveId) {
    if (storageConflict) return false;
    const nextSnapshot = JSON.stringify({projects: [...nextProjects, ...unreadable], activeId: nextActiveId});
    if (localStorage.getItem(storeKey) !== storageSnapshot ||
        legacySnapshots?.some(([name, value]) => localStorage.getItem(name) !== value)) {
      holdStorage('workspace berubah di tab lain',
        'Konflik penyimpanan: data workspace berubah di tab lain. Salin masukan atau unduh plan yang terbuka, lalu muat ulang halaman.');
      return false;
    }
    localStorage.setItem(storeKey, nextSnapshot);
    storageSnapshot = nextSnapshot;
    legacySnapshots = null;
    savedIds = new Set(nextProjects.map(item => item.id));
    if ([...ideaHashes.values()].includes(location.hash)) history.replaceState(null, '', location.href.split('#')[0]);
    ideaHashes.clear();
    keepUnsaved();
    $('unsaved')?.remove();
    return true;
  }

  // Titipkan plan yang belum tersimpan ke sesi tab agar ID dan drafnya bertahan setelah muat ulang.
  function keepUnsaved() {
    if (!sessionRead) return;
    const entries = projects.filter(item => !savedIds.has(item.id)).map(item => ({item, hash: ideaHashes.get(item.id) ?? ''}));
    unsavedKept = keepInSession(unsavedKey, JSON.stringify({activeId, entries}));
    // Ruang sesi bisa baru saja lega, jadi draf yang tadi gagal dicoba lagi.
    if (drafts.some(draftLost)) storeDrafts();
    else updateWarnings();
  }

  function restoreUnsaved() {
    sessionRead = true;
    let data;
    try {
      data = JSON.parse(globalThis.sessionStorage.getItem(unsavedKey));
    } catch {
      return;
    }
    if (!Array.isArray(data?.entries)) return;
    const entries = data.entries.filter(entry => M.validProject(entry?.item) && !savedIds.has(entry.item.id));
    if (!entries.length) return;
    if (typeof data.activeId === 'string') activeId = data.activeId;
    for (const {item, hash} of entries) {
      projects.push({...item, plan: item.plan ? M.cleanPlan(item.plan) : null});
      if (typeof hash !== 'string' || !hash.startsWith('#idea=')) continue;
      ideaHashes.set(item.id, hash);
      if (hash === location.hash) activeId = item.id;
    }
    if (save()) notify('Plan yang belum tersimpan sudah dipulihkan dan disimpan.');
  }

  // undo mengembalikan perubahan sementara di memori sebelum plan dititipkan ke sesi.
  function persist(nextProjects, nextActiveId, message, undo) {
    try {
      if (writeWorkspace(nextProjects, nextActiveId)) return true;
    } catch {
      notify(message);
    }
    undo?.();
    keepUnsaved();
    return false;
  }

  function save(undo) {
    return persist(projects, activeId, 'Penyimpanan lokal tidak tersedia atau penuh. Unduh salinan untuk menyimpan plan.', undo);
  }

  const unsavedInput = 'Masukan belum tersimpan karena penyimpanan lokal tidak tersedia atau penuh. Teks dan langkahmu tidak berubah.';

  // Tulis perubahan proyek lebih dulu; memori baru diubah setelah penyimpanan berhasil.
  function commit(item, change) {
    const next = {...item, messages: [...item.messages]};
    change(next);
    if (!persist(projects.map(entry => entry === item ? next : entry), activeId, unsavedInput)) return false;
    overwrite(item, next);
    return true;
  }

  function overwrite(item, next) {
    for (const name of Object.keys(item)) if (!(name in next)) delete item[name];
    return Object.assign(item, next);
  }

  function fromLocation() {
    if (location.hash === '#contoh') {
      open(M.sample(), true, false);
      return;
    }
    if (location.hash.startsWith('#template=')) {
      const item = M.template(location.hash.slice(10));
      if (item) {
        open(item, true, false);
        return;
      }
      history.replaceState(null, '', location.href.split('#')[0]);
      notify('Contoh plan tidak ditemukan.');
    }
    if (location.hash.startsWith('#idea=')) {
      const {hash, href} = location;
      const restored = projects.find(entry => ideaHashes.get(entry.id) === hash);
      const item = restored ?? M.fromIdeaHash(hash);
      if (item) {
        if (!restored) projects.push(item);
        ideaHashes.set(item.id, hash);
        if (!open(item, false)) history.replaceState(null, '', href);
        $('entry')?.focus();
        return;
      }
      history.replaceState(null, '', location.href.split('#')[0]);
      notify('Ide di tautan kosong atau terlalu besar.');
    }
    if (location.hash.startsWith('#plan=')) {
      try {
        if (location.hash.length > 3900000) throw new Error('Tautan terlalu besar.');
        open(fromLink(location.hash.slice(6)), true, false);
        return;
      } catch {
        notify('Tautan plan rusak atau terlalu besar.');
      }
    }
    const stored = projects.find(item => item.id === activeId);
    open(stored || M.sample(), !stored, false);
  }

  // Tautan dari share() diawali %7B. Bila diawali kurung kurawal, aplikasi chat sudah mendekodenya dan browser hanya
  // menyandikan ulang spasi, kutip, <, >, `, dan huruf non-ASCII. Mendekode semuanya akan mengubah teks seperti a%2Fb.
  function fromLink(text) {
    if (!text.startsWith('{')) return M.fromExchange(decodeURIComponent(text));
    try {
      JSON.parse(text);
      return M.fromExchange(text);
    } catch {
      return M.fromExchange(text.replace(/%(?:20|22|3C|3E|60)|(?:%[89A-F][0-9A-F])+/g, part => {
        try {
          return decodeURIComponent(part);
        } catch {
          return part;
        }
      }));
    }
  }

  function open(item, locked, clearHash = true, keepDialog = false) {
    if (clearHash && location.hash) history.replaceState(null, '', location.href.split('#')[0]);
    clearAstraInput();
    if (dialog.open && !keepDialog) dialog.close();
    project = item;
    readOnly = locked;
    let saved = true;
    if (clearHash && !locked) {
      activeId = item.id;
      saved = save();
    }
    tab = prdSection = 0;
    scales = {};
    lastBulk = null;
    mapNode = 'root';
    clearFilters();
    showPanel(item.plan ? 'plan' : 'chat');
    render();
    $('scope-preview')?.focus();
    return saved;
  }

  function keepImport() {
    const item = project;
    projects.push(item);
    if (open(item, false)) notify('“' + item.title + '” disimpan di Plan saya.');
    $(narrow() ? 'view' : 'entry')?.focus();
  }

  const narrow = () => matchMedia('(max-width: 680px)').matches;

  // Di ponsel hanya satu panel yang tampil: percakapan atau dokumen plan. Di layar lebar keduanya berdampingan.
  function showPanel(name) {
    panel = name;
    $('workspace')?.setAttribute('data-panel', name);
    $('panel-chat')?.setAttribute('aria-pressed', String(name === 'chat'));
  }

  // Di layar lebar percakapan bisa ditutup supaya papan dan peta memakai seluruh lebar.
  function toggleChat(visible) {
    $('workspace').setAttribute('data-chat', visible ? 'buka' : 'tutup');
    $('hide-chat').setAttribute('aria-expanded', String(visible));
    refreshCanvas?.();
    $(visible ? 'hide-chat' : 'panel-chat').focus();
  }

  function clearFilters() {
    featureFilter = phaseFilter = groupFilter = priorityFilter = taskQuery = '';
    selected.clear();
  }

  function create() {
    const item = M.fresh();
    projects.push(item);
    open(item, false);
    $('entry')?.focus();
  }

  function duplicate(source = project) {
    const item = M.fork(source);
    projects.push(item);
    if (open(item, false)) notify('Plan disalin dan siap diedit.');
    $(narrow() && item.plan ? 'view' : 'entry')?.focus();
  }

  // Aksi yang membuat plan baca saja menjadi milik pengguna.
  function keepButton() {
    return imported === project ? button('Simpan ke Plan saya', keepImport, {class: 'accent'})
      : button('Duplikasi plan', () => duplicate(), {class: 'accent'});
  }

  function render() {
    $('current').textContent = project.title;
    // Tampil saat panel percakapan tertutup, supaya aksinya tetap terjangkau di ponsel.
    $('keep-bar')?.replaceChildren(...(readOnly ? [el('span', {}, imported === project ? 'Pratinjau berkas' : 'Salinan baca saja'), keepButton()] : []));
    $('download').disabled = !project.plan;
    $('share').disabled = !project.plan;
    renderChat(true);
    renderTabs();
    $('view').setAttribute('data-masuk', 'buka');
    renderView(true);
  }

  // Generator yang dipilih sudah terlihat di kolom isian, jadi kepala percakapan cukup menyebut asal plan atau yang sedang terjadi.
  function renderMode() {
    const source = planSource(project.plan);
    const busy = pending.has(project.id);
    const origin = source ? source === sourceLabel.contoh ? 'Plan contoh' : 'Disusun dengan ' + source : '';
    $('mode').textContent = readOnly ? ['Baca saja', origin].filter(Boolean).join('. ')
      : busy ? 'Sedang menyusun dengan ' + generatorLabel[aiModes.get(project.id) ?? 'offline']
      : reviews.has(project.id) ? 'Revisi AI siap ditinjau'
      : origin || 'Plan belum disusun';
    $('mode').setAttribute('data-sibuk', String(busy));
  }

  // Ruang isian pengguna dalam byte JSON, di bawah batas konteks rinci di route.ts setelah dikurangi instruksi.
  const detailedRoom = 90000;
  // Judul task lama dikirim terpisah supaya revisi memakai judul yang sama. Bersama isi plan, kirimannya tetap di bawah 128 KiB.
  const taskRoom = 24000;

  function taskTitles(plan) {
    const features = new Map(plan.features.map(feature => [feature.id, feature]));
    let size = 0;
    // Yang sudah dikerjakan didahulukan karena progresnya yang perlu dicocokkan.
    return plan.tasks.slice().sort((a, b) => Number(b.status !== 0) - Number(a.status !== 0)).map(task => {
      const feature = features.get(task.feature);
      return {feature: feature.name, subfeature: feature.subfeatures?.find(item => item.id === task.subfeature)?.name ?? '', title: task.title};
    }).filter(entry => (size += new TextEncoder().encode(JSON.stringify(entry)).length + 1) <= taskRoom);
  }

  // Penyedia rinci juga menerima isi plan lama, supaya rincian yang tidak diminta berubah tetap terbawa.
  function revisionContext(plan, detailed, {idea, answers, feedback}) {
    if (!plan) return null;
    const cut = (value, length) => value.slice(0, length).replace(/[\uD800-\uDBFF]$/, '');
    if (!detailed) {
      const features = 'Fitur saat ini:\n' + plan.features.slice(0, 20).map(feature => '- ' + cut(feature.name.replace(/\s+/g, ' ').trim(), 60)).join('\n') + '\n\nRingkasan: ';
      return {summary: features + cut(plan.summary, 2000 - features.length), version: plan.version};
    }
    const context = {summary: cut(plan.summary, 2000), version: plan.version, tasks: taskTitles(plan)};
    // Pendekkan isi plan lama, bukan masukan pengguna, bila seluruhnya melebihi batas server.
    for (let limit = 40000; limit >= 1000;) {
      const document = M.planDocument(plan, limit);
      // Bentuk dan urutan bidang mengikuti contextFor di prompts.ts.
      const size = new TextEncoder().encode(JSON.stringify(JSON.stringify({ide: idea, klarifikasi: answers,
        revisi: feedback, ringkasanSebelumnya: context.summary, planLama: document}))).length;
      if (size <= detailedRoom) return {...context, document};
      limit = Math.floor(Math.min(limit, document.length) * Math.min(.9, detailedRoom / size));
    }
    return context;
  }

  function chatMessage(message) {
    const attrs = {class: 'message ' + message.role, role: 'group', 'aria-label': message.role === 'user' ? 'Anda' : 'Rancangin'};
    if (message.role === 'assistant' && message.text.startsWith(M.question(0) + '\nJawab satu per satu.') &&
        message.text.includes('dalam dua baris sekaligus')) return el('div', attrs, M.clarification);
    if (message.role !== 'user' || message.text.length <= 420) return el('div', attrs, message.text);
    const text = el('span', {}, message.text.slice(0, 360).replace(/[\uD800-\uDBFF]$/, '') + '…');
    const toggle = button('Tampilkan semua', () => {
      const expanded = toggle.getAttribute('aria-expanded') !== 'true';
      text.textContent = expanded ? message.text : message.text.slice(0, 360).replace(/[\uD800-\uDBFF]$/, '') + '…';
      toggle.textContent = expanded ? 'Ringkas' : 'Tampilkan semua';
      toggle.setAttribute('aria-expanded', String(expanded));
    }, {class: 'link', 'aria-expanded': 'false'});
    return el('div', attrs, text, toggle);
  }

  function renderChat(scroll = false) {
    const messages = $('messages');
    const oldScroll = messages.scrollTop;
    renderMode();
    const scope = M.safeScope(project.scope);
    const step = scope.length;
    const clarifying = Boolean(project.idea) && !project.plan;
    const confirming = clarifying && step === M.questions.length;
    const question = clarifying && !confirming ? M.question(step) : null;
    const last = project.messages.at(-1);
    const summary = confirming && !readOnly ? M.scopeSummary(project.idea, scope) : null;
    const activeError = chatErrors.get(project.id);
    const extraStart = summary?.lastIndexOf('\n• Fitur awal:') ?? -1;
    const history = project.messages.filter(message => {
      if (readOnly || message.role !== 'assistant') return true;
      if (summary && (message.text === summary ||
          message.text.replace('Penyedia AI yang dipilih, dapat', 'Penyedia AI yang dipilih dapat') === summary)) return false;
      if (message !== last) return true;
      if (summary && message.text === activeError) return false;
      return !question || (message.text !== question && !message.text.startsWith(question + '\n'));
    });
    messages.replaceChildren(...history.map(chatMessage));
    if (!project.messages.length) messages.append(...(readOnly ? [muted('Salinan ini berisi dokumen plan.')]
      : project.plan ? [muted('Riwayat percakapan tidak ikut di berkas salinan. Tulis masukan di bawah untuk merevisi plan ini.')]
      : [muted('Ceritakan ide dan siapa yang akan menggunakannya, atau mulai dari contoh ini.'), starterList()]));
    const editor = $('composer');
    if (readOnly) {
      editor.replaceChildren(el('div', {class: 'locked'}, muted(imported === project
        ? 'Berkas ini baru dibuka sebagai pratinjau dan belum tersimpan. Simpan untuk mengubah dan merevisinya.'
        : 'Ini salinan baca saja. Duplikasi untuk melanjutkan percakapan dan mengubah plan.'), keepButton()));
      messages.scrollTop = scroll ? messages.scrollHeight : oldScroll;
      return;
    }
    const busy = pending.has(project.id);
    const waiting = reviews.has(project.id);
    const frozen = busy || waiting ? '' : null;
    const limit = confirming && scope[2] ? Math.max(0, M.scopeLimit - scope[2].length - 2) : M.scopeLimit;
    const label = question ?? stageLabel(project);
    const placeholder = project.plan ? 'Misalnya: tambah fitur Pengingat' : confirming ? 'Kosongkan bila sudah sesuai'
      : clarifying ? M.questions[step][2] : 'Misalnya: aplikasi reservasi studio untuk pelanggan dan admin';
    const entry = el('textarea', {id: 'entry', maxlength: project.idea ? 2000 : M.ideaLimit, 'aria-describedby': clarifying ? 'answer-limit' : null, required: confirming ? null : '', placeholder, disabled: frozen});
    const submitLabel = () => busy ? 'Menyusun…' : waiting ? 'Tinjau revisi' : project.plan ? 'Revisi plan'
      : confirming ? entry.value.trim() ? 'Perbarui lingkup' : 'Setuju, buat plan' : clarifying ? 'Kirim jawaban' : 'Kirim ide';
    const item = project;
    entry.value = currentDraft(item);
    const answerLimit = clarifying ? el('small', {id: 'answer-limit', class: 'muted', role: 'status'}) : null;
    function updateAnswerLimit() {
      if (!answerLimit) return;
      const remaining = limit - entry.value.trim().length;
      answerLimit.textContent = !limit ? scopeFull : remaining < 0
        ? 'Kelebihan ' + -remaining + ' karakter. Persingkat teks sebelum dikirim.'
        : 'Sisa ' + remaining + ' dari ' + limit + ' karakter.';
    }
    updateAnswerLimit();
    const submit = el('button', {class: 'accent', type: 'submit', disabled: busy ? '' : null}, submitLabel());
    entry.addEventListener('input', () => {
      setDraft(item, entry.value);
      submit.textContent = submitLabel();
      updateAnswerLimit();
    });
    const shortcuts = waiting ? button('Buang usulan', () => {
      reviews.delete(item.id);
      renderChat();
      $('entry')?.focus();
      notify('Usulan revisi dibuang. Plan dan masukan tidak berubah.');
    }) : busy ? requests.has(item.id) ? button('Batalkan', () => requests.get(item.id)?.abort('batal'), {id: 'cancel-ai'}) : null : !clarifying ? null : confirming
      ? button('Ulangi pertanyaan', () => restartScope(item))
      : button('Pakai asumsi', () => {
        if (entry.value.trim()) {
          notify('Jawaban yang kamu ketik belum dikirim. Kirim dulu atau kosongkan kolomnya sebelum memakai asumsi.');
          entry.focus();
          return;
        }
        submitChat('pakai asumsi', '');
      });
    const notice = el('p', {class: 'generator-note muted', id: 'generator-note'});
    function explainProvider(mode) {
      notice.hidden = mode === 'offline';
      const recipient = mode === 'astra' ? 'SandBase, model GPT-6.3 Astra (berbayar)' : mode === 'sandbase' ? 'SandBase, model DeepSeek V4.1 Flash' : 'Cloudflare AI';
      notice.replaceChildren(el('strong', {class: 'generator-recipient'}, recipient),
        el('span', {class: 'generator-details', tabindex: '0'}, 'Rancangin mengirim ide, jawaban, masukan revisi, ringkasan plan, dan nama fitur' + (mode === 'ai' ? '. ' : '. Saat revisi, isi PRD, fitur, skema data, dan judul task plan ini juga dikirim; plan yang sangat besar dikirim sebagian. ') + 'Hindari data sensitif. ' + (mode === 'ai' ? 'Hasilnya lebih ringkas dan tanpa rincian kolom tabel, biasanya selesai di bawah satu menit; pilih SandBase bila tersedia untuk plan yang rinci. ' : 'Plan rinci disusun tiga tahap: spesifikasi, skema data, lalu task. Biasanya 2–7 menit, lebih lama saat layanannya sibuk. ') + (mode === 'ai' ? 'Kuotanya terbatas per hari, dengan jeda 8 detik antar permintaan' : 'Tanpa batas harian, dengan jeda 8 detik antar permintaan') + (mode === 'astra' ? '' : ' yang berlaku bersama untuk semua pengguna') + '. Pakai asumsi membuka pratinjau. AI menyusun plan baru hanya setelah kamu memilih Setuju, buat plan. Revisi AI menjadi salinan baru setelah kamu menyetujui perbandingannya.'));
    }
    const mode = aiModes.get(item.id) ?? 'offline';
    explainProvider(mode);
    const generator = cloudAvailable ? el('select', {id: 'generator', 'aria-label': 'Generator', 'aria-describedby': mode === 'offline' ? null : 'generator-note', disabled: frozen,
      onchange: event => {
        const selected = event.target.value;
        if (astraInput) {
          clearAstraInput();
          dialog.close();
        }
        if (selected === 'ai' || (selected === 'sandbase' && sandbaseAvailable) || (selected === 'astra' && astraAvailable)) aiModes.set(item.id, selected);
        else aiModes.delete(item.id);
        const currentMode = aiModes.get(item.id) ?? 'offline';
        explainProvider(currentMode);
        if (currentMode === 'offline') generator.removeAttribute('aria-describedby');
        else generator.setAttribute('aria-describedby', 'generator-note');
        renderMode();
      }}, option('Offline', 'offline'), option('Cloudflare AI', 'ai'),
      sandbaseAvailable ? option(generatorLabel.sandbase, 'sandbase') : null,
      astraAvailable ? option('GPT-6.3 Astra (berbayar)', 'astra') : null) : null;
    if (generator) generator.value = mode;
    editor.replaceChildren(el('form', {class: 'composer', 'data-sibuk': busy ? '' : null, onsubmit: event => {
      event.preventDefault();
      if (reviews.has(item.id)) {
        if (item === project) openReview(item, reviews.get(item.id));
        return;
      }
      const value = entry.value.trim();
      if (!value && (entry.value || !confirming)) {
        notify(confirming ? 'Kosongkan kolom untuk menyetujui, atau tulis koreksi.' : 'Isi kolom sebelum mengirim.');
        entry.focus();
        return;
      }
      if (item === project && !pending.has(item.id)) submitChat(value, entry.value);
    }}, unsavedNotice(item), paidNotice(item),
    summary ? el('div', {id: 'scope-preview', class: 'scope-preview', tabindex: '0', role: 'region', 'aria-label': 'Ringkasan ruang lingkup'},
      el('div', {class: 'scope-answers', tabindex: scope.join('').length > 360 ? '0' : null},
        extraStart < 0 ? summary : summary.slice(0, extraStart)),
      extraStart < 0 ? null : el('details', {},
        el('summary', {}, 'Lihat usulan fitur dan halaman'),
        el('div', {}, summary.slice(extraStart + 1)))) : null,
    question ? el('p', {class: 'muted answer-guide'}, 'Satu kiriman untuk setiap pertanyaan.') : null,
    el('label', {for: 'entry'}, label), entry, answerLimit,
    activeError ? el('p', {id: 'chat-error', class: 'chat-error', tabindex: '-1', role: 'alert'}, activeError) : null,
    el('p', {class: 'draft-warning', id: 'draft-warning', role: 'status'}),
    button('Salin ketikan terbaru', () => copy(entry.value), {id: 'copy-draft'}),
    waiting ? muted('Usulan revisi AI belum disimpan dan akan hilang bila halaman dimuat ulang.') : null,
    el('div', {class: 'composer-actions'}, generator, el('div', {class: 'send-actions'}, shortcuts, submit)), cloudAvailable ? notice : null,
    busy ? el('p', {id: 'keep-open', class: 'muted', role: 'status'}, 'Jangan tutup halaman ini. ' + (['sandbase', 'astra'].includes(mode) ? 'Spesifikasi, skema data, dan task disusun berurutan, biasanya 2–7 menit. ' : '') + 'Hasil AI hilang bila halaman ditutup atau dimuat ulang sebelum selesai.') : null,
    busy ? el('progress', {'aria-label': 'Penyusunan plan sedang berlangsung'}) : null), oldDrafts(item));
    updateWarnings();
    $('steps')?.replaceChildren(...planSteps());
    messages.scrollTop = scroll ? messages.scrollHeight : oldScroll;
  }

  // Titik awal untuk kolom yang masih kosong. Teksnya hanya diisikan, belum dikirim.
  const starters = [
    ['Reservasi studio', 'Aplikasi reservasi studio foto: pelanggan memilih paket dan jam, pemilik studio mengatur jadwal.'],
    ['Kasir warung', 'Aplikasi kasir untuk warung: catat penjualan, stok menipis, dan utang pelanggan.'],
    ['Absensi kelas', 'Portal kelas untuk guru: absensi harian, rekap per siswa, dan pengumuman ke orang tua.']
  ];
  function starterList() {
    return el('div', {class: 'starters', role: 'group', 'aria-label': 'Contoh ide'}, starters.map(([name, text]) => button(name, () => {
      const entry = $('entry');
      entry.value = text;
      setDraft(project, text);
      entry.focus();
    })));
  }

  function unsavedNotice(item) {
    if (savedIds.has(item.id)) return null;
    return el('div', {class: 'unsaved', id: 'unsaved'}, el('p', {class: 'muted', id: 'unsaved-text'}, unsavedText(item)),
    storageConflict ? null : button('Coba simpan lagi', () => {
      const saved = save();
      renderChat();
      (saved ? $('entry') : $('retry-save') ?? $('entry'))?.focus();
      if (saved) notify('Plan disimpan.');
    }, {id: 'retry-save'}));
  }

  const proposalFile = (title, plan) => M.exchange({...M.fresh(), title, plan});

  function downloadProposal(file) {
    download(file, 'rancangin-usulan-astra.json', 'application/json');
  }

  function keepPaid(item, file) {
    paidResults.set(item.id, {file, downloaded: false});
    const text = 'Hasil Astra untuk “' + item.title + '” belum tersimpan. Unduh JSON-nya sebelum memuat ulang halaman.';
    // Peringatan konflik menyuruh memuat ulang, jadi teksnya diganti agar hasil berbayar tidak ikut hilang.
    if (storageConflict) holdStorage(storageConflict, 'Konflik penyimpanan: ' + storageConflict + '. ' + text);
    else notify(text);
  }

  function paidNotice(item) {
    const result = paidResults.get(item.id);
    if (!result) return null;
    return el('div', {class: 'unsaved', id: 'paid-result', tabindex: '-1', role: 'group', 'aria-label': 'Hasil Astra belum tersimpan'},
      el('p', {}, 'Hasil Astra berbayar belum tersimpan dan hilang bila halaman dimuat ulang. Unduh dulu, lalu buka lewat Plan saya → Buka berkas salinan. Pengiriman baru ke Astra ditahan sampai hasil ini dibuang.'),
      button('Unduh hasil Astra (JSON)', () => {
        downloadProposal(result.file);
        result.downloaded = true;
      }),
      button('Buang hasil Astra', () => {
        paidResults.delete(item.id);
        if (storageConflict) holdStorage(storageConflict, 'Penyimpanan ditahan karena ' + storageConflict + '. Salin masukan atau unduh plan yang terbuka, lalu muat ulang halaman.');
        renderChat();
        $('entry')?.focus();
      }));
  }

  // Draf dari langkah yang sudah berubah tidak diisikan ke kolom; pengguna meninjau dan menyalinnya sendiri.
  function oldDrafts(item) {
    const context = draftContext(item);
    return el('div', {class: 'old-drafts', id: 'old-drafts'}, drafts.filter(entry => entry[0] === item.id && entry[2] !== context).map(entry => {
      const block = el('details', {class: 'change', open: ''},
        el('summary', {}, 'Draf lama belum terkirim' + (entry[3] ? ': ' + entry[3] : '')),
        muted('Langkah plan ini sudah berubah atau tidak diketahui, jadi draf tidak diisikan otomatis.'),
        el('p', {class: 'prose'}, entry[1]),
        el('div', {class: 'menu-actions'}, button('Salin draf', () => copy(entry[1])), button('Hapus draf', () => {
          drafts.splice(drafts.indexOf(entry), 1);
          storeDrafts();
          block.remove();
          $('entry')?.focus();
        })));
      return block;
    }));
  }

  function addMessage(item, role, text) {
    item.messages.push({role, text});
    if (item.messages.length > 100) item.messages.splice(0, item.messages.length - 100);
  }

  function restartScope(item) {
    if (item !== project || item.plan || pending.has(item.id)) return;
    if (!commit(item, next => {
      next.scope = [];
      addMessage(next, 'assistant', M.clarification);
    })) return;
    chatErrors.delete(item.id);
    renderChat(true);
    $('entry')?.focus();
  }

  // Satu langkah percakapan. Bila gagal disimpan, langkah dan teks di kolom dibiarkan.
  function advance(item, value, change) {
    const context = draftContext(item);
    if (!commit(item, next => {
      addMessage(next, 'user', value);
      change(next);
    })) return;
    setDraft(item, '', context);
    chatErrors.delete(item.id);
    renderChat(true);
    ($('scope-preview') ?? $('entry'))?.focus();
  }

  function clearAstraInput() {
    if (astraInput) astraInput.value = '';
    astraInput = undefined;
  }

  function confirmAstra(item, typed) {
    if (astraInput) return;
    const code = el('input', {id: 'astra-code', type: 'password', autocomplete: 'off',
      required: '', minlength: 8, maxlength: 128, pattern: '[!-~]{8,128}'});
    showDialog('GPT-6.3 Astra via SandBase (berbayar)',
      el('dl', {class: 'facts'},
        el('dt', {}, 'Yang dikirim'), el('dd', {}, 'Ide, jawaban klarifikasi, dan masukan revisi. Saat revisi, isi PRD, fitur, skema data, dan judul task plan ini juga dikirim; plan yang sangat besar dikirim sebagian. Hindari data sensitif.'),
        el('dt', {}, 'Biaya'), el('dd', {}, 'Sekitar US$1,50 untuk plan baru. Revisi plan besar bisa mencapai sekitar US$3.',
          el('small', {}, 'Satu permintaan memakai 3–6 panggilan AI. Tarifnya US$8 input dan US$40 output per sejuta token, dengan output paling banyak 8.000 token tiap panggilan. Biaya aktual mengikuti jumlah token, dan jawaban yang gagal dipakai tetap bisa ditagih.')),
        el('dt', {}, 'Batas'), el('dd', {}, 'Tanpa batas harian, dengan jeda 8 detik antar permintaan. Total biaya mengikuti jumlah permintaan.')),
      el('form', {onsubmit: event => {
        event.preventDefault();
        if (!dialog.open || astraInput !== code || item !== project || aiModes.get(item.id) !== 'astra') return;
        const credential = code.value;
        if (!/^[!-~]{8,128}$/.test(credential) || /\s/.test(credential)) {
          notify('Masukkan kode uji 8–128 karakter ASCII tanpa spasi.');
          code.focus();
          return;
        }
        clearAstraInput();
        dialog.close();
        void submitChat(typed.trim(), typed, credential);
      }}, el('div', {class: 'field'}, el('label', {for: 'astra-code'}, 'Kode uji pribadi'), code),
      el('div', {class: 'menu-actions end'}, button('Batal', () => {
        clearAstraInput();
        dialog.close();
      }), el('button', {type: 'submit', class: 'accent'}, 'Kirim ke Astra'))));
    astraInput = code;
    dialogReturn = 'entry';
    code.focus();
  }

  // typed adalah isi kolom apa adanya; value adalah masukan yang diproses.
  async function submitChat(value, typed, astraCode) {
    const item = project;
    if (readOnly || pending.has(item.id) || reviews.has(item.id)) return;
    const wasRevision = Boolean(item.plan);
    const context = draftContext(item);
    setDraft(item, typed, context);
    if (!item.idea) {
      advance(item, value, next => {
        next.idea = value;
        addMessage(next, 'assistant', M.clarification);
      });
      return;
    }
    let answers = item.answers;
    const mode = aiModes.get(item.id) ?? 'offline';
    const useCloud = cloudAvailable && mode !== 'offline';
    if (!wasRevision) {
      const current = M.safeScope(item.scope);
      const complete = current.length === M.questions.length;
      const agreed = complete && !value && !typed;
      const assume = !complete && /^pakai asumsi[.!]?$/i.test(value);
      const remaining = Math.max(0, M.scopeLimit - (complete && current[2] ? current[2].length + 2 : 0));
      if (!assume && value.length > remaining) {
        notify(remaining ? 'Kelebihan ' + (value.length - remaining) + ' karakter. Persingkat teks sebelum dikirim.'
          : scopeFull);
        $('entry')?.focus();
        return;
      }
      const {scope, direct} = agreed ? {scope: current, direct: true} : M.clarify(current, value);
      if (!direct || (useCloud && !agreed)) {
        if (assume) while (scope.length < M.questions.length) scope.push('');
        advance(item, value, next => {
          next.scope = scope;
          addMessage(next, 'assistant', scope.length === M.questions.length
            ? M.scopeSummary(item.idea, scope) : M.question(scope.length));
        });
        return;
      }
      answers = M.composeAnswers(scope);
      if (!value) value = 'Setuju, buat plan.';
    }
    const astra = mode === 'astra';
    if (astra && paidResults.has(item.id)) {
      notify('Belum dikirim. Unduh hasil Astra sebelumnya, lalu buang sebelum mengirim lagi.');
      $('paid-result')?.focus();
      return;
    }
    if (astra && !astraCode) {
      confirmAstra(item, typed);
      return;
    }
    const explicitProvider = astra || mode === 'sandbase' ? mode : undefined;
    const providerName = generatorLabel[mode];
    // Server menyelesaikan semua tahap plan rinci dalam 720 detik.
    const waitSeconds = explicitProvider ? 740 : 210;
    if (wasRevision && !useCloud) {
      try {
        openReview(item, {value, plan: M.offline(item.idea, answers, value, item.plan), cloud: false});
      } catch {
        notify('Generator tidak dapat menyusun revisi ini. Coba masukan yang lebih pendek.');
      }
      return;
    }
    // Pastikan penyimpanan dapat ditulis sebelum menyusun plan atau memanggil AI.
    // Revisi Astra ikut diperiksa di sini karena tab lain bisa menulis selama dialog kode terbuka.
    if ((!wasRevision || astra) && !persist(projects, activeId, unsavedInput)) {
      if (!astra) return;
      chatErrors.set(item.id, 'Belum dikirim ke Astra. Tidak ada biaya yang terpakai. ' + (storageConflict
        ? 'Penyimpanan ditahan karena ' + storageConflict + '. Salin masukanmu, muat ulang halaman, pilih Astra, lalu kirim lagi.'
        : 'Penyimpanan lokal tidak tersedia atau penuh. Kosongkan ruang, lalu kirim lagi. Masukanmu tetap ada.'));
      renderChat(true);
      // Di browser, event close dialog kode baru datang setelah ini dan memindahkan fokus ke dialogReturn.
      if (dialogReturn) dialogReturn = 'chat-error';
      $('chat-error')?.focus();
      return;
    }
    chatErrors.delete(item.id);
    pending.add(item.id);
    renderChat(true);
    let created = false;
    let controller;
    let timeout;
    try {
      let plan;
      let notes = [];
      if (useCloud) {
        const previous = revisionContext(item.plan, Boolean(explicitProvider), {idea: item.idea, answers, feedback: value});
        controller = new AbortController();
        requests.set(item.id, controller);
        renderChat(true);
        timeout = setTimeout(() => controller.abort(), waitSeconds * 1000);
        const response = await fetch('/api/plan', {
          method: 'POST', credentials: 'omit', redirect: 'error', headers: {'Content-Type': 'application/json', ...(astra ? {'X-Astra-Code': astraCode} : {})},
          signal: controller.signal,
          body: JSON.stringify({idea: item.idea, answers, feedback: wasRevision ? value : '', previous, ...(explicitProvider ? {provider: explicitProvider} : {})})
        });
        if (!response.ok) {
          const error = await response.json().catch(() => null);
          throw new Error(typeof error?.error === 'string' ? error.error.slice(0, 240) : providerName + ' tidak tersedia.');
        }
        // SandBase dan Astra mengirim status 200 sebelum hasilnya ada, jadi kegagalan datang sebagai {error} atau isi yang terputus.
        const payload = await response.json().catch(() => null);
        if (!payload || payload.error) {
          throw new Error(typeof payload?.error === 'string' ? payload.error.slice(0, 240) : 'Sambungan ke ' + providerName + ' terputus sebelum hasilnya lengkap.');
        }
        plan = M.cleanPlan(payload);
        // Catatan server tentang bagian yang belum dirinci AI. Bukan isi plan, jadi hanya ditampilkan di percakapan.
        if (Array.isArray(payload.notes)) notes = payload.notes.filter(note => typeof note === 'string').slice(0, 3).map(note => note.slice(0, 800));
        if (plan.source !== 'ai' || plan.provider !== explicitProvider) throw new Error();
        if (wasRevision && explicitProvider) M.keepSchema(plan, item.plan);
      } else {
        plan = M.offline(item.idea, answers);
      }
      if (wasRevision) {
        reviews.set(item.id, {value, plan, notes, cloud: true});
        return;
      }
      created = commit(item, next => {
        next.title = item.title !== 'Plan baru' ? item.title : plan.title;
        next.plan = {...M.cleanPlan(plan), title: next.title};
        next.answers = answers;
        delete next.scope;
        addMessage(next, 'user', value);
        addMessage(next, 'assistant', useCloud ? readyText(plan, notes)
          : 'Draft offline siap. Susunan awal mengikuti topik dan prioritas yang kamu berikan.');
      });
      if (created) setDraft(item, '', context);
      else if (astra) keepPaid(item, proposalFile(item.title !== 'Plan baru' ? item.title : plan.title, plan));
    } catch (error) {
      const reason = controller?.signal.reason === 'batal' ? 'Penyusunan dibatalkan. ' + (astra ? 'Bagian yang sudah dikerjakan Astra mungkin tetap ditagih. ' : '')
        : controller?.signal.aborted ? providerName + ' belum merespons dalam ' + waitSeconds + ' detik. '
        : useCloud && error.message ? error.message + ' ' : '';
      const message = useCloud
        ? reason + 'Masukan masih ada. Coba lagi atau pilih Offline.'
        : 'Generator tidak dapat menyimpan draft ini. Coba masukan yang lebih pendek.';
      if (useCloud) chatErrors.set(item.id, message);
      if (wasRevision) notify(message);
      else commit(item, next => addMessage(next, 'assistant', message));
    } finally {
      clearTimeout(timeout);
      requests.delete(item.id);
      pending.delete(item.id);
      if (!created) {
        // Plan belum berubah, jadi tampilan, filter, dan pembatalan massal dibiarkan.
        if (item === project) renderChat(true);
        if (reviews.has(item.id)) presentReview(item);
        else if (item === project && !workingElsewhere()) ($('chat-error') ?? $('paid-result') ?? $('entry'))?.focus();
      } else if (item === project) {
        const mobileResult = narrow() && !workingElsewhere();
        $('current').textContent = item.title;
        $('share').disabled = $('download').disabled = !item.plan;
        clearFilters();
        lastBulk = null;
        renderChat(true);
        $('view').setAttribute('data-masuk', 'buka');
        renderView(true);
        if (!mobileResult) $('entry')?.focus();
        else notify('Plan siap. Buka Percakapan untuk merevisinya.');
        if (mobileResult) {
          showPanel('plan');
          $('view').focus({preventScroll: true});
        }
      }
    }
  }

  function workingElsewhere() {
    const focused = document.activeElement;
    return dialog.open || Boolean(focused && focused !== document.body);
  }

  // Hasil AI bisa datang saat pengguna sedang mengerjakan hal lain; jangan merebut fokus atau menimpa dialog.
  function presentReview(item) {
    if (item === project && !workingElsewhere()) openReview(item, reviews.get(item.id));
    else notify('Revisi AI untuk “' + item.title + '” siap ditinjau ' +
      (item === project ? 'di panel percakapan.' : 'saat plan itu dibuka dari Plan saya.'));
  }

  function changeList(label, items, describe, attrs = {}) {
    return items.length ? el('details', {class: 'change', ...attrs}, el('summary', {}, label + ' (' + items.length + ')'),
      el('ul', {}, items.map(item => el('li', {}, describe(item))))) : null;
  }

  function changeSection(title, summary, ...details) {
    return el('section', {class: 'change-section'}, el('h3', {}, title), muted(summary), details);
  }

  function reviewDetails({features, tasks, progress, pages, prd}, cloud) {
    const total = ({before, after, added, removed, changed}) => before + ' → ' + after + ': ' + added.length + ' ditambah, ' +
      removed.length + ' dihapus' + (changed ? ', ' + changed.length + ' diubah' : '');
    const named = (name, notes) => [el('strong', {}, name), notes.map(note => el('span', {class: 'change-note'}, note))];
    const taskLine = task => named(task.title, [task.feature + ', fase ' + task.phase + ', ' + task.status]);
    const featureLine = feature => named(feature.name, [feature.description]);
    const changedLine = item => named(item.name ?? item.title, item.notes);
    const expanded = {open: ''};
    return [
      progress.lost.length ? el('section', {class: 'risk', id: 'review-risk'},
        el('h3', {}, cloud ? progress.lost.length + ' progres task tidak ikut ke salinan' : progress.lost.length + ' progres task akan hilang'),
        muted(cloud ? 'Judul atau fiturnya tidak cocok dengan usulan AI. Progres ini tetap ada di plan asli.'
          : 'Task ini dihapus atau statusnya berubah bila revisi diterapkan. Unduh salinan dulu bila masih diperlukan.'),
        changeList('Lihat task berprogres', progress.lost, taskLine, expanded))
        : muted(progress.started ? 'Semua progres pada ' + progress.started + ' task tetap terbawa.' : 'Belum ada progres task yang berisiko hilang.'),
      changeSection('Fitur', total(features), changeList('Fitur ditambah', features.added, featureLine, expanded),
        changeList('Fitur dihapus', features.removed, featureLine, expanded), changeList('Fitur diubah', features.changed, changedLine)),
      changeSection('Task', total(tasks), changeList('Task ditambah', tasks.added, taskLine),
        changeList('Task dihapus', tasks.removed, taskLine), changeList('Task diubah', tasks.changed, changedLine)),
      changeSection('Halaman', total(pages) + (pages.reordered ? ', urutan berubah' : ''),
        changeList('Halaman ditambah', pages.added, name => name, expanded), changeList('Halaman dihapus', pages.removed, name => name, expanded)),
      changeSection('PRD dan roadmap', prd.length ? prd.length + ' bagian berubah' : 'Tidak ada bagian yang berubah',
        prd.map(section => el('details', {class: 'change'}, el('summary', {}, section.name),
          [['Teks lama', section.removed], ['Teks baru', section.added]].map(([label, lines]) => lines.length
            ? el('div', {class: 'change-text'}, el('strong', {}, label), lines.map(line => el('p', {class: 'prose'}, line))) : null))))
    ];
  }

  const readyText = (plan, notes = []) => ['Plan dari ' + planSource(plan) + ' siap ditinjau.' +
    (plan.schema?.note ? ' Skema datanya masih dari versi sebelumnya; lihat bagian Skema data di PRD.'
      : plan.provider && !plan.schema ? ' Skema datanya belum tersusun; lihat bagian Skema data di PRD.' : ''), ...notes].join('\n\n');

  function openReview(item, {value, plan: proposal, notes = [], cloud}) {
    const plan = M.cleanPlan(proposal);
    // Status dibaca saat peninjauan dibuka karena task bisa berubah selama AI menyusun.
    if (cloud) M.carryProgress(item.plan, plan);
    const changes = M.comparePlans(item.plan, plan);
    const review = {item};
    const paid = cloud && plan.provider === 'astra';
    const copyTitle = item.title.slice(0, 88).replace(/[\uD800-\uDBFF]$/, '') + ' (revisi AI)';
    const error = el('p', {class: 'review-error', role: 'alert'});

    function apply() {
      if (activeReview !== review) return;
      const next = {...item, messages: [...item.messages]};
      if (cloud) {
        next.id = M.fresh().id;
        next.title = copyTitle;
      }
      next.plan = {...plan, title: next.title};
      addMessage(next, 'user', value);
      addMessage(next, 'assistant', cloud ? readyText(plan, notes)
        : 'Generator offline memasukkan masukan ke PRD dan daftar peninjauan. Untuk mengubah cakupan langsung, gunakan “tambah fitur: Nama” atau “hapus fitur: Nama”.');
      const nextProjects = cloud ? [...projects, next] : projects.map(entry => entry === item ? next : entry);
      const nextActiveId = cloud ? next.id : activeId;
      let saved = false;
      try {
        saved = writeWorkspace(nextProjects, nextActiveId);
      } catch {
        // Ditangani bersama konflik di bawah; plan di memori belum disentuh.
      }
      if (!saved) {
        error.textContent = storageConflict
          ? 'Revisi belum disimpan karena ' + storageConflict + '. Plan dan masukan di layar ini tetap utuh.'
          : 'Revisi belum disimpan. Penyimpanan lokal mungkin penuh. Plan dan masukan tetap utuh.';
        if (paid) {
          error.textContent += ' Unduh usulan sebelum memuat ulang halaman.';
          keepPaid(item, proposalFile(copyTitle, plan));
        }
        return;
      }
      activeReview = null;
      reviews.delete(item.id);
      if (paid) paidResults.delete(item.id);
      setDraft(item, '');
      if (cloud) {
        projects = nextProjects;
        activeId = nextActiveId;
        open(next, false, false);
        notify('Salinan revisi AI disimpan. Plan asli tetap tersedia di Plan saya.');
        return;
      }
      Object.assign(item, next);
      if (!item.plan.features.some(f => f.id === featureFilter)) featureFilter = groupFilter = '';
      lastBulk = null;
      renderChat(true);
      renderView();
      dialog.close();
      notify('Revisi diterapkan.');
    }

    dialogReturn = 'entry';
    const body = el('div', {id: 'review', class: 'review', tabindex: -1},
      muted('Versi ' + changes.version.join(' → ') + '. ' + (cloud
        ? 'Belum ada yang disimpan. Bila disetujui, revisi menjadi salinan baru dan plan asli tidak berubah.'
        : 'Belum ada yang disimpan. Bila disetujui, revisi mengganti isi plan ini.')),
      notes.map(note => el('p', {class: 'hint'}, note)),
      reviewDetails(changes, cloud),
      el('div', {class: 'review-actions'}, error, muted('Batal atau Esc membuang usulan ini. Masukanmu tetap tersimpan sebagai draf.'),
        paid ? muted('Usulan berbayar ini hanya ada di tab ini. Unduh sebelum memuat ulang halaman bila belum tersimpan.') : null,
        el('div', {class: 'menu-actions'}, button('Batal', () => dialog.close(), {id: 'review-cancel'}),
          paid ? button('Unduh usulan (JSON)', () => downloadProposal(proposalFile(copyTitle, plan)), {id: 'review-download'}) : null,
          button(cloud ? 'Simpan sebagai salinan' : 'Terapkan revisi', apply, {class: 'accent', id: 'review-apply'}))));
    showDialog('Tinjau perubahan revisi', body);
    activeReview = review;
    // Fokus pada isi, bukan tombol, agar Enter tidak langsung menutup atau menerapkan.
    body.focus({preventScroll: true});
  }

  function selectTab(index, focus = false) {
    // Isi baru masuk dari arah tab yang dituju.
    $('view').setAttribute('data-masuk', index === tab ? '' : index > tab ? 'kanan' : 'kiri');
    tab = index;
    showPanel('plan');
    renderTabs();
    renderView(true);
    if (focus) $('tab-' + index).focus();
  }

  // Tombol tab dibuat sekali supaya penandanya bisa bergeser dari tab lama ke tab baru.
  function renderTabs() {
    if (!$('tab-mark')) {
      $('tabs').replaceChildren(el('span', {class: 'tab-mark', id: 'tab-mark', 'aria-hidden': 'true'}), ...tabs.map((name, index) => {
        const control = button([icon(icons[index]), name], () => selectTab(index, true), {id: 'tab-' + index, role: 'tab', 'aria-controls': 'view'});
        control.addEventListener('keydown', event => {
          const destination = {
            ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length,
            Home: 0, End: tabs.length - 1
          }[event.key];
          if (destination == null) return;
          event.preventDefault();
          selectTab(destination, true);
        });
        return control;
      }));
      // Lebar tab berubah saat fon selesai dimuat atau jendela diubah ukurannya.
      if (typeof ResizeObserver === 'function') new ResizeObserver(placeTabMark).observe($('tabs'));
    }
    tabs.forEach((_, index) => {
      $('tab-' + index).setAttribute('aria-selected', String(index === tab));
      $('tab-' + index).setAttribute('tabindex', index === tab ? 0 : -1);
    });
    placeTabMark();
    $('view').setAttribute('aria-labelledby', 'tab-' + tab);
  }

  function placeTabMark() {
    const current = $('tab-' + tab);
    $('tab-mark').setAttribute('style', 'width:' + (current.offsetWidth || 0) + 'px;translate:' + (current.offsetLeft || 0) + 'px');
  }

  function heading(title, description, ...actions) {
    return el('header', {class: 'view-heading'}, el('h1', {}, title), description ? el('p', {}, description) : null,
      actions.length ? el('div', {class: 'controls'}, actions) : null);
  }

  const shortPhase = (plan, index) => plan.roadmap ? 'Fase ' + (index + 1) : M.phaseNames(plan)[index];
  const copyDocument = name => copy(M.bundleFiles(project.plan)[name]);

  function renderView(reset = false) {
    const view = $('view');
    const plan = project.plan;
    // Gambar ulang di tab yang sama, misalnya saat menyaring task, tidak perlu dianimasikan.
    if (!reset) view.setAttribute('data-masuk', '');
    viewCleanup?.();
    viewCleanup = afterRender = refreshTasks = refreshCanvas = null;
    if (!plan) {
      view.replaceChildren(el('section', {class: 'empty'}, plates(),
        heading(project.title, 'Kirim ide, jawab tiga pertanyaan singkat, lalu setujui ruang lingkup. Hasilnya ringkasan, PRD, roadmap, dan task yang siap dikerjakan.'),
        el('ol', {class: 'steps', id: 'steps', 'aria-label': 'Langkah menyusun plan'}, planSteps())));
    } else {
      view.replaceChildren([overview, prd, roadmap, kanban][tab](plan));
    }
    if (reset) view.scrollTop = 0;
    afterRender?.();
  }

  // Lembar isometrik yang sama dengan logo: satu untuk tiap bagian plan.
  function plates() {
    return svgNode('svg', {class: 'plates', viewBox: '0 0 160 150', width: 160, height: 150, 'aria-hidden': 'true'},
      ...[96, 72, 48, 24].map((y, index) => svgNode('path', {class: 'plate p' + index, d: 'M80 ' + y + 'l56 28-56 28-56-28z'})));
  }

  function planSteps() {
    const answered = M.safeScope(project.scope).length;
    const total = M.questions.length;
    const current = !project.idea ? 0 : answered < total ? 1 : 2;
    return [['Kirim ide', 'Beberapa kalimat sudah cukup.'], ['Jawab ' + total + ' pertanyaan', answered + ' dari ' + total + ' terjawab.'],
      ['Setujui ruang lingkup', 'Plan baru disusun setelah kamu setuju.']].map(([name, note], index) =>
      el('li', {class: index < current ? 'done' : index === current ? 'now' : null, 'aria-current': index === current ? 'step' : null},
        el('strong', {}, name, index < current ? el('span', {class: 'sr-only'}, ' (selesai)') : null), el('small', {}, note)));
  }

  // Ringkasan: satu langkah berikutnya, tiga dokumen, gambaran produk, lalu satu petak untuk tiap task di setiap fitur.
  function overview(plan) {
    // Kalimat pertama Ikhtisar biasanya sama dengan ringkasan yang sudah ada di kepala halaman.
    const product = plan.prd[0].startsWith(plan.summary) ? plan.prd[0].slice(plan.summary.length).trim() : plan.prd[0];
    return el('section', {class: 'overview'}, heading(plan.title, plan.summary), nextStep(plan), documents(plan),
      product ? el('section', {class: 'product', 'aria-labelledby': 'product-title'},
        el('div', {class: 'toolbar'}, el('h2', {id: 'product-title'}, 'Gambaran produk'),
          button('Salin ringkasan', () => copyDocument('ringkasan.md'), {id: 'copy-summary'})), prose(product)) : null,
      featureProgress(plan));
  }

  // Baris pertama yang berisi, tanpa judul daftar dan tanda poinnya.
  const firstLine = text => (text.split('\n').find(line => line.trim() && !line.endsWith(':')) ?? '').replace(/^• /, '');

  function documents(plan) {
    const open = {prd: 1, roadmap: 2, task: 3};
    const upcoming = [1, 0].flatMap(status => plan.tasks.filter(task => task.status === status && task.phase === M.activePhase(plan)));
    const contents = {
      prd: () => el('span', {class: 'doc-lines'}, M.sections.map((section, index) => el('span', {}, el('b', {}, section),
        el('small', {}, index === 5 && plan.schema ? plan.schema.tables.length + ' tabel' : firstLine(plan.prd[index]))))),
      roadmap: () => el('span', {class: 'doc-lines phases'}, M.phaseNames(plan).map((name, index) => {
        const {done, total} = M.phaseState(plan, index);
        return el('span', {'data-aktif': index === M.activePhase(plan) ? '' : null}, el('b', {}, name), el('small', {}, done + ' dari ' + total + ' task'));
      }), el('small', {class: 'doc-goal'}, M.roadmapOf(plan)[M.activePhase(plan)].goal)),
      task: () => el('span', {class: 'doc-lines'}, statusBar(plan.tasks), upcoming.slice(0, 5).map(task => el('span', {'data-status': task.status},
        el('b', {}, task.title), el('small', {}, M.statuses[task.status]))))
    };
    return el('ul', {class: 'documents', 'aria-label': 'Dokumen plan'}, M.planDocuments(plan).map(({key, name, label, note}) =>
      el('li', {}, button([
        el('span', {class: 'doc-head'}, icon(icons[open[key]]), el('strong', {}, name), el('span', {class: 'badge'}, label)),
        el('small', {class: 'doc-note'}, note),
        el('span', {class: 'doc-content', 'aria-hidden': 'true'}, contents[key]())
      ], () => key === 'task' ? openTasks('') : selectTab(open[key], true), {class: 'document', id: 'dokumen-' + key}))));
  }

  // Satu batang yang terbagi menurut jumlah task di tiap status, dari yang selesai.
  function statusBar(tasks) {
    return el('span', {class: 'status-bar', 'aria-hidden': 'true'}, [2, 1, 3, 0].map(status => {
      const count = tasks.filter(task => task.status === status).length;
      return count ? el('i', {'data-status': status, style: 'flex-grow:' + count}) : null;
    }));
  }

  function nextStep(plan) {
    const task = M.nextTask(plan);
    if (!task) return el('div', {class: 'next-step'}, el('p', {}, el('strong', {}, 'Semua task selesai.')));
    return el('div', {class: 'next-step'},
      el('p', {}, el('small', {}, 'Task berikutnya'), el('strong', {}, task.title),
        el('small', {}, [M.phaseLabel(plan, task.phase), task.layer == null ? '' : M.layers[task.layer], task.size == null ? '' : M.sizeNotes[task.size]].filter(Boolean).join(', '))),
      button('Lanjutkan task', () => continueTask(task), {class: 'accent'}));
  }

  function featureProgress(plan) {
    return el('section', {class: 'feature-progress', 'aria-labelledby': 'progress-title'},
      el('div', {class: 'toolbar'}, el('h2', {id: 'progress-title'}, 'Kemajuan per fitur'),
        el('ul', {class: 'legend', 'aria-label': 'Jumlah task per status'}, M.statuses.map((name, index) =>
          el('li', {'data-status': index}, name + ' ', el('b', {}, String(plan.tasks.filter(task => task.status === index).length)))))),
      el('ul', {class: 'feature-rows'}, plan.features.map(feature => {
        const tasks = plan.tasks.filter(task => task.feature === feature.id);
        const done = tasks.filter(task => task.status === 2).length;
        return el('li', {}, button([el('strong', {}, feature.name),
          el('span', {class: 'cells', 'aria-hidden': 'true'}, tasks.map(task => el('i', {'data-status': task.status}))),
          el('small', {}, done + ' dari ' + tasks.length + ' selesai')], () => openTasks(feature.id)));
      })));
  }

  function continueTask(task) {
    clearFilters();
    selectTab(3, true);
    showTask(task);
  }

  function openTasks(feature, group = '', stage = '') {
    clearFilters();
    featureFilter = feature;
    groupFilter = group;
    phaseFilter = stage;
    selectTab(3, true);
  }

  function zoomBar(name, change, ...presets) {
    const label = el('output', {'aria-live': 'polite'});
    return {label, bar: el('div', {class: 'controls zoom-controls', role: 'group', 'aria-label': 'Zoom ' + name},
      button('−', () => change(-1), {'aria-label': 'Perkecil ' + name}), label,
      button('+', () => change(1), {'aria-label': 'Perbesar ' + name}),
      presets.map(([text, action]) => button(text, action, {'aria-label': text + ' ' + name})))};
  }

  // Kanvas gulir dengan zoom sendiri. start() dipanggil setelah kanvas terpasang agar ukurannya diketahui.
  function zoomSurface({key, id, name, title, width, height, style, content, focus}) {
    const canvas = el('div', {class: 'map-canvas'}, content);
    const sizer = el('div', {class: 'map-sizer'}, canvas);
    const viewport = el('div', {class: 'map-viewport', id, tabindex: 0, role: 'group', style,
      'aria-label': title + '. Tombol plus dan minus untuk zoom, angka 0 untuk memaskan.',
      onpointerdown: pan,
      onwheel: event => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        const edge = viewport.getBoundingClientRect();
        setScale(scales[key] * Math.exp(Math.max(-50, Math.min(50, -event.deltaY)) * .006), [event.clientX - edge.left, event.clientY - edge.top]);
      },
      onkeydown: event => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const action = {'+': () => zoomBy(1), '=': () => zoomBy(1), '-': () => zoomBy(-1), 0: fit}[event.key];
        if (!action) return;
        event.preventDefault();
        action();
      }}, sizer);
    const zoom = zoomBar(name, zoomBy, ['Paskan', fit], ['Atur ulang', reset]);

    // Titik jangkar tetap di tempatnya saat skala berubah: tengah kanvas, atau posisi kursor.
    function setScale(value, [atX, atY] = [(viewport.clientWidth || 0) / 2, (viewport.clientHeight || 0) / 2]) {
      const next = Math.min(2, Math.max(.2, Math.round(value * 100) / 100));
      const ratio = next / (scales[key] || next);
      const [left, top] = [viewport.scrollLeft || 0, viewport.scrollTop || 0];
      scales[key] = next;
      canvas.setAttribute('style', 'width:' + width + 'px;height:' + height + 'px;transform:scale(' + next + ')');
      sizer.setAttribute('style', 'width:' + width * next + 'px;height:' + height * next + 'px');
      zoom.label.textContent = Math.round(next * 100) + '%';
      viewport.scrollLeft = (left + atX) * ratio - atX;
      viewport.scrollTop = (top + atY) * ratio - atY;
    }

    // Geser dengan menahan tetikus di area kosong. Sentuhan sudah menggulir sendiri.
    function pan(event) {
      if (event.button !== 0 || event.pointerType !== 'mouse' || event.target.closest('button') ||
          // Tekanan di gulirbar datang dari kanvasnya sendiri, di luar area isi.
          (event.target === viewport && (event.offsetX > viewport.clientWidth || event.offsetY > viewport.clientHeight))) return;
      const [x, y, left, top] = [event.clientX, event.clientY, viewport.scrollLeft, viewport.scrollTop];
      const move = next => {
        viewport.scrollLeft = left + x - next.clientX;
        viewport.scrollTop = top + y - next.clientY;
      };
      viewport.setPointerCapture(event.pointerId);
      viewport.setAttribute('data-geser', '');
      viewport.addEventListener('pointermove', move);
      viewport.addEventListener('lostpointercapture', () => {
        viewport.removeEventListener('pointermove', move);
        viewport.removeAttribute('data-geser');
      }, {once: true});
    }

    function center({x, y, width: nodeWidth, height: nodeHeight}) {
      viewport.scrollLeft = (x + nodeWidth / 2) * scales[key] - (viewport.clientWidth || 0) / 2;
      viewport.scrollTop = (y + nodeHeight / 2) * scales[key] - (viewport.clientHeight || 0) / 2;
    }

    function zoomBy(step) {
      setScale(scales[key] + step * .2);
    }

    function fit() {
      setScale(Math.min(1, (viewport.clientWidth || width) / width, (viewport.clientHeight || height) / height));
    }

    function reset() {
      setScale(1);
      if (focus) center(focus());
      else viewport.scrollLeft = viewport.scrollTop = 0;
    }

    return {bar: zoom.bar, viewport, start() {
      setScale(scales[key] ?? Math.min(1, Math.max(.8, (viewport.clientWidth || width) / width)));
      if (focus) center(focus());
    }};
  }

  function schemaTables({note, tables, statuses}) {
    const heads = ['Kolom', 'Tipe', 'Aturan', 'Relasi'];
    return el('div', {class: 'schema', id: 'schema'}, note ? el('p', {class: 'risk', id: 'schema-note'}, note) : null, tables.map(table => el('section', {class: 'schema-table'},
      el('h3', {}, table.name), table.description ? el('p', {class: 'muted'}, table.description) : null,
      el('div', {class: 'schema-scroll', tabindex: 0, role: 'region', 'aria-label': 'Kolom tabel ' + table.name}, el('table', {},
        el('thead', {}, el('tr', {}, heads.map(name => el('th', {scope: 'col'}, name)))),
        el('tbody', {}, table.columns.map(column => el('tr', {}, el('th', {scope: 'row'}, column.name, column.note ? el('small', {}, column.note) : null),
          [column.type, [column.key, column.required ? 'wajib' : 'opsional'].filter(Boolean).join(', '), column.ref].map(value => el('td', {}, value || '-'))))))),
      table.indexes.length ? [el('strong', {}, 'Indeks'), el('ul', {}, table.indexes.map(item => el('li', {}, item)))] : null)),
    statuses.length ? el('section', {class: 'schema-table'}, el('h3', {}, 'Perubahan status'), statuses.map(item => [
      el('strong', {}, item.table + '.' + item.column),
      el('ul', {}, item.transitions.map(step => el('li', {}, M.transitionText(step))))])) : null);
  }

  function prd(plan) {
    const surfaces = M.diagrams(plan).map(item => diagram(plan, item));
    const article = el('article', {class: 'prd'}, M.sections.map((section, index) =>
      el('section', {'aria-labelledby': 'prd-title-' + index},
        el('div', {class: 'prd-head'}, el('h2', {id: 'prd-title-' + index, tabindex: -1}, (index + 1) + '. ' + section),
          readOnly || (index === 5 && plan.schema) ? null : button('Ubah', () => editPrd(index), {id: 'edit-prd-' + index, 'aria-label': 'Ubah bagian ' + section}),
          button('Salin', () => copy('## ' + section + '\n\n' + (index === 5 && plan.schema ? M.sectionMarkdown(plan, index) : plan.prd[index])), {'aria-label': 'Salin bagian ' + section})),
        index === 5 && plan.schema ? schemaTables(plan.schema) : prose(plan.prd[index]), surfaces.filter(item => item.section === index).map(item => item.view))));
    const links = M.sections.map((section, index) => button(section, () => {
      mark(index);
      const target = $('prd-title-' + index);
      target.scrollIntoView({block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
      target.focus({preventScroll: true});
    }, {id: 'prd-' + index}));
    const zoom = zoomBar('dokumen', step => setZoom(prdZoom + step * 10), ['Ukuran asli', () => setZoom(100)]);

    function mark(index) {
      prdSection = index;
      links.forEach((link, order) => {
        link.setAttribute('class', order === index ? 'selected' : '');
        link.setAttribute('aria-current', order === index ? 'true' : 'false');
      });
    }

    function setZoom(value) {
      prdZoom = Math.min(160, Math.max(80, value));
      article.setAttribute('style', 'font-size:' + prdZoom + '%');
      zoom.label.textContent = prdZoom + '%';
    }

    afterRender = () => {
      surfaces.forEach(item => item.start());
      if (typeof IntersectionObserver !== 'function') return;
      const visible = new Set();
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          const index = Number(entry.target.id.slice('prd-title-'.length));
          if (entry.isIntersecting) visible.add(index);
          else visible.delete(index);
        }
        // Bagian terakhir bisa tidak mencapai tepi atas; utamakan judul yang baru dipilih.
        const chosen = [...visible].find(index => $('prd-title-' + index) === document.activeElement);
        if (visible.size) mark(chosen ?? Math.min(...visible));
      });
      M.sections.forEach((_, index) => observer.observe($('prd-title-' + index)));
      viewCleanup = () => observer.disconnect();
    };
    mark(prdSection);
    setZoom(prdZoom);
    return el('section', {}, heading('PRD', 'Dokumen kebutuhan produk versi ' + plan.version + ', ' + M.sections.length + ' bagian.'),
      el('div', {class: 'toolbar'}, zoom.bar, button('Salin seluruh PRD', () => copy(M.markdown(plan)))),
      el('div', {class: 'article-layout'}, el('nav', {class: 'section-nav', 'aria-label': 'Bagian PRD'}, links), article));
  }

  function editPrd(index) {
    const item = project;
    const section = M.sections[index];
    const error = el('p', {class: 'form-error', role: 'alert', id: 'prd-error'});
    const field = el('textarea', {id: 'prd-text', rows: 14, maxlength: M.sectionLimit, 'aria-describedby': 'prd-error'});
    field.value = item.plan.prd[index];
    dialogReturn = 'edit-prd-' + index;
    showDialog('Ubah ' + section, el('form', {id: 'prd-form', novalidate: '', onsubmit: event => {
      event.preventDefault();
      if (item !== project) return;
      error.textContent = editPlan(next => M.editSection(next, index, field.value));
      if (error.textContent) {
        field.focus();
        return;
      }
      prdSection = index;
      const top = $('view').scrollTop;
      renderView();
      $('view').scrollTop = top;
      dialog.close();
      notify('Bagian ' + section + ' disimpan.');
    }}, el('div', {class: 'field'}, el('label', {for: 'prd-text'}, 'Isi bagian'), field),
    index === 2 ? muted('Mengubah teks ini tidak mengubah daftar fitur dan task. Untuk itu, kirim “tambah fitur: Nama” di percakapan.') : null, error,
    el('div', {class: 'menu-actions end'}, button('Batal', () => dialog.close()), el('button', {type: 'submit', class: 'accent', id: 'prd-save'}, 'Simpan bagian'))));
    field.focus();
  }

  function drawEdge({x1, y1, x2, y2, direction, label, quiet, bend}) {
    const vertical = direction === 'bawah';
    const [middleX, middleY] = [bend ?? (x1 + x2) / 2, (y1 + y2) / 2];
    const side = direction === 'kiri' ? 8 : -8;
    const head = vertical ? [x2 - 5, y2 - 8, x2 + 5, y2 - 8] : [x2 + side, y2 - 5, x2 + side, y2 + 5];
    const curve = vertical ? [x1, middleY, x2, middleY] : [middleX, y1, middleX, y2];
    // Pada cabang miring, label diletakkan di dekat tujuan agar tidak saling menimpa.
    const at = vertical ? [x1 + 8, middleY + 4] : [y1 === y2 ? middleX : x2 + side * 3.2, y2 - 7];
    return [
      svgNode('path', {d: 'M' + x1 + ' ' + y1 + 'C' + curve.join(' ') + ' ' + x2 + ' ' + y2}),
      svgNode('path', {class: 'arrow', d: 'M' + x2 + ' ' + y2 + 'L' + head.slice(0, 2).join(' ') + 'L' + head.slice(2).join(' ') + 'Z'}),
      quiet ? null : svgNode('text', {x: at[0], y: at[1], 'text-anchor': vertical ? 'start' : 'middle'}, label)
    ].filter(Boolean);
  }

  function diagram(plan, {key, name, section, hint, nodes, edges, width, height}) {
    const title = 'Diagram ' + name;
    const detail = el('div', {class: 'diagram-detail', id: 'diagram-detail-' + key, 'aria-live': 'polite'}, muted('Pilih kotak untuk melihat detailnya.'));
    const controls = nodes.map(node => button([el('span', {}, node.label),
      (node.fields ?? [node.note]).map(text => el('small', {}, text))], () => {
      controls.forEach((control, index) => control.setAttribute('aria-pressed', String(nodes[index] === node)));
      detail.replaceChildren(el('strong', {}, node.label), el('p', {class: 'prose'}, node.detail),
        ...(node.feature != null ? [button('Lihat task fitur ini', () => openTasks(node.feature))] : []));
    }, {class: 'map-node ' + node.type, id: 'diagram-' + key + '-' + node.id, title: node.label, 'aria-pressed': 'false', style: box(node)}));
    const names = new Map(nodes.map(node => [node.id, node.label]));
    const surface = zoomSurface({key, id: 'diagram-viewport-' + key, name: title.toLowerCase(), title, width, height,
      style: 'height:' + Math.min(420, height + 24) + 'px',
      content: [svgNode('svg', {width, height, 'aria-hidden': 'true'}, ...edges.flatMap(drawEdge)), controls]});
    return {section, start: surface.start, view: el('section', {class: 'diagram', id: 'diagram-' + key, 'aria-label': title},
      el('div', {class: 'toolbar'}, el('h3', {}, title), surface.bar), muted(hint), surface.viewport, detail,
      el('details', {class: 'change'}, el('summary', {}, 'Hubungan dalam teks (' + edges.length + ')'),
        el('ul', {}, edges.map(edge => el('li', {}, names.get(edge.from) + ' → ' + names.get(edge.to) + ' (' + edge.label + ')')))))};
  }

  function featureMap(plan) {
    const layout = M.roadmapLayout(plan);
    const svg = svgNode('svg', {width: layout.width, height: layout.height, 'aria-hidden': 'true'},
      ...layout.edges.map(([x1, y1, x2, y2]) => {
        const middle = (x1 + x2) / 2;
        return svgNode('path', {d: 'M' + x1 + ' ' + y1 + 'C' + middle + ' ' + y1 + ' ' + middle + ' ' + y2 + ' ' + x2 + ' ' + y2});
      }));
    const detail = el('section', {class: 'map-detail', id: 'map-detail', 'aria-live': 'polite', 'aria-label': 'Detail peta'});
    const nodes = layout.nodes.map(node => {
      const tasks = node.type === 'root' ? plan.tasks : node.type === 'feature' ? plan.tasks.filter(t => t.feature === node.feature)
        : M.groups(plan, node.feature).find(item => item.key === node.key).tasks;
      const done = tasks.filter(t => t.status === 2).length;
      return button([el('span', {}, node.label), el('small', {}, done + '/' + tasks.length + ' task selesai')], () => {
        select(node);
        detail.scrollIntoView?.({block: 'nearest'});
      }, {class: 'map-node ' + node.type, title: node.label, style: box(node)});
    });
    const surface = zoomSurface({key: 'peta', id: 'map-viewport', name: 'peta', title: 'Peta fitur',
      width: layout.width, height: layout.height, content: [svg, nodes],
      focus: () => layout.nodes.find(node => node.key === mapNode) || layout.nodes[0]});

    function select(node) {
      mapNode = node.key;
      nodes.forEach((control, index) => control.setAttribute('aria-pressed', String(layout.nodes[index] === node)));
      if (node.type === 'root') {
        detail.replaceChildren(el('h2', {}, plan.title), el('p', {class: 'prose'}, plan.summary),
          muted('Pilih fitur atau subfitur di peta untuk melihat detail dan task terkait.'));
        return;
      }
      const feature = plan.features.find(f => f.id === node.feature);
      const items = M.groups(plan, feature.id);
      if (node.type === 'feature') {
        detail.replaceChildren(el('h2', {}, feature.name), el('p', {class: 'prose'}, feature.description),
          el('ul', {}, items.map(item => el('li', {}, item.name + ' (' + item.tasks.length + ' task)'))),
          button('Lihat task fitur ini', () => openTasks(feature.id)));
        return;
      }
      const item = items.find(entry => entry.key === node.key);
      detail.replaceChildren(el('small', {}, (item.derived ? 'Kelompok otomatis dari ' : 'Subfitur dari ') + feature.name),
        el('h2', {}, item.name), el('p', {class: 'prose'}, item.description),
        el('ul', {}, item.tasks.map(t => el('li', {}, t.title, ' ', el('small', {}, shortPhase(plan, t.phase) + ', ' + M.statuses[t.status].toLowerCase())))),
        button('Lihat ' + item.tasks.length + ' task', () => openTasks(feature.id, item.key), {class: 'accent'}));
    }

    select(layout.nodes.find(node => node.key === mapNode) || layout.nodes[0]);
    afterRender = refreshCanvas = surface.start;
    return [el('div', {class: 'toolbar'}, el('h2', {}, 'Peta fitur'), surface.bar), surface.viewport, detail];
  }

  // Garis waktu fase: tujuan, syarat selesai, dan fitur tiap fase terbaca tanpa membuka apa pun.
  function roadmap(plan) {
    const active = M.activePhase(plan);
    return el('section', {class: 'roadmap'},
      heading('Roadmap', 'Tiap fase punya tujuan dan syarat selesai. Kerjakan berurutan, dan lanjut bila syaratnya terpenuhi.',
        button('Salin roadmap', () => copyDocument('roadmap.md'), {id: 'copy-roadmap'})),
      el('ol', {class: 'timeline', 'aria-label': 'Fase roadmap'}, M.roadmapOf(plan).map((item, index) => phaseCard(plan, item, index, index === active))),
      featureMap(plan));
  }

  function phaseCard(plan, {name, goal, exit}, index, active) {
    const tasks = plan.tasks.filter(task => task.phase === index);
    const state = M.phaseState(plan, index);
    const finished = state.total > 0 && state.done === state.total;
    const title = 'phase-title-' + index;
    return el('li', {class: 'phase', id: 'phase-' + index, 'data-keadaan': finished ? 'selesai' : active ? 'aktif' : 'nanti', 'aria-current': active && !finished ? 'step' : null},
      el('span', {class: 'phase-mark', 'aria-hidden': 'true'}, finished ? icon('M5 12.5l4.5 4.5L19 7.5') : String(index + 1)),
      el('section', {class: 'phase-card', 'aria-labelledby': title},
        el('div', {class: 'phase-head'}, el('h2', {id: title}, el('span', {class: 'sr-only'}, 'Fase ' + (index + 1) + ': '), name),
          el('span', {class: 'badge', 'data-keadaan': finished ? 'selesai' : active ? 'aktif' : 'nanti'}, state.label)),
        el('p', {class: 'phase-goal'}, goal),
        state.total ? el('div', {class: 'progress-line'}, statusBar(tasks),
          el('small', {}, state.done + ' dari ' + state.total + ' task selesai' + (state.failed ? ', ' + state.failed + ' gagal' : ''))) : muted('Belum ada task pada fase ini.'),
        el('div', {class: 'phase-body'},
          el('div', {}, el('h3', {}, 'Selesai bila'), el('ul', {class: 'checks'}, exit.map(text => el('li', {}, text)))),
          tasks.length ? el('div', {}, el('h3', {}, 'Fitur di fase ini'), el('ul', {class: 'phase-features'},
            plan.features.filter(feature => tasks.some(task => task.feature === feature.id)).map(feature => {
              const own = tasks.filter(task => task.feature === feature.id);
              return el('li', {}, button([el('span', {}, feature.name), el('small', {}, own.filter(task => task.status === 2).length + '/' + own.length,
                el('span', {class: 'sr-only'}, ' task selesai'))], () => openTasks(feature.id, '', String(index)), {title: feature.description}));
            }))) : null),
        tasks.length ? el('div', {class: 'controls'}, button('Lihat task fase', () => openTasks('', '', String(index)), {'aria-label': 'Lihat task fase ' + (index + 1)}),
          finished ? null : button('Pratinjau prompt fase', () => showPrompt({phase: index}, 'Prompt ' + M.phaseLabel(plan, index)), {'aria-label': 'Pratinjau prompt fase ' + (index + 1)})) : null));
  }

  const taskFields = {
    status: {name: 'Status', options: M.statuses, read: task => task.status, write: (task, value) => { task.status = value; }, setAll: M.setStatuses},
    priority: {name: 'Prioritas', options: M.priorities, read: M.priorityOf, write: M.setPriority, setAll: M.setPriorities}
  };

  // Nilai lama dikembalikan bila perubahan tidak dapat disimpan.
  function writeTask(field, task, value) {
    const {name, read, write} = taskFields[field];
    const previous = read(task);
    write(task, value);
    const saved = save(() => write(task, previous));
    if (saved && value !== previous && lastBulk?.field === field) {
      lastBulk.previous = lastBulk.previous.filter(([id]) => id !== task.id);
      if (!lastBulk.previous.length) lastBulk = null;
    }
    if (!saved) notify(name + ' dikembalikan karena perubahan tidak dapat disimpan.');
    return saved;
  }

  // Menambah, mengubah, atau menghapus isi plan. Pesan galat dikembalikan agar formulir tetap terbuka dengan isinya.
  function editPlan(change) {
    if (readOnly || !project.plan) return 'Plan ini hanya bisa dibaca.';
    if (pending.has(project.id) || reviews.has(project.id)) return 'Tunggu revisi AI selesai ditinjau sebelum mengubah plan.';
    const next = M.cleanPlan(project.plan);
    try {
      change(next);
    } catch (error) {
      return error.message;
    }
    if (!commit(project, item => { item.plan = next; })) {
      return storageConflict ? 'Belum disimpan karena ' + storageConflict + '. Salin isian ini, lalu muat ulang halaman.'
        : 'Belum disimpan karena penyimpanan lokal tidak tersedia atau penuh.';
    }
    lastBulk = null;
    return '';
  }

  function taskSelect(field, task, attrs, changed) {
    const {options, read} = taskFields[field];
    const control = el('select', {...attrs, onchange: event => {
      if (readOnly) return;
      writeTask(field, task, Number(event.target.value));
      control.value = read(task);
      changed();
    }}, options.map(option));
    control.value = read(task);
    return control;
  }

  const filterField = (label, control, name = '') => el('div', {class: ('field ' + name).trim()}, el('label', {for: control.getAttribute('id')}, label), control);

  function kanban(plan) {
    const item = project;
    const summary = el('p', {class: 'muted', 'aria-live': 'polite'});
    const meter = el('progress', {max: plan.tasks.length, 'aria-label': 'Kemajuan task'});
    const results = el('div', {});
    const bulk = el('div', {class: 'bulk', role: 'group', 'aria-label': 'Aksi massal', id: 'bulk'});
    const filterSelect = (id, options, value, onchange) => {
      const control = el('select', {id, onchange: event => {
        onchange(event.target.value);
        renderView();
        $(id).focus();
      }}, options);
      control.value = value;
      return control;
    };
    const items = featureFilter ? M.groups(plan, featureFilter) : [];
    if (!items.some(entry => entry.key === groupFilter)) groupFilter = '';
    const phases = filterSelect('phase-filter', [option('Semua fase', ''), M.phaseNames(plan).map((_, index) => option(M.phaseLabel(plan, index), index))], phaseFilter, value => { phaseFilter = value; });
    const features = filterSelect('feature-filter', [option('Semua fitur', ''), plan.features.map(f => option(f.name, f.id))], featureFilter, value => {
      featureFilter = value;
      groupFilter = '';
    });
    const subfeatures = items.length ? filterSelect('group-filter', [option('Semua subfitur', ''),
      items.map(entry => option(entry.name, entry.key))], groupFilter, value => { groupFilter = value; }) : null;
    const priorities = filterSelect('priority-filter', [option('Semua prioritas', ''), M.priorities.map(option)], priorityFilter, value => { priorityFilter = value; });
    const order = filterSelect('task-order', M.taskOrders.map(option), taskOrder, value => { taskOrder = value; });
    const search = el('input', {id: 'search-tasks', type: 'search', maxlength: 200, placeholder: 'Judul, fitur, atau subfitur',
      oninput: event => {
        taskQuery = event.target.value;
        refresh();
      }});
    search.value = taskQuery;
    const views = ['papan', 'daftar'].map(name => button(name === 'papan' ? 'Kanban' : 'Daftar', () => {
      taskView = name;
      views.forEach((control, index) => control.setAttribute('aria-pressed', String(['papan', 'daftar'][index] === name)));
      refresh();
    }, {'aria-pressed': String(taskView === name)}));

    function taskCard(task, grouped) {
      const feature = plan.features.find(f => f.id === task.feature);
      const sub = feature.subfeatures?.find(entry => entry.id === task.subfeature);
      const waiting = M.blockers(plan, task).length;
      const check = readOnly ? null : el('input', {type: 'checkbox', id: 'choose-' + task.id, 'aria-label': 'Pilih ' + task.title, onchange: event => {
        if (event.target.checked) selected.add(task.id);
        else selected.delete(task.id);
        renderBulk(shownTasks());
        columnPicks.forEach(sync => sync());
      }});
      if (check) check.checked = selected.has(task.id);
      const movable = !readOnly && taskView === 'papan';
      return el('article', {class: 'task' + (task.status === 3 ? ' failed' : ''), 'data-status': task.status, draggable: movable ? 'true' : null,
        ondragstart: movable ? event => {
          dragged = task;
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', task.title);
        } : null, ondragend: movable ? () => { dragged = null; } : null},
        el('div', {class: 'task-title'}, check, button(task.title, () => showTask(task), {id: 'open-' + task.id, class: 'link', 'aria-haspopup': 'dialog'})),
        el('div', {class: 'task-meta muted'}, [grouped || featureFilter ? '' : feature.name,
          // Di papan yang sempit, subfitur cukup dibaca di detail task.
          taskView === 'daftar' || featureFilter ? sub?.name : '', phaseFilter ? '' : shortPhase(plan, task.phase),
          task.layer == null ? '' : M.layers[task.layer], task.size == null ? '' : M.sizes[task.size]]
          .filter(Boolean).map(text => el('span', {}, text)),
          // Normal adalah nilai bawaan, jadi hanya prioritas lain yang perlu terlihat di kartu.
          M.priorityOf(task) === 1 ? null : el('span', {class: 'priority p' + M.priorityOf(task)}, 'Prioritas ' + M.priorities[M.priorityOf(task)]),
          task.status === 2 || !waiting ? null : el('span', {}, 'Menunggu ' + waiting + ' task')),
        readOnly ? taskView === 'daftar' ? el('span', {class: 'badge'}, M.statuses[task.status]) : null
          : el('label', {}, 'Status', taskSelect('status', task, {id: 'task-' + task.id, 'aria-label': 'Status ' + task.title}, () => moveCard(task, () => {
            refresh();
            $('task-' + task.id)?.focus();
          }))));
    }

    // Seret-lepas adalah jalan pintas tetikus. Pilihan Status di tiap kartu tetap dipakai untuk keyboard dan sentuhan.
    function dropTarget(status, column) {
      return {
        ondragover: event => {
          if (!dragged || dragged.status === status) return;
          event.preventDefault();
          column().setAttribute('data-tujuan', '');
        },
        ondragleave: event => {
          if (!column().contains(event.relatedTarget)) column().removeAttribute('data-tujuan');
        },
        ondrop: event => {
          const task = dragged;
          dragged = null;
          if (!task || item !== project) return;
          event.preventDefault();
          const saved = writeTask('status', task, status);
          refresh();
          $('task-' + task.id)?.focus();
          if (saved) notify('“' + task.title + '” dipindahkan ke ' + M.statuses[status] + '.');
        }
      };
    }

    // Kotak di kepala kolom Kanban: memilih atau melepas semua task di kolom itu.
    let columnPicks = [];
    function columnPick(index, tasks) {
      const id = 'pick-column-' + index;
      const pick = el('input', {type: 'checkbox', id, 'aria-label': 'Pilih semua task ' + M.statuses[index] + ' yang terlihat', onchange: event => {
        for (const task of tasks) event.target.checked ? selected.add(task.id) : selected.delete(task.id);
        refresh();
        $(id)?.focus();
      }});
      const sync = () => {
        const count = tasks.filter(task => selected.has(task.id)).length;
        pick.checked = count > 0 && count === tasks.length;
        pick.indeterminate = count > 0 && count < tasks.length;
      };
      sync();
      columnPicks.push(sync);
      return pick;
    }

    // Kartu yang berganti kolom digeser dengan View Transition bila browser mendukung; selain itu langsung berpindah.
    function moveCard(task, update) {
      if (taskView !== 'papan' || typeof document.startViewTransition !== 'function'
        || matchMedia('(prefers-reduced-motion: reduce)').matches) return update();
      const name = value => { const card = $('open-' + task.id)?.closest('.task'); if (card) card.style.viewTransitionName = value; };
      name('task-pindah');
      // Selama kartu berpindah, sisa halaman tidak ikut dipudarkan.
      const root = document.documentElement;
      root.setAttribute('data-pindah', '');
      const move = document.startViewTransition(() => {
        update();
        name('task-pindah');
      });
      // Perpindahan berikutnya melewati animasi ini; itu wajar, bukan galat.
      move.ready.catch(() => {});
      move.finished.finally(() => {
        name('');
        root.removeAttribute('data-pindah');
      });
    }

    const filtered = () => [phaseFilter, featureFilter, groupFilter, priorityFilter].filter(Boolean).length;
    const clear = button('Hapus filter', () => {
      clearFilters();
      renderView();
      $('search-tasks').focus();
    }, {class: 'quiet', id: 'clear-filters'});
    const closedGroups = new Set();
    const shownTasks = () => M.sortTasks(M.filterTasks(plan, {query: taskQuery, phase: phaseFilter, feature: featureFilter,
      group: groupFilter, priority: priorityFilter}), taskOrder);

    function renderBulk(shown) {
      if (readOnly) return;
      const all = el('input', {type: 'checkbox', id: 'pick-all', onchange: event => {
        selected.clear();
        if (event.target.checked) shown.forEach(t => selected.add(t.id));
        refresh();
        $('pick-all')?.focus();
      }});
      all.checked = shown.length > 0 && selected.size === shown.length;
      all.indeterminate = selected.size > 0 && selected.size < shown.length;
      all.disabled = !shown.length;
      const target = el('select', {id: 'bulk-status', 'aria-label': 'Status baru untuk task terpilih'}, M.statuses.map(option));
      target.value = 1;
      const level = el('select', {id: 'bulk-priority', 'aria-label': 'Prioritas baru untuk task terpilih'}, M.priorities.map(option));
      level.value = 0;
      bulk.replaceChildren(el('label', {class: 'pick'}, all, 'Pilih semua yang terlihat (' + shown.length + ')'),
        ...(selected.size ? [el('span', {class: 'badge'}, selected.size + ' dipilih'), target,
          button('Ubah status', () => confirmBulk('status', [...selected], Number(target.value))), level,
          button('Ubah prioritas', () => confirmBulk('priority', [...selected], Number(level.value)))] : []),
        ...(lastBulk ? [button('Urungkan perubahan massal', undoBulk)] : []));
    }

    function confirmBulk(field, ids, value) {
      const {name, options, setAll} = taskFields[field];
      const label = (field === 'priority' ? 'prioritas ' : '') + options[value];
      dialogReturn = 'pick-all';
      showDialog('Ubah ' + name.toLowerCase() + ' ' + ids.length + ' task?',
        muted('Hanya task yang terlihat dan dipilih akan diubah menjadi ' + label + '. Perubahan dapat diurungkan selama plan ini terbuka.'),
        el('div', {class: 'menu-actions'}, button('Batal', () => dialog.close()), button('Ubah ' + ids.length + ' task', () => {
          if (readOnly || item !== project) return;
          const previous = setAll(plan, ids, value);
          if (previous.length && !save(() => restore(field, previous))) {
            dialog.close();
            notify('Perubahan massal dibatalkan karena tidak dapat disimpan.');
            return;
          }
          lastBulk = previous.length ? {field, value, previous} : lastBulk;
          selected.clear();
          dialog.close();
          refresh();
          notify(previous.length + ' task diubah menjadi ' + label + '.');
        }, {class: 'accent', id: 'bulk-apply'})));
    }

    function restore(field, previous, expected) {
      const {read, write} = taskFields[field];
      const values = new Map(previous);
      const changed = plan.tasks.filter(t => values.has(t.id) && (expected == null || read(t) === expected));
      changed.forEach(t => write(t, values.get(t.id)));
      return changed;
    }

    // Task yang sudah diubah lagi setelah aksi massal tidak ikut dikembalikan.
    function undoBulk() {
      const {field, value, previous} = lastBulk;
      const {name, write} = taskFields[field];
      const changed = restore(field, previous, value);
      if (changed.length && !save(() => changed.forEach(t => write(t, value)))) {
        notify('Pembatalan tidak dapat disimpan.');
        return;
      }
      lastBulk = null;
      refresh();
      $('pick-all')?.focus();
      notify(changed.length + ' task dikembalikan ke ' + name.toLowerCase() + ' sebelumnya.');
    }

    function refresh() {
      const shown = shownTasks();
      const visible = new Set(shown.map(t => t.id));
      for (const id of selected) if (!visible.has(id)) selected.delete(id);
      clear.hidden = !filtered() && !taskQuery;
      columnPicks = [];
      // Saat disaring, kemajuannya mengikuti task yang cocok, bukan seluruh plan.
      const counted = clear.hidden ? plan.tasks : shown;
      const done = counted.filter(t => t.status === 2).length;
      const failed = counted.filter(t => t.status === 3).length;
      meter.setAttribute('max', Math.max(1, counted.length));
      meter.setAttribute('value', done);
      summary.textContent = done + ' dari ' + counted.length + (clear.hidden ? ' task selesai' : ' task yang cocok selesai') + (failed ? ', ' + failed + ' gagal' : '');
      renderBulk(shown);
      results.setAttribute('class', taskView === 'papan' ? 'board' : 'task-list');
      if (taskView === 'papan') results.replaceChildren(...M.statuses.map((status, index) => {
        const tasks = shown.filter(t => t.status === index);
        const column = el('section', {class: 'column', 'data-status': index, ...(readOnly ? {} : dropTarget(index, () => column))},
          el('div', {class: 'column-head'}, el('h2', {}, status + ' ', el('span', {class: 'count'}, String(tasks.length))),
            readOnly || !tasks.length ? null : columnPick(index, tasks)), tasks.map(task => taskCard(task)),
          tasks.length ? null : muted(index === 0 || readOnly ? 'Kosong' : 'Kosong. Seret task ke sini atau ubah statusnya.'));
        return column;
      }));
      else if (!shown.length) results.replaceChildren(muted('Tidak ada task yang cocok.'));
      // Urutan bawaan mengikuti roadmap, jadi daftar dipecah per fitur. Urutan lain sengaja lintas fitur.
      else if (taskOrder !== '0' || featureFilter) results.replaceChildren(...shown.map(task => taskCard(task)));
      else results.replaceChildren(...plan.features.filter(feature => shown.some(t => t.feature === feature.id)).map(feature => {
        const all = plan.tasks.filter(t => t.feature === feature.id);
        const finished = all.filter(t => t.status === 2).length;
        return el('details', {class: 'task-group', open: closedGroups.has(feature.id) ? null : '', ontoggle: event => {
          if (event.target.open) closedGroups.delete(feature.id);
          else closedGroups.add(feature.id);
        }}, el('summary', {}, el('strong', {}, feature.name), el('small', {}, finished + ' dari ' + all.length + ' selesai')),
          shown.filter(t => t.feature === feature.id).map(task => taskCard(task, true)));
      }));
    }

    const active = filtered() + (taskOrder !== '0');
    const next = M.nextTask(plan);
    const promptPhase = phaseFilter === '' ? next?.phase : Number(phaseFilter);
    const canPrompt = plan.tasks.some(t => t.phase === promptPhase && t.status !== 2);
    refreshTasks = refresh;
    refresh();
    return el('section', {class: 'tasks'}, el('div', {class: 'task-head'}, heading('Task'), el('div', {class: 'progress-line'}, meter, summary)),
      el('div', {class: 'toolbar'}, el('div', {class: 'controls', role: 'group', 'aria-label': 'Tampilan task'}, views),
        el('div', {class: 'controls'},
          readOnly ? null : button('Tambah task', () => taskForm(null), {id: 'add-task'}),
          canPrompt ? button('Prompt ' + shortPhase(plan, promptPhase).toLowerCase(), () => showPrompt({phase: promptPhase}, 'Prompt ' + M.phaseLabel(plan, promptPhase))) : null,
          next ? button('Lanjutkan task', () => {
            const task = M.nextTask(plan);
            if (task) continueTask(task);
            else notify('Semua task selesai.');
          }, {class: 'accent'}) : null)),
      el('div', {class: 'filters', id: 'filters', 'data-buka': filtersOpen ? '' : null}, filterField('Cari', search, 'wide'),
        button('Filter' + (active ? ' (' + active + ')' : ''), event => {
          filtersOpen = !filtersOpen;
          const [box, toggle] = [$('filters'), event.currentTarget];
          if (filtersOpen) box.setAttribute('data-buka', '');
          else box.removeAttribute('data-buka');
          toggle.setAttribute('aria-expanded', String(filtersOpen));
        }, {class: 'filter-toggle', 'aria-expanded': String(filtersOpen), 'aria-controls': 'filters'}),
        filterField('Fase', phases), filterField('Fitur', features),
        subfeatures ? filterField('Subfitur', subfeatures) : null, filterField('Prioritas', priorities), filterField('Urutkan', order),
        clear),
      readOnly ? null : bulk, results);
  }

  function showTask(task) {
    const plan = project.plan;
    const feature = plan.features.find(f => f.id === task.feature);
    const sub = feature.subfeatures?.find(entry => entry.id === task.subfeature);
    dialogReturn = 'open-' + task.id;
    // Membuka pendahulu dari sini tetap mengembalikan fokus ke kartu task itu.
    const before = (task.after ?? []).map(id => plan.tasks.find(entry => entry.id === id)).filter(Boolean);
    showDialog('Detail task', el('h3', {class: 'task-name'}, task.title), task.description ? prose(task.description) : null,
      el('h3', {}, 'Kriteria selesai'), el('ul', {class: 'checks'}, M.criteria(plan, task).map(text => el('li', {}, text))),
      before.length ? [el('h3', {}, 'Dikerjakan setelah'), el('ul', {class: 'task-links', id: 'task-before'}, before.map(entry =>
        el('li', {'data-status': entry.status}, button(entry.title, () => showTask(entry), {class: 'link'}), el('small', {}, M.statuses[entry.status]))))] : null,
      el('dl', {class: 'facts'},
        el('dt', {}, 'Status'), el('dd', {}, readOnly ? M.statuses[task.status]
          : taskSelect('status', task, {'aria-label': 'Status task'}, () => refreshTasks?.())),
        el('dt', {}, 'Prioritas'), el('dd', {}, readOnly ? M.priorities[M.priorityOf(task)]
          : taskSelect('priority', task, {'aria-label': 'Prioritas task'}, () => refreshTasks?.())),
        el('dt', {}, 'Fase'), el('dd', {}, M.phaseLabel(plan, task.phase)),
        el('dt', {}, 'Fitur'), el('dd', {}, feature.name, el('small', {}, feature.description)),
        sub ? [el('dt', {}, 'Subfitur'), el('dd', {}, sub.name, el('small', {}, sub.description))] : null,
        task.layer == null ? null : [el('dt', {}, 'Jenis'), el('dd', {}, M.layers[task.layer])],
        task.size == null ? null : [el('dt', {}, 'Ukuran'), el('dd', {}, M.sizes[task.size] + ', ' + M.sizeNotes[task.size])]),
      el('div', {class: 'menu-actions'}, button('Pratinjau prompt task', () => showPrompt({task: task.id}, 'Prompt task'), {class: 'accent'}),
        readOnly ? null : [button('Ubah task', () => taskForm(task), {id: 'edit-task'}), button('Hapus task', () => confirmRemoveTask(task), {class: 'danger'})]));
  }

  // task null berarti task baru. Nilai awalnya mengikuti filter yang sedang dipakai.
  function taskForm(task) {
    const {plan} = project;
    const item = project;
    const error = el('p', {class: 'form-error', role: 'alert', id: 'task-error'});
    const title = el('textarea', {id: 'task-title', rows: 2, maxlength: M.titleLimit, required: '', 'aria-describedby': 'task-error',
      onkeydown: event => {
        // Judul selalu satu baris, jadi Enter mengirim formulir.
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        form.requestSubmit();
      }});
    title.value = task?.title ?? '';
    const choice = (id, options, value, onchange) => {
      const control = el('select', {id, onchange}, options);
      control.value = value;
      return control;
    };
    const subfield = el('div', {class: 'field'});
    let subfeature;
    function showSubfeatures(value) {
      const items = plan.features.find(f => f.id === feature.value)?.subfeatures ?? [];
      subfeature = choice('task-subfeature', [option('Langsung di bawah fitur', ''), items.map(entry => option(entry.name, entry.id))], value);
      subfield.hidden = !items.length;
      subfield.replaceChildren(el('label', {for: 'task-subfeature'}, 'Subfitur'), subfeature);
    }
    const feature = choice('task-feature', plan.features.map(f => option(f.name, f.id)), task?.feature ?? (featureFilter || plan.features[0].id), () => showSubfeatures(''));
    showSubfeatures(task?.subfeature ?? (groupFilter.startsWith('s:') ? groupFilter.slice(2) : ''));
    const phaseField = choice('task-phase', M.phaseNames(plan).map((_, index) => option(M.phaseLabel(plan, index), index)), String(task?.phase ?? (phaseFilter || M.activePhase(plan))));
    const description = el('textarea', {id: 'task-description', rows: 3, maxlength: M.detailLimit});
    description.value = task?.description ?? '';
    const criteria = el('textarea', {id: 'task-criteria', rows: 4, 'aria-describedby': 'criteria-hint'});
    criteria.value = (task?.acceptance ?? []).join('\n');
    const layer = choice('task-layer', [option('Belum ditentukan', ''), M.layers.map(option)], String(task?.layer ?? ''));
    const size = choice('task-size', [option('Belum ditentukan', ''), M.sizes.map((name, index) => option(name + ', ' + M.sizeNotes[index], index))], String(task?.size ?? ''));
    const priority = choice('task-priority', M.priorities.map(option), String(task ? M.priorityOf(task) : priorityFilter || 1));
    const form = el('form', {class: 'task-form', id: 'task-form', novalidate: '', onsubmit: event => {
      event.preventDefault();
      if (item !== project) return;
      const values = {title: title.value, feature: feature.value, subfeature: subfeature.value, phase: Number(phaseField.value), priority: Number(priority.value),
        description: description.value, acceptance: criteria.value.split('\n'),
        layer: layer.value === '' ? null : Number(layer.value), size: size.value === '' ? null : Number(size.value)};
      let saved = task;
      error.textContent = editPlan(next => { saved = task ? M.editTask(next, task.id, values) : M.addTask(next, values); });
      if (error.textContent) {
        title.focus();
        return;
      }
      // Task yang tidak cocok dengan filter aktif akan terlihat hilang, jadi filternya dilepas.
      if (!M.filterTasks(item.plan, {query: taskQuery, phase: phaseFilter, feature: featureFilter, group: groupFilter, priority: priorityFilter})
        .some(t => t.id === saved.id)) clearFilters();
      dialogReturn = 'open-' + saved.id;
      renderView();
      dialog.close();
      // plan masih isi sebelum disimpan, jadi pergeseran fase task lain terlihat dari sini.
      const phases = new Map(plan.tasks.map(t => [t.id, t.phase]));
      const followed = item.plan.tasks.filter(t => t.id !== saved.id && phases.has(t.id) && phases.get(t.id) !== t.phase).length;
      notify(!task ? 'Task ditambahkan ke ' + M.phaseLabel(plan, saved.phase) + '.' : 'Task diperbarui.' +
        (followed ? ' ' + followed + ' task yang menunggunya ikut pindah ke ' + M.phaseLabel(plan, saved.phase) + '.' : ''));
    }}, el('div', {class: 'field'}, el('label', {for: 'task-title'}, 'Judul'), title),
    el('div', {class: 'field'}, el('label', {for: 'task-description'}, 'Deskripsi'), description),
    el('div', {class: 'field'}, el('label', {for: 'task-criteria'}, 'Kriteria selesai'), criteria,
      el('small', {id: 'criteria-hint'}, 'Satu kriteria per baris. Kosongkan untuk memakai kriteria bawaan.')),
    el('div', {class: 'form-grid'}, el('div', {class: 'field'}, el('label', {for: 'task-feature'}, 'Fitur'), feature), subfield,
      el('div', {class: 'field'}, el('label', {for: 'task-phase'}, 'Fase'), phaseField),
      el('div', {class: 'field'}, el('label', {for: 'task-priority'}, 'Prioritas'), priority),
      el('div', {class: 'field'}, el('label', {for: 'task-layer'}, 'Jenis'), layer),
      el('div', {class: 'field'}, el('label', {for: 'task-size'}, 'Ukuran'), size)), error,
    el('div', {class: 'menu-actions end'}, button('Batal', () => dialog.close()),
      el('button', {type: 'submit', class: 'accent', id: 'task-save'}, task ? 'Simpan task' : 'Tambah task')));
    dialogReturn = task ? 'open-' + task.id : 'add-task';
    showDialog(task ? 'Ubah task' : 'Tambah task', form);
    title.focus();
  }

  function confirmRemoveTask(task) {
    const item = project;
    const error = el('p', {class: 'form-error', role: 'alert'});
    dialogReturn = 'open-' + task.id;
    showDialog('Hapus task ini?', el('p', {class: 'quoted'}, task.title),
      muted('Task hilang dari papan, roadmap, prompt, dan berkas unduhan. PRD tidak berubah. Tindakan ini tidak bisa diurungkan.'), error,
      el('div', {class: 'menu-actions end'}, button('Batal', () => showTask(task), {id: 'remove-cancel'}), button('Hapus task', () => {
        if (item !== project) return;
        error.textContent = editPlan(next => M.removeTask(next, task.id));
        if (error.textContent) return;
        selected.delete(task.id);
        dialogReturn = 'add-task';
        renderView();
        dialog.close();
        notify('Task dihapus.');
      }, {class: 'danger', id: 'remove-task'})));
    $('remove-cancel').focus();
  }

  function showPrompt(target, title) {
    const {plan} = project;
    const generate = () => M.agentPrompt(plan, target, {agent: promptAgent, mode: promptMode});
    let text;
    try {
      text = generate();
    } catch (error) {
      notify(error.message);
      return;
    }
    const field = el('textarea', {readonly: '', rows: 14, id: 'prompt-preview', class: 'prompt', 'aria-label': 'Pratinjau prompt'});
    const size = el('small', {id: 'prompt-size'});
    const hint = el('p', {class: 'muted', id: 'prompt-hint', 'aria-live': 'polite'});
    function show() {
      field.value = text;
      field.scrollTop = 0;
      size.textContent = text.length.toLocaleString('id-ID') + ' karakter';
      hint.textContent = M.promptModes.find(mode => mode.id === promptMode).hint +
        (target.all && text.length > M.promptLimit ? ' Prompt ini memuat seluruh plan dan cukup panjang. Untuk lingkup kecil, pakai prompt task atau fase.' : '');
    }
    const choice = (id, label, options, value, changed) => {
      const control = el('select', {id, onchange: event => {
        changed(event.target.value);
        text = generate();
        show();
      }}, options.map(item => option(item.name, item.id)));
      control.value = value;
      return el('div', {}, el('label', {for: id}, label), control);
    };
    show();
    showDialog(title, el('div', {class: 'prompt-options'},
      choice('prompt-agent', 'Agen coding', M.promptAgents, promptAgent, value => { promptAgent = value; }),
      choice('prompt-mode', 'Mode', M.promptModes, promptMode, value => { promptMode = value; })), hint, field,
    muted('Prompt dibuat dari plan tanpa riwayat percakapan. Pola kredensial umum disamarkan, tetapi periksa kembali data sensitif sebelum menempelkannya ke agen coding. Rancangin tidak menjalankan prompt ini.'),
    el('div', {class: 'menu-actions'}, button('Salin prompt', () => copy(text), {class: 'accent'}), size));
  }

  function showDialog(title, ...children) {
    clearAstraInput();
    dialogCleanup?.();
    dialogCleanup = null;
    $('dialog-title').textContent = title;
    $('dialog-body').replaceChildren(...children.flat(3).filter(Boolean));
    if (!dialog.open) {
      // Kabar dari aksi sebelumnya sudah lewat; jangan menutupi judul dialog yang baru dibuka.
      if (!storageConflict) $('notice').hidden = true;
      dialog.showModal();
    }
    // Isi baru selalu dimulai dari judul, juga saat dialog yang sama berganti isi.
    dialog.scrollTop = 0;
    if (!$('notice').hidden) placeNotice();
  }

  function planNote(item) {
    if (pending.has(item.id)) return 'AI sedang menyusun';
    if (reviews.has(item.id)) return 'Revisi siap ditinjau';
    if (!item.plan) return item.idea ? 'Belum jadi plan, menunggu jawabanmu' : 'Belum ada ide';
    const done = item.plan.tasks.filter(task => task.status === 2).length;
    return done + ' dari ' + item.plan.tasks.length + ' task selesai, versi ' + item.plan.version + (savedIds.has(item.id) ? '' : ', belum tersimpan');
  }

  function library() {
    showDialog('Plan saya');
    dialogCleanup = globalThis.RancanginSvelte.mount('plan-saya', $('dialog-body'), {
      entries: [
        {title: 'Contoh: Dashboard Toko opencode', name: 'Dashboard Toko opencode', current: project.id === 'sample', open: () => {
          activeId = '';
          save();
          open(M.sample(), true);
        }},
        ...M.templates.map(({slug, title}) => ({title: 'Contoh: ' + title, name: title, current: project.id === 'template-' + slug, open: () => {
          history.replaceState(null, '', location.href.split('#')[0] + '#template=' + slug);
          open(M.template(slug), true, false);
        }})),
        ...projects.map(item => ({title: item.title + (reviews.has(item.id) ? ', revisi siap ditinjau' : ''),
          // Plan yang belum jadi semuanya berjudul “Plan baru”, jadi dibedakan dengan idenya.
          name: item.plan || !item.idea ? item.title : item.idea.replace(/\s+/g, ' ').slice(0, 90).replace(/[\uD800-\uDBFF]$/, ''),
          note: planNote(item), progress: item.plan ? item.plan.tasks.filter(task => task.status === 2).length / item.plan.tasks.length : null,
          current: item === project, open: () => open(item, false),
          duplicate: () => duplicate(item), remove: () => removePlan(item)}))
      ],
      name: readOnly ? null : project.title,
      rename: renamePlan,
      importFile: () => $('import').click(),
      backup: projects.some(item => item.plan) ? backupPlans : null
    });
  }

  // Mengembalikan alasan bila plan tidak jadi dihapus, atau teks kosong bila berhasil.
  function removePlan(item) {
    if (pending.has(item.id)) return 'AI masih menyusun plan ini. Tunggu sampai selesai, lalu hapus.';
    if (paidResults.has(item.id)) return 'Hasil Astra berbayar untuk plan ini belum tersimpan. Unduh atau buang hasilnya dulu.';
    const before = projects;
    const hash = ideaHashes.get(item.id);
    projects = projects.filter(entry => entry !== item);
    const nextActiveId = activeId === item.id ? projects.at(-1)?.id ?? '' : activeId;
    // Plan yang belum pernah tersimpan cukup dilepas dari memori dan sesi, walau penyimpanan masih penuh.
    persist(projects, nextActiveId, 'Plan belum terhapus karena penyimpanan lokal tidak tersedia.', () => {
      if (savedIds.has(item.id)) projects = before;
    });
    if (projects.includes(item)) {
      return storageConflict ? 'Belum terhapus karena ' + storageConflict + '. Muat ulang halaman, lalu coba lagi.'
        : 'Plan belum terhapus karena penyimpanan lokal tidak tersedia.';
    }
    activeId = nextActiveId;
    if (hash && hash === location.hash) history.replaceState(null, '', location.href.split('#')[0]);
    for (const records of [reviews, aiModes, chatErrors, ideaHashes]) records.delete(item.id);
    for (let index = drafts.length - 1; index >= 0; index--) if (drafts[index][0] === item.id) drafts.splice(index, 1);
    storeDrafts();
    if (item === project) {
      const next = projects.find(entry => entry.id === activeId);
      open(next ?? M.sample(), !next, false, true);
    }
    library();
    notify('“' + item.title + '” dihapus.');
    return '';
  }

  // Satu berkas JSON per plan, masing-masing bisa dibuka lagi lewat Buka berkas salinan.
  function backupPlans() {
    const names = new Set();
    const files = {};
    try {
      for (const item of projects.filter(entry => entry.plan)) {
        const slug = item.title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'plan';
        let name = slug;
        for (let number = 2; names.has(name); number++) name = slug + '-' + number;
        names.add(name);
        files[name + '.json'] = M.exchange(item);
      }
      download(globalThis.makeZip(files), 'rancangin-cadangan.zip', 'application/zip');
      notify(names.size + ' plan dicadangkan. Riwayat percakapan tidak ikut.');
    } catch {
      notify('Cadangan gagal dibuat.');
    }
  }

  function renamePlan(name) {
    if (!commit(project, next => {
      next.title = name;
      if (next.plan) next.plan = {...next.plan, title: name};
    })) {
      notify('Nama belum disimpan karena penyimpanan lokal tidak tersedia atau penuh. Coba lagi setelah ada ruang.');
      return false;
    }
    render();
    library();
    // Kolom pertama bisa berupa pencarian plan.
    $('dialog-body').querySelector('form input')?.focus();
    notify('Nama plan disimpan.');
    return true;
  }

  function download(data, name, type) {
    const url = URL.createObjectURL(new Blob([data], {type}));
    const link = el('a', {href: url, download: name});
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      notify('Disalin ke papan klip.');
    } catch {
      const field = el('textarea', {readonly: '', 'aria-label': 'Teks untuk disalin', rows: 6});
      field.value = value;
      showDialog('Salin teks', muted('Gunakan Ctrl+C atau ⌘C untuk menyalin teks yang dipilih.'), field);
      field.select();
      field.focus();
    }
  }

  const choice = (name, note, action) => button([el('strong', {}, name), el('small', {}, note)], action, {class: 'choice'});

  function downloads() {
    const plan = project.plan;
    if (!plan) return;
    showDialog('Unduh plan', el('div', {class: 'choices'},
      [['PRD', 'PRD.md', 'Tujuh bagian, termasuk skema data.'], ['Roadmap', 'roadmap.md', 'Tujuan, syarat selesai, dan fitur tiap fase.'],
        ['Task', 'task.md', 'Semua task dengan deskripsi, kriteria selesai, dan urutannya.']].map(([name, file, note]) =>
        choice('Markdown ' + name, note, () => download(name === 'PRD' ? M.markdown(plan) : M.bundleFiles(plan)[file], file, 'text/markdown;charset=utf-8'))),
      choice('ZIP semua dokumen', 'Ringkasan, PRD, roadmap, task, satu berkas per fitur, dan tasks.json untuk alat lain.', () => {
        try {
          if (typeof globalThis.makeZip !== 'function') throw new Error('zip.js belum tersedia.');
          const zip = globalThis.makeZip(M.bundleFiles(plan));
          if (!(zip instanceof Uint8Array)) throw new Error('Format keluaran zip.js tidak valid.');
          download(zip, 'rancangin-plan.zip', 'application/zip');
        } catch (error) {
          notify(error.message || 'ZIP gagal dibuat.');
        }
      }),
      choice('Salin prompt seisi plan…', 'Satu prompt untuk agen coding. Pilih agen dan modenya dulu.', () => showPrompt({all: true}, 'Prompt seisi plan'))));
  }

  // Chrome memotong alamat di atas 2 MB.
  const linkLimit = 2_000_000;
  function share() {
    if (!project.plan) return;
    const snapshot = M.exchange(project);
    const url = location.href.split('#')[0] + '#plan=' + encodeURIComponent(snapshot);
    const linkSize = url.length < 1_000_000 ? Math.ceil(url.length / 1024) + ' KB' : (url.length / 1048576).toFixed(1).replace('.', ',') + ' MB';
    showDialog('Bagikan salinan baca saja',
      muted('Siapa pun yang membuka tautannya melihat plan ini apa adanya sekarang, tanpa bisa mengubah milikmu. Riwayat percakapan tidak disertakan.'),
      el('div', {class: 'choices'},
        url.length > linkLimit ? muted('Plan ini terlalu besar untuk tautan (' + linkSize + '). Kirim berkas salinannya.')
          : choice('Salin tautan', 'Isi plan ada di dalam tautan (' + linkSize + '). Sebagian aplikasi chat memotong tautan panjang.', () => copy(url)),
        choice('Unduh berkas salinan', 'Berkas JSON. Paling aman untuk plan besar.', () => download(snapshot, 'rancangin-salinan.json', 'application/json')),
        choice('Duplikasi untuk edit', 'Buat salinan di Plan saya.', () => duplicate())));
  }

  dialog.addEventListener('cancel', clearAstraInput);
  dialog.addEventListener('close', () => {
    if (!dialog.open) clearAstraInput();
    document.body.append($('notice'));
    // Esc, tombol tutup, Batal, dan perpindahan plan semuanya berarti revisi tidak disetujui.
    if (activeReview && !dialog.open) {
      const {item} = activeReview;
      activeReview = null;
      reviews.delete(item.id);
      if (item === project) renderChat();
      notify('Revisi dibatalkan. Plan dan masukan tidak berubah.');
    }
    const target = dialogReturn;
    dialogReturn = '';
    if (target) $(target)?.focus();
    if (syncLater && !dialog.open) syncTabs();
  });
  $('new').addEventListener('click', create);
  $('library').addEventListener('click', library);
  $('download').addEventListener('click', downloads);
  $('share').addEventListener('click', share);
  $('panel-chat')?.addEventListener('click', () => {
    if (!narrow()) toggleChat(true);
    else {
      showPanel(panel === 'chat' ? 'plan' : 'chat');
      if (panel === 'chat') $('messages').scrollTop = $('messages').scrollHeight;
    }
  });
  $('hide-chat')?.addEventListener('click', () => toggleChat(false));
  // Menekan latar menutup dialog, kecuali saat isian bisa hilang. Tekanan harus mulai dan berakhir di latar.
  let pressedBackdrop = false;
  dialog.addEventListener('pointerdown', event => { pressedBackdrop = event.target === dialog; });
  dialog.addEventListener('click', event => {
    if (pressedBackdrop && event.target === dialog && !activeReview && !dialog.querySelector('form:not([method=dialog]):not([data-aman])')) dialog.close();
  });
  $('import').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > M.exchangeLimit * 3) throw new Error('Berkas terlalu besar.');
      const item = M.fromExchange(await file.text());
      imported = item;
      open(item, true);
    } catch {
      notify('Berkas plan tidak valid atau terlalu besar.');
    }
  });
  window.addEventListener('hashchange', fromLocation);
  window.addEventListener('storage', event => {
    // key null berarti seluruh penyimpanan dikosongkan; itu tertangkap saat menyimpan.
    if (event.key === storeKey) syncTabs();
  });
  // Contoh baca saja tidak punya panel masukan, jadi draf plan lain juga dijaga di sini.
  // Permintaan AI yang berjalan dan hasil Astra yang belum tersimpan juga dijaga karena biayanya mungkin sudah terpakai.
  window.addEventListener('beforeunload', event => {
    if (pending.size || draftsAtRisk().length || [...paidResults.values()].some(result => !result.downloaded) ||
        [...reviews.values()].some(({plan}) => plan.provider === 'astra')) event.preventDefault();
  });
  load();
  restoreUnsaved();
  fromLocation();
  if (cloudAvailable) void discoverProviders();

  async function discoverProviders() {
    try {
      const response = await fetch('/api/providers', {credentials: 'omit', redirect: 'error', cache: 'no-store'});
      if (!response.ok) return;
      const providers = await response.json();
      sandbaseAvailable = providers?.sandbase === true;
      astraAvailable = providers?.astra === true;
      const generator = $('generator');
      if (generator && sandbaseAvailable) generator.append(option(generatorLabel.sandbase, 'sandbase'));
      if (generator && astraAvailable) generator.append(option('GPT-6.3 Astra (berbayar)', 'astra'));
    } catch {
      // Pilihan setempat tetap tersedia bila deteksi penyedia gagal.
    }
  }
})();
