<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import { loadConfig, getLocal } from '$lib/db';
  import { BUNDESLAENDER, loadSettings, saveSettings, fetchAndStoreHolidays, listHolidays, addManualHoliday, removeHoliday } from '$lib/holidays';
  import { getISOWeek, weekParity } from '$lib/date';
  import { version } from '$app/environment';
  import { listStudents, restoreStudentFromExport } from '$lib/repo';
  import type { PupilsConfig, Holiday, AppSettings, StudentExport } from '$lib/types';

  let config = $state<PupilsConfig | null>(null);
  let backupRunning = $state(false);
  let backupResult = $state<{ ok: boolean; log: string } | null>(null);
  // Stand des letzten Backups (v1.4.2) — auch nächtliche Läufe und abgebrochene Wartezeiten
  type BackupStatus = { state: 'none' | 'running' | 'ok' | 'error' | 'aborted'; updatedAt: string | null; log: string };
  let backupStatus = $state<BackupStatus | null>(null);
  let statusTimer: ReturnType<typeof setTimeout> | null = null;

  let importRunning = $state(false);
  let importResult = $state<{ ok: boolean; log: string } | null>(null);
  let importInput = $state<HTMLInputElement | null>(null);

  // Schüler aus Datei wiederherstellen (v1.4)
  let showRestore = $state(false);
  let restoreFile = $state<File | null>(null);
  let restorePassword = $state('');
  let restoreRunning = $state(false);
  let restoreResult = $state<{ ok: boolean; log: string } | null>(null);

  let settings = $state<AppSettings>({ _id: 'settings:app', type: 'settings' });
  let holidays = $state<Holiday[]>([]);
  let loadingHolidays = $state(true);

  // Manual holiday form
  let manualDate = $state('');
  let manualName = $state('');

  // Inline edit for manual holidays
  let editingHolidayId = $state<string | null>(null);
  let editingHolidayDate = $state('');
  let editingHolidayName = $state('');

  const currentKW = getISOWeek(new Date());
  const currentParity = weekParity(new Date());

  onMount(async () => {
    config = loadConfig();
    const db = getLocal();
    settings = await loadSettings(db);
    holidays = await listHolidays(
      new Date().toISOString().slice(0, 10),
      new Date(new Date().getFullYear() + 1, 11, 31).toISOString().slice(0, 10),
      db
    );
    loadingHolidays = false;
    await refreshBackupStatus();
  });

  onDestroy(() => { if (statusTimer) clearTimeout(statusTimer); });

  function authHeader(): Record<string, string> {
    return config ? { Authorization: 'Basic ' + btoa(`${config.user}:${config.pass}`) } : {};
  }

  // Wartet die App auf ein Backup, das der Server weiterführt?
  let waitingForServer = false;
  let startedSince: string | null = null;   // updatedAt vor dem Klick — altes Ergebnis nicht als neues zeigen
  let pollFailures = 0;
  const MAX_POLL_FAILURES = 6;               // ~1 Min. ohne Antwort → Knopf wieder freigeben

  async function fetchBackupStatus(): Promise<BackupStatus | null> {
    if (!config) return null;
    try {
      const res = await fetch('/api/backup-status', {
        method: 'POST',
        headers: authHeader(),
        signal: AbortSignal.timeout(15_000)
      });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }

  /** Holt den Stand; läuft noch eins (oder wartet die App), wird alle 10 s nachgefragt */
  async function refreshBackupStatus() {
    if (statusTimer) { clearTimeout(statusTimer); statusTimer = null; }
    const st = await fetchBackupStatus();
    if (!st) {
      if (waitingForServer && ++pollFailures < MAX_POLL_FAILURES) {
        statusTimer = setTimeout(refreshBackupStatus, 10_000);
      } else if (waitingForServer) {
        finishWaiting({ ok: false, log: 'Keine Antwort vom Server. Der Stand erscheint hier, sobald die Seite neu geladen wird.' });
      }
      return;
    }
    pollFailures = 0;
    backupStatus = st;
    if (st.state === 'running') {
      statusTimer = setTimeout(refreshBackupStatus, 10_000);
    } else if (waitingForServer) {
      if (st.updatedAt && st.updatedAt !== startedSince) {
        finishWaiting({ ok: st.state === 'ok', log: st.log });
      } else {
        // Kein neuer Lauf im Log — der Start hat den Server nicht erreicht
        finishWaiting({ ok: false, log: 'Das Backup wurde nicht gestartet. Bitte erneut versuchen.' });
      }
    }
  }

  function finishWaiting(result: { ok: boolean; log: string }) {
    waitingForServer = false;
    backupRunning = false;
    backupResult = result;
  }

  const BACKUP_STATE_LABEL: Record<BackupStatus['state'], string> = {
    none: 'Noch kein Backup gelaufen',
    running: 'Backup läuft gerade …',
    ok: 'Erfolgreich',
    error: 'Fehlgeschlagen',
    aborted: 'Abgebrochen (z. B. durch Neustart)'
  };

  function formatStamp(iso: string | null): string {
    if (!iso) return '';
    return new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
  }

  async function runBackup() {
    if (!config) return;
    backupRunning = true;
    backupResult = null;
    startedSince = backupStatus?.updatedAt ?? null;
    pollFailures = 0;
    try {
      const res = await fetch('/api/backup', {
        method: 'POST',
        headers: authHeader(),
        signal: AbortSignal.timeout(300_000)
      });
      if (res.status === 409 || res.status === 502 || res.status === 504) {
        // läuft bereits bzw. Proxy hat aufgegeben — der Server arbeitet weiter
        waitingForServer = true;
      } else {
        backupResult = { ok: res.ok, log: await res.text() };
        backupRunning = false;
      }
    } catch {
      // Zeitüberschreitung oder Verbindung weg: Backup läuft womöglich auf dem Server weiter
      waitingForServer = true;
    }
    await refreshBackupStatus();
  }

  async function importBackup(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    importRunning = true;
    importResult = null;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed?.rows)) {
        importResult = { ok: false, log: 'Keine gültige Backup-Datei — erwartet wird ein Backup-JSON mit "rows".' };
        return;
      }

      // _rev entfernen: die Dokumente sollen in der Ziel-DB neu angelegt werden
      const docs = parsed.rows
        .map((r: { doc?: Record<string, unknown> }) => r.doc)
        .filter((d: Record<string, unknown> | undefined): d is Record<string, unknown> =>
          !!d && typeof d._id === 'string' && !(d._id as string).startsWith('_design/')
        )
        .map(({ _rev, ...rest }: Record<string, unknown>) => rest);

      if (docs.length === 0) {
        importResult = { ok: false, log: 'Das Backup enthält keine Einträge.' };
        return;
      }

      if (!confirm(`${docs.length} Einträge aus dem Backup importieren? Bestehende Einträge bleiben unverändert.`)) {
        importResult = null;
        return;
      }

      const results = await getLocal().bulkDocs(docs as never);
      let imported = 0, skipped = 0, failed = 0;
      // PouchDB meldet Konflikte als { name: 'conflict', status: 409 } — das heißt:
      // Eintrag ist bereits vorhanden und wird bewusst nicht überschrieben.
      for (const r of results as Array<{ ok?: boolean; name?: string; status?: number }>) {
        if (r.ok) imported++;
        else if (r.name === 'conflict' || r.status === 409) skipped++;
        else failed++;
      }

      const parts = [`${imported} importiert`];
      if (skipped > 0) parts.push(`${skipped} übersprungen (bereits vorhanden)`);
      if (failed > 0) parts.push(`${failed} fehlgeschlagen`);
      importResult = { ok: failed === 0, log: parts.join(' · ') };
    } catch (e) {
      importResult = { ok: false, log: `Fehler: ${e instanceof Error ? e.message : String(e)}` };
    } finally {
      importRunning = false;
      // Zurücksetzen, damit dieselbe Datei erneut gewählt werden kann
      if (importInput) importInput.value = '';
    }
  }

  function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const url = String(reader.result ?? '');
        resolve(url.slice(url.indexOf(',') + 1));
      };
      reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'));
      reader.readAsDataURL(file);
    });
  }

  async function restoreStudent() {
    if (!config || !restoreFile || !restorePassword) return;
    restoreRunning = true;
    restoreResult = null;
    try {
      const zipBase64 = await fileToBase64(restoreFile);
      const res = await fetch('/api/unpack', {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + btoa(`${config.user}:${config.pass}`),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ password: restorePassword, zipBase64 }),
        signal: AbortSignal.timeout(120_000)
      });
      if (!res.ok) {
        const msg = (await res.text().catch(() => '')).trim();
        restoreResult = {
          ok: false,
          log: res.status === 401 ? 'Nicht angemeldet — bitte Verbindung prüfen.'
            : msg && res.status !== 404 && msg.length < 300 ? msg
            : `Server-Fehler (${res.status})`
        };
        return;
      }
      let exp: StudentExport;
      try {
        exp = await res.json();
      } catch {
        restoreResult = { ok: false, log: 'Keine gültige Pupils-Exportdatei.' };
        return;
      }
      const name = typeof exp?.student?.name === 'string' ? exp.student.name : '';
      if (name) {
        const existing = await listStudents(true);
        const norm = name.trim().toLowerCase();
        if (existing.some(s => s.name.trim().toLowerCase() === norm) &&
            !confirm(`Es gibt schon einen Schüler ${name}. Trotzdem als zusätzlichen Schüler anlegen?`)) {
          return;
        }
      }
      const student = await restoreStudentFromExport(exp);
      restorePassword = '';
      goto(`/s/${student._id}`);
    } catch (e) {
      restoreResult = { ok: false, log: `Fehler: ${e instanceof Error ? e.message : String(e)}` };
    } finally {
      restoreRunning = false;
    }
  }

  async function handleBundeslandChange(event: Event) {
    const select = event.target as HTMLSelectElement;
    const db = getLocal();
    await saveSettings(db, { bundesland: select.value });
    settings = await loadSettings(db);
  }
  
  async function refreshHolidays() {
    if (!settings.bundesland) return;
    const db = getLocal();
    await fetchAndStoreHolidays(settings.bundesland, db);
    settings = await loadSettings(db);
    holidays = await listHolidays(
      new Date().toISOString().slice(0, 10),
      new Date(new Date().getFullYear() + 1, 11, 31).toISOString().slice(0, 10),
      db
    );
  }
  
  async function addManual() {
    if (!manualDate || !manualName || !settings.bundesland) return;
    const db = getLocal();
    await addManualHoliday(manualDate, manualName, settings.bundesland, db);
    manualDate = '';
    manualName = '';
    holidays = await listHolidays(
      new Date().toISOString().slice(0, 10),
      new Date(new Date().getFullYear() + 1, 11, 31).toISOString().slice(0, 10),
      db
    );
  }
  
  async function removeHolidayDate(holiday: Holiday) {
    const db = getLocal();
    // For range docs, remove by _id directly; for single-day, remove by date
    if (holiday.subtype === 'school' || holiday.dateFrom) {
      const doc = await db.get(holiday._id);
      await db.remove(doc._id, (doc as { _rev: string })._rev);
    } else {
      await removeHoliday(holiday.date!, db);
    }
    await reloadHolidays();
  }

  function startEditHoliday(holiday: Holiday) {
    editingHolidayId = holiday._id;
    editingHolidayDate = holiday.date ?? holiday.dateFrom ?? '';
    editingHolidayName = holiday.name;
  }

  async function saveEditHoliday(holiday: Holiday) {
    if (!editingHolidayDate || !editingHolidayName) return;
    const db = getLocal();
    const doc = await db.get<Holiday>(holiday._id);
    if (doc.date && editingHolidayDate !== doc.date) {
      // Das Datum steckt in der _id (holiday:<date>) → neues Doc anlegen, altes löschen
      await addManualHoliday(editingHolidayDate, editingHolidayName, doc.region ?? settings.bundesland ?? '', db);
      await db.remove(doc._id, doc._rev!);
    } else {
      await db.put({ ...doc, name: editingHolidayName });
    }
    editingHolidayId = null;
    await reloadHolidays();
  }

  async function reloadHolidays() {
    const db = getLocal();
    holidays = await listHolidays(
      new Date().toISOString().slice(0, 10),
      new Date(new Date().getFullYear() + 1, 11, 31).toISOString().slice(0, 10),
      db
    );
  }

  function formatDate(dateStr: string): string {
    return new Date(dateStr).toLocaleDateString('de-DE', { day: '2-digit', month: 'long', year: 'numeric' });
  }

  function holidayDisplayDate(h: Holiday): string {
    if (h.dateFrom && h.dateTo) return `${formatDate(h.dateFrom)} – ${formatDate(h.dateTo)}`;
    return formatDate(h.date ?? '');
  }
</script>

<div class="pt-8 pb-28">
  <h2 class="text-5xl font-headline font-extrabold tracking-tight text-on-surface mb-8">Einstellungen</h2>

  <!-- KW Info -->
  <div class="bg-surface-container-highest p-4 rounded-xl mb-4">
    <p class="text-[10px] uppercase tracking-widest text-outline font-bold mb-1">Kalenderwoche</p>
    <p class="text-sm text-on-surface-variant font-body">
      Aktuell KW {currentKW} · {currentParity === 'even' ? 'gerade' : 'ungerade'} Woche
    </p>
  </div>

  <!-- Version -->
  <div class="bg-surface-container-highest p-4 rounded-xl mb-4">
    <p class="text-[10px] uppercase tracking-widest text-outline font-bold mb-1">Version</p>
    <p class="text-sm text-on-surface-variant font-body">v{version}</p>
  </div>

  <!-- Connection Info -->
  <div class="space-y-4 mb-8">
    <div class="bg-surface-container-highest p-4 rounded-xl">
      <p class="text-[10px] uppercase tracking-widest text-outline font-bold mb-1">Server</p>
      <p class="text-sm text-on-surface-variant font-body truncate">{config?.url ?? '—'}</p>
    </div>
    <div class="bg-surface-container-highest p-4 rounded-xl">
      <p class="text-[10px] uppercase tracking-widest text-outline font-bold mb-1">Benutzer</p>
      <p class="text-sm text-on-surface-variant font-body">{config?.user ?? '—'}</p>
    </div>
  </div>

  <!-- Bundesland & Holidays Section -->
  <div class="bg-surface-container-highest p-4 rounded-xl mb-4 space-y-4">
    <h3 class="text-[11px] uppercase tracking-[0.2em] text-outline font-bold">Bundesland & Ferien</h3>
    
    <div>
      <label class="block text-[10px] uppercase tracking-widest text-outline font-bold mb-2">Bundesland</label>
      <select 
        value={settings.bundesland ?? ''} 
        onchange={handleBundeslandChange}
        class="w-full bg-surface-container-low border-none rounded-lg px-4 py-3 text-on-surface"
      >
        <option value="">Bitte wählen...</option>
        {#each Object.entries(BUNDESLAENDER) as [key, label]}
          <option value={key}>{label}</option>
        {/each}
      </select>
    </div>
    
    {#if settings.bundesland}
      <button
        onclick={refreshHolidays}
        class="w-full py-3 bg-surface-container-low text-on-surface font-headline font-bold rounded-xl active:scale-95 transition-transform"
      >
        Ferien jetzt aktualisieren
      </button>

      <!-- Status line -->
      {#if settings.holidaysFetchedAt}
        <p class="text-xs {settings.holidaysFetchResult === 'error' ? 'text-yellow-600' : 'text-outline'}">
          {settings.holidaysFetchResult === 'error' ? '⚠ Letzter Versuch fehlgeschlagen · ' : ''}Zuletzt: {new Date(settings.holidaysFetchedAt).toLocaleDateString('de-DE')}
          {#if settings.holidaysCount}
            · {settings.holidaysCount.public} Feiertage · {settings.holidaysCount.school} Ferientage
          {/if}
        </p>
      {/if}

      <!-- API holidays list (collapsible) -->
      {#if !loadingHolidays && holidays.filter(h => h.source === 'api').length > 0}
        <details class="text-xs">
          <summary class="cursor-pointer text-outline font-bold uppercase tracking-widest text-[10px] py-1">
            {holidays.filter(h => h.source === 'api').length} geladene Einträge
          </summary>
          <div class="mt-2 space-y-1 max-h-48 overflow-y-auto">
            {#each holidays.filter(h => h.source === 'api') as h (h._id)}
              <div class="flex items-center justify-between bg-surface-container-low px-3 py-2 rounded-lg">
                <div>
                  <span class="text-on-surface-variant">{h.name}</span>
                  <span class="ml-2 text-outline">{holidayDisplayDate(h)}</span>
                </div>
                <span class="text-[9px] uppercase tracking-widest text-outline border border-outline/20 rounded px-1.5 py-0.5">
                  {h.subtype === 'school' ? 'Ferien' : 'Feiertag'}
                </span>
              </div>
            {/each}
          </div>
        </details>
      {/if}

      <!-- Manual Holiday Form -->
      <div class="border-t border-outline-variant/30 pt-4">
        <p class="block text-[10px] uppercase tracking-widest text-outline font-bold mb-2">Manueller Eintrag</p>
        <div class="flex gap-2 mb-2">
          <input type="date" bind:value={manualDate}
            class="flex-1 bg-surface-container-low border-none rounded-lg px-4 py-2 text-on-surface text-sm" />
          <input type="text" bind:value={manualName} placeholder="Name"
            class="flex-1 bg-surface-container-low border-none rounded-lg px-4 py-2 text-on-surface text-sm" />
          <button onclick={addManual} disabled={!manualDate || !manualName}
            class="px-4 bg-primary text-on-primary rounded-lg text-sm font-bold disabled:opacity-50">
            +
          </button>
        </div>
      </div>

      <!-- Manual entries with inline edit -->
      {#if !loadingHolidays && holidays.filter(h => h.source === 'manual').length > 0}
        <div class="space-y-2">
          <p class="text-[10px] uppercase tracking-widest text-outline font-bold">Manuelle Einträge</p>
          {#each holidays.filter(h => h.source === 'manual') as holiday (holiday._id)}
            {#if editingHolidayId === holiday._id}
              <div class="flex gap-2 bg-surface-container-low p-2 rounded-lg">
                <input type="date" bind:value={editingHolidayDate}
                  class="flex-1 bg-surface-container-highest border-none rounded-lg px-3 py-1.5 text-on-surface text-sm" />
                <input type="text" bind:value={editingHolidayName} placeholder="Name"
                  class="flex-1 bg-surface-container-highest border-none rounded-lg px-3 py-1.5 text-on-surface text-sm" />
                <button onclick={() => saveEditHoliday(holiday)}
                  class="w-8 h-8 flex items-center justify-center text-primary">
                  <span class="material-symbols-outlined text-sm">check</span>
                </button>
                <button onclick={() => editingHolidayId = null}
                  class="w-8 h-8 flex items-center justify-center text-outline-variant">
                  <span class="material-symbols-outlined text-sm">close</span>
                </button>
              </div>
            {:else}
              <div class="flex items-center justify-between bg-surface-container-low p-3 rounded-lg">
                <div>
                  <p class="text-sm text-on-surface">{holiday.name}</p>
                  <p class="text-xs text-outline">{holidayDisplayDate(holiday)}</p>
                </div>
                <div class="flex gap-1">
                  <button onclick={() => startEditHoliday(holiday)}
                    class="w-8 h-8 flex items-center justify-center text-outline-variant hover:text-primary rounded-lg hover:bg-surface-container-highest transition-colors">
                    <span class="material-symbols-outlined text-sm">edit</span>
                  </button>
                  <button onclick={() => removeHolidayDate(holiday)}
                    class="w-8 h-8 flex items-center justify-center text-error-dim rounded-lg hover:bg-surface-container-highest transition-colors">
                    <span class="material-symbols-outlined text-sm">delete</span>
                  </button>
                </div>
              </div>
            {/if}
          {/each}
        </div>
      {/if}
    {/if}
  </div>

  <button
    onclick={() => goto('/setup')}
    class="w-full py-4 bg-gradient-to-br from-primary to-primary-container text-on-primary-container font-headline font-bold rounded-xl active:scale-95 transition-transform shadow-primary"
  >
    Verbindung ändern
  </button>

  <button
    onclick={runBackup}
    disabled={backupRunning}
    class="w-full mt-5 py-4 bg-surface-container-highest text-on-surface font-headline font-bold rounded-xl active:scale-95 transition-transform disabled:opacity-50"
  >
    {backupRunning ? 'Backup läuft…' : 'Backup jetzt starten'}
  </button>

  {#if backupRunning && !backupResult}
    <p class="mt-2 text-xs text-on-surface-variant">
      Das kann beim ersten Mal etwas dauern. Du kannst die Seite verlassen — das Backup läuft auf dem Server weiter.
    </p>
  {/if}

  {#if backupStatus && !backupResult}
    <div class="mt-4 p-4 rounded-xl {backupStatus.state === 'error' || backupStatus.state === 'aborted' ? 'bg-error-container text-on-error-container' : 'bg-surface-container-low text-on-surface'}">
      <p class="font-headline font-bold text-sm">
        Letztes Backup: {BACKUP_STATE_LABEL[backupStatus.state]}
      </p>
      {#if backupStatus.updatedAt}
        <p class="text-xs opacity-80">{backupStatus.state === 'running' ? 'Zuletzt aktiv' : 'Am'} {formatStamp(backupStatus.updatedAt)}</p>
      {/if}
      {#if backupStatus.log}
        <details class="mt-2 text-xs" open={backupStatus.state !== 'ok'}>
          <summary class="cursor-pointer">Protokoll</summary>
          <pre class="mt-2 font-mono whitespace-pre-wrap max-h-60 overflow-y-auto">{backupStatus.log}</pre>
        </details>
      {/if}
    </div>
  {/if}

  {#if backupResult}
    <div class="mt-4 p-4 rounded-xl {backupResult.ok ? 'bg-primary/10 text-primary' : 'bg-error-container text-on-error-container'}">
      <p class="font-headline font-bold text-sm mb-2">{backupResult.ok ? 'Backup erfolgreich' : 'Backup fehlgeschlagen'}</p>
      <pre class="text-xs font-mono whitespace-pre-wrap max-h-40 overflow-y-auto">{backupResult.log}</pre>
    </div>
  {/if}

  <input
    bind:this={importInput}
    type="file"
    accept=".json,application/json"
    onchange={importBackup}
    class="hidden"
  />

  <button
    onclick={() => importInput?.click()}
    disabled={importRunning}
    class="w-full mt-4 py-4 bg-surface-container-highest text-on-surface font-headline font-bold rounded-xl active:scale-95 transition-transform disabled:opacity-50"
  >
    {importRunning ? 'Import läuft…' : 'Backup importieren'}
  </button>
  <p class="text-xs text-outline mt-2">
    Spielt ein Backup-JSON wieder ein. Bestehende Einträge werden nie überschrieben.
  </p>
  <p class="text-xs text-outline mt-2">
    Backups vom Server sind verschlüsselt (.7z) — vorher mit 7-Zip und dem Backup-Kennwort entpacken.
  </p>

  {#if importResult}
    <div class="mt-4 p-4 rounded-xl {importResult.ok ? 'bg-primary/10 text-primary' : 'bg-error-container text-on-error-container'}">
      <p class="font-headline font-bold text-sm mb-2">{importResult.ok ? 'Import abgeschlossen' : 'Import fehlgeschlagen'}</p>
      <pre class="text-xs font-mono whitespace-pre-wrap max-h-40 overflow-y-auto">{importResult.log}</pre>
    </div>
  {/if}

  <!-- Schüler aus Datei wiederherstellen (v1.4) -->
  <button
    onclick={() => { showRestore = !showRestore; restoreResult = null; }}
    class="w-full mt-4 py-4 bg-surface-container-highest text-on-surface font-headline font-bold rounded-xl active:scale-95 transition-transform"
  >
    Schüler aus Datei wiederherstellen
  </button>

  {#if showRestore}
    <div class="mt-3 bg-surface-container-highest p-4 rounded-xl space-y-3">
      <p class="text-xs text-outline">
        Die ZIP-Datei, die beim Beenden des Unterrichts erstellt wurde, und ihr Kennwort.
      </p>
      <div>
        <label for="restore-file" class="block text-[10px] uppercase tracking-widest text-outline font-bold mb-1">Datei (.zip)</label>
        <input
          id="restore-file"
          type="file"
          accept=".zip,application/zip"
          onchange={(e) => { restoreFile = (e.target as HTMLInputElement).files?.[0] ?? null; restoreResult = null; }}
          class="w-full text-sm text-on-surface-variant"
        />
      </div>
      <div>
        <label for="restore-pw" class="block text-[10px] uppercase tracking-widest text-outline font-bold mb-1">Kennwort</label>
        <input
          id="restore-pw"
          type="password"
          autocomplete="off"
          bind:value={restorePassword}
          class="w-full bg-surface-container-low border-none rounded-lg px-4 py-3 text-on-surface"
        />
      </div>
      <button
        onclick={restoreStudent}
        disabled={restoreRunning || !restoreFile || !restorePassword}
        class="w-full py-3 bg-primary text-on-primary font-headline font-bold rounded-xl active:scale-95 transition-transform disabled:opacity-50"
      >
        {restoreRunning ? 'Wird wiederhergestellt…' : 'Wiederherstellen'}
      </button>
    </div>
  {/if}

  {#if restoreResult}
    <div class="mt-4 p-4 rounded-xl {restoreResult.ok ? 'bg-primary/10 text-primary' : 'bg-error-container text-on-error-container'}">
      <p class="font-headline font-bold text-sm mb-2">{restoreResult.ok ? 'Wiederhergestellt' : 'Wiederherstellen fehlgeschlagen'}</p>
      <pre class="text-xs font-mono whitespace-pre-wrap max-h-40 overflow-y-auto">{restoreResult.log}</pre>
    </div>
  {/if}
</div>
