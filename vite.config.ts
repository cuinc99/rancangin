import {cloudflare} from '@cloudflare/vite-plugin';
import {svelte} from '@sveltejs/vite-plugin-svelte';
import {defineConfig} from 'vite';

export default defineConfig(({command, isPreview, mode}) => ({
  // Workers AI selalu berjalan di Cloudflare dan butuh `npx wrangler login`. `npm run dev:ai` menyalakannya.
  plugins: [svelte(), cloudflare({
    remoteBindings: mode === 'ai',
    config(worker) {
      // Hanya di server dev: modul sumber dilayani langsung oleh Vite. Hasil build tetap lewat Worker seluruhnya.
      if (command === 'serve' && !isPreview && worker.assets) {
        worker.assets.run_worker_first = ['/*', '!/@*', '!/src/*', '!/node_modules/*'];
      }
    }
  })],
  environments: {
    client: {
      build: {
        // Pecahan kecil tetap menjadi berkas karena CSP melarang data: URL.
        assetsInlineLimit: 0,
        modulePreload: {polyfill: false},
        rollupOptions: {input: {beranda: 'index.html', 'ruang-kerja': 'ruang-kerja.html'}}
      }
    }
  }
}));
