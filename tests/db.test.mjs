import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {getPlatformProxy} from 'wrangler';
import {aiQuota} from '../src/server/db/schema.ts';
import {createDb} from '../src/server/db/client.ts';
import {claimSlot} from '../src/server/quota.ts';

const root = new URL('../', import.meta.url);

test('migrasi, skema Drizzle, dan klaim kuota cocok di D1 lokal sungguhan', async t => {
  const {env, dispose} = await getPlatformProxy({configPath: new URL('wrangler.jsonc', root).pathname, persist: false, remoteBindings: false});
  t.after(dispose);
  const files = readdirSync(new URL('migrations/', root)).filter(name => name.endsWith('.sql')).sort();
  for (const name of files) {
    for (const statement of readFileSync(new URL('migrations/' + name, root), 'utf8').split('--> statement-breakpoint')) {
      await env.QUOTA.prepare(statement).run();
    }
  }
  assert.equal(await claimSlot(env, false), true);
  assert.equal(await claimSlot(env, false), false, 'jeda 8 detik');
  assert.equal(await claimSlot(env, true), true, 'slot Astra terpisah');
  const rows = await createDb(env.QUOTA).select().from(aiQuota).orderBy(aiQuota.id);
  assert.deepEqual(rows.map(({id, used}) => [id, used]), [[1, 1], [2, 1]]);
  assert.ok(rows.every(row => row.lastMs > 0));
});
