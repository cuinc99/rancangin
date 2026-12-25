import {drizzle} from 'drizzle-orm/d1';
import * as schema from './schema.ts';

/** Klien Drizzle untuk rute baru: `const db = createDb(c.env.QUOTA)`. */
export const createDb = (database: D1Database) => drizzle(database, {schema});
export type Db = ReturnType<typeof createDb>;
