// Menghentikan deploy dan migrasi jarak jauh selama wrangler.jsonc belum menunjuk database sungguhan.
import {readFileSync} from 'node:fs';

const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
if (/"database_id":\s*"0{8}-/.test(config)) {
  console.error('Belum siap tayang: isi database_id di wrangler.jsonc (lihat `npx wrangler d1 list`) ' +
    'dan pastikan name sama dengan Worker yang sekarang tayang.');
  process.exit(1);
}
