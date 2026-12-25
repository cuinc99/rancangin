// Pengganti komponen Svelte untuk tes app.js di DOM tiruan. Komponen aslinya diuji di e2e/.
export const svelteStub = document => ({
  mount(name, target, {entries, name: planName, rename, importFile}) {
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
    return () => {};
  }
});
