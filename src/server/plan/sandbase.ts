import {BadReply, BusyError, failures, PublicError} from './errors.ts';
import type {ChatMessage} from './prompts.ts';
import type {SecretCheck} from './text.ts';

export const callLimit = 180_000;

// Sebagian model membungkus JSON dengan blok kode Markdown walau diminta JSON saja.
const unfence = (content: string): string => content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');

function parses(content: string): boolean {
  try {
    JSON.parse(content);
    return true;
  } catch {
    return false;
  }
}

export async function runSandbase(messages: ChatMessage[], key: string, astra: boolean, containsSecret: SecretCheck, gone?: AbortSignal): Promise<string> {
  if (gone?.aborted) throw new PublicError(failures.cancelled);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), callLimit);
  let raw: string;
  try {
    // Workers menolak redirect 'error' pada compatibility_date 2026-06-01. Dengan 'manual', 3xx ditolak lewat !response.ok.
    const response = await fetch('https://api.sandbase.ai/v1/chat/completions', {
      method: 'POST', redirect: 'manual', signal: gone ? AbortSignal.any([controller.signal, gone]) : controller.signal,
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + key},
      body: JSON.stringify({...(astra ? {model: 'openai/gpt-6.3-astra', reasoning_effort: 'low', max_completion_tokens: 8000}
        : {model: 'deepseek/deepseek-v4.1-flash:free', max_tokens: 8000, temperature: 0.15, thinking: {type: 'disabled'}}), messages, response_format: {type: 'json_object'}})
    });
    if ([429, 502, 503].includes(response.status)) throw new BusyError('Layanan AI sedang sibuk (HTTP ' + response.status + ').');
    if (!response.ok) throw new PublicError('Layanan AI menolak permintaan (HTTP ' + response.status + ').');
    raw = await response.text();
  } catch (error) {
    if (gone?.aborted) throw new PublicError(failures.cancelled);
    if (controller.signal.aborted) throw new PublicError(failures.timeout);
    throw error instanceof PublicError ? error : new PublicError(failures.unreachable);
  } finally {
    clearTimeout(timeout);
  }
  let choice: {message?: {content?: unknown}; finish_reason?: unknown} | undefined;
  try {
    choice = JSON.parse(raw)?.choices?.[0];
  } catch {}
  const content = typeof choice?.message?.content === 'string' ? unfence(choice.message.content) : '';
  if (containsSecret(content)) throw new PublicError(failures.format);
  // JSON yang sudah utuh tetap dipakai walau model berhenti di batas token.
  if (choice?.finish_reason === 'length' && !parses(content)) throw new BadReply(failures.truncated, content);
  if (!content) throw new BadReply(failures.format);
  return content;
}
