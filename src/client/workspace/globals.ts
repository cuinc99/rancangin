// app.js masih skrip lama yang membaca global. Berkas ini harus diimpor sebelum app.js.
import Model from '../../shared/model.ts';
import makeZip from '../../shared/zip.ts';
import {svelteViews} from './svelte-views.ts';

Object.assign(globalThis, {
  Rancang: Model,
  makeZip,
  RancanginSvelte: svelteViews,
  // Tanpa ini Cloudflare AI hanya ditawarkan di alamat publik.
  RancanginLokal: ['localhost', '127.0.0.1'].includes(location.hostname)
});
