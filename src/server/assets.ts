import type {Context} from 'hono';
import type {App} from './env.ts';
import {isLocal} from './hosts.ts';

const pages = new Map([['/', '/index.html'], ['/index.html', '/index.html'], ['/beranda.html', '/index.html'],
  ['/ruang-kerja.html', '/ruang-kerja.html']]);
const files = new Set(['/favicon.svg', '/tema.js']);
// Nama hasil build memuat hash isi, jadi boleh disimpan browser selamanya.
const hashed = /^\/assets\/[\w.-]+$/;

/** Menyajikan halaman dan hasil build. Hanya jalur yang dikenal yang diteruskan, tanpa query dan header klien. */
export async function serveAsset(c: Context<App>): Promise<Response> {
  const url = new URL(c.req.url);
  const {pathname} = url;
  const path = pages.get(pathname) ?? (files.has(pathname) || hashed.test(pathname) ? pathname : undefined);
  if (!path || !['GET', 'HEAD'].includes(c.req.method)) return c.notFound();
  if (url.protocol === 'http:' && !isLocal(url)) return c.redirect('https://' + url.host + pathname, 308);

  const headers = new Headers();
  const etag = c.req.header('If-None-Match');
  if (etag) headers.set('If-None-Match', etag);
  const asset = await c.env.ASSETS.fetch(new Request(new URL(path, url), {method: c.req.method, headers}));
  if (asset.status !== 200 && asset.status !== 304) return c.notFound();
  const reply = new Response(asset.body, {status: asset.status});
  for (const name of ['Content-Type', 'ETag']) {
    const value = asset.headers.get(name);
    if (value) reply.headers.set(name, value);
  }
  reply.headers.set('Cache-Control', hashed.test(path) ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate');
  return reply;
}
