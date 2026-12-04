// src/lib/db.ts
import PouchDB from 'pouchdb-browser';
import PouchFind from 'pouchdb-find';
PouchDB.plugin(PouchFind);

let local: PouchDB.Database | null = null;
let syncHandler: PouchDB.Replication.Sync<object> | null = null;

export function getLocal(): PouchDB.Database {
  if (!local) local = new PouchDB('pupils', { auto_compaction: true });
  return local;
}

/** Alte Revisionen (z. B. mit früheren Namen) aus der lokalen IndexedDB entfernen */
export async function compactLocal(): Promise<void> {
  await getLocal().compact();
}

// --------------- Sync-Status-Emitter ---------------
import type { SyncStatus } from './types';

type StatusListener = (s: SyncStatus, detail?: unknown) => void;
const listeners = new Set<StatusListener>();

export function onSyncStatus(cb: StatusListener): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function emit(s: SyncStatus, d?: unknown) {
  listeners.forEach(l => l(s, d));
}

// --------------- Config in localStorage ---------------
const CONFIG_KEY = 'pupilsConfig';

export function loadConfig(): { url: string; user: string; pass: string } | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveConfig(url: string, user: string, pass: string) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ url, user, pass }));
}

export function clearConfig() {
  localStorage.removeItem(CONFIG_KEY);
}

// --------------- Sync starten/stoppen ---------------
/** Remote-DB mit Basic-Auth — gemeinsam für startSync und pushToServer */
function createRemote(remoteUrl: string, user: string, pass: string): PouchDB.Database {
  return new PouchDB(remoteUrl, {
    fetch: (url, opts) => {
      const options = opts ?? {};
      const headers = new Headers(options.headers as HeadersInit | undefined);
      headers.set('Authorization', 'Basic ' + btoa(`${user}:${pass}`));
      return fetch(url as RequestInfo, { ...options, headers });
    }
  });
}

export function startSync(remoteUrl: string, user: string, pass: string) {
  stopSync();
  const remote = createRemote(remoteUrl, user, pass);

  syncHandler = getLocal()
    .sync(remote, { live: true, retry: true })
    .on('active',  ()  => emit('active'))
    .on('paused',  (e) => emit(e ? 'error' : 'paused', e))
    .on('denied',  (e) => emit('denied', e))
    .on('error',   (e) => emit('error', e));
}

/**
 * Einmalige Replikation lokal → Server (z. B. nach dem Anonymisieren, bevor der Server kompaktiert).
 * true bei Erfolg; false bei Fehler, Timeout oder fehlender Konfiguration.
 */
export async function pushToServer(timeoutMs = 30000): Promise<boolean> {
  const cfg = loadConfig();
  if (!cfg) return false;
  let rep: PouchDB.Replication.Replication<object> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const remote = createRemote(cfg.url, cfg.user, cfg.pass);
    rep = getLocal().replicate.to(remote);
    const timeout = new Promise<'timeout'>(resolve => { timer = setTimeout(() => resolve('timeout'), timeoutMs); });
    const result = await Promise.race([rep.then(r => r), timeout]);
    if (result === 'timeout') {
      rep.cancel();
      return false;
    }
    // Einzelne abgelehnte Dokumente (doc_write_failures) zählen als Fehler
    return result.ok !== false && !(result.doc_write_failures > 0);
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function stopSync() {
  syncHandler?.cancel();
  syncHandler = null;
}

/** Verbindungstest beim Setup — wirft bei Fehler */
export async function testConnection(url: string, user: string, pass: string): Promise<void> {
  // URL endet auf /pupils — wir testen /_session am CouchDB-Root
  const base = url.replace(/\/[^/]+$/, '');
  const resp = await fetch(`${base}/_session`, {
    headers: { Authorization: 'Basic ' + btoa(`${user}:${pass}`) }
  });
  if (resp.status === 401) throw new Error('401: Falscher Benutzername oder Passwort');
  if (!resp.ok) throw new Error(`${resp.status}: Server nicht erreichbar`);
  let data: { ok?: boolean; userCtx?: { name: string } };
  try {
    data = await resp.json();
  } catch {
    throw new Error('Keine gültige CouchDB-Antwort — URL korrekt? (erwartet: http://host:5984/datenbankname)');
  }
  if (!data?.ok && !data?.userCtx?.name) {
    throw new Error('Authentifizierung fehlgeschlagen');
  }
}
