<script lang="ts">
  // Isi dialog "Plan saya". Semua perubahan data tetap lewat app.js, komponen ini hanya menampilkan dan melapor.
  interface Entry {
    /** Judul lengkap untuk pembaca layar, misalnya "Contoh: Portal Sekolah". */
    title: string;
    name: string;
    current: boolean;
    open: () => void;
    note?: string;
    /** Bagian task yang selesai, 0 sampai 1, atau null bila plan belum jadi. */
    progress?: number | null;
    duplicate?: () => void;
    /** Hanya ada pada plan milik pengguna. Mengembalikan alasan bila gagal. */
    remove?: () => string;
  }
  interface Props {
    entries: Entry[];
    /** Nama plan aktif, atau null bila plan hanya bisa dibaca. */
    name: string | null;
    rename: (name: string) => boolean;
    importFile: () => void;
    /** null bila belum ada plan yang bisa dicadangkan. */
    backup: (() => void) | null;
  }
  const {entries, name, rename, importFile, backup}: Props = $props();

  // Dialog dipasang ulang setiap kali daftarnya berubah, jadi nilai awal props sudah cukup.
  // svelte-ignore state_referenced_locally
  const own = entries.filter(entry => entry.remove).reverse();
  // svelte-ignore state_referenced_locally
  const samples = entries.filter(entry => !entry.remove);
  const uid = $props.id();

  // Ketikan sengaja lepas dari props agar tidak hilang saat penyimpanan gagal.
  // svelte-ignore state_referenced_locally
  let draft = $state(name ?? '');
  let input = $state<HTMLInputElement>();
  let query = $state('');
  // raw: objeknya dibandingkan dengan ===, dan $state biasa membungkusnya menjadi proxy.
  let confirming = $state.raw<Entry | null>(null);
  let failure = $state('');
  let confirmBox = $state<HTMLElement>();

  const plain = (value: string) => value.toLocaleLowerCase('id').normalize('NFKC');
  const shown = $derived(own.filter(entry => plain(entry.title + ' ' + entry.name).includes(plain(query.trim()))));

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const value = draft.trim();
    if (value && !rename(value)) input?.focus();
  }

  function ask(entry: Entry) {
    confirming = entry;
    failure = '';
  }

  function cancel() {
    const index = shown.indexOf(confirming!);
    confirming = null;
    // Kembali ke tombol yang membuka konfirmasi, setelah barisnya digambar ulang.
    requestAnimationFrame(() => document.getElementById(uid + '-hapus-' + index)?.focus());
  }

  $effect(() => {
    confirmBox?.querySelector('button')?.focus();
  });
</script>

<section class="shelf" aria-labelledby="{uid}-milik">
  <div class="shelf-head">
    <h3 id="{uid}-milik">Milikmu</h3>
    {#if own.length > 5}
      <input type="search" bind:value={query} placeholder="Cari nama plan" aria-label="Cari plan">
    {/if}
  </div>
  {#if !own.length}
    <p class="muted">Belum ada plan. Tutup dialog ini lalu pilih Plan baru, atau buka contoh di bawah dan duplikasi.</p>
  {:else if !shown.length}
    <p class="muted" role="status">Tidak ada plan bernama “{query.trim()}”.</p>
  {/if}
  <ul class="library-list">
    {#each shown as entry, index (entry)}
      <li class={{current: entry.current}}>
        {#if confirming === entry}
          <div class="library-confirm" role="group" aria-label="Konfirmasi hapus {entry.name}" bind:this={confirmBox}>
            <p>Hapus <strong>{entry.name}</strong> dari peramban ini? Plan dan percakapannya tidak bisa dikembalikan.</p>
            {#if failure}<p class="form-error" role="alert">{failure}</p>{/if}
            <div class="menu-actions">
              <button type="button" onclick={cancel}>Batal</button>
              <button type="button" class="danger" onclick={() => { failure = entry.remove!(); }}>Hapus plan</button>
            </div>
          </div>
        {:else}
          <button type="button" class="library-open" aria-label={entry.title} aria-current={entry.current ? 'true' : undefined}
            aria-describedby="{uid}-catatan-{index}" onclick={entry.open}>
            <strong>{entry.name}</strong>
            <small id="{uid}-catatan-{index}">{entry.note}</small>
            {#if entry.progress != null}<span class="meter" aria-hidden="true"><i style:width="{entry.progress * 100}%"></i></span>{/if}
          </button>
          <div class="library-actions">
            <button type="button" class="quiet" aria-label="Duplikat {entry.name}" onclick={entry.duplicate}>Duplikat</button>
            <button type="button" class="quiet" id="{uid}-hapus-{index}" aria-label="Hapus {entry.name}" onclick={() => ask(entry)}>Hapus</button>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
  {#if name !== null}
    <form class="rename" onsubmit={submit} data-aman>
      <label for="{uid}-nama">Nama plan yang terbuka</label>
      <div class="menu-actions">
        <input id="{uid}-nama" bind:this={input} bind:value={draft} maxlength="100" required aria-label="Nama plan">
        <button type="submit">Ganti nama</button>
      </div>
    </form>
  {/if}
</section>

<section class="shelf" aria-labelledby="{uid}-contoh">
  <h3 id="{uid}-contoh">Contoh</h3>
  <div class="sample-list">
    {#each samples as entry}
      <button type="button" aria-label={entry.title} aria-current={entry.current ? 'true' : undefined} onclick={entry.open}>{entry.name}</button>
    {/each}
  </div>
</section>

<div class="menu-actions shelf-foot">
  <button type="button" onclick={importFile}>Buka berkas salinan</button>
  {#if backup}<button type="button" onclick={backup}>Cadangkan semua (ZIP)</button>{/if}
  <small class="muted">Plan hanya ada di peramban ini. Cadangkan sebelum membersihkan data situs atau pindah perangkat.</small>
</div>
