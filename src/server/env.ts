// Env dibuat `npm run types` dari wrangler.jsonc. Rahasia tidak ada di berkas itu, jadi ditulis di sini.
export interface Bindings extends Env {
  /** Kunci SandBase. Dipakai juga untuk Astra. */
  SANDBASE_API_KEY?: string;
  /** '1' menyalakan SandBase. */
  SANDBASE_ENABLED?: string;
  /** Kode akses Astra. */
  ASTRA_TEST_CODE?: string;
  /** '1' mematikan Astra tanpa mengganti kode. */
  ASTRA_DISABLED?: string;
}

export type App = {Bindings: Bindings};
