<script lang="ts">
  import { onMount } from 'svelte';
  import { listAllSongs, listStudents, listAnonSongs, deleteAnonSong } from '$lib/repo';
  import type { Song, Student, AnonSong } from '$lib/types';

  type Group = { items: Array<{song: Song; student: Student}>; anon: AnonSong[] };

  let songs = $state<Song[]>([]);
  let anonSongs = $state<AnonSong[]>([]);
  let studentMap = $state<Map<string, Student>>(new Map());
  let loading = $state(true);
  let query = $state('');
  
  // Group songs by normalized title
  const groupedSongs = $derived(() => {
    const groups = new Map<string, Group>();
    const q = query.toLowerCase().trim();
    
    const filtered = query.trim() === ''
      ? songs
      : songs.filter(s => {
      const student = studentMap.get(s.studentId);
          return s.title.toLowerCase().includes(q) ||
            (student?.name.toLowerCase().includes(q) ?? false);
        });
    
    for (const song of filtered) {
      const student = studentMap.get(song.studentId);
      if (!student) continue;
      
      // Normalize: lowercase, trim — keine Umlaut-Normalisierung
      const normalized = song.title.toLowerCase().trim();
      
      if (!groups.has(normalized)) {
        groups.set(normalized, { items: [], anon: [] });
      }
      groups.get(normalized)!.items.push({ song, student });
    }

    // Anonymisierte Notizen (Unterricht beendet) — nur über den Titel auffindbar
    for (const a of anonSongs) {
      if (q !== '' && !a.title.toLowerCase().includes(q)) continue;
      const normalized = a.title.toLowerCase().trim();
      if (!groups.has(normalized)) {
        groups.set(normalized, { items: [], anon: [] });
      }
      groups.get(normalized)!.anon.push(a);
    }
    
    // Sort by title
    return new Map([...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], 'de')));
  });
  
  const groups = $derived(groupedSongs());

  onMount(async () => {
    const [allSongs, allStudents, allAnon] = await Promise.all([listAllSongs(), listStudents(true), listAnonSongs()]);
    studentMap = new Map(allStudents.map(s => [s._id, s]));
    songs = allSongs;
    anonSongs = allAnon;
    loading = false;
  });

  async function removeAnon(a: AnonSong) {
    if (!confirm(`Notizen aus früherem Unterricht zu „${a.title}" löschen?`)) return;
    await deleteAnonSong(a);
    anonSongs = anonSongs.filter(x => x._id !== a._id);
  }

  function songUlid(song: Song): string {
    return song._id.split(':')[2];
  }
</script>

{#if loading}
  <p class="text-center text-outline py-12">Laden…</p>
{:else}
  <div class="pt-8 pb-28">
    <h2 class="text-5xl font-headline font-extrabold tracking-tight text-on-surface mb-8">Bibliothek</h2>

    <div class="relative group mb-6">
      <div class="absolute inset-y-0 left-4 flex items-center pointer-events-none">
        <span class="material-symbols-outlined text-outline">search</span>
      </div>
      <input
        type="text"
        bind:value={query}
        placeholder="Song oder Schüler suchen..."
        class="w-full bg-surface-container-lowest border-none rounded-xl py-4 pl-12 pr-4 text-on-surface placeholder:text-outline-variant font-body transition-all"
      />
    </div>

    {#if groups.size === 0}
      <p class="text-center text-outline-variant py-8">Noch keine Songs in der Bibliothek.</p>
    {:else}
      <div class="space-y-4">
        {#each groups as [normalizedTitle, group] (normalizedTitle)}
          {@const items = group.items}
          {@const displayTitle = items[0]?.song.title ?? group.anon[0]?.title ?? ''}
          <details class="bg-surface-container-highest rounded-xl overflow-hidden">
            <summary class="p-6 flex items-center justify-between cursor-pointer select-none list-none">
              <div>
                <p class="font-headline font-bold text-on-surface">{displayTitle}</p>
                <p class="text-xs text-outline mt-0.5">
                  {items.length > 0 ? `${items.length} Schüler` : ''}{items.length > 0 && group.anon.length > 0 ? ' · ' : ''}{group.anon.length > 0 ? 'aus früherem Unterricht' : ''}
                </p>
              </div>
              <span class="material-symbols-outlined text-outline-variant">expand_more</span>
            </summary>
            <div class="px-6 pb-6 space-y-4">
              {#each items as {song, student} (song._id)}
                <a
                  href="/s/{song.studentId}?song={songUlid(song)}"
                  class="bg-surface-container-low p-4 rounded-xl flex items-center justify-between active:scale-[0.98] transition-transform"
                >
                  <span class="font-headline font-bold text-on-surface">{student.name}</span>
                  <span class="material-symbols-outlined text-outline-variant">chevron_right</span>
                </a>
              {/each}
              {#each group.anon as a (a._id)}
                <div class="bg-surface-container-low rounded-xl" data-anon-block>
                  <details>
                    <summary class="p-4 flex items-center justify-between cursor-pointer select-none list-none">
                      <span class="text-sm text-on-surface-variant">Aus früherem Unterricht · {a.notes.length} {a.notes.length === 1 ? 'Notiz' : 'Notizen'}</span>
                      <span class="material-symbols-outlined text-outline-variant">expand_more</span>
                    </summary>
                    <div class="px-4 pb-4 space-y-3">
                      {#each a.notes as note, i (i)}
                        <div class="border-b border-outline-variant/20 pb-3">
                          <p class="text-sm text-on-surface whitespace-pre-wrap leading-relaxed">{note.text}</p>
                          {#if note.remark}
                            <p class="text-xs text-outline mt-1 whitespace-pre-wrap">{note.remark}</p>
                          {/if}
                        </div>
                      {/each}
                      <div class="flex justify-end">
                        <button
                          type="button"
                          onclick={() => removeAnon(a)}
                          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-error-dim hover:bg-surface-container-highest transition-colors"
                        >
                          <span class="material-symbols-outlined text-[18px]">delete</span>
                          Löschen
                        </button>
                      </div>
                    </div>
                  </details>
                </div>
              {/each}
            </div>
          </details>
        {/each}
      </div>
    {/if}
  </div>
{/if}
