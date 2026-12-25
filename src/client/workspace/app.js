(() => {
  'use strict';
  const M = globalThis.Rancang;
  const $ = id => document.getElementById(id);
  const requiredModelFns = [
    'agentPrompt', 'bundleFiles', 'carryProgress', 'clarify', 'cleanPlan', 'comparePlans',
    'composeAnswers', 'criteria', 'diagrams', 'exchange', 'filterTasks', 'fork', 'fresh',
    'fromExchange', 'fromIdeaHash', 'groups', 'keepSchema', 'markdown', 'nextTask', 'offline', 'phaseState',
    'priorityOf', 'productStages', 'question', 'roadmapLayout', 'safeScope', 'sample',
    'planDocument', 'scopeSummary', 'sectionMarkdown', 'setPriorities', 'setPriority', 'setStatuses', 'sortTasks', 'template',
    'transitionText', 'validProject'
  ];
  const requiredModelLists = [
    'phases', 'priorities', 'promptAgents', 'promptModes', 'questions', 'sections', 'statuses',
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
  const tabs = ['Ringkasan', 'PRD', 'Roadmap', 'Task', 'Desain'];
  const icons = [
    'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6',
    'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15',
    'M4 4h16v16H4z M8 12l3 3 5-6',
    'M9 14L19 4l2 2-10 10z M9 14c-5-1-3 5-6 6 4 2 8 0 8-4'
  ];
  const dialog = $('dialog');
  const pending = new Set();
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
  let phase = 0;
  // Zoom tiap kanvas (peta, diagram, desain) disimpan terpisah selama plan terbuka.
  let scales = {};
  let mapNode = 'root';
  let featureFilter = '';
  let phaseFilter = '';
  let groupFilter = '';
  let priorityFilter = '';
  let taskOrder = '0';
  let designView = 'kartu';
  let taskQuery = '';
  let taskView = 'papan';
  let lastBulk = null;
  let refreshTasks = null;
  let afterRender = null;
  let viewCleanup = null;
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
      : 'Jawaban ' + (step + 1) + ' dari ' + M.questions.length + ' · ' + M.questions[step][0];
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
    for (const name of Object.keys(item)) if (!(name in next)) delete item[name];
    Object.assign(item, next);
    return true;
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
        open(M.fromExchange(decodeURIComponent(location.hash.slice(6))), true, false);
        return;
      } catch {
        notify('Tautan plan rusak atau terlalu besar.');
      }
    }
    const stored = projects.find(item => item.id === activeId);
    open(stored || M.sample(), !stored, false);
  }

  function open(item, locked, clearHash = true) {
    if (clearHash && location.hash) history.replaceState(null, '', location.href.split('#')[0]);
    clearAstraInput();
    if (dialog.open) dialog.close();
    project = item;
    readOnly = locked;
    let saved = true;
    const showDesign = !locked && item.plan && item.designFirst === true;
    if (showDesign) delete item.designFirst;
    if ((clearHash && !locked) || showDesign) {
      activeId = item.id;
      saved = save();
    }
    tab = prdSection = phase = 0;
    if (showDesign) tab = 4;
    scales = {};
    lastBulk = null;
    mapNode = 'root';
    clearFilters();
    render();
    $('scope-preview')?.focus();
    return saved;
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

  function duplicate() {
    const item = M.fork(project);
    projects.push(item);
    if (open(item, false)) notify('Plan disalin dan siap diedit.');
    $('entry')?.focus();
  }

  function render() {
    $('current').textContent = project.title;
    $('download').disabled = !project.plan;
    $('share').disabled = !project.plan;
    renderChat(true);
    renderTabs();
    renderView(true);
  }

  function renderMode() {
    const source = planSource(project.plan);
    const generator = generatorLabel[aiModes.get(project.id) ?? 'offline'];
    const result = source ? ' · Hasil: ' + source : '';
    $('mode').textContent = readOnly ? 'Baca saja' + result
      : pending.has(project.id) ? 'Sedang menyusun · ' + generator
      : reviews.has(project.id) ? 'Revisi AI siap ditinjau'
      : 'Pilihan: ' + generator + result;
  }

  // Ruang isian pengguna dalam byte JSON, di bawah batas konteks rinci di subdomain.mjs setelah dikurangi instruksi.
  const detailedRoom = 90000;

  // Penyedia rinci juga menerima isi plan lama, supaya rincian yang tidak diminta berubah tetap terbawa.
  function revisionContext(plan, detailed, {idea, answers, feedback}) {
    if (!plan) return null;
    const cut = (value, length) => value.slice(0, length).replace(/[\uD800-\uDBFF]$/, '');
    if (!detailed) {
      const features = 'Fitur saat ini:\n' + plan.features.slice(0, 20).map(feature => '- ' + cut(feature.name.replace(/\s+/g, ' ').trim(), 60)).join('\n') + '\n\nRingkasan: ';
      return {summary: features + cut(plan.summary, 2000 - features.length), version: plan.version};
    }
    const context = {summary: cut(plan.summary, 2000), version: plan.version};
    // Pendekkan isi plan lama, bukan masukan pengguna, bila seluruhnya melebihi batas server.
    for (let limit = 40000; limit >= 1000;) {
      const document = M.planDocument(plan, limit);
      // Bentuk dan urutan bidang mengikuti contextFor di subdomain.mjs.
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
    if (!project.messages.length) messages.append(muted(readOnly ? 'Salinan ini berisi dokumen plan.' : 'Ceritakan ide dan siapa yang akan menggunakannya.'));
    const editor = $('composer');
    if (readOnly) {
      editor.replaceChildren(el('div', {class: 'locked'},
        muted('Ini salinan baca saja. Duplikasi untuk melanjutkan percakapan dan mengubah plan.'),
        button('Duplikasi plan', duplicate, {class: 'accent'})));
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
    }) : !clarifying || busy ? null : confirming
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
      const recipient = mode === 'astra' ? 'SandBase · GPT-6.3 Astra (berbayar)' : mode === 'sandbase' ? 'SandBase · DeepSeek V4.1 Flash' : 'Cloudflare AI';
      notice.replaceChildren(el('strong', {class: 'generator-recipient'}, recipient),
        el('span', {class: 'generator-details', tabindex: '0'}, 'Rancangin mengirim ide, jawaban, masukan revisi, ringkasan plan, dan nama fitur' + (mode === 'ai' ? '. ' : '. Saat revisi, seluruh isi PRD, fitur, dan skema data plan ini juga dikirim. ') + 'Hindari data sensitif. ' + (mode === 'ai' ? 'Cloudflare AI hanya menerima masukan pendek; pilih SandBase bila tersedia untuk ide yang panjang. ' : 'Plan rinci disusun dua tahap, spesifikasi lalu skema data, dan bisa memakan waktu 2–4 menit. ') + 'Tanpa batas harian, dengan jeda 8 detik antar permintaan' + (mode === 'astra' ? '' : ' yang berlaku bersama untuk semua pengguna') + '. Pakai asumsi membuka pratinjau. AI menyusun plan baru hanya setelah kamu memilih Setuju, buat plan. Revisi AI menjadi salinan baru setelah kamu menyetujui perbandingannya.'));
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
    editor.replaceChildren(el('form', {class: 'composer', onsubmit: event => {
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
    el('div', {class: 'composer-actions'}, generator, shortcuts, submit), cloudAvailable ? notice : null,
    busy ? el('p', {id: 'keep-open', class: 'muted', role: 'status'}, 'Jangan tutup halaman ini. ' + (['sandbase', 'astra'].includes(mode) ? 'Penyusunan bisa memakan waktu 2–4 menit, atau lebih lama bila skema datanya perlu diperbaiki. ' : '') + 'Hasil AI hilang bila halaman ditutup atau dimuat ulang sebelum selesai.') : null,
    busy ? el('progress', {'aria-label': 'Penyusunan plan sedang berlangsung'}) : null), oldDrafts(item));
    updateWarnings();
    messages.scrollTop = scroll ? messages.scrollHeight : oldScroll;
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
        el('summary', {}, 'Draf lama belum terkirim' + (entry[3] ? ' · ' + entry[3] : '')),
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
      el('p', {}, 'SandBase menerima ide, jawaban klarifikasi, dan masukan revisi. Saat revisi, seluruh isi PRD, fitur, dan skema data plan ini juga dikirim. Hindari data sensitif.'),
      el('p', {}, 'Tarif US$8 input dan US$40 output per sejuta token. Satu permintaan memakai dua panggilan AI, atau tiga bila skema datanya perlu diperbaiki. Output tiap panggilan dibatasi 8.000 token, jadi output paling banyak US$0,96. Input menambah biaya sesuai panjang ide dan plan lama; revisi plan besar diperkirakan bisa mencapai sekitar US$1,60 seluruhnya. Contoh plan baru 8.000 token input + 12.000 token output: US$0,54. Biaya aktual tergantung jumlah token, dan jawaban yang gagal dipakai tetap bisa ditagih.'),
      el('p', {}, 'Tanpa batas harian, dengan jeda 8 detik antar permintaan. Setiap permintaan bisa ditagih, jadi total biaya mengikuti jumlah permintaan.'),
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
      }}, el('label', {for: 'astra-code'}, 'Kode uji pribadi'), code,
      el('div', {class: 'menu-actions'}, button('Batal', () => {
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
    // Plan rinci memakai dua panggilan, atau tiga bila skema perlu diperbaiki, masing-masing sampai 180 detik di server.
    const waitSeconds = explicitProvider ? 560 : 100;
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
    let showDesign = false;
    let controller;
    let timeout;
    try {
      let plan;
      if (useCloud) {
        const previous = revisionContext(item.plan, Boolean(explicitProvider), {idea: item.idea, answers, feedback: value});
        controller = new AbortController();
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
        if (plan.source !== 'ai' || plan.provider !== explicitProvider) throw new Error();
        if (wasRevision && explicitProvider) M.keepSchema(plan, item.plan);
      } else {
        plan = M.offline(item.idea, answers);
      }
      if (wasRevision) {
        reviews.set(item.id, {value, plan, cloud: true});
        return;
      }
      created = commit(item, next => {
        next.title = item.title !== 'Plan baru' ? item.title : plan.title;
        next.plan = {...M.cleanPlan(plan), title: next.title};
        next.answers = answers;
        delete next.scope;
        showDesign = next.designFirst === true;
        if (showDesign && item === project) delete next.designFirst;
        addMessage(next, 'user', value);
        addMessage(next, 'assistant', useCloud ? readyText(plan)
          : 'Draft offline siap. Susunan awal mengikuti topik dan prioritas yang kamu berikan.');
      });
      if (created) setDraft(item, '', context);
      else if (astra) keepPaid(item, proposalFile(item.title !== 'Plan baru' ? item.title : plan.title, plan));
    } catch (error) {
      const reason = controller?.signal.aborted ? providerName + ' belum merespons dalam ' + waitSeconds + ' detik. '
        : useCloud && error.message ? error.message + ' ' : '';
      const message = useCloud
        ? reason + 'Masukan masih ada. Coba lagi atau pilih Offline.'
        : 'Generator tidak dapat menyimpan draft ini. Coba masukan yang lebih pendek.';
      if (useCloud) chatErrors.set(item.id, message);
      if (wasRevision) notify(message);
      else commit(item, next => addMessage(next, 'assistant', message));
    } finally {
      clearTimeout(timeout);
      pending.delete(item.id);
      if (!created) {
        // Plan belum berubah, jadi tampilan, filter, dan pembatalan massal dibiarkan.
        if (item === project) renderChat(true);
        if (reviews.has(item.id)) presentReview(item);
        else if (item === project && !workingElsewhere()) ($('chat-error') ?? $('paid-result') ?? $('entry'))?.focus();
      } else if (item === project) {
        const mobileResult = matchMedia('(max-width: 680px)').matches && !workingElsewhere();
        $('current').textContent = item.title;
        $('share').disabled = $('download').disabled = !item.plan;
        clearFilters();
        lastBulk = null;
        renderChat(true);
        if (showDesign) selectTab(4, true);
        else {
          renderView(true);
          if (!mobileResult) $('entry')?.focus();
        }
        if (mobileResult) {
          $('view').scrollIntoView({block: 'start'});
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
    return items.length ? el('details', {class: 'change', ...attrs}, el('summary', {}, label + ' · ' + items.length),
      el('ul', {}, items.map(item => el('li', {}, describe(item))))) : null;
  }

  function changeSection(title, summary, ...details) {
    return el('section', {class: 'change-section'}, el('h3', {}, title), muted(summary), details);
  }

  function reviewDetails({features, tasks, progress, pages, prd}, cloud) {
    const total = ({before, after, added, removed, changed}) => before + ' → ' + after + ' · ' + added.length + ' ditambah, ' +
      removed.length + ' dihapus' + (changed ? ', ' + changed.length + ' diubah' : '');
    const named = (name, notes) => [el('strong', {}, name), notes.map(note => el('span', {class: 'change-note'}, note))];
    const taskLine = task => named(task.title, [task.feature + ' · ' + task.phase + ' · ' + task.status]);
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
      changeSection('Layar', total(pages) + (pages.reordered ? ' · urutan berubah' : ''),
        changeList('Layar ditambah', pages.added, name => name, expanded), changeList('Layar dihapus', pages.removed, name => name, expanded)),
      changeSection('PRD', prd.length ? prd.length + ' bagian berubah' : 'Tidak ada bagian yang berubah',
        prd.map(section => el('details', {class: 'change'}, el('summary', {}, section.name),
          [['Teks lama', section.removed], ['Teks baru', section.added]].map(([label, lines]) => lines.length
            ? el('div', {class: 'change-text'}, el('strong', {}, label), lines.map(line => el('p', {class: 'prose'}, line))) : null))))
    ];
  }

  const readyText = plan => 'Plan dari ' + planSource(plan) + ' siap ditinjau.' +
    (plan.schema?.note ? ' Skema datanya masih dari versi sebelumnya; lihat bagian Skema data di PRD.'
      : plan.provider && !plan.schema ? ' Skema datanya belum tersusun; lihat bagian Skema data di PRD.' : '');

  function openReview(item, {value, plan: proposal, cloud}) {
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
        delete next.designFirst;
      }
      next.plan = {...plan, title: next.title};
      addMessage(next, 'user', value);
      addMessage(next, 'assistant', cloud ? readyText(plan)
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
    tab = index;
    renderTabs();
    renderView(true);
    if (focus) $('tab-' + index).focus();
    else if (matchMedia('(max-width: 680px)').matches) $('tabs').scrollIntoView({block: 'nearest'});
  }

  function renderTabs() {
    $('tabs').replaceChildren(...tabs.map((name, index) => {
      const control = button([icon(icons[index]), name], () => selectTab(index, true), {
        id: 'tab-' + index, role: 'tab', 'aria-selected': String(index === tab), 'aria-controls': 'view', tabindex: index === tab ? 0 : -1
      });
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
    $('view').setAttribute('aria-labelledby', 'tab-' + tab);
  }

  function heading(title, description) {
    return el('header', {class: 'view-heading'}, el('h1', {}, title), description ? el('p', {}, description) : null);
  }

  function renderView(reset = false) {
    const view = $('view');
    const plan = project.plan;
    viewCleanup?.();
    viewCleanup = afterRender = refreshTasks = null;
    if (!plan) {
      view.replaceChildren(el('section', {class: 'empty'},
        el('span', {class: 'illustration', 'aria-hidden': 'true'}, '◈'),
        heading(project.title, 'Kirim ide, jawab tiga pertanyaan singkat, lalu setujui ruang lingkup untuk menyusun PRD, roadmap, task, dan mockup.')));
    } else {
      view.replaceChildren([overview, prd, roadmap, kanban, design][tab](plan));
    }
    if (reset) view.scrollTop = 0;
    afterRender?.();
  }

  function frame(child) {
    return el('span', {class: 'preview', 'aria-hidden': 'true'}, child);
  }

  function card(title, subtitle, glyph, preview, action) {
    return button([frame(preview), el('span', {class: 'card-copy'}, el('strong', {}, icon(glyph), title), el('small', {}, subtitle))], action, {class: 'card'});
  }

  function overview(plan) {
    const completed = plan.tasks.filter(task => task.status === 2).length;
    const miniFlow = el('span', {class: 'mini-flow'}, M.productStages(plan).map(stage => el('span', {}, stage.name, el('br'), stage.label)));
    const miniDoc = el('span', {class: 'mini-doc'}, el('strong', {}, 'PRD · v' + plan.version),
      M.sections.slice(0, 4).map((section, index) => el('span', {class: 'mini-section'},
        (index + 1) + '. ' + section, el('small', {}, plan.prd[index].split('\n')[0]))));
    const miniBoard = el('span', {class: 'mini-board'}, M.statuses.map((name, index) => {
      const items = plan.tasks.filter(t => t.status === index);
      return el('span', {class: 'mini-column'}, name + ' · ' + items.length, items.slice(0, 2).map(t => el('i', {}, t.title)));
    }));
    return el('section', {class: 'overview'}, heading(plan.title), stages(plan), continueBar(plan), el('div', {class: 'grid'},
      card('Roadmap', plan.features.length + ' fitur · ' + M.phases.length + ' fase task', icons[2], miniFlow, () => selectTab(2, true)),
      card('Desain', plan.pages.length + ' halaman', icons[4], mock(plan, 0), () => selectTab(4, true)),
      card('PRD', '7 bagian · versi ' + plan.version, icons[1], miniDoc, () => selectTab(1, true)),
      card('Task', completed + ' dari ' + plan.tasks.length + ' selesai', icons[3], miniBoard, () => selectTab(3, true))));
  }

  // Tahap produk. Fase task punya kartu dan filter sendiri di Roadmap dan Task.
  function stages(plan) {
    const actions = {prd: () => selectTab(1, true), desain: () => selectTab(4, true), task: () => openTasks('')};
    return el('ol', {class: 'stages', 'aria-label': 'Tahap produk'}, M.productStages(plan).map((stage, index) =>
      el('li', {}, button([el('small', {}, 'Tahap ' + (index + 1)), el('strong', {}, stage.name),
        el('span', {class: 'stage-state'}, stage.label + ' · ' + stage.note)], actions[stage.key], {class: 'stage', id: 'stage-' + stage.key}))));
  }

  function continueBar(plan) {
    const task = M.nextTask(plan);
    return el('div', {class: 'continue'}, task ? [
      el('p', {}, el('small', {}, 'Task berikutnya · Fase ' + M.phases[task.phase]), el('strong', {}, task.title)),
      button('Lanjutkan task', () => continueTask(task), {class: 'accent'})
    ] : el('p', {}, el('strong', {}, 'Semua task selesai.')));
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
  function zoomSurface({key, id, name, title, width, height, style, content}) {
    const canvas = el('div', {class: 'map-canvas'}, content);
    const sizer = el('div', {class: 'map-sizer'}, canvas);
    const viewport = el('div', {class: 'map-viewport', id, tabindex: 0, role: 'group', style,
      'aria-label': title + '. Tombol plus dan minus untuk zoom, angka 0 untuk memaskan.',
      onkeydown: event => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const action = {'+': () => zoomBy(1), '=': () => zoomBy(1), '-': () => zoomBy(-1), 0: fit}[event.key];
        if (!action) return;
        event.preventDefault();
        action();
      }}, sizer);
    const zoom = zoomBar(name, zoomBy, ['Paskan', fit], ['Atur ulang', reset]);

    function setScale(value) {
      const next = Math.min(2, Math.max(.2, Math.round(value * 100) / 100));
      const ratio = next / (scales[key] || next);
      const [halfWidth, halfHeight] = [(viewport.clientWidth || 0) / 2, (viewport.clientHeight || 0) / 2];
      const [left, top] = [viewport.scrollLeft || 0, viewport.scrollTop || 0];
      scales[key] = next;
      canvas.setAttribute('style', 'width:' + width + 'px;height:' + height + 'px;transform:scale(' + next + ')');
      sizer.setAttribute('style', 'width:' + width * next + 'px;height:' + height * next + 'px');
      zoom.label.textContent = Math.round(next * 100) + '%';
      viewport.scrollLeft = (left + halfWidth) * ratio - halfWidth;
      viewport.scrollTop = (top + halfHeight) * ratio - halfHeight;
    }

    function zoomBy(step) {
      setScale(scales[key] + step * .2);
    }

    function fit() {
      setScale(Math.min(1, (viewport.clientWidth || width) / width, (viewport.clientHeight || height) / height));
    }

    function reset() {
      setScale(1);
      viewport.scrollLeft = viewport.scrollTop = 0;
    }

    return {bar: zoom.bar, viewport, start() {
      setScale(scales[key] ?? Math.min(1, Math.max(.6, (viewport.clientWidth || width) / width)));
    }};
  }

  function schemaTables({note, tables, statuses}) {
    const heads = ['Kolom', 'Tipe', 'Aturan', 'Relasi'];
    return el('div', {class: 'schema', id: 'schema'}, note ? el('p', {class: 'risk', id: 'schema-note'}, note) : null, tables.map(table => el('section', {class: 'schema-table'},
      el('h3', {}, table.name), table.description ? el('p', {class: 'muted'}, table.description) : null,
      el('div', {class: 'schema-scroll', tabindex: 0, role: 'region', 'aria-label': 'Kolom tabel ' + table.name}, el('table', {},
        el('thead', {}, el('tr', {}, heads.map(name => el('th', {scope: 'col'}, name)))),
        el('tbody', {}, table.columns.map(column => el('tr', {}, el('th', {scope: 'row'}, column.name, column.note ? el('small', {}, column.note) : null),
          [column.type, [column.key, column.required ? 'wajib' : 'opsional'].filter(Boolean).join(' · '), column.ref].map(value => el('td', {}, value || '-'))))))),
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
          button('Salin', () => copy('## ' + section + '\n\n' + (index === 5 && plan.schema ? M.sectionMarkdown(plan, index) : plan.prd[index])), {'aria-label': 'Salin bagian ' + section})),
        index === 5 && plan.schema ? schemaTables(plan.schema) : el('p', {class: 'prose'}, plan.prd[index]), surfaces.filter(item => item.section === index).map(item => item.view))));
    const links = M.sections.map((section, index) => button(section, () => {
      mark(index);
      const target = $('prd-title-' + index);
      target.scrollIntoView({block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
      target.focus({preventScroll: true});
    }, {id: 'prd-' + index}));
    const zoom = zoomBar('dokumen', step => setZoom(prdZoom + step * 10), ['100%', () => setZoom(100)]);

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
    return el('section', {}, heading('PRD', 'Dokumen kebutuhan produk · ' + M.sections.length + ' bagian · versi ' + plan.version),
      el('div', {class: 'toolbar'}, zoom.bar, button('Salin seluruh PRD', () => copy(M.markdown(plan)))),
      el('div', {class: 'article-layout'}, el('nav', {class: 'section-nav', 'aria-label': 'Bagian PRD'}, links), article));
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
        ...(node.page != null ? [button('Buka mockup', () => showMockup(plan, node.page))] : []),
        ...(node.feature != null ? [button('Lihat task fitur ini', () => openTasks(node.feature))] : []));
    }, {class: 'map-node ' + node.type, id: 'diagram-' + key + '-' + node.id, title: node.label, 'aria-pressed': 'false', style: box(node)}));
    const names = new Map(nodes.map(node => [node.id, node.label]));
    const surface = zoomSurface({key, id: 'diagram-viewport-' + key, name: title.toLowerCase(), title, width, height,
      style: 'height:' + Math.min(420, height + 24) + 'px',
      content: [svgNode('svg', {width, height, 'aria-hidden': 'true'}, ...edges.flatMap(drawEdge)), controls]});
    return {section, start: surface.start, view: el('section', {class: 'diagram', id: 'diagram-' + key, 'aria-label': title},
      el('div', {class: 'toolbar'}, el('h3', {}, title), surface.bar), muted(hint), surface.viewport, detail,
      el('details', {class: 'change'}, el('summary', {}, 'Hubungan dalam teks · ' + edges.length),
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
      width: layout.width, height: layout.height, content: [svg, nodes]});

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
          el('ul', {}, items.map(item => el('li', {}, item.name + ' · ' + item.tasks.length + ' task'))),
          button('Lihat task fitur ini', () => openTasks(feature.id)));
        return;
      }
      const item = items.find(entry => entry.key === node.key);
      detail.replaceChildren(el('small', {}, feature.name + (item.derived ? ' · Kelompok otomatis' : ' · Subfitur')),
        el('h2', {}, item.name), el('p', {class: 'prose'}, item.description),
        el('ul', {}, item.tasks.map(t => el('li', {}, t.title + ' · ' + M.phases[t.phase] + ' · ' + M.statuses[t.status]))),
        button('Lihat ' + item.tasks.length + ' task', () => openTasks(feature.id, item.key), {class: 'accent'}));
    }

    select(layout.nodes.find(node => node.key === mapNode) || layout.nodes[0]);
    afterRender = surface.start;
    return [el('div', {class: 'toolbar'}, el('h2', {}, 'Peta fitur'), surface.bar), surface.viewport, detail];
  }

  function roadmap(plan) {
    const unfinished = plan.tasks.some(t => t.phase === phase && t.status !== 2);
    return el('section', {}, heading('Roadmap', 'Jelajahi fitur dan subfitur, lalu buka task yang terkait.'),
      el('h2', {}, 'Tahap produk'), stages(plan),
      featureMap(plan),
      el('h2', {class: 'section-title'}, 'Fase task'),
      muted('Kelompok pekerjaan di dalam implementasi. Statusnya dihitung dari task tiap fase.'),
      el('div', {class: 'stage-grid'}, M.phases.map((name, index) => {
        const state = M.phaseState(plan, index);
        return button([name, el('small', {}, state.label + ' · ' + state.done + ' / ' + state.total + ' selesai')], () => {
          phase = index;
          renderView();
          $('phase-' + index).focus();
        }, {id: 'phase-' + index, class: 'phase' + (phase === index ? ' selected' : ''), 'aria-pressed': String(phase === index)});
      })),
      el('div', {class: 'toolbar'}, el('h2', {}, 'Fitur · ' + M.phases[phase]),
        el('div', {class: 'controls'}, button('Lihat task fase', () => openTasks('', '', String(phase))),
          unfinished ? button('Pratinjau prompt fase', () => showPrompt({phase}, 'Prompt fase ' + M.phases[phase])) : null)),
      plan.features.filter(f => plan.tasks.some(t => t.phase === phase && t.feature === f.id)).map(f => el('details', {class: 'feature'},
        el('summary', {}, f.name), el('p', {}, f.description),
        el('ul', {}, plan.tasks.filter(t => t.phase === phase && t.feature === f.id).map(t => el('li', {}, t.title))),
        button('Lihat task fitur', () => openTasks(f.id, '', String(phase))))),
      plan.tasks.some(t => t.phase === phase) ? null : muted('Belum ada task pada fase ini.'));
  }

  const taskFields = {
    status: {name: 'Status', options: M.statuses, read: task => task.status, write: (task, value) => { task.status = value; }, setAll: M.setStatuses},
    priority: {name: 'Prioritas', options: M.priorities, read: M.priorityOf, write: M.setPriority, setAll: M.setPriorities}
  };

  function taskSelect(field, task, attrs, changed) {
    const {name, options, read, write} = taskFields[field];
    const control = el('select', {...attrs, onchange: event => {
      if (readOnly) return;
      const previous = read(task);
      write(task, Number(event.target.value));
      const saved = save(() => {
        write(task, previous);
        control.value = previous;
      });
      if (saved && read(task) !== previous && lastBulk?.field === field) {
        lastBulk.previous = lastBulk.previous.filter(([id]) => id !== task.id);
        if (!lastBulk.previous.length) lastBulk = null;
      }
      changed();
      if (!saved) notify(name + ' dikembalikan karena perubahan tidak dapat disimpan.');
    }}, options.map(option));
    control.value = read(task);
    return control;
  }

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
    const phases = filterSelect('phase-filter', [option('Semua fase', ''), M.phases.map(option)], phaseFilter, value => { phaseFilter = value; });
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

    function taskCard(task) {
      const feature = plan.features.find(f => f.id === task.feature);
      const sub = feature.subfeatures?.find(entry => entry.id === task.subfeature);
      const check = readOnly ? null : el('input', {type: 'checkbox', id: 'choose-' + task.id, 'aria-label': 'Pilih ' + task.title, onchange: event => {
        if (event.target.checked) selected.add(task.id);
        else selected.delete(task.id);
        renderBulk(shownTasks());
      }});
      if (check) check.checked = selected.has(task.id);
      return el('article', {class: 'task' + (task.status === 3 ? ' failed' : '')},
        el('div', {class: 'task-title'}, check, button(task.title, () => showTask(task), {id: 'open-' + task.id, class: 'link', 'aria-haspopup': 'dialog'})),
        el('div', {class: 'muted'}, feature.name + (sub ? ' · ' + sub.name : '') + (taskView === 'daftar' || !phaseFilter ? ' · ' + M.phases[task.phase] : ''),
          el('span', {class: 'priority p' + M.priorityOf(task)}, 'Prioritas ' + M.priorities[M.priorityOf(task)])),
        readOnly ? taskView === 'daftar' ? el('span', {class: 'badge'}, M.statuses[task.status]) : null
          : el('label', {}, 'Status', taskSelect('status', task, {id: 'task-' + task.id, 'aria-label': 'Status ' + task.title}, () => {
            refresh();
            $('task-' + task.id)?.focus();
          })));
    }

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
      const done = plan.tasks.filter(t => t.status === 2).length;
      const failed = plan.tasks.filter(t => t.status === 3).length;
      meter.setAttribute('value', done);
      summary.textContent = done + ' dari ' + plan.tasks.length + ' task selesai' + (failed ? ' · ' + failed + ' gagal' : '') +
        ' · ' + shown.length + ' terlihat';
      renderBulk(shown);
      results.setAttribute('class', taskView === 'papan' ? 'board' : 'task-list');
      if (taskView === 'papan') results.replaceChildren(...M.statuses.map((status, index) => {
        const tasks = shown.filter(t => t.status === index);
        return el('section', {class: 'column'}, el('h2', {}, status + ' · ' + tasks.length),
          tasks.map(taskCard), tasks.length ? null : muted('Kosong'));
      }));
      else results.replaceChildren(...(shown.length ? shown.map(taskCard) : [muted('Tidak ada task yang cocok.')]));
    }

    const next = M.nextTask(plan);
    const promptPhase = phaseFilter === '' ? next?.phase : Number(phaseFilter);
    const canPrompt = plan.tasks.some(t => t.phase === promptPhase && t.status !== 2);
    refreshTasks = refresh;
    refresh();
    return el('section', {}, heading('Task'), summary, meter,
      el('div', {class: 'toolbar'}, el('div', {class: 'controls', role: 'group', 'aria-label': 'Tampilan task'}, views),
        el('div', {class: 'controls'},
          canPrompt ? button('Prompt fase ' + M.phases[promptPhase], () => showPrompt({phase: promptPhase}, 'Prompt fase ' + M.phases[promptPhase])) : null,
          next ? button('Lanjutkan task', () => {
            const task = M.nextTask(plan);
            if (task) continueTask(task);
            else notify('Semua task selesai.');
          }, {class: 'accent'}) : null)),
      el('div', {class: 'controls filters'}, el('label', {for: 'search-tasks'}, 'Cari'), search,
        el('label', {for: 'phase-filter'}, 'Fase'), phases,
        el('label', {for: 'feature-filter'}, 'Fitur'), features,
        subfeatures ? [el('label', {for: 'group-filter'}, 'Subfitur'), subfeatures] : null,
        el('label', {for: 'priority-filter'}, 'Prioritas'), priorities,
        el('label', {for: 'task-order'}, 'Urutkan'), order,
        button('Hapus filter', () => {
          clearFilters();
          renderView();
          $('search-tasks').focus();
        })),
      readOnly ? null : bulk, results);
  }

  function showTask(task) {
    const plan = project.plan;
    const feature = plan.features.find(f => f.id === task.feature);
    const sub = feature.subfeatures?.find(entry => entry.id === task.subfeature);
    dialogReturn = 'open-' + task.id;
    showDialog('Detail task', el('h3', {}, task.title),
      el('dl', {class: 'facts'}, el('dt', {}, 'Fase'), el('dd', {}, M.phases[task.phase]),
        el('dt', {}, 'Fitur'), el('dd', {}, feature.name + ' — ' + feature.description),
        sub ? [el('dt', {}, 'Subfitur'), el('dd', {}, sub.name + ' — ' + sub.description)] : null,
        el('dt', {}, 'Status'), el('dd', {}, readOnly ? M.statuses[task.status]
          : taskSelect('status', task, {'aria-label': 'Status task'}, () => refreshTasks?.())),
        el('dt', {}, 'Prioritas'), el('dd', {}, readOnly ? M.priorities[M.priorityOf(task)]
          : taskSelect('priority', task, {'aria-label': 'Prioritas task'}, () => refreshTasks?.()))),
      el('h3', {}, 'Kriteria selesai'), el('ul', {}, M.criteria(task).map(text => el('li', {}, text))),
      el('div', {class: 'menu-actions'}, button('Pratinjau prompt task', () => showPrompt({task: task.id}, 'Prompt task'), {class: 'accent'})));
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

  function mock(plan, index) {
    const page = plan.pages[index];
    const f = plan.features;
    const rows = f.slice(index % f.length).concat(f).slice(0, 3);
    const sampleNames = [
      ['Omzet hari ini', 'Omzet bulan ini', 'Transaksi'],
      ['Tanggal penjualan', 'Kanal penjualan', 'Nominal'],
      ['Tokopedia', 'Shopee', 'Toko offline']
    ];
    const sampleLabels = plan.source === 'contoh' ? sampleNames[index] : undefined;
    const labels = sampleLabels ?? rows.map(item => item.name);
    const metricValues = sampleLabels ? ['Rp 1,24 jt', 'Rp 24,8 jt', '18'] : ['12', '08', '04'];
    const metrics = labels.map((label, i) => el('span', {}, label, el('strong', {}, metricValues[i])));
    const bars = [30, 57, 43, 72, 61, 87, 77].map(height => el('i', {style: 'height:' + height + '%'}));
    let content;
    if (index === 0) content = [
      el('span', {class: 'mock-metrics'}, metrics),
      el('span', {class: 'mock-chart', 'aria-hidden': 'true'}, bars)
    ];
    else if (index % 2 === 1) content = [
      ...labels.map(label => el('span', {class: 'mock-field'}, label, el('span', {class: 'mock-input'}))),
      el('span', {class: 'mock-cta'}, 'Simpan')
    ];
    else content = [
      el('span', {class: 'mock-cta'}, 'Filter'),
      ...labels.map((label, i) => el('span', {class: 'mock-row'}, label,
        el('span', {}, sampleLabels ? ['Rp 840.000', 'Rp 260.000', 'Rp 140.000'][i] : metricValues[i])))
    ];
    return el('span', {class: 'mock'}, el('span', {class: 'mock-top'},
      el('span', {class: 'mock-dots', 'aria-hidden': 'true'}, '● ● ●'), plan.title),
    el('span', {class: 'mock-body'}, el('strong', {}, page), content, el('small', {}, 'Data ilustrasi')));
  }

  function design(plan) {
    const views = ['kartu', 'kanvas'].map(name => button(name === 'kartu' ? 'Kartu' : 'Kanvas', () => {
      designView = name;
      renderView();
      $('design-' + name).focus();
    }, {id: 'design-' + name, 'aria-pressed': String(designView === name)}));
    const board = designView === 'kanvas' ? mockBoard(plan) : null;
    return el('section', {}, heading('Desain', 'Pilih mockup untuk melihat tata letak dalam ukuran lebih besar.'),
      el('div', {class: 'toolbar'}, el('div', {class: 'controls', role: 'group', 'aria-label': 'Tampilan desain'}, views), board?.bar),
      board ? board.viewport : el('div', {class: 'grid'}, plan.pages.map((page, index) => card(page, 'Perbesar mockup', icons[4], mock(plan, index), () =>
        showMockup(plan, index)))));
  }

  // Semua mockup berdampingan dalam satu kanvas.
  function mockBoard(plan) {
    const columns = plan.pages.length === 4 ? 2 : Math.min(3, plan.pages.length);
    const tile = {width: 330, height: 300};
    const [pad, stepX, stepY] = [20, tile.width + 28, tile.height + 28];
    const surface = zoomSurface({key: 'desain', id: 'design-viewport', name: 'kanvas desain', title: 'Kanvas semua mockup',
      width: pad * 2 + columns * stepX - 28, height: pad * 2 + Math.ceil(plan.pages.length / columns) * stepY - 28,
      content: plan.pages.map((page, index) => button([el('strong', {}, (index + 1) + '. ' + page), mock(plan, index)], () => showMockup(plan, index),
        {class: 'mock-tile', 'aria-label': 'Buka mockup ' + page,
          style: box({...tile, x: pad + index % columns * stepX, y: pad + Math.floor(index / columns) * stepY})}))});
    afterRender = surface.start;
    return surface;
  }

  function showMockup(plan, index) {
    let scale = 100;
    const canvas = el('div', {class: 'zoom-canvas'});
    const viewport = el('div', {class: 'zoom-viewport', tabindex: 0, 'aria-label': 'Pratinjau mockup'}, canvas);
    const zoomLabel = el('output', {'aria-live': 'polite'});
    const picker = el('select', {id: 'mock-page', onchange: () => {
      index = Number(picker.value);
      renderMockup();
    }}, plan.pages.map(option));
    picker.value = index;
    const minus = button('−', () => adjustZoom(-25), {'aria-label': 'Perkecil mockup'});
    const plus = button('+', () => adjustZoom(25), {'aria-label': 'Perbesar mockup'});

    function adjustZoom(step) {
      scale = Math.min(200, Math.max(50, scale + step));
      canvas.style.width = scale + '%';
      canvas.style.fontSize = scale + '%';
      zoomLabel.textContent = scale + '%';
      minus.disabled = scale === 50;
      plus.disabled = scale === 200;
      if (step < 0 && minus.disabled) plus.focus();
      if (step > 0 && plus.disabled) minus.focus();
    }

    function renderMockup() {
      canvas.replaceChildren(mock(plan, index));
      viewport.scrollTo(0, 0);
    }

    showDialog('Pratinjau desain', el('div', {class: 'controls zoom-controls'},
      el('label', {for: 'mock-page'}, 'Halaman'), picker, minus, zoomLabel, plus), viewport);
    renderMockup();
    adjustZoom(0);
  }

  function showDialog(title, ...children) {
    clearAstraInput();
    dialogCleanup?.();
    dialogCleanup = null;
    $('dialog-title').textContent = title;
    $('dialog-body').replaceChildren(...children);
    if (!dialog.open) dialog.showModal();
    // Isi baru selalu dimulai dari judul, juga saat dialog yang sama berganti isi.
    dialog.scrollTop = 0;
    if (!$('notice').hidden) placeNotice();
  }

  function library() {
    showDialog('Plan saya');
    dialogCleanup = globalThis.RancanginSvelte.mount('plan-saya', $('dialog-body'), {
      entries: [
        {title: 'Contoh · Dashboard Toko opencode', current: false, open: () => {
          activeId = '';
          save();
          open(M.sample(), true);
        }},
        ...M.templates.map(({slug, title}) => ({title: 'Contoh · ' + title, current: project.id === 'template-' + slug, open: () => {
          history.replaceState(null, '', location.href.split('#')[0] + '#template=' + slug);
          open(M.template(slug), true, false);
        }})),
        ...projects.map(item => ({title: item.title + (reviews.has(item.id) ? ' · revisi siap ditinjau' : ''),
          current: item === project, open: () => open(item, false)}))
      ],
      name: readOnly ? null : project.title,
      rename: renamePlan,
      importFile: () => $('import').click()
    });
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
    $('dialog-body').querySelector('input')?.focus();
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

  function downloads() {
    const plan = project.plan;
    if (!plan) return;
    showDialog('Unduh plan', el('div', {class: 'menu-actions'},
      button('Markdown PRD', () => download(M.markdown(plan), 'PRD.md', 'text/markdown;charset=utf-8')),
      button('ZIP PRD, fitur, task, desain & roadmap', () => {
        try {
          if (typeof globalThis.makeZip !== 'function') throw new Error('zip.js belum tersedia.');
          const zip = globalThis.makeZip(M.bundleFiles(plan));
          if (!(zip instanceof Uint8Array)) throw new Error('Format keluaran zip.js tidak valid.');
          download(zip, 'rancangin-plan.zip', 'application/zip');
        } catch (error) {
          notify(error.message || 'ZIP gagal dibuat.');
        }
      }),
      button('Salin prompt seisi plan…', () => showPrompt({all: true}, 'Prompt seisi plan'))));
  }

  function share() {
    if (!project.plan) return;
    const snapshot = M.exchange(project);
    const url = location.href.split('#')[0] + '#plan=' + encodeURIComponent(snapshot);
    showDialog('Bagikan salinan baca saja',
      muted('Tautan menyimpan snapshot di fragmen URL. Gunakan berkas JSON untuk membukanya di instalasi Rancangin lain. Riwayat percakapan tidak disertakan.'),
      el('div', {class: 'menu-actions'},
        button('Salin tautan lokal', () => copy(url)),
        button('Unduh berkas salinan', () => download(snapshot, 'rancangin-salinan.json', 'application/json')),
        button('Duplikasi untuk edit', duplicate)));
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
  });
  $('new').addEventListener('click', create);
  $('library').addEventListener('click', library);
  $('download').addEventListener('click', downloads);
  $('share').addEventListener('click', share);
  $('import').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 1300000) throw new Error('Berkas terlalu besar.');
      open(M.fromExchange(await file.text()), true);
    } catch {
      notify('Berkas plan tidak valid atau terlalu besar.');
    }
  });
  window.addEventListener('hashchange', fromLocation);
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
