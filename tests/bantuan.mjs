// Pengganti komponen Svelte untuk tes app.js di DOM tiruan. Komponen aslinya diuji di e2e/.
export const svelteStub = document => ({
  mount(name, target, {entries, name: planName, rename, importFile, backup}) {
    if (name !== 'plan-saya') throw new Error('Komponen tidak dikenal: ' + name);
    const button = (text, click) => {
      const node = document.createElement('button');
      node.append(text);
      node.addEventListener('click', click);
      return node;
    };
    target.append(...entries.map(entry => button(entry.title, entry.open)));
    if (planName !== null) {
      const input = document.createElement('input');
      input.value = planName;
      const form = document.createElement('form');
      form.append(input);
      form.addEventListener('submit', event => {
        event.preventDefault();
        const value = input.value.trim();
        if (value && !rename(value)) input.focus();
      });
      target.append(form);
    }
    target.append(button('Buka berkas salinan', importFile));
    // Komponen asli meminta konfirmasi sebelum remove; alasan gagalnya ditampilkan di dialog.
    const reason = document.createElement('p');
    reason.setAttribute('id', 'remove-reason');
    for (const entry of entries.filter(item => item.remove)) {
      target.append(button('Gandakan: ' + entry.title, entry.duplicate), button('Buang: ' + entry.title, () => {
        reason.textContent = entry.remove();
      }));
    }
    target.append(reason);
    if (backup) target.append(button('Cadangkan semua', backup));
    return () => {};
  }
});
