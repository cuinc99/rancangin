import {failures, PublicError} from './errors.ts';

export type Fields = Record<string, unknown>;
/** Menjawab apakah teks memuat rahasia server. */
export type SecretCheck = (value: string) => boolean;

const encoder = new TextEncoder();
export const byteLength = (value: string): number => encoder.encode(value).length;
export const object = (value: unknown): value is Fields => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Potong di batas kata dan beri tanda elipsis.
export function clip(value: string, max: number): string {
  if (value.length <= max) return value;
  const head = value.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '');
  const space = head.search(/\s\S*$/);
  return (space > max * 0.6 ? head.slice(0, space) : head).trimEnd() + '…';
}

export const line = (value: unknown): string => typeof value === 'string'
  ? value.replace(/\s+/g, ' ').trim().replace(/^(?:[-•*]|\d{1,2}[.)]) /, '') : Number.isFinite(value) ? String(value) : '';

// Model kadang menulis butir sebagai objek atau daftar. Ratakan menjadi satu baris: nama, lalu rinciannya.
export function entry(value: unknown): string {
  if (Array.isArray(value)) return value.map(entry).filter(Boolean).join(', ');
  if (!object(value)) return line(value);
  const [name = '', ...rest] = Object.values(value).map(entry).filter(Boolean);
  return rest.length ? name + ': ' + rest.join('; ') : name;
}

export function entries(value: unknown): string[] {
  const items = Array.isArray(value) ? value : object(value) ? Object.entries(value).map(([name, item]) => name + ': ' + entry(item))
    : typeof value === 'string' ? value.split(/\n+/) : [];
  return items.map(entry).filter(Boolean);
}

// Butir bernama. Teks biasa dianggap nama tanpa rincian.
export const named = (value: unknown): (Fields & {name: string})[] => (Array.isArray(value) ? value : []).map((item): Fields => object(item) ? item : {name: item})
  .map(item => ({...item, name: line(item.name)})).filter(item => item.name);

export function uniqueNames(): (value: string) => string {
  const used = new Set<string>();
  return value => {
    const base = clip(value, 100);
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = clip(base, 94) + ' (' + n + ')';
    used.add(name.toLowerCase());
    return name;
  };
}

// Hanya pengaman untuk satu butir yang tidak wajar. Bagian PRD tidak pernah dipendekkan agar muat.
export const itemLimit = 2000;
export const paragraphs = (...parts: unknown[]): string => parts.filter(Boolean).join('\n\n');
export const bullets = (items: string[]): string => items.length === 1 ? clip(items[0]!, itemLimit) : items.map(item => '• ' + clip(item, itemLimit)).join('\n');
export const block = (title: string, items: string[]): string => items.length ? title + (items.length === 1 ? ': ' : ':\n') + bullets(items) : '';

export function containsText(value: unknown, matches: SecretCheck): boolean {
  let found = false;
  JSON.stringify(value, (key, item: unknown) => {
    if (matches(key) || (typeof item === 'string' && matches(item))) found = true;
    return item;
  });
  return found;
}

// Rahasia diperiksa sebelum teks diolah agar potongannya tidak lolos.
export function readObject(content: string, containsSecret: SecretCheck): Fields {
  if (byteLength(content) > 64 * 1024) throw new Error();
  const spec: unknown = JSON.parse(content);
  if (!object(spec)) throw new Error();
  if (containsText(spec, containsSecret)) throw new PublicError(failures.format);
  return spec;
}

export const identifier = (value: unknown): string => line(value).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()
  .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 63);
export const blank = (value: string): string => /^(?:null|-|—)$/i.test(value) ? '' : value;
