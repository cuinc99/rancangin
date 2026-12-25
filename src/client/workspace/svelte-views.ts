// Jembatan dari app.js ke komponen Svelte. Daftarkan komponen baru di `views`,
// lalu panggil `globalThis.RancanginSvelte.mount(nama, target, props)` dari app.js.
import {flushSync, mount, unmount, type Component, type ComponentProps} from 'svelte';
import PlanSaya from './PlanSaya.svelte';

const views = {'plan-saya': PlanSaya};
type Views = typeof views;

export const svelteViews = {
  /** Memasang komponen di dalam target dan mengembalikan fungsi pelepasnya. */
  mount<Name extends keyof Views>(name: Name, target: Element, props: ComponentProps<Views[Name]>): () => void {
    const view = mount(views[name] as Component<ComponentProps<Views[Name]>>, {target, props});
    // app.js langsung mencari elemen di dalamnya, jadi DOM harus sudah siap.
    flushSync();
    return () => void unmount(view);
  }
};
