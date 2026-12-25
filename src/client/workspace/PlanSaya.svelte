<script lang="ts">
  // Isi dialog "Plan saya". Semua perubahan data tetap lewat app.js, komponen ini hanya menampilkan dan melapor.
  interface Entry {
    title: string;
    current: boolean;
    open: () => void;
  }
  interface Props {
    entries: Entry[];
    /** Nama plan aktif, atau null bila plan hanya bisa dibaca. */
    name: string | null;
    rename: (name: string) => boolean;
    importFile: () => void;
  }
  const {entries, name, rename, importFile}: Props = $props();

  // Ketikan sengaja lepas dari props agar tidak hilang saat penyimpanan gagal.
  // svelte-ignore state_referenced_locally
  let draft = $state(name ?? '');
  let input = $state<HTMLInputElement>();

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const value = draft.trim();
    if (value && !rename(value)) input?.focus();
  }
</script>

<div class="library-list">
  {#each entries as entry}
    <button type="button" aria-current={entry.current ? 'true' : undefined} onclick={entry.open}>{entry.title}</button>
  {/each}
</div>
{#if name !== null}
  <form class="menu-actions" onsubmit={submit}>
    <input bind:this={input} bind:value={draft} maxlength="100" required aria-label="Nama plan">
    <button type="submit">Ganti nama</button>
  </form>
{/if}
<div class="menu-actions">
  <button type="button" onclick={importFile}>Buka berkas salinan</button>
</div>
