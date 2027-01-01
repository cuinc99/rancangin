import {MAX, WORKSPACE, manifestKind, detectStack, contextLine, appendContext, ideaHash, isWorkspaceHash} from "./logika.js";

(function () {
  function forwardWorkspaceHash() {
    if (!isWorkspaceHash(window.location.hash)) return false;
    window.location.replace(WORKSPACE + window.location.hash);
    return true;
  }

  if (forwardWorkspaceHash()) return;
  window.addEventListener("hashchange", forwardWorkspaceHash);

  function $(id) { return document.getElementById(id); }
  function all(selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }

  /* Isian ide */
  var form = $("composer");
  var box = $("panel");
  var ta = $("idea");
  var send = $("send");
  var counter = $("count");
  var limitNote = $("limit-note");
  var added = $("context-added");
  var replaced = $("idea-replaced");
  var samples = all("[data-idea]", form);
  var insertedLine = "";
  // Draf pengguna sebelum diganti ide contoh, supaya bisa dikembalikan.
  var ownDraft = "";

  function autosize() {
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 260) + "px";
  }

  function update() {
    var n = ta.value.trim().length;
    var over = n - MAX;
    var message = over > 0 ? "Kelebihan " + over + " karakter. Ringkas dulu supaya bisa dikirim; tidak ada yang dipotong otomatis." : "";
    counter.textContent = n + "/" + MAX;
    counter.classList.toggle("near", n >= MAX * 0.9);
    if (limitNote.textContent !== message) limitNote.textContent = message;
    limitNote.hidden = !message;
    ta.setAttribute("aria-invalid", over > 0 ? "true" : "false");
    send.disabled = n === 0 || over > 0;
    if (insertedLine && ta.value.indexOf(insertedLine) === -1) insertedLine = "";
    added.hidden = !insertedLine;
    samples.forEach(function (button) { button.setAttribute("aria-pressed", String(ta.value === button.getAttribute("data-idea"))); });
    autosize();
  }

  function submit() {
    var hash = ideaHash(ta.value);
    if (!hash) { ta.focus(); return; }
    window.location.href = WORKSPACE + hash;
  }

  function forgetDraft() {
    ownDraft = "";
    replaced.hidden = true;
  }

  ta.addEventListener("input", function () { forgetDraft(); update(); });
  ta.addEventListener("keydown", function (e) {
    // keyCode 229 covers IME composition in browsers without isComposing.
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submit();
    }
  });
  form.addEventListener("submit", function (e) { e.preventDefault(); submit(); });
  box.addEventListener("animationend", function (e) { if (e.target === box) box.classList.remove("flash"); });

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function showComposer(caret) {
    var rect = form.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight) {
      form.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
    }
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(caret, caret);
    box.classList.remove("flash");
    void box.offsetWidth;
    box.classList.add("flash");
  }

  samples.forEach(function (button) {
    button.addEventListener("click", function () {
      var isSample = samples.some(function (item) { return item.getAttribute("data-idea") === ta.value; });
      if (ta.value.trim() && !isSample) ownDraft = ta.value;
      ta.value = button.getAttribute("data-idea");
      replaced.hidden = !ownDraft;
      update();
      showComposer(ta.value.length);
    });
  });
  $("idea-undo").addEventListener("click", function () {
    ta.value = ownDraft;
    forgetDraft();
    update();
    ta.focus();
  });

  /* Cuplikan dokumen. Isinya sudah ada di HTML; skrip hanya memilih mana yang terlihat. */
  var tabs = all(".dok-tab");
  var mark = $("dok-mark");
  var sheet = $("dok-lembar");
  var chosen = 0;

  function placeMark() {
    var tab = tabs[chosen];
    mark.style.width = tab.offsetWidth + "px";
    mark.style.height = tab.offsetHeight + "px";
    mark.style.translate = tab.offsetLeft + "px " + tab.offsetTop + "px";
  }

  function showDocument(next, focus) {
    if (next !== chosen) sheet.setAttribute("data-masuk", next > chosen ? "maju" : "mundur");
    chosen = next;
    tabs.forEach(function (tab, i) {
      tab.setAttribute("aria-selected", String(i === next));
      tab.tabIndex = i === next ? 0 : -1;
      $(tab.getAttribute("aria-controls")).hidden = i !== next;
    });
    placeMark();
    if (!focus) return;
    tabs[next].focus({ preventScroll: true });
    tabs[next].scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener("click", function () { showDocument(i); });
    tab.addEventListener("keydown", function (e) {
      // Daftarnya tegak di layar lebar dan mendatar di ponsel, jadi kedua pasang panah berlaku.
      var next = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      showDocument((next + tabs.length) % tabs.length, true);
    });
  });
  if (window.ResizeObserver) new ResizeObserver(placeMark).observe(mark.parentNode);
  placeMark();

  function closeOnBackdrop(dialog) {
    // Only a press that also starts on the backdrop closes it, so dragging out of a field is safe.
    var pressed = false;
    dialog.addEventListener("pointerdown", function (e) { pressed = e.target === dialog; });
    dialog.addEventListener("click", function (e) { if (pressed && e.target === dialog) dialog.close(); });
    all("[data-close]", dialog).forEach(function (button) {
      button.addEventListener("click", function () { dialog.close(); });
    });
  }

  function h(tag, attrs) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      var value = attrs[key];
      if (value === null || value === undefined || value === false) return;
      if (key === "on") node.addEventListener("click", value);
      else node.setAttribute(key, value === true ? "" : value);
    });
    (function add(items) {
      items.forEach(function (item) {
        if (Array.isArray(item)) add(item);
        else if (item !== null && item !== undefined) node.append(item);
      });
    })(Array.prototype.slice.call(arguments, 2));
    return node;
  }

  /* Local stack context. The file is read in this tab and never uploaded. */
  var context = $("context");
  var fileInput = $("context-file");
  var contextError = $("context-error");
  var labels = [];
  var readId = 0;

  function showContextError(message) {
    contextError.textContent = message;
    contextError.hidden = !message;
  }

  function renderContext() {
    var has = labels.length > 0;
    var result = appendContext(ta.value, labels);
    $("context-preview").hidden = !has;
    $("context-apply").disabled = !result.ok;
    $("context-line").textContent = has ? contextLine(labels) : "";
    $("context-fit").textContent = !has ? "" : result.exists
      ? "Drafmu sudah memuat baris stack. Hapus baris itu dulu bila ingin menggantinya."
      : result.over ? "Melebihi batas " + MAX + " karakter sebanyak " + result.over + ". Kurangi stack di atas atau ringkas drafmu dulu."
        : "Akan ditambahkan di bawah drafmu. Total " + result.text.length + "/" + MAX + " karakter.";
    $("context-labels").replaceChildren.apply($("context-labels"), labels.map(function (label, i) {
      return h("li", null, h("button", { type: "button", "class": "ctx-label", "aria-label": "Hapus " + label, on: function () {
        labels.splice(i, 1);
        renderContext();
        var rest = all("button", $("context-labels"));
        (rest[Math.min(i, rest.length - 1)] || fileInput).focus();
      } }, label, h("span", { "aria-hidden": "true" }, "×")));
    }));
  }

  var fileName = $("context-name");
  var fileHint = fileName.textContent;

  function clearContext() {
    readId++;
    labels = [];
    fileInput.value = "";
    fileName.textContent = fileHint;
    showContextError("");
    renderContext();
  }

  all("[data-context]").forEach(function (button) {
    button.addEventListener("click", function () {
      clearContext();
      context.showModal();
    });
  });

  fileInput.addEventListener("change", function () {
    var file = fileInput.files[0];
    clearContext();
    if (!file) return;
    fileName.textContent = file.name;
    var info = manifestKind(file.name, file.size);
    if (info.error) { showContextError(info.error); return; }
    var id = readId;
    file.text().then(function (text) {
      if (id !== readId) return;
      var result = detectStack(info.kind, text);
      if (result.error) { showContextError(result.error); return; }
      labels = result.labels;
      renderContext();
    }, function () {
      if (id === readId) showContextError("Berkas tidak dapat dibaca.");
    });
  });

  $("context-clear").addEventListener("click", function () { clearContext(); fileInput.focus(); });
  $("context-apply").addEventListener("click", function () {
    var result = appendContext(ta.value, labels);
    if (!result.ok) { renderContext(); return; }
    var empty = !ta.value.trim();
    // Leave room above the line when there is no idea yet, so the cursor lands where the idea goes.
    ta.value = empty ? "\n\n" + result.text : result.text;
    insertedLine = contextLine(labels);
    update();
    context.close();
    showComposer(empty ? 0 : ta.value.length);
  });
  context.addEventListener("close", clearContext);
  $("context-undo").addEventListener("click", function () {
    var at = ta.value.lastIndexOf(insertedLine);
    if (insertedLine && at !== -1) {
      var before = ta.value.slice(0, at).replace(/\n{1,2}$/, "");
      ta.value = before + ta.value.slice(at + insertedLine.length);
    }
    insertedLine = "";
    update();
    ta.focus();
  });
  closeOnBackdrop(context);

  // Restore state when the page comes back from the back/forward cache.
  window.addEventListener("pageshow", update);
  update();
})();
