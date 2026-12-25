import {integer, sqliteTable, text} from 'drizzle-orm/sqlite-core';

// Ubah tabel di sini, lalu jalankan `npm run db:generate` dan `npm run db:migrate`.

/** Baris 1 untuk Cloudflare AI dan SandBase, baris 2 untuk Astra. */
export const aiQuota = sqliteTable('ai_quota', {
  id: integer('id').primaryKey(),
  day: text('day').notNull(),
  used: integer('used').notNull(),
  lastMs: integer('last_ms').notNull()
});
