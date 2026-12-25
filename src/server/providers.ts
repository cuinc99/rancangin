import type {Bindings} from './env.ts';

const encoder = new TextEncoder();
const hasQuota = (env: Bindings): boolean => typeof env.QUOTA?.prepare === 'function';

export const validAstraCode = (code: unknown): code is string => typeof code === 'string' && /^[!-~]{8,128}$/.test(code) && !/\s/.test(code);

export const cloudflareAvailable = (env: Bindings): boolean => typeof env.AI?.run === 'function' && hasQuota(env);

export const sandbaseAvailable = (env: Bindings): boolean =>
  env.SANDBASE_ENABLED === '1' && Boolean(env.SANDBASE_API_KEY?.trim()) && hasQuota(env);

export const astraAvailable = (env: Bindings): boolean => env.ASTRA_DISABLED !== '1' && validAstraCode(env.ASTRA_TEST_CODE) &&
  Boolean(env.SANDBASE_API_KEY?.trim()) && env.ASTRA_TEST_CODE !== env.SANDBASE_API_KEY?.trim() && hasQuota(env);

/** Membandingkan kode lewat HMAC agar lamanya tidak membocorkan isi kode. */
export async function authorizeAstra(code: unknown, expected: string): Promise<boolean> {
  if (!validAstraCode(code)) return false;
  const algorithm = {name: 'HMAC', hash: 'SHA-256'};
  const message = encoder.encode('rancang-astra-test');
  const serverKey = await crypto.subtle.importKey('raw', encoder.encode(expected), algorithm, false, ['sign']);
  const clientKey = await crypto.subtle.importKey('raw', encoder.encode(code), algorithm, false, ['verify']);
  return crypto.subtle.verify('HMAC', clientKey, await crypto.subtle.sign('HMAC', serverKey, message), message);
}
