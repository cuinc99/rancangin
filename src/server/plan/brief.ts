import type {Plan} from '../../shared/types.ts';
import {layers, sizes} from '../../shared/pekerjaan.ts';
import type {Bindings} from '../env.ts';
import {toDetailedPlan} from './build.ts';
import {failures, PublicError} from './errors.ts';
import type {PlanInput} from './input.ts';
import type {ChatMessage} from './prompts.ts';
import {assemble, notesFor, readTasks} from './tasks.ts';
import {bullets, entries, named, object, readObject, type Fields, type SecretCheck} from './text.ts';

const model = '@cf/openai/gpt-oss-120b';

// Tanpa batas minimum, model kadang mengembalikan kerangka kosong yang tetap sah menurut skema.
const text = {type: 'string', minLength: 3};
const list = (items: object, minItems: number, maxItems: number) => ({type: 'array', items, minItems, maxItems});
const shape = (properties: Record<string, object>) => ({type: 'object', properties, required: Object.keys(properties)});
// Model menulis sesuai urutan kunci. Aturan, data, dan alur didahulukan supaya fase, task, dan kriterianya mengikuti yang sudah tertulis.
const answerSchema = shape({
  title: text, problem: text, goals: list(text, 2, 4),
  roles: list(shape({name: text, description: text}), 1, 4),
  rules: list(text, 2, 6),
  data: list(shape({name: text, description: text}), 2, 8),
  flow: list(text, 3, 8), pages: list(text, 2, 6),
  phases: list(shape({name: text, goal: text, exit: list(text, 1, 3)}), 2, 3),
  features: list(shape({name: text, description: text, phase: {type: 'integer', minimum: 1, maximum: 3},
    tasks: list(shape({title: text, description: text, acceptance: list(text, 1, 3), layer: {type: 'string', enum: layers}, size: {type: 'string', enum: sizes}}), 2, 5)}), 3, 6),
  acceptance: list(text, 3, 6), architecture: list(text, 3, 5), technology: list(text, 2, 5),
  outOfScope: list(text, 1, 4), assumptions: list(text, 1, 4), summary: text
});

// Sebagian model Cloudflare menaruh jawabannya di response, sebagian di choices seperti API OpenAI.
function answerOf(result: unknown, containsSecret: SecretCheck): Fields {
  const raw = object(result) ? result.response ?? (result as {choices?: {message?: {content?: unknown}}[]}).choices?.[0]?.message?.content : undefined;
  // Model ini memakai tanda hubung dan spasi khusus serta tanda kode Markdown di tengah kalimat.
  return readObject((typeof raw === 'string' ? raw : JSON.stringify(raw) ?? '').replace(/[\u2010\u2011]/g, '-').replace(/[\u00a0\u202f]/g, ' ').replaceAll('`', ''), containsSecret);
}

/** Menyusun plan dari satu jawaban. Melempar bila bidang intinya kosong. */
function toPlan(spec: Fields, previous: PlanInput['previous']): Plan & {notes?: string[]} {
  const {plan, phaseOf} = toDetailedPlan(spec, previous);
  plan.prd[5] = bullets(entries(spec.data)) || 'Entitas dan relasinya belum tersusun.';
  // Task ditulis di dalam fiturnya dan sudah berurutan, jadi tiap task menunggu task sebelumnya di fitur itu.
  const tasks = named(spec.features).slice(0, plan.features.length).flatMap((item, i) => (Array.isArray(item.tasks) ? item.tasks : []).filter(object)
    .map((task, step) => ({...task, feature: plan.features[i]!.name, ref: i + '-' + step, after: step ? [i + '-' + (step - 1)] : []})));
  const written = readTasks({tasks}, {features: plan.features, limit: 0}, plan, phaseOf);
  const {missing, patched, ...rest} = assemble(plan, written.tasks, phaseOf);
  const notes = notesFor(missing, patched, written.skipped);
  return {...plan, ...rest, ...(notes.length ? {notes} : {})};
}

// Untuk kedua percobaan. Layar menunggu 210 detik.
const totalLimit = 200_000;

/** Plan dari Cloudflare AI: satu panggilan. Jawaban yang kosong atau rusak diminta ulang satu kali. */
export async function briefPlan(ai: Bindings['AI'], messages: ChatMessage[], previous: PlanInput['previous'], containsSecret: SecretCheck, gone: AbortSignal): Promise<Plan & {notes?: string[]}> {
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), totalLimit);
  const signal = AbortSignal.any([gone, late.signal]);
  try {
    for (let attempt = 1; ; attempt++) {
      let result: unknown;
      try {
        // gone berbunyi saat pengguna membatalkan atau menutup tab, lewat enable_request_signal di wrangler.jsonc.
        result = await ai.run(model, {messages, temperature: attempt === 1 ? 0.15 : 0.4, max_tokens: 8000, reasoning_effort: 'low',
          response_format: {type: 'json_schema', json_schema: answerSchema}} as never, {signal});
      } catch (error) {
        // 4006 adalah kode Cloudflare saat jatah gratis harian akun habis.
        throw new PublicError(late.signal.aborted ? failures.timeout : /\b4006\b|daily free allocation/i.test(String(error)) ? failures.dailyQuota : failures.unreachable);
      }
      try {
        return toPlan(answerOf(result, containsSecret), previous);
      } catch {
        if (attempt === 2 || signal.aborted) throw new PublicError(failures.format);
      }
    }
  } finally {
    clearTimeout(timer);
  }
}
