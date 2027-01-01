import {z} from 'zod';

const maxBytes = 128 * 1024;

/** Teks wajib. Batas panjang dihitung sebelum spasi di tepi dibuang. */
export const nonempty = (max: number) => z.string().max(max).refine(value => value.trim() !== '').transform(value => value.trim());
const optional = (max: number) => z.string().max(max).transform(value => value.trim());

const planInput = z.object({
  provider: z.enum(['cloudflare', 'sandbase', 'astra']).default('cloudflare'),
  idea: nonempty(8000),
  answers: optional(2000),
  feedback: optional(2000),
  previous: z.object({
    summary: nonempty(2000),
    version: z.int().min(1).max(Number.MAX_SAFE_INTEGER - 1),
    document: optional(40000).nullish().transform(value => value ?? ''),
    // Judul task yang sudah ada, supaya revisi memakai judul yang sama dan progresnya tetap cocok.
    tasks: z.array(z.object({feature: nonempty(150), subfeature: optional(150).default(''), title: nonempty(300)})).max(1000).nullish().transform(value => value ?? [])
  }).nullable()
});

export type PlanInput = z.infer<typeof planInput>;

/** Membaca badan permintaan dengan batas ukuran, lalu memvalidasinya. Melempar bila tidak valid. */
export async function readInput(request: Request): Promise<PlanInput> {
  const reader: ReadableStreamDefaultReader<Uint8Array> | undefined = request.body?.getReader();
  if (!reader) throw new Error();
  const buffer = new Uint8Array(maxBytes);
  let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      if (size + value.byteLength > buffer.length) {
        await reader.cancel();
        throw new Error();
      }
      buffer.set(value, size);
      size += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return planInput.parse(JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(buffer.subarray(0, size))));
}
