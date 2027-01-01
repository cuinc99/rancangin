// Memasang tema sebelum halaman digambar supaya tidak berkedip. Berkas klasik terpisah karena CSP melarang skrip sebaris dan modul selalu ditunda.
(() => {
  const root = document.documentElement;
  const key = 'rancangin-tema';
  const system = matchMedia('(prefers-color-scheme: dark)');
  const colors = {terang: '#e3e9f7', gelap: '#0d1536'};
  let chosen = read();

  function read() {
    try {
      const value = localStorage.getItem(key);
      return Object.hasOwn(colors, value ?? '') ? value : null;
    } catch {
      return null;
    }
  }

  const systemTheme = () => system.matches ? 'gelap' : 'terang';
  const current = () => chosen ?? systemTheme();

  function apply() {
    const theme = current();
    root.setAttribute('data-tema', theme);
    for (const meta of document.querySelectorAll('meta[name=theme-color]')) meta.setAttribute('content', colors[theme]);
    const label = 'Ganti ke tema ' + (theme === 'gelap' ? 'terang' : 'gelap');
    for (const button of document.querySelectorAll('[data-ganti-tema]')) {
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
    }
  }

  function toggle() {
    const next = current() === 'gelap' ? 'terang' : 'gelap';
    // Pilihan yang sama dengan sistem tidak disimpan, jadi halaman kembali mengikuti sistem.
    chosen = next === systemTheme() ? null : next;
    try {
      if (chosen) localStorage.setItem(key, chosen);
      else localStorage.removeItem(key);
    } catch { /* Tanpa penyimpanan, pilihannya berlaku sampai halaman ditutup. */ }
    if (typeof document.startViewTransition !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();
    document.startViewTransition(apply).ready.catch(() => {});
  }

  apply();
  system.addEventListener('change', apply);
  addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    chosen = read();
    apply();
  });
  addEventListener('DOMContentLoaded', () => {
    apply();
    for (const button of document.querySelectorAll('[data-ganti-tema]')) button.addEventListener('click', toggle);
  });
})();
