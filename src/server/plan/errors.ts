// Hanya teks tetap di sini yang boleh sampai ke pengguna; galat lain tidak pernah diteruskan.
export class PublicError extends Error {}
// Layanan menjawab, tetapi jawabannya kosong, rusak, atau terpotong.
export class BadReply extends PublicError {}
// Layanan sedang sibuk (HTTP 429, 502, atau 503).
export class BusyError extends PublicError {}
export const failures = {
  internal: 'AI tidak dapat menyusun plan.',
  unreachable: 'Layanan AI tidak bisa dihubungi atau menolak permintaan.',
  timeout: 'Layanan AI terlalu lama merespons.',
  cancelled: 'Permintaan dibatalkan.',
  format: 'Jawaban AI tidak sesuai format plan.',
  truncated: 'Jawaban AI terpotong karena terlalu panjang.'
};
