import {Hono} from 'hono';
import {serveAsset} from './assets.ts';
import type {App} from './env.ts';
import {isKnownHost, isSite} from './hosts.ts';
import {planRoute} from './plan/route.ts';
import {astraAvailable, sandbaseAvailable} from './providers.ts';

const securityHeaders = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; font-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY'
};

const app = new Hono<App>();

// Berlaku untuk semua jawaban, termasuk rute baru.
app.use(async (c, next) => {
  await next();
  for (const [name, value] of Object.entries(securityHeaders)) c.res.headers.set(name, value);
  if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
});

// Penjaga semua API: hanya alamat aplikasi sendiri, tanpa query, dan tidak dari situs lain.
app.use('/api/*', async (c, next) => {
  const url = new URL(c.req.url);
  if (!isSite(url) || url.search) return c.notFound();
  await next();
});

app.get('/api/providers', c => {
  if (c.req.method === 'HEAD') return c.notFound();
  const own = new URL(c.req.url).origin;
  const origin = c.req.header('Origin');
  const from = c.req.header('Sec-Fetch-Site');
  if ((origin && origin !== own) || (from && from !== 'same-origin')) return c.json({error: 'Asal permintaan ditolak.'}, 403);
  return c.json({sandbase: sandbaseAvailable(c.env), ...(astraAvailable(c.env) ? {astra: true} : {})});
});
app.route('/api/plan', planRoute);
app.all('/api/*', c => c.notFound());

app.all('*', c => isKnownHost(new URL(c.req.url)) ? serveAsset(c) : c.notFound());

app.notFound(c => c.req.path.startsWith('/api/') ? c.json({error: 'Tidak ditemukan.'}, 404) : c.text('Tidak ditemukan.', 404));
app.onError((_error, c) => c.json({error: 'Terjadi kesalahan di server.'}, 500));

export default app;
