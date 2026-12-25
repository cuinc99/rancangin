import type {Bindings} from './env.ts';

// SQL langsung, bukan Drizzle: jeda 8 detik harus dicek dan dicatat dalam satu pernyataan atomik.
// Tanpa batas harian: used hanya mencatat jumlah per hari UTC, yang ditegakkan hanya jeda 8 detik.
const claimSQL = (row: 1 | 2) => `
INSERT INTO ai_quota (id, day, used, last_ms) VALUES (${row}, ?, 1, ?)
ON CONFLICT(id) DO UPDATE SET
  day = excluded.day,
  used = CASE WHEN ai_quota.day = excluded.day THEN ai_quota.used + 1 ELSE 1 END,
  last_ms = excluded.last_ms
WHERE excluded.last_ms - ai_quota.last_ms >= 8000
RETURNING used`;
const sharedSQL = claimSQL(1);
const astraSQL = claimSQL(2);

/** Mengklaim satu slot AI. Mengembalikan false bila jeda 8 detik belum lewat. Astra punya slot sendiri. */
export async function claimSlot(env: Bindings, astra: boolean): Promise<boolean> {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const slot = await env.QUOTA.prepare(astra ? astraSQL : sharedSQL).bind(day, now).first<{used: number}>();
  if (!slot) return false;
  if (!Number.isInteger(slot.used) || slot.used < 1) throw new Error();
  return true;
}
