<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import {
    getStudent, listSongs, listEntries,
    buildStudentExport, renderExportHtml, anonymizeStudent
  } from '$lib/repo';
  import type { ReviewedSong } from '$lib/repo';
  import { loadConfig } from '$lib/db';
  import { randomId } from '$lib/ids';
  import { todayISO } from '$lib/date';
  import type { Student } from '$lib/types';

  const id = $page.params.id as string;

  let student = $state<Student | null>(null);
  let loading = $state(true);
  let loadError = $state('');
  let step = $state<1 | 2>(1);

  // ---- Schritt 1: Datei für den Schüler ----
  let password = $state('');
  let password2 = $state('');
  let exporting = $state(false);
  let exportError = $state('');
  let exportDone = $state(false);
  let downloadUrl = $state('');
  let downloadName = $state('');
  let shareFile = $state<File | null>(null);

  const passwordProblem = $derived(
    password.length > 0 && password.length < 8 ? 'Mindestens 8 Zeichen.'
      : password2.length > 0 && password !== password2 ? 'Die beiden Kennwörter stimmen nicht überein.'
      : ''
  );
  const canExport = $derived(password.length >= 8 && password === password2 && !exporting);

  // ---- Schritt 2: Liednotizen prüfen ----
  type ReviewNote = { text: string; remark: string; discarded: boolean };
  type ReviewSong = { anonId: string; title: string; discarded: boolean; notes: ReviewNote[] };
  let review = $state<ReviewSong[]>([]);

  let running = $state(false);
  let runError = $state('');

  const firstName = $derived(student ? student.name.trim().split(/\s+/)[0] ?? '' : '');

  onMount(async () => {
    try {
      student = await getStudent(id);
      const songs = await listSongs(id);   // nur nicht archivierte
      const list: ReviewSong[] = [];
      for (const song of songs) {
        const entries = await listEntries(song._id);
        const notes = entries
          .filter(e => (e.text ?? '').trim() !== '' || (e.remark ?? '').trim() !== '')
          .map(e => ({ text: e.text ?? '', remark: e.remark ?? '', discarded: false }));
        if (notes.length === 0) continue;
        // anonId einmal pro Lied — ein Wiederholungsversuch benutzt dieselben IDs
        list.push({ anonId: 'anon:' + randomId(), title: song.title, discarded: false, notes });
      }
      review = list;
    } catch (e) {
      console.error('Fehler beim Laden:', e);
      loadError = 'Schüler nicht gefunden.';
    } finally {
      loading = false;
    }
  });

  function zipFileName(name: string): string {
    const first = (name.trim().split(/\s+/)[0] ?? '').replace(/[^A-Za-zÄÖÜäöüß-]/g, '');
    return `pupils-${first || 'schueler'}-${todayISO()}.zip`;
  }

  async function createZip() {
    if (!student || !canExport) return;
    const cfg = loadConfig();
    if (!cfg) { exportError = 'Keine Verbindung eingerichtet.'; return; }
    exporting = true;
    exportError = '';
    try {
      const exp = await buildStudentExport(student);
      const res = await fetch('/api/export', {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + btoa(`${cfg.user}:${cfg.pass}`),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          password,
          files: {
            'daten.json': JSON.stringify(exp, null, 2),
            'uebersicht.html': renderExportHtml(exp)
          }
        }),
        signal: AbortSignal.timeout(120_000)
      });
      if (!res.ok) {
        const msg = (await res.text().catch(() => '')).trim();
        throw new Error(msg && res.status !== 404 && msg.length < 300 ? msg : `Server-Fehler (${res.status})`);
      }
      const blob = await res.blob();
      const name = zipFileName(student.name);
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      downloadUrl = URL.createObjectURL(new Blob([blob], { type: 'application/zip' }));
      downloadName = name;

      // Teilen nur zusätzlich und nur, wo es geht (Secure Context, z. B. https)
      try {
        const file = new File([blob], name, { type: 'application/zip' });
        shareFile = navigator.canShare?.({ files: [file] }) ? file : null;
      } catch {
        shareFile = null;
      }

      // Normalfall: Download über <a download>
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      exportDone = true;
      password = '';
      password2 = '';
    } catch (e) {
      exportError = e instanceof Error ? e.message : String(e);
    } finally {
      exporting = false;
    }
  }

  async function shareZip() {
    if (!shareFile) return;
    try {
      await navigator.share({ files: [shareFile] });
    } catch {
      // abgebrochen — Download-Link bleibt
    }
  }

  function goToReview() {
    step = 2;
    window.scrollTo({ top: 0 });
  }

  function discardNote(si: number, ni: number) {
    review[si].notes[ni].discarded = true;
  }

  function discardSong(si: number) {
    review[si].discarded = true;
  }

  function buildReviewed(): ReviewedSong[] {
    return review
      .filter(s => !s.discarded)
      .map(s => ({
        anonId: s.anonId,
        title: s.title.trim() || 'Ohne Titel',
        notes: s.notes
          .filter(n => !n.discarded)
          .map(n => (n.remark.trim() ? { text: n.text, remark: n.remark } : { text: n.text }))
          .filter(n => n.text.trim() !== '' || !!n.remark?.trim())
      }))
      .filter(s => s.notes.length > 0);
  }

  const visibleSongs = $derived(review.filter(s => !s.discarded && s.notes.some(n => !n.discarded)));

  async function finish() {
    if (!student) return;
    const reviewed = buildReviewed();
    const n = reviewed.length;
    const m = reviewed.reduce((sum, s) => sum + s.notes.length, 0);
    const msg = `${student.name} jetzt anonymisieren? Name, Termine, Abrechnung und allgemeine Notizen werden auf allen Geräten gelöscht. ${n} Lieder mit ${m} Notizen bleiben ohne Namen erhalten. Das lässt sich nicht rückgängig machen.\n\nWichtig: Vorher alle anderen Geräte mit der App einmal mit Verbindung öffnen. Eine Änderung, die ein Gerät noch offline gespeichert hat, kann den Schüler sonst zurückholen.`;
    if (!confirm(msg)) return;
    await runAnonymize(reviewed);
  }

  let lastReviewed: ReviewedSong[] | null = null;

  async function runAnonymize(reviewed: ReviewedSong[]) {
    if (!student) return;
    lastReviewed = reviewed;
    running = true;
    runError = '';
    try {
      const result = await anonymizeStudent(student, reviewed);
      if (!result.serverReached) {
        alert('Erledigt auf diesem Gerät. Der Server war nicht erreichbar — die Löschung kommt dort erst mit der nächsten Verbindung an. Bitte die App bald mit Verbindung öffnen.');
      } else if (!result.serverCompacted) {
        alert('Erledigt. Alte Fassungen auf dem Server werden in der kommenden Nacht aufgeräumt.');
      }
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      window.location.href = '/';
    } catch (e) {
      console.error('Anonymisieren fehlgeschlagen:', e);
      runError = e instanceof Error ? e.message : String(e);
    } finally {
      running = false;
    }
  }

  function retry() {
    if (lastReviewed) runAnonymize(lastReviewed);
  }
</script>

{#if loading}
  <p class="text-center text-outline py-12">Laden…</p>
{:else if !student}
  <p class="text-center text-outline py-12">{loadError || 'Schüler nicht gefunden.'}</p>
{:else}
  <div class="pt-8 pb-28 space-y-6">
    <div>
      <a href="/s/{id}" class="inline-flex items-center gap-1 text-sm text-outline mb-4">
        <span class="material-symbols-outlined text-[18px]">chevron_left</span>
        Zurück
      </a>
      <h2 class="text-3xl font-headline font-extrabold tracking-tight text-on-surface">Unterricht beenden</h2>
      <p class="text-sm text-on-surface-variant mt-1">{student.name}</p>
    </div>

    {#if step === 1}
      <!-- Schritt 1: Datei für den Schüler (optional) -->
      <section class="bg-surface-container-highest p-6 rounded-xl space-y-4">
        <p class="text-[10px] uppercase tracking-widest text-outline font-bold">Schritt 1 von 2 · Datei für {firstName || student.name}</p>
        <p class="text-sm text-on-surface leading-relaxed">
          Du kannst {student.name} eine verschlüsselte ZIP-Datei mit allen Daten mitgeben. Damit lässt sich alles wiederherstellen, wenn der Unterricht wieder beginnt. Pupils behält keine Kopie.
        </p>
        <p class="text-sm text-on-surface-variant leading-relaxed">
          Achtung: Die Datei enthält auch deine allgemeinen Notizen und alle Liednotizen zu {student.name}, gut lesbar. Wer das Kennwort kennt, kann sie lesen.
        </p>

        {#if !exportDone}
          <div class="space-y-3">
            <div>
              <label for="zip-pw" class="block text-[10px] uppercase tracking-widest text-outline font-bold mb-1">Kennwort (mindestens 8 Zeichen)</label>
              <input id="zip-pw" type="password" autocomplete="new-password" bind:value={password}
                class="w-full bg-surface-container-low border-none rounded-lg px-4 py-3 text-on-surface" />
            </div>
            <div>
              <label for="zip-pw2" class="block text-[10px] uppercase tracking-widest text-outline font-bold mb-1">Kennwort wiederholen</label>
              <input id="zip-pw2" type="password" autocomplete="new-password" bind:value={password2}
                class="w-full bg-surface-container-low border-none rounded-lg px-4 py-3 text-on-surface" />
            </div>
            {#if passwordProblem}
              <p class="text-xs text-error">{passwordProblem}</p>
            {/if}
            <button
              onclick={createZip}
              disabled={!canExport}
              class="w-full py-3 bg-primary text-on-primary font-headline font-bold rounded-xl active:scale-95 transition-transform disabled:opacity-50"
            >
              {exporting ? 'ZIP wird erstellt…' : 'ZIP erstellen'}
            </button>
            {#if exportError}
              <div class="p-4 rounded-xl bg-error-container text-on-error-container text-sm">{exportError}</div>
            {/if}
          </div>
        {:else}
          <div class="p-4 rounded-xl bg-surface-container-low space-y-3">
            <p class="text-sm text-on-surface leading-relaxed">
              Die Datei liegt jetzt in deinen Downloads. Nach dem Weitergeben dort löschen — sonst ist sie nicht gelöscht. Das Kennwort sicher aufbewahren: ohne es lässt sich die Datei nicht öffnen. Zum Öffnen braucht man 7-Zip (Windows) oder Keka (Mac) — die eingebauten Programme können diese Verschlüsselung nicht.
            </p>
            <div class="flex flex-wrap gap-2">
              <a href={downloadUrl} download={downloadName}
                class="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-surface-container-highest text-on-surface text-sm font-bold">
                <span class="material-symbols-outlined text-[18px]">download</span>
                {downloadName}
              </a>
              {#if shareFile}
                <button onclick={shareZip}
                  class="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-surface-container-highest text-on-surface text-sm font-bold">
                  <span class="material-symbols-outlined text-[18px]">ios_share</span>
                  Teilen
                </button>
              {/if}
            </div>
          </div>
          <button
            onclick={goToReview}
            class="w-full py-3 bg-primary text-on-primary font-headline font-bold rounded-xl active:scale-95 transition-transform"
          >
            Weiter
          </button>
        {/if}

        {#if !exportDone}
          <button
            onclick={goToReview}
            class="w-full py-3 bg-surface-container-low text-on-surface font-headline font-bold rounded-xl active:scale-95 transition-transform"
          >
            Ohne Datei weiter
          </button>
        {/if}
      </section>
    {:else}
      <!-- Schritt 2: Liednotizen prüfen -->
      <section class="space-y-4">
        <div class="bg-surface-container-highest p-6 rounded-xl space-y-2">
          <p class="text-[10px] uppercase tracking-widest text-outline font-bold">Schritt 2 von 2 · Liednotizen prüfen</p>
          <p class="text-sm text-on-surface leading-relaxed">
            Diese Notizen bleiben ohne Namen und ohne Datum in der Bibliothek. Bitte alles entfernen, was auf {student.name} schließen lässt (Namen, Orte, Persönliches, Gesundheit) — auch im Liedtitel.
          </p>
          <p class="text-xs text-outline">Allgemeine Notizen, Termine und Abrechnung werden gelöscht.</p>
        </div>

        {#if visibleSongs.length === 0}
          <p class="text-center text-outline-variant py-8">Es gibt keine Liednotizen zu übernehmen.</p>
        {:else}
          {#each review as song, si (song.anonId)}
            {#if !song.discarded && song.notes.some(n => !n.discarded)}
              <div class="bg-surface-container-highest p-5 rounded-xl space-y-4" data-review-song>
                <div class="space-y-2">
                  <input
                    bind:value={review[si].title}
                    aria-label="Liedtitel"
                    class="w-full font-headline font-bold text-on-surface bg-surface-container-low border-none rounded-lg px-3 py-2"
                  />
                  <div class="flex justify-end">
                    <button
                      type="button"
                      onclick={() => discardSong(si)}
                      class="px-3 py-1.5 rounded-lg text-xs font-bold bg-surface-container-low text-error-dim"
                    >
                      Ganzes Lied verwerfen
                    </button>
                  </div>
                </div>
                {#each song.notes as note, ni}
                  {#if !note.discarded}
                    <div class="bg-surface-container-low p-4 rounded-lg space-y-2" data-review-note>
                      <textarea
                        bind:value={review[si].notes[ni].text}
                        rows="4"
                        aria-label="Notiz"
                        class="w-full bg-surface-container-highest border-none rounded-lg px-4 py-3 text-on-surface leading-relaxed"
                      ></textarea>
                      <label class="block">
                        <span class="text-[10px] uppercase tracking-[0.2em] text-outline font-bold">Hinweis (optional)</span>
                        <input
                          bind:value={review[si].notes[ni].remark}
                          class="w-full mt-1 bg-surface-container-highest border-none rounded-lg px-4 py-2 text-on-surface text-sm"
                        />
                      </label>
                      <div class="flex justify-end">
                        <button
                          type="button"
                          onclick={() => discardNote(si, ni)}
                          class="px-3 py-1.5 rounded-lg text-xs font-bold text-error-dim"
                        >
                          Notiz verwerfen
                        </button>
                      </div>
                    </div>
                  {/if}
                {/each}
              </div>
            {/if}
          {/each}
        {/if}

        {#if runError}
          <div class="p-4 rounded-xl bg-error-container text-on-error-container space-y-3">
            <p class="font-headline font-bold text-sm">Anonymisieren fehlgeschlagen</p>
            <p class="text-sm">{runError}</p>
            <p class="text-sm">Bitte auf dieser Seite bleiben und „Erneut versuchen" tippen — sonst können die Notizen doppelt in der Bibliothek landen.</p>
            <button
              onclick={retry}
              disabled={running}
              class="w-full py-3 bg-surface-container-highest text-on-surface font-headline font-bold rounded-xl active:scale-95 transition-transform disabled:opacity-50"
            >
              Erneut versuchen
            </button>
          </div>
        {:else}
          <button
            onclick={finish}
            disabled={running}
            class="w-full py-4 bg-error-container text-on-error-container font-headline font-bold rounded-xl active:scale-95 transition-transform disabled:opacity-50"
          >
            {running ? 'Wird anonymisiert…' : `${student.name} anonymisieren`}
          </button>
        {/if}
      </section>
    {/if}
  </div>
{/if}
