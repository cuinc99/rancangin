import {Hono} from 'hono';
import type {App, Bindings} from '../env.ts';
import {astraAvailable, authorizeAstra, cloudflareAvailable, sandbaseAvailable, validAstraCode} from '../providers.ts';
import {claimSlot} from '../quota.ts';
import {briefPlan} from './brief.ts';
import {detailedPlan} from './detailed.ts';
import {failures, PublicError} from './errors.ts';
import {readInput, type PlanInput} from './input.ts';
import {promptFor} from './prompts.ts';
import {byteLength, containsText} from './text.ts';

// Batas rinci menampung ide 8000 karakter dan isi plan lama. app.js memendekkan isi plan lama agar tetap di bawahnya.
const contextLimits = {cloudflare: 20 * 1024, detailed: 96 * 1024};
const encoder = new TextEncoder();

// Browser umumnya memutus permintaan yang sekitar 300 detik tidak menerima byte. Baris baru berkala menjaga sambungan
// dan diabaikan pembaca JSON. Status 200 sudah terkirim, jadi work harus mengembalikan plan atau {error}, tidak pernah melempar.
// Bila pembaca pergi, sinyal gone menghentikan panggilan yang berjalan dan mencegah panggilan berikutnya ditagih.
function streamReply(work: (gone: AbortSignal) => Promise<unknown>): Response {
  const reader = new AbortController();
  let timer: number | null = null;
  let open = true;
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (value: string) => controller.enqueue(encoder.encode(value));
      send('\n');
      timer = setInterval(() => send('\n'), 10_000);
      void work(reader.signal).then(payload => {
        clearInterval(timer);
        if (!open) return;
        send(JSON.stringify(payload));
        controller.close();
      });
    },
    cancel() {
      open = false;
      clearInterval(timer);
      reader.abort();
    }
    // no-transform mencegah kompresi di perantara menahan baris baru itu.
  }), {headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store, no-transform'}});
}

const available = (env: Bindings, provider: PlanInput['provider']): boolean =>
  provider === 'astra' ? astraAvailable(env) : provider === 'sandbase' ? sandbaseAvailable(env) : cloudflareAvailable(env);

export const planRoute = new Hono<App>().post('/', async c => {
  const {env} = c;
  if (c.req.header('Origin') !== new URL(c.req.url).origin) return c.json({error: 'Asal permintaan ditolak.'}, 403);
  if (c.req.header('Content-Type')?.split(';')[0]!.trim().toLowerCase() !== 'application/json') {
    return c.json({error: 'Gunakan format JSON.'}, 415);
  }
  let input: PlanInput;
  try {
    input = await readInput(c.req.raw);
  } catch {
    return c.json({error: 'Masukan AI tidak valid atau melebihi 128 KiB.'}, 400);
  }
  const {provider} = input;
  const astra = provider === 'astra';
  const detailed = provider !== 'cloudflare';
  if (!available(env, provider)) return c.json({error: 'AI sementara tidak tersedia.'}, 503);
  let failure: string = failures.internal;
  try {
    if (astra && !await authorizeAstra(c.req.header('X-Astra-Code'), env.ASTRA_TEST_CODE!)) {
      return c.json({error: 'Kode uji Astra tidak valid.'}, 403);
    }
    const messages = promptFor(input);
    // Kode di bawah 16 karakter bisa berupa kata umum, jadi tidak ikut disaring agar plan biasa tidak ditolak.
    const secrets = [validAstraCode(env.ASTRA_TEST_CODE) && env.ASTRA_TEST_CODE.length >= 16 ? env.ASTRA_TEST_CODE : '',
      env.SANDBASE_API_KEY?.trim() ?? ''].filter(Boolean);
    const containsSecret = (value: string) => secrets.some(secret => value.includes(secret));
    if ([input.idea, input.answers, input.feedback, input.previous?.summary ?? '', input.previous?.document ?? '', JSON.stringify(input.previous?.tasks ?? [])].some(containsSecret)) {
      return c.json({error: 'Hapus kode uji atau kredensial dari masukan plan.'}, 400);
    }
    if (byteLength(JSON.stringify(messages)) > (detailed ? contextLimits.detailed : contextLimits.cloudflare)) {
      return c.json({error: detailed ? 'Konteks AI terlalu panjang. Persingkat ide, jawaban, atau revisi.'
        : 'Masukan terlalu panjang untuk Cloudflare AI. Pilih SandBase bila tersedia, atau persingkat ide, jawaban, atau revisi.'}, 413);
    }
    if (!await claimSlot(env, astra)) return c.json({error: 'Tunggu 8 detik lalu coba lagi.'}, 429);
    if (detailed) {
      return streamReply(async gone => {
        try {
          const plan = {...await detailedPlan(input, messages, env.SANDBASE_API_KEY!, astra, containsSecret, gone), provider};
          if (containsText(plan, containsSecret)) throw new Error();
          return plan;
        } catch (error) {
          return {error: error instanceof PublicError ? error.message : failures.format};
        }
      });
    }
    const plan = await briefPlan(env.AI, messages, input.previous, containsSecret, c.req.raw.signal);
    failure = failures.format;
    if (containsText(plan, containsSecret)) throw new Error();
    return c.json(plan);
  } catch (error) {
    // Saran "coba lagi atau pilih Offline" ditambahkan sekali oleh app.js.
    return c.json({error: error instanceof PublicError ? error.message : failure}, 502);
  }
});
