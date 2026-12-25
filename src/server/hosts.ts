const publicHost = 'rancangin.cuinc99.dev';

/** Mesin pengembang. Nama ini tidak pernah dirutekan Cloudflare ke Worker yang tayang. */
export const isLocal = (url: URL): boolean => url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);

export const isKnownHost = (url: URL): boolean => url.host === publicHost || isLocal(url);

/** Origin yang boleh memakai API: HTTPS di alamat publik, atau mesin pengembang. */
export const isSite = (url: URL): boolean => (url.protocol === 'https:' && url.host === publicHost) || isLocal(url);
