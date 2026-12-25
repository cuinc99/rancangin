import {MAX, WORKSPACE, manifestKind, detectStack, contextLine, appendText, appendContext, ideaHash, isWorkspaceHash, rupiah} from "./logika.js";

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

  /* Composer */
  var form = $("composer");
  var box = $("panel");
  var ta = $("idea");
  var send = $("send");
  var counter = $("count");
  var limitNote = $("limit-note");
  var note = $("mode-note");
  var tabs = all('[role="tab"]', form);
  var added = $("context-added");
  var mode = "chat";
  var lastFilled = "";
  var insertedLine = "";

  var COPY = {
    chat: {
      placeholder: "Ceritakan ide aplikasimu, atau tanya apa saja…",
      note: "Mode Chat: ngobrol untuk menyusun rencana proyek dari idemu."
    },
    design: {
      placeholder: "Gambarkan tampilan yang kamu mau: gaya, warna, halaman…",
      note: "Mode Desain: jawab klarifikasi, lalu buka rancangan tampilan."
    }
  };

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
    autosize();
  }

  function setMode(next, focusTab) {
    mode = next === "design" ? "design" : "chat";
    form.setAttribute("data-mode", mode);
    tabs.forEach(function (tab) {
      var on = tab.getAttribute("data-mode") === mode;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
      if (on) {
        box.setAttribute("aria-labelledby", tab.id);
        if (focusTab) tab.focus();
      }
    });
    ta.placeholder = COPY[mode].placeholder;
    note.textContent = COPY[mode].note;
  }

  function submit() {
    var hash = ideaHash(ta.value, mode);
    if (!hash) { ta.focus(); return; }
    window.location.href = WORKSPACE + hash;
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener("click", function () { setMode(tab.getAttribute("data-mode")); });
    tab.addEventListener("keydown", function (e) {
      var j = null;
      if (e.key === "ArrowRight") j = (i + 1) % tabs.length;
      else if (e.key === "ArrowLeft") j = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") j = 0;
      else if (e.key === "End") j = tabs.length - 1;
      if (j === null) return;
      e.preventDefault();
      setMode(tabs[j].getAttribute("data-mode"), true);
    });
  });

  ta.addEventListener("input", update);
  ta.addEventListener("keydown", function (e) {
    // keyCode 229 covers IME composition in browsers without isComposing.
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submit();
    }
  });
  form.addEventListener("submit", function (e) { e.preventDefault(); submit(); });
  box.addEventListener("animationend", function () { box.classList.remove("flash"); });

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

  function hasOwnDraft() { return ta.value.trim() !== "" && ta.value !== lastFilled; }

  function closeOnBackdrop(dialog) {
    // Only a press that also starts on the backdrop closes it, so dragging out of a field is safe.
    var pressed = false;
    dialog.addEventListener("pointerdown", function (e) { pressed = e.target === dialog; });
    dialog.addEventListener("click", function (e) { if (pressed && e.target === dialog) dialog.close(); });
    all("[data-close]", dialog).forEach(function (button) {
      button.addEventListener("click", function () { dialog.close(); });
    });
  }

  /* Interactive design previews. Sample data only: nothing is stored or sent. */
  function h(tag, attrs) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      var value = attrs[key];
      if (value === null || value === undefined || value === false) return;
      if (key === "on") node.addEventListener("click", value);
      else if (key === "submit") node.addEventListener("submit", value);
      else if (key === "css") node.style.cssText = value;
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

  // Only called with constant markup from this file.
  function art(markup, className) {
    var node = h("span", { "class": className, "aria-hidden": "true" });
    node.innerHTML = markup;
    return node;
  }

  function chips(label, values, current, choose) {
    return h("div", { "class": "dm-chips", role: "group", "aria-label": label }, values.map(function (value) {
      return h("button", {
        type: "button", "class": "dm-chip", "data-k": label + value,
        "aria-pressed": String(value === current), on: choose(value)
      }, value);
    }));
  }

  function bar(percent, color) {
    return h("span", { "class": "dm-bar", "aria-hidden": "true" },
      h("i", { css: "width:" + Math.max(0, Math.min(100, percent)) + "%;background:" + color }));
  }

  function bag(color) {
    return art('<svg viewBox="0 0 24 30"><path d="M4 6h16l1 22H3Z" fill="' + color + '"/><path d="M4 6l3-4h10l3 4Z" fill="' + color +
      '" opacity=".75"/><circle cx="12" cy="17" r="4.5" fill="#fbf6ef"/><path d="M12 14c-1.5 2 1.5 4 0 6" stroke="' + color +
      '" stroke-width="1.2" fill="none"/></svg>', "dk-bag");
  }

  var COFFEE = [
    { id: "gayo", name: "Gayo", origin: "Aceh", roast: "Sedang", price: 58000, color: "#7a4a2a", tint: "#ead9c5" },
    { id: "toraja", name: "Toraja", origin: "Sulawesi", roast: "Gelap", price: 64000, color: "#3f6b4a", tint: "#dbe5d4" },
    { id: "kintamani", name: "Kintamani", origin: "Bali", roast: "Ringan", price: 61000, color: "#b5523b", tint: "#f2d6cf" },
    { id: "bajawa", name: "Bajawa", origin: "Flores", roast: "Sedang", price: 60000, color: "#3b5b7a", tint: "#d5e0ea" },
    { id: "wamena", name: "Wamena", origin: "Papua", roast: "Ringan", price: 69000, color: "#7a5a1e", tint: "#efe3c2" },
    { id: "lintong", name: "Lintong", origin: "Sumatra Utara", roast: "Gelap", price: 62000, color: "#5b3f73", tint: "#e2d8ec" }
  ];
  var LESSONS = {
    Sen: [["07.30", "Matematika", "Kelas 7A"], ["09.15", "IPA", "Lab 2"], ["11.00", "B. Indonesia", "Kelas 8B"]],
    Sel: [["07.30", "IPS", "Kelas 7A"], ["09.15", "Matematika", "Kelas 8B"]],
    Rab: [["07.30", "Matematika", "Kelas 7A"], ["09.15", "Seni Budaya", "Aula"], ["11.00", "Matematika", "Kelas 9C"]],
    Kam: [["08.00", "PJOK", "Lapangan"], ["10.15", "IPA", "Lab 2"]],
    Jum: [["07.30", "B. Inggris", "Kelas 7A"], ["09.00", "Wali kelas", "Kelas 7A"]]
  };
  var PACKAGES = { Potret: [90, 350000], Keluarga: [120, 550000], Produk: [60, 300000] };
  var DATES = [["Sen", 21], ["Sel", 22], ["Rab", 23], ["Kam", 24], ["Jum", 25], ["Sab", 26], ["Min", 27]];
  var CLOSED = [25, 27];
  var SLOTS = ["09.00", "10.30", "13.30", "15.00"];
  var FULL = { 21: ["09.00"], 22: ["13.30", "15.00"], 23: ["13.30"], 24: ["10.30"], 26: ["09.00", "10.30"] };
  var BUDGETS = { Makan: 2500000, Transport: 1000000, Tagihan: 1500000 };
  var COLUMNS = ["Ide", "Produksi", "Terbit"];

  var DEMOS = {
    kopi: {
      init: function () { return { roast: "Semua", cart: { gayo: 1 }, order: false }; },
      view: function (s, act) {
        var lines = COFFEE.filter(function (item) { return s.cart[item.id]; });
        var total = lines.reduce(function (sum, item) { return sum + item.price * s.cart[item.id]; }, 0);
        var count = lines.reduce(function (sum, item) { return sum + s.cart[item.id]; }, 0);
        function change(item, by) {
          return act(function () {
            s.cart[item.id] = Math.max(0, Math.min(20, (s.cart[item.id] || 0) + by));
            s.order = false;
            return item.name + ": " + s.cart[item.id] + " di keranjang";
          });
        }
        return h("div", { "class": "dm dk" },
          h("div", { "class": "dm-head" }, h("strong", { "class": "dm-logo" }, "Kopi Senja"), h("span", { "class": "dm-badge" }, "Keranjang · " + count)),
          h("div", { "class": "dk-hero" }, h("div", null, h("small", null, "Sangrai minggu ini"), h("p", null, "Biji kopi lokal, segar ke rumahmu")), bag("#c8642a")),
          chips("Tingkat sangrai", ["Semua", "Ringan", "Sedang", "Gelap"], s.roast, function (value) {
            return act(function () { s.roast = value; return "Filter sangrai: " + value; });
          }),
          h("div", { "class": "dm-split" },
            h("ul", { "class": "dk-grid" }, COFFEE.filter(function (item) {
              return s.roast === "Semua" || item.roast === s.roast;
            }).map(function (item) {
              return h("li", { "class": "dm-card" },
                h("div", { "class": "dk-img", css: "background:" + item.tint }, bag(item.color)),
                h("b", null, item.name), h("small", null, item.origin + " · " + item.roast),
                h("div", { "class": "dm-line" }, h("span", null, rupiah(item.price)),
                  h("button", { type: "button", "class": "dm-btn", "data-k": "add" + item.id, "aria-label": "Tambah " + item.name, on: change(item, 1) }, "Tambah")));
            })),
            h("section", { "class": "dm-card dm-side", "aria-label": "Keranjang" }, h("b", null, "Keranjang"),
              lines.length ? lines.map(function (item) {
                return h("div", { "class": "dm-line" }, h("span", null, item.name),
                  h("span", { "class": "dk-qty" },
                    h("button", { type: "button", "class": "dm-icon", "data-k": "min" + item.id, "data-g": item.id, "aria-label": "Kurangi " + item.name, on: change(item, -1) }, "−"),
                    h("span", null, s.cart[item.id]),
                    h("button", { type: "button", "class": "dm-icon", "data-k": "plus" + item.id, "data-g": item.id, "aria-label": "Tambah jumlah " + item.name, on: change(item, 1) }, "+")));
              }) : h("p", { "class": "dm-empty" }, "Masih kosong. Tambahkan biji kopi pilihanmu."),
              h("div", { "class": "dm-line dm-total" }, h("span", null, "Total"), h("b", null, rupiah(total))),
              h("button", { type: "button", "class": "dm-btn dm-wide", "data-k": "order", disabled: !lines.length, on: act(function () {
                s.order = true;
                return "Pratinjau pesan pesanan ditampilkan";
              }) }, "Lihat pesan pesanan"),
              s.order ? h("p", { "class": "dm-done" }, "Halo Kopi Senja, saya pesan " + lines.map(function (item) {
                return s.cart[item.id] + "× " + item.name;
              }).join(", ") + ". Total " + rupiah(total) + ".") : null)));
      }
    },

    sekolah: {
      init: function () {
        return { page: "Absensi", day: "Rab", graded: { esai: true },
          marks: { "Alya P.": "Hadir", "Bima S.": "Hadir", "Citra W.": "Izin", "Dimas R.": "Hadir", "Eka N.": "Hadir", "Fajar H.": "Alpa" } };
      },
      view: function (s, act) {
        var names = Object.keys(s.marks);
        var colors = { Hadir: "#15803d", Izin: "#b45309", Alpa: "#b91c1c" };
        var body;
        if (s.page === "Absensi") {
          body = [
            h("div", { "class": "ds-recap" }, Object.keys(colors).map(function (mark) {
              var n = names.filter(function (name) { return s.marks[name] === mark; }).length;
              return h("div", { "class": "dm-card" }, h("small", null, mark), h("b", { css: "color:" + colors[mark] }, n + " siswa"), bar(n / names.length * 100, colors[mark]));
            })),
            h("ul", { "class": "dm-card dm-list" }, names.map(function (name) {
              return h("li", { "class": "dm-line" }, h("span", null, name),
                h("span", { "class": "ds-marks", role: "group", "aria-label": "Kehadiran " + name }, Object.keys(colors).map(function (mark) {
                  return h("button", { type: "button", "class": "dm-chip", "data-k": name + mark, "aria-pressed": String(s.marks[name] === mark), on: act(function () {
                    s.marks[name] = mark;
                    return name + ": " + mark;
                  }) }, mark);
                })));
            }))
          ];
        } else if (s.page === "Jadwal") {
          body = [
            chips("Hari", Object.keys(LESSONS), s.day, function (value) {
              return act(function () { s.day = value; return "Jadwal " + value; });
            }),
            h("ul", { "class": "dm-card dm-list" }, LESSONS[s.day].map(function (lesson) {
              return h("li", { "class": "dm-line" }, h("span", null, h("b", null, lesson[1]), h("small", null, lesson[2])), h("time", null, lesson[0]));
            }))
          ];
        } else {
          body = h("ul", { "class": "dm-card dm-list" }, [["esai", "Esai lingkungan", "Kelas 7A"], ["praktikum", "Laporan praktikum", "Kelas 8B"], ["kuis", "Kuis pecahan", "Kelas 7A"]].map(function (task) {
            var done = Boolean(s.graded[task[0]]);
            return h("li", { "class": "dm-line" }, h("span", null, h("b", null, task[1]), h("small", null, task[2])),
              h("button", { type: "button", "class": "dm-chip", "data-k": task[0], "aria-pressed": String(done), "aria-label": task[1] + ": sudah dinilai", on: act(function () {
                s.graded[task[0]] = !done;
                return task[1] + (done ? " belum dinilai" : " sudah dinilai");
              }) }, done ? "Sudah dinilai" : "Belum dinilai"));
          }));
        }
        return h("div", { "class": "dm ds" },
          h("div", { "class": "ds-nav" }, h("strong", { "class": "dm-logo" }, "Portal Sekolah"),
            chips("Menu", ["Absensi", "Jadwal", "Tugas"], s.page, function (value) {
              return act(function () { s.page = value; return "Halaman " + value; });
            })),
          h("div", { "class": "ds-main" }, h("div", { "class": "dm-head" }, h("h3", null, s.page), h("span", { "class": "dm-badge" }, "Kelas 7A")), body));
      }
    },

    studio: {
      init: function () { return { pack: "Potret", date: 23, slot: "10.30", done: false }; },
      view: function (s, act) {
        var pack = PACKAGES[s.pack];
        var day = DATES.filter(function (date) { return date[1] === s.date; })[0];
        var when = day[0] + ", " + s.date + " Des 2026";
        return h("div", { "class": "dm db" },
          h("div", { "class": "dm-head" }, h("strong", { "class": "dm-logo" }, "Studio Lumi"), h("span", { "class": "dm-badge" }, "Desember 2026")),
          h("div", { "class": "dm-split" },
            h("div", { "class": "dm-stack" },
              h("div", null, h("h3", null, "Pilih paket"), h("div", { "class": "db-packs", role: "group", "aria-label": "Paket" }, Object.keys(PACKAGES).map(function (name) {
                return h("button", { type: "button", "class": "dm-card db-pack", "data-k": name, "aria-pressed": String(s.pack === name), on: act(function () {
                  s.pack = name; s.done = false;
                  return "Paket " + name;
                }) }, h("b", null, name), h("small", null, PACKAGES[name][0] + " menit"), h("span", null, rupiah(PACKAGES[name][1])));
              }))),
              h("div", null, h("h3", null, "Pilih tanggal"), h("div", { "class": "db-dates", role: "group", "aria-label": "Tanggal" }, DATES.map(function (date) {
                var closed = CLOSED.indexOf(date[1]) !== -1;
                return h("button", { type: "button", "class": "dm-chip", "data-k": "d" + date[1], disabled: closed, "aria-pressed": String(s.date === date[1]),
                  "aria-label": date[0] + " " + date[1] + " Desember" + (closed ? ", tutup" : ""), on: act(function () {
                    s.date = date[1]; s.done = false;
                    if (FULL[s.date].indexOf(s.slot) !== -1) s.slot = "";
                    return date[0] + " " + date[1] + " Desember" + (s.slot ? "" : ". Pilih jam lagi");
                  }) }, h("small", null, date[0]), h("b", null, date[1]));
              }))),
              h("div", null, h("h3", null, "Pilih jam"), h("div", { "class": "dm-chips", role: "group", "aria-label": "Jam" }, SLOTS.map(function (slot) {
                var full = FULL[s.date].indexOf(slot) !== -1;
                return h("button", { type: "button", "class": "dm-chip", "data-k": slot, disabled: full, "aria-label": slot + (full ? ", penuh" : ""), "aria-pressed": String(s.slot === slot), on: act(function () {
                  s.slot = slot; s.done = false;
                  return "Jam " + slot;
                }) }, slot);
              })))),
            h("section", { "class": "dm-side db-sum", "aria-label": "Ringkasan pesanan" }, h("b", null, s.done ? "Reservasi tercatat" : "Ringkasan pesanan"),
              h("div", { "class": "dm-line" }, h("span", null, "Paket"), h("b", null, s.pack)),
              h("div", { "class": "dm-line" }, h("span", null, "Tanggal"), h("b", null, when)),
              h("div", { "class": "dm-line" }, h("span", null, "Jam"), h("b", null, s.slot || "Belum dipilih")),
              h("div", { "class": "dm-line" }, h("span", null, "Durasi"), h("b", null, pack[0] + " menit")),
              h("div", { "class": "dm-line dm-total" }, h("span", null, "Total"), h("b", null, rupiah(pack[1]))),
              h("button", { type: "button", "class": "dm-btn dm-wide", "data-k": "confirm", disabled: !s.slot, on: act(function () {
                s.done = !s.done;
                return s.done ? "Contoh reservasi tercatat" : "Jadwal dapat diubah";
              }) }, s.done ? "Ubah jadwal" : "Konfirmasi"))));
      }
    },

    keluarga: {
      init: function () {
        return { start: 3200000, error: "", form: { name: "", category: "Makan", amount: "" }, tx: [
          { name: "Gaji", category: "Pemasukan", amount: 9500000 }, { name: "Belanja mingguan", category: "Makan", amount: -1450000 },
          { name: "Listrik dan air", category: "Tagihan", amount: -920000 }, { name: "Bensin", category: "Transport", amount: -400000 }
        ] };
      },
      view: function (s, act) {
        var balance = s.start;
        var points = [balance].concat(s.tx.map(function (item) { balance += item.amount; return balance; }));
        var low = Math.min.apply(null, points);
        var span = Math.max.apply(null, points) - low || 1;
        var path = points.map(function (value, i) {
          return (i / (points.length - 1) * 300).toFixed(1) + "," + (72 - (value - low) / span * 62).toFixed(1);
        }).join(" ");
        var name = h("input", { id: "dm-name", maxlength: "40", autocomplete: "off", placeholder: "Misalnya: Makan siang", value: s.form.name });
        var amount = h("input", { id: "dm-amount", type: "number", min: "1", max: "100000000", step: "1", inputmode: "numeric", placeholder: "50000", "aria-describedby": "dm-error", "aria-invalid": s.error ? "true" : null, value: s.form.amount });
        var category = h("select", { id: "dm-category" }, ["Makan", "Transport", "Tagihan", "Pemasukan"].map(function (value) { return h("option", { value: value, selected: value === s.form.category }, value); }));
        var addTx = act(function () {
          var value = Number(amount.value);
          s.form = { name: name.value, category: category.value, amount: amount.value };
          if (s.tx.length >= 40) {
            s.error = "Contoh ini dibatasi 40 transaksi. Ulangi demo untuk mulai lagi.";
            return s.error;
          }
          if (!Number.isInteger(value) || value < 1 || value > 100000000) {
            s.error = "Isi jumlah antara 1 dan 100.000.000.";
            return s.error;
          }
          s.error = "";
          s.tx.push({ name: name.value.trim() || category.value, category: category.value, amount: category.value === "Pemasukan" ? value : -value });
          s.form = { name: "", category: category.value, amount: "" };
          return "Transaksi dicatat";
        });
        return h("div", { "class": "dm df" },
          h("div", { "class": "dm-head" }, h("strong", { "class": "dm-logo" }, "Dompet Keluarga"), h("span", { "class": "dm-badge" }, "Desember 2026")),
          h("div", { "class": "dm-split" },
            h("div", { "class": "dm-stack" },
              h("section", { "class": "dm-card", "aria-label": "Saldo" }, h("small", null, "Saldo keluarga"), h("p", { "class": "df-balance" }, rupiah(balance)),
                art('<svg viewBox="0 0 300 80" preserveAspectRatio="none"><polyline points="' + path + '" fill="none" stroke="#4ade80" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>', "df-chart")),
              h("section", { "class": "dm-card dm-stack", "aria-label": "Anggaran" }, h("b", null, "Anggaran bulan ini"), Object.keys(BUDGETS).map(function (key, i) {
                var spent = s.tx.reduce(function (sum, item) { return item.category === key ? sum - item.amount : sum; }, 0);
                var percent = Math.round(spent / BUDGETS[key] * 100);
                return h("div", null, h("div", { "class": "dm-line" }, h("span", null, key), h("span", { "class": percent >= 90 ? "df-warn" : null }, percent + "%" + (percent > 100 ? " · melewati batas" : percent >= 90 ? " · hampir habis" : ""))),
                  bar(percent, percent >= 90 ? "#f87171" : ["#ff8a3d", "#60a5fa", "#c084fc"][i]));
              }))),
            h("div", { "class": "dm-stack" },
              h("form", { "class": "dm-card dm-form", novalidate: true, submit: function (e) { e.preventDefault(); addTx(); } }, h("b", null, "Catat transaksi"),
                h("label", { "for": "dm-name" }, "Keterangan", name), h("label", { "for": "dm-category" }, "Kategori", category), h("label", { "for": "dm-amount" }, "Jumlah (Rp)", amount),
                h("p", { id: "dm-error", "class": "df-warn", hidden: !s.error }, s.error),
                h("button", { type: "submit", "class": "dm-btn dm-wide", "data-k": "add" }, "Simpan contoh")),
              h("section", { "class": "dm-card", "aria-label": "Transaksi terbaru" }, h("b", null, "Transaksi terbaru"), h("ul", { "class": "dm-list" }, s.tx.slice(-4).reverse().map(function (item) {
                return h("li", { "class": "dm-line" }, h("span", null, h("b", null, item.name), h("small", null, item.category)), h("span", { "class": item.amount > 0 ? "df-in" : null }, (item.amount > 0 ? "+" : "") + rupiah(item.amount)));
              }))))));
      }
    },

    konten: {
      init: function () {
        return { platform: "Semua", cards: [
          { id: 1, title: "Tips akhir tahun", platform: "Instagram", column: 0 }, { id: 2, title: "Rekap 2026", platform: "Blog", column: 0 },
          { id: 3, title: "Di balik layar", platform: "TikTok", column: 1 }, { id: 4, title: "Carousel promo", platform: "Instagram", column: 1 },
          { id: 5, title: "Tutorial singkat", platform: "TikTok", column: 2 }
        ] };
      },
      view: function (s, act) {
        function move(card, by) {
          return act(function () {
            card.column += by;
            return card.title + " dipindah ke " + COLUMNS[card.column];
          });
        }
        return h("div", { "class": "dm dc" },
          h("div", { "class": "dm-head" }, h("strong", { "class": "dm-logo" }, "Kalender Konten"), h("span", { "class": "dm-badge" }, "21–27 Desember")),
          chips("Platform", ["Semua", "Instagram", "TikTok", "Blog"], s.platform, function (value) {
            return act(function () { s.platform = value; return "Filter platform: " + value; });
          }),
          h("div", { "class": "dc-board" }, COLUMNS.map(function (column, i) {
            var cards = s.cards.filter(function (card) { return card.column === i && (s.platform === "Semua" || card.platform === s.platform); });
            return h("section", { "class": "dc-col", "aria-label": column }, h("div", { "class": "dm-line" }, h("b", null, column), h("small", null, cards.length)),
              cards.length ? cards.map(function (card) {
                return h("article", { "class": "dm-card" }, h("span", { "class": "dc-tag dc-" + card.platform.toLowerCase() }, card.platform), h("b", null, card.title),
                  h("div", { "class": "dm-line" },
                    h("button", { type: "button", "class": "dm-icon", "data-k": "l" + card.id, "data-g": "c" + card.id, disabled: i === 0, "aria-label": "Mundurkan " + card.title, on: move(card, -1) }, "←"),
                    h("button", { type: "button", "class": "dm-icon", "data-k": "r" + card.id, "data-g": "c" + card.id, disabled: i === 2, "aria-label": "Majukan " + card.title, on: move(card, 1) }, "→")));
              }) : h("p", { "class": "dm-empty" }, "Tidak ada kartu."));
          })));
      }
    }
  };

  var preview = $("preview");
  var stage = $("preview-stage");
  var confirmRow = $("preview-confirm");
  var actions = $("preview-actions");
  var cards = all(".card[data-slug]");
  var currentCard = null;
  var demoState = null;
  var pendingMode = null;

  function act(change) {
    return function () {
      var message = change();
      renderDemo();
      $("preview-status").textContent = message || "";
    };
  }

  // Each change rebuilds the demo, so focus is put back on the control that was used.
  function renderDemo() {
    var active = document.activeElement;
    var inside = active && active !== stage && stage.contains(active);
    var key = inside ? active.getAttribute("data-k") : null;
    var group = inside ? active.getAttribute("data-g") : null;
    var top = stage.scrollTop;
    stage.replaceChildren(h("div", { "class": "dm-wrap" }, DEMOS[currentCard.getAttribute("data-slug")].view(demoState, act)));
    stage.scrollTop = top;
    if (!inside) return;
    var controls = all("[data-k]", stage).filter(function (node) { return !node.disabled; });
    var next = controls.filter(function (node) { return key && node.getAttribute("data-k") === key; })[0] ||
      controls.filter(function (node) { return group && node.getAttribute("data-g") === group; })[0];
    // Submitting with Enter from a text field leaves no key: return to the amount field.
    (next || $("dm-amount") || stage).focus({ preventScroll: true });
  }

  function resetDemo() {
    demoState = DEMOS[currentCard.getAttribute("data-slug")].init();
    renderDemo();
    stage.scrollTop = 0;
  }

  function setConfirm(show) {
    confirmRow.hidden = !show;
    actions.hidden = show;
    if (!show) return;
    var over = appendText(ta.value, currentCard.getAttribute("data-idea")).over;
    $("confirm-append").disabled = over > 0;
    $("confirm-text").textContent = "Kolom ide sudah berisi drafmu." +
      (over > 0 ? " Menambahkan contoh ini akan melewati batas sebanyak " + over + " karakter." : " Mau diapakan?");
    $("confirm-cancel").focus();
  }

  function openPreview(card) {
    currentCard = card;
    var slug = card.getAttribute("data-slug");
    $("preview-title").textContent = card.getAttribute("data-title");
    $("preview-tag").textContent = card.querySelector(".tag").textContent;
    $("preview-plan").href = WORKSPACE + "#template=" + slug;
    $("preview-status").textContent = "";
    setConfirm(false);
    resetDemo();
    if (!preview.open) preview.showModal();
  }

  function step(by) { openPreview(cards[(cards.indexOf(currentCard) + by + cards.length) % cards.length]); }

  function applyIdea(card, nextMode, append) {
    var idea = card.getAttribute("data-idea");
    if (append) {
      var result = appendText(ta.value, idea);
      if (result.over) return;
      ta.value = result.text;
    } else {
      ta.value = idea;
      lastFilled = idea;
    }
    if (nextMode) setMode(nextMode);
    update();
    cards.forEach(function (item) { item.classList.toggle("picked", item === card); });
    if (preview.open) preview.close();
    showComposer(ta.value.length);
  }

  function requestIdea(card, nextMode) {
    if (!hasOwnDraft()) { applyIdea(card, nextMode, false); return; }
    pendingMode = nextMode;
    if (!preview.open) openPreview(card);
    setConfirm(true);
  }

  cards.forEach(function (card) {
    card.querySelector(".pick").addEventListener("click", function () { openPreview(card); });
    card.querySelector(".use").addEventListener("click", function () { requestIdea(card, null); });
  });
  $("preview-prev").addEventListener("click", function () { step(-1); });
  $("preview-next").addEventListener("click", function () { step(1); });
  $("preview-reset").addEventListener("click", function () {
    resetDemo();
    $("preview-status").textContent = "Demo diulang dari awal";
  });
  $("use-chat").addEventListener("click", function () { requestIdea(currentCard, "chat"); });
  $("use-design").addEventListener("click", function () { requestIdea(currentCard, "design"); });
  $("confirm-replace").addEventListener("click", function () { applyIdea(currentCard, pendingMode, false); });
  $("confirm-append").addEventListener("click", function () { applyIdea(currentCard, pendingMode, true); });
  $("confirm-cancel").addEventListener("click", function () { setConfirm(false); $("use-chat").focus(); });
  all("[data-view]", preview).forEach(function (button, i, buttons) {
    button.addEventListener("click", function () {
      preview.setAttribute("data-size", button.getAttribute("data-view"));
      buttons.forEach(function (other) { other.setAttribute("aria-pressed", String(other === button)); });
    });
  });
  closeOnBackdrop(preview);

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

  function clearContext() {
    readId++;
    labels = [];
    fileInput.value = "";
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
  setMode("chat");
  update();
})();
