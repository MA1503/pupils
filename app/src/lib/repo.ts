// src/lib/repo.ts
import { getLocal, compactLocal, pushToServer, loadConfig } from './db';
import { ulid, monotonicFactory } from 'ulid';
import { studentId, songId, entryId, entryIdAt, now, today, ulidOf } from './ids';
import { todayISO } from './date';
import type {
  Student, Song, Entry, Billing, BillingCard, BillingContract, QueuedCard, GeneralEntry,
  Charge, Schedule, MakeupSlot, AnonSong, StudentExport
} from './types';

async function putLatest<T extends { _id: string; _rev?: string }>(
  db: PouchDB.Database,
  doc: T
): Promise<PouchDB.Core.Response> {
  const latest = await db.get(doc._id);
  return db.put({ ...doc, _rev: latest._rev });
}

// ---- Students ----

export async function listStudents(includeArchived = false): Promise<Student[]> {
  const result = await getLocal().allDocs<Student>({
    startkey: 'student:',
    endkey: 'student:\ufff0',
    include_docs: true
  });
  return result.rows
    .map(r => r.doc!)
    .filter(d => includeArchived || !isPaused(d));
}

/** Pausiert = archiviert oder geplantes Pausendatum erreicht (auch wenn der Sweep im Layout noch nicht lief) */
export function isPaused(student: Student, onDate: string = todayISO()): boolean {
  return !!student.archived || (!!student.pausedFrom && student.pausedFrom <= onDate);
}

/** Nachholtermine ab einem Datum, chronologisch. index = Position in student.makeupDates (zum Löschen) */
export function upcomingMakeups(
  student: Student,
  fromISO: string = todayISO()
): Array<{ index: number; date: string; time?: string }> {
  return (student.makeupDates ?? [])
    .map((entry, index) => ({
      index,
      date: typeof entry === 'string' ? entry : entry.date,
      time: typeof entry === 'string' ? undefined : entry.time
    }))
    .filter(m => m.date >= fromISO)
    .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
}

export async function getStudent(id: string): Promise<Student> {
  return getLocal().get<Student>(id);
}

export async function createStudent(data: Omit<Student, '_id' | '_rev' | 'type' | 'createdAt' | 'updatedAt'>): Promise<Student> {
  const doc: Student = {
    _id: studentId(),
    type: 'student',
    createdAt: now(),
    updatedAt: now(),
    ...data
  };
  await getLocal().put(doc);
  return doc;
}

export async function updateStudent(student: Student, changes: Partial<Student>): Promise<Student> {
  const updated = { ...student, ...changes, updatedAt: now() };
  const result = await putLatest(getLocal(), updated);
  return { ...updated, _rev: result.rev };
}

export async function archiveStudent(student: Student): Promise<void> {
  await putLatest(getLocal(), { ...student, archived: true, updatedAt: now() });
}

// ---- Songs ----

export async function listSongs(sid: string): Promise<Song[]> {
  const ulidPart = ulidOf(sid);
  const result = await getLocal().allDocs<Song>({
    startkey: `song:${ulidPart}:`,
    endkey: `song:${ulidPart}:\ufff0`,
    include_docs: true
  });
  return result.rows
    .map(r => r.doc!)
    .filter(d => !d.archived)
    .reverse();
}

export async function createSong(sid: string, title: string): Promise<Song> {
  const doc: Song = {
    _id: songId(sid),
    type: 'song',
    studentId: sid,
    title,
    createdAt: now()
  };
  await getLocal().put(doc);
  return doc;
}

export async function updateSong(song: Song, changes: Partial<Song>): Promise<Song> {
  const updated = { ...song, ...changes };
  const result = await putLatest(getLocal(), updated);
  return { ...updated, _rev: result.rev };
}

export async function archiveSong(song: Song): Promise<void> {
  await putLatest(getLocal(), { ...song, archived: true });
}

// ---- Entries ----

export async function listEntries(sId: string): Promise<Entry[]> {
  // sId ist die Song._id, z.B. "song:01HX...:01HY..."
  // Entry-Prefix nutzt nur den ULID-Teil des Song-IDs (letzter Part)
  const ulidPart = ulidOf(sId);
  const result = await getLocal().allDocs<Entry>({
    startkey: `entry:${ulidPart}:`,
    endkey: `entry:${ulidPart}:\ufff0`,
    include_docs: true
  });
  // Bereits neueste zuerst durch inverted Timestamp in der ID
  return result.rows.map(r => r.doc!);
}

export async function createEntry(sId: string, studentId: string): Promise<Entry> {
  const doc: Entry = {
    _id: entryId(sId),
    type: 'entry',
    songId: sId,
    studentId,
    entryDate: today(),
    text: '',
    createdAt: now(),
    updatedAt: now()
  };
  await getLocal().put(doc);
  return doc;
}

export async function updateEntry(entry: Entry, text: string, remark?: string, entryDate?: string): Promise<Entry> {
  const updated: Entry = {
    ...entry,
    text,
    remark: remark !== undefined ? remark : entry.remark,
    entryDate: entryDate ?? entry.entryDate,
    updatedAt: now()
  };
  const result = await putLatest(getLocal(), updated);
  return { ...updated, _rev: result.rev };
}

export async function deleteEntry(entry: Entry): Promise<void> {
  const db = getLocal();
  const latest = await db.get(entry._id);
  await db.remove(entry._id, latest._rev);
}

// ---- Bibliothek ----

export async function listAllSongs(): Promise<Song[]> {
  const result = await getLocal().allDocs<Song>({
    startkey: 'song:',
    endkey: 'song:\ufff0',
    include_docs: true
  });
  return result.rows
    .map(r => r.doc!)
    .filter(d => d && !d.archived)
    .sort((a, b) => a.title.localeCompare(b.title, 'de'));
}

// ---- Suche ----

export function searchStudents(students: Student[], query: string): Student[] {
  const q = query.toLowerCase().trim();
  if (!q) return students;
  return students.filter(s => s.name.toLowerCase().includes(q));
}

// ---- Billing ----

/**
 * Bucht eine reguläre Stunde auf das Abrechnungsmodell
 * Nur bei card oder contract
 */
export async function chargeLesson(student: Student): Promise<Student> {
  if (!student.billing || student.billing.type === 'free') {
    return student;
  }
  
  const charge = { date: today(), source: 'regular' as const };
  
  const updatedBilling: Billing = {
    ...student.billing,
    charges: [...(student.billing.charges || []), charge]
  };
  
  return updateStudent(student, { billing: updatedBilling });
}

/**
 * Fügt ein Nachholtermin-Datum hinzu
 */
export async function addMakeupDate(student: Student, slot: { date: string; time?: string }): Promise<Student> {
  const entry: import('./types').MakeupSlot | string = slot.time ? slot : slot.date;
  const updatedMakeupDates = [...(student.makeupDates || []), entry];
  return updateStudent(student, { makeupDates: updatedMakeupDates });
}

/**
 * Wechselt das Abrechnungsmodell
 * Schiebt altes billing in billingHistory
 */
export async function switchBilling(student: Student, newBilling: Billing): Promise<Student> {
  const updatedHistory = [...(student.billingHistory || [])];
  if (student.billing && student.billing.type !== 'free') {
    // Vorgemerkte Karten gehören nur an die aktuelle Karte, nie in den Verlauf
    const old = { ...student.billing };
    if (old.type === 'card') delete old.queued;
    updatedHistory.push({ ...old, endedAt: today() });
  }

  return updateStudent(student, {
    billing: newBilling,
    billingHistory: updatedHistory
  });
}

/**
 * Reststunden einer Karte: aktuelle Karte und Summe der vorgemerkten Karten.
 * Für andere Modelle { current: 0, queued: 0 }.
 */
export function cardRemaining(billing: Billing | undefined): { current: number; queued: number } {
  if (!billing || billing.type !== 'card') return { current: 0, queued: 0 };
  return {
    current: billing.size - (billing.charges?.length ?? 0),
    queued: (billing.queued ?? []).reduce((sum, q) => sum + q.size, 0)
  };
}

/**
 * Neue Karte kaufen (v1.4). Sie kommt immer hinten an `queued` — die Kaufreihenfolge bleibt.
 * Ist die aktuelle Karte voll, wird sofort die ERSTE vorgemerkte Karte zur aktuellen
 * (nicht zwingend die eben gekaufte). `started` ist dann diese Karte, sonst null.
 */
export async function buyCard(
  student: Student,
  size: number,
  boughtAt: string
): Promise<{ student: Student; started: QueuedCard | null }> {
  if (student.billing?.type !== 'card') return { student, started: null };
  const card: BillingCard = student.billing;
  const queued: QueuedCard[] = [...(card.queued ?? []), { id: ulid(), size, boughtAt }];

  if (card.size - (card.charges?.length ?? 0) <= 0) {
    const [q, ...rest] = queued;
    const updated = await switchBilling(student, {
      type: 'card', id: q.id, size: q.size, boughtAt: q.boughtAt, charges: [], queued: rest
    });
    return { student: updated, started: q };
  }

  const updated = await updateStudent(student, { billing: { ...card, queued } });
  return { student: updated, started: null };
}

/**
 * Zählt, was die Lehrerin sieht — für den Lösch-Dialog: sichtbare Songs, deren Notizen
 * und die Allgemein-Notizen. (Die Kaskade löscht trotzdem alles, auch Archiviertes.)
 */
export async function countStudentData(student: Student): Promise<{ songs: number; entries: number }> {
  const db = getLocal();
  const songs = await listSongs(student._id);
  let entries = student.generalNotes?.length ?? 0;
  for (const song of songs) {
    const songUlid = ulidOf(song._id);
    const e = await db.allDocs({ startkey: `entry:${songUlid}:`, endkey: `entry:${songUlid}:\ufff0` });
    entries += e.rows.length;
  }
  return { songs: songs.length, entries };
}

type Deletion = { _id: string; _rev: string; _deleted: true };

/**
 * Alle Löschungen für einen Schüler: Schüler, Songs (auch archivierte) und Einträge —
 * jeweils die Gewinner-Revision UND jede Konflikt-Revision. Sonst rückt nach dem Löschen
 * die Verlierer-Fassung (z. B. von einem zweiten Gerät) nach und der Schüler steht wieder da.
 * Ein bereits gelöschtes Schüler-Dokument (404 bei einem Wiederholungsversuch) gilt als erledigt.
 */
async function collectStudentDeletions(student: Student): Promise<Deletion[]> {
  const db = getLocal();
  const ulidPart = ulidOf(student._id);
  const seen = new Set<string>();
  const entryDels: Deletion[] = [];
  const songDels: Deletion[] = [];
  const studentDels: Deletion[] = [];

  function add(list: Deletion[], id: string, rev: string) {
    const key = `${id}@${rev}`;
    if (seen.has(key)) return;
    seen.add(key);
    list.push({ _id: id, _rev: rev, _deleted: true });
  }
  function addRow(list: Deletion[], row: { id: string; value: { rev: string }; doc?: { _conflicts?: string[] } | null }) {
    add(list, row.id, row.value.rev);
    for (const c of row.doc?._conflicts ?? []) add(list, row.id, c);
  }

  const songs = await db.allDocs({
    startkey: `song:${ulidPart}:`, endkey: `song:${ulidPart}:\ufff0`, include_docs: true, conflicts: true
  });
  for (const row of songs.rows) {
    const songUlid = ulidOf(row.id);
    const e = await db.allDocs({
      startkey: `entry:${songUlid}:`, endkey: `entry:${songUlid}:\ufff0`, include_docs: true, conflicts: true
    });
    for (const er of e.rows) addRow(entryDels, er);
    addRow(songDels, row);
  }

  // Einträge, deren Song schon gelöscht ist (teilweise Löschung bei einem früheren Versuch),
  // sind über das Song-Präfix nicht mehr auffindbar — über studentId einsammeln.
  const allEntries = await db.allDocs<Entry>({
    startkey: 'entry:', endkey: 'entry:\ufff0', include_docs: true, conflicts: true
  });
  for (const er of allEntries.rows) {
    if (er.doc?.studentId === student._id) addRow(entryDels, er);
  }

  try {
    const latest = await db.get(student._id, { conflicts: true });
    add(studentDels, latest._id, latest._rev);
    for (const c of latest._conflicts ?? []) add(studentDels, latest._id, c);
  } catch (e) {
    if ((e as { status?: number }).status !== 404) throw e;
  }

  // Reihenfolge wie bisher: Einträge, Songs, zuletzt der Schüler
  return [...entryDels, ...songDels, ...studentDels];
}

/**
 * Löscht einen Schüler endgültig, samt aller Songs und Notizen (Kaskade).
 * Die Löschungen replizieren als Tombstones zur CouchDB und auf andere Geräte.
 * Konflikt-Revisionen werden mitgelöscht (v1.4).
 */
export async function deleteStudentCascade(student: Student): Promise<void> {
  const toDelete = await collectStudentDeletions(student);
  await getLocal().bulkDocs(toDelete);
}

/**
 * Räumt Songs und Einträge auf, deren Schüler gelöscht ist (v1.4.1).
 * Fall: Ein zweites Gerät hat offline noch eine Notiz geschrieben, während der Schüler
 * auf einem anderen Gerät anonymisiert wurde — die Notiz kommt später per Sync und hinge sonst
 * unsichtbar, mit Datum, für immer in Datenbank und Backups.
 * Nur bei reason „deleted" löschen, nie bei „missing": Während der Erstsynchronisierung
 * kann ein Song vor seinem Schüler ankommen.
 */
export async function cleanupOrphans(): Promise<number> {
  const db = getLocal();
  const status = new Map<string, boolean>(); // studentId → gelöscht?

  async function isDeleted(sid: string): Promise<boolean> {
    if (status.has(sid)) return status.get(sid)!;
    let deleted = false;
    try {
      await db.get(sid);
    } catch (e) {
      const err = e as { status?: number; reason?: string };
      deleted = err.status === 404 && err.reason === 'deleted';
    }
    status.set(sid, deleted);
    return deleted;
  }

  const dels: Deletion[] = [];
  function addRow(row: { id: string; value: { rev: string }; doc?: { _conflicts?: string[] } | null }) {
    dels.push({ _id: row.id, _rev: row.value.rev, _deleted: true });
    for (const c of row.doc?._conflicts ?? []) dels.push({ _id: row.id, _rev: c, _deleted: true });
  }

  const songs = await db.allDocs<Song>({ startkey: 'song:', endkey: 'song:\ufff0', include_docs: true, conflicts: true });
  for (const row of songs.rows) {
    if (row.doc?.studentId && (await isDeleted(row.doc.studentId))) addRow(row);
  }
  const entries = await db.allDocs<Entry>({ startkey: 'entry:', endkey: 'entry:\ufff0', include_docs: true, conflicts: true });
  for (const row of entries.rows) {
    if (row.doc?.studentId && (await isDeleted(row.doc.studentId))) addRow(row);
  }

  if (dels.length > 0) await db.bulkDocs(dels);
  return dels.length;
}

// ---- Unterricht beenden (v1.4, Teil C) ----

/** Ohne _rev/_conflicts — die Datei soll keine Datenbank-Interna enthalten */
function stripMeta<T extends object>(doc: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc)) {
    if (k === '_rev' || k === '_conflicts' || k === '_deleted' || k === '_attachments') continue;
    out[k] = v;
  }
  return out as T;
}

/** Alles zu einem Schüler für die Schülerdatei: Schüler, alle Songs (auch archivierte), alle Einträge */
export async function buildStudentExport(student: Student): Promise<StudentExport> {
  const db = getLocal();
  const fresh = await db.get<Student>(student._id);
  const ulidPart = ulidOf(student._id);
  const songRows = await db.allDocs<Song>({
    startkey: `song:${ulidPart}:`, endkey: `song:${ulidPart}:\ufff0`, include_docs: true
  });
  const songs: StudentExport['songs'] = [];
  for (const row of songRows.rows) {
    if (!row.doc) continue;
    const songUlid = ulidOf(row.id);
    const e = await db.allDocs<Entry>({
      startkey: `entry:${songUlid}:`, endkey: `entry:${songUlid}:\ufff0`, include_docs: true
    });
    songs.push({
      ...stripMeta(row.doc as Song),
      entries: e.rows.filter(r => !!r.doc).map(r => stripMeta(r.doc as Entry))
    });
  }
  return {
    format: 'pupils-student-export',
    version: 1,
    exportedAt: now(),
    student: stripMeta(fresh as Student),
    songs
  };
}

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtDay(d: string | undefined, weekday = false): string {
  if (!d) return '';
  const date = new Date(d.length === 10 ? d + 'T12:00:00' : d);
  if (isNaN(date.getTime())) return d;
  return date.toLocaleDateString('de-DE', weekday
    ? { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }
    : { day: '2-digit', month: '2-digit', year: 'numeric' });
}

const WEEKDAY_LONG = ['', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

function scheduleText(s: Student): string {
  const sch = s.schedule;
  if (sch && WEEKDAY_LONG[sch.weekday]) {
    const cadence =
      sch.cadence === 'biweekly-even' ? ' · alle zwei Wochen (gerade KW)' :
      sch.cadence === 'biweekly-odd' ? ' · alle zwei Wochen (ungerade KW)' : ' · wöchentlich';
    return `${WEEKDAY_LONG[sch.weekday]} ${sch.time}${cadence}`;
  }
  return s.lessonSlot || '—';
}

function billingHtml(b: Billing & { endedAt?: string }, current: boolean): string {
  if (b.type === 'card') {
    const used = b.charges?.length ?? 0;
    const head = `${b.size}er Karte${b.boughtAt ? ` · gekauft ${fmtDay(b.boughtAt)}` : ''} · ${used} von ${b.size}` +
      (!current && b.endedAt ? ` · beendet ${fmtDay(b.endedAt)}` : '') + (current ? ' (aktuell)' : '');
    const lines = (b.charges ?? []).map((ch, i) => {
      const n = `Stunde ${i + 1}`;
      if (ch.estimated) return `${n} · nachgetragen`;
      return `${fmtDay(ch.date, true)} · ${n}${ch.source === 'makeup' ? ' · Nachholstunde' : ''}`;
    }).reverse();
    const queued = current
      ? (b.queued ?? []).map(q => `<li>${esc(`${q.size}er Karte · gekauft ${fmtDay(q.boughtAt)} · noch nicht begonnen`)}</li>`).join('')
      : '';
    return `${queued}<li><strong>${esc(head)}</strong>${lines.length ? `<ul>${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}</li>`;
  }
  if (b.type === 'contract') {
    const head = `Festvertrag · seit ${fmtDay(b.startDate)}${b.monthlyRate ? ` · ${b.monthlyRate} € im Monat` : ''}` +
      (!current && b.endedAt ? ` · bis ${fmtDay(b.endedAt)}` : '') + (current ? ' (aktuell)' : '');
    const lines = (b.charges ?? []).map(ch => `${fmtDay(ch.date, true)}${ch.source === 'makeup' ? ' · Nachholstunde' : ''}`).reverse();
    return `<li><strong>${esc(head)}</strong>${lines.length ? `<ul>${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}</li>`;
  }
  return `<li>${esc('Frei (keine Abrechnung)')}${current ? ' (aktuell)' : ''}</li>`;
}

function noteHtml(date: string, text: string, remark?: string): string {
  return `<div class="note"><div class="date">${esc(fmtDay(date, true))}</div>` +
    `<div class="text">${esc(text)}</div>` +
    (remark ? `<div class="remark">${esc(remark)}</div>` : '') + '</div>';
}

/** Eigenständige, lesbare HTML-Übersicht (inline CSS, kein JS, keine externen Ressourcen). Jeder Text wird escaped. */
export function renderExportHtml(exp: StudentExport): string {
  const s = exp.student;
  const billingParts: string[] = [];
  if (s.billing) billingParts.push(billingHtml(s.billing, true));
  for (const h of [...(s.billingHistory ?? [])].reverse()) billingParts.push(billingHtml(h, false));

  const makeups = (s.makeupDates ?? [])
    .map(m => typeof m === 'string' ? { date: m, time: undefined as string | undefined } : m)
    .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))
    .map(m => `<li>${esc(fmtDay(m.date, true) + (m.time ? ` · ${m.time} Uhr` : ''))}</li>`);

  const general = [...(s.generalNotes ?? [])]
    .sort((a, b) => (b.entryDate + b.createdAt).localeCompare(a.entryDate + a.createdAt))
    .map(n => noteHtml(n.entryDate, n.text, n.remark));

  const songs = exp.songs.map(song => {
    const entries = song.entries.map(e => noteHtml(e.entryDate, e.text, e.remark)).join('');
    return `<section class="song"><h3>${esc(song.title)}${song.archived ? ' <span class="muted">(archiviert)</span>' : ''}</h3>` +
      (entries || '<p class="muted">Keine Notizen.</p>') + '</section>';
  }).join('');

  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(s.name)} · Unterrichtsübersicht</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #222; background: #fff; max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; line-height: 1.5; }
  h1 { font-size: 1.8em; margin: 0 0 4px; }
  h2 { font-size: 1.2em; margin: 32px 0 8px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
  h3 { font-size: 1.05em; margin: 20px 0 6px; }
  ul { margin: 4px 0; padding-left: 20px; }
  .muted { color: #777; font-weight: normal; }
  .note { border-left: 3px solid #e7a0b0; padding: 4px 0 4px 10px; margin: 8px 0; }
  .date { font-size: 0.85em; color: #777; }
  .text { white-space: pre-wrap; }
  .remark { white-space: pre-wrap; font-size: 0.9em; color: #555; margin-top: 2px; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 8px 0; }
  dt { color: #777; }
  dd { margin: 0; }
</style>
</head>
<body>
<h1>${esc(s.name)}</h1>
<p class="muted">Erstellt am ${esc(fmtDay(exp.exportedAt))} mit Pupils</p>

<h2>Unterricht</h2>
<dl>
  <dt>Termin</dt><dd>${esc(scheduleText(s as Student))}</dd>
  ${s.contractStart ? `<dt>Beginn</dt><dd>${esc(fmtDay(s.contractStart))}</dd>` : ''}
  ${s.tariff ? `<dt>Tarif</dt><dd>${esc(s.tariff)}</dd>` : ''}
</dl>

<h2>Abrechnung</h2>
${billingParts.length ? `<ul>${billingParts.join('')}</ul>` : '<p class="muted">Keine Abrechnung hinterlegt.</p>'}

<h2>Nachholtermine</h2>
${makeups.length ? `<ul>${makeups.join('')}</ul>` : '<p class="muted">Keine.</p>'}

<h2>Allgemeine Notizen</h2>
${general.length ? general.join('') : '<p class="muted">Keine.</p>'}

<h2>Lieder</h2>
${songs || '<p class="muted">Keine Lieder.</p>'}
</body>
</html>
`;
}

export type ReviewedSong = { anonId: string; title: string; notes: Array<{ text: string; remark?: string }> };

/**
 * Unterricht beenden: Liednotizen ohne Namen/Datum/Schülerbezug behalten, alles andere löschen.
 * Wiederholbar: gleiche anonIds → 409 beim zweiten Versuch zählt als Erfolg, keine Doppel.
 */
export async function anonymizeStudent(
  student: Student,
  reviewed: ReviewedSong[]
): Promise<{ serverReached: boolean; serverCompacted: boolean }> {
  const db = getLocal();

  // 1. Anonyme Liednotizen anlegen
  const anonDocs: AnonSong[] = [];
  for (const r of reviewed) {
    const notes = r.notes
      .map(n => {
        const text = (n.text ?? '').trim();
        const remark = (n.remark ?? '').trim();
        return remark ? { text, remark } : { text };
      })
      .filter(n => n.text !== '' || !!n.remark);
    if (notes.length === 0) continue;
    anonDocs.push({ _id: r.anonId, type: 'anonSong', title: r.title.trim(), notes });
  }
  if (anonDocs.length > 0) {
    const res = await db.bulkDocs(anonDocs);
    for (const r of res as Array<{ ok?: boolean; error?: unknown; status?: number; name?: string }>) {
      if (r.ok) continue;
      if (r.status === 409 || r.name === 'conflict') continue;   // existiert schon (früherer Versuch)
      throw new Error('Die Liednotizen konnten nicht gespeichert werden. Es wurde nichts gelöscht.');
    }
  }

  // 2. Alles zum Schüler löschen (inkl. Konflikt-Revisionen)
  const deletions = await collectStudentDeletions(student);
  if (deletions.length > 0) {
    const res = await db.bulkDocs(deletions);
    for (const r of res as Array<{ ok?: boolean; error?: unknown }>) {
      if (!r.ok) throw new Error('Nicht alles konnte gelöscht werden.');
    }
  }

  // 3. Alte Revisionen lokal entfernen
  try {
    await compactLocal();
  } catch (e) {
    console.error('Lokale Kompaktierung fehlgeschlagen:', e);
  }

  // 4. Löschungen zum Server, BEVOR dort kompaktiert wird
  const serverReached = await pushToServer();

  // 5. Server kompaktieren
  let serverCompacted = false;
  if (serverReached) {
    const cfg = loadConfig();
    if (cfg) {
      try {
        const res = await fetch('/api/compact', {
          method: 'POST',
          headers: { Authorization: 'Basic ' + btoa(`${cfg.user}:${cfg.pass}`) },
          signal: AbortSignal.timeout(30_000)
        });
        serverCompacted = res.ok;
      } catch {
        serverCompacted = false;
      }
    }
  }

  return { serverReached, serverCompacted };
}

export async function listAnonSongs(): Promise<AnonSong[]> {
  const result = await getLocal().allDocs<AnonSong>({
    startkey: 'anon:', endkey: 'anon:\ufff0', include_docs: true
  });
  return result.rows
    .map(r => r.doc!)
    .filter(d => d && d.type === 'anonSong' && typeof d.title === 'string' && Array.isArray(d.notes));
}

export async function deleteAnonSong(doc: AnonSong): Promise<void> {
  const db = getLocal();
  const latest = await db.get(doc._id);
  await db.remove(latest._id, latest._rev);
}

// ---- Wiederaufnahme aus der Schülerdatei (v1.4, Teil D) ----

const INVALID_EXPORT = 'Keine gültige Pupils-Exportdatei.';

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}
function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function cleanCharges(v: unknown): Charge[] {
  if (!Array.isArray(v)) return [];
  const out: Charge[] = [];
  for (const c of v) {
    if (!isObj(c)) continue;
    const date = str(c.date);
    if (date === undefined) continue;
    const charge: Charge = { date, source: c.source === 'makeup' ? 'makeup' : 'regular' };
    if (c.estimated === true) charge.estimated = true;
    out.push(charge);
  }
  return out;
}

function cleanBilling(v: unknown, current: boolean): (Billing & { endedAt?: string }) | undefined {
  if (!isObj(v)) return undefined;
  const endedAt = !current ? str(v.endedAt) : undefined;
  if (v.type === 'card') {
    const size = num(v.size);
    if (size === undefined) return undefined;
    const card: BillingCard & { endedAt?: string } = { type: 'card', size, charges: cleanCharges(v.charges) };
    const id = str(v.id); if (id !== undefined) card.id = id;
    const boughtAt = str(v.boughtAt); if (boughtAt !== undefined) card.boughtAt = boughtAt;
    if (current && Array.isArray(v.queued)) {
      const queued: QueuedCard[] = [];
      for (const q of v.queued) {
        if (!isObj(q)) continue;
        const qs = num(q.size), qb = str(q.boughtAt);
        if (qs === undefined || qb === undefined) continue;
        queued.push({ id: str(q.id) ?? ulid(), size: qs, boughtAt: qb });
      }
      if (queued.length) card.queued = queued;
    }
    if (endedAt !== undefined) card.endedAt = endedAt;
    return card;
  }
  if (v.type === 'contract') {
    const startDate = str(v.startDate);
    if (startDate === undefined) return undefined;
    const contract: BillingContract & { endedAt?: string } = { type: 'contract', startDate, charges: cleanCharges(v.charges) };
    const rate = num(v.monthlyRate); if (rate !== undefined) contract.monthlyRate = rate;
    if (endedAt !== undefined) contract.endedAt = endedAt;
    return contract;
  }
  if (v.type === 'free') return { type: 'free' };
  return undefined;
}

function cleanSchedule(v: unknown): Schedule | undefined {
  if (!isObj(v)) return undefined;
  const wd = num(v.weekday);
  const time = str(v.time);
  const cadence = v.cadence;
  if (wd === undefined || !Number.isInteger(wd) || wd < 1 || wd > 7 || time === undefined) return undefined;
  if (cadence !== 'weekly' && cadence !== 'biweekly-even' && cadence !== 'biweekly-odd') return undefined;
  return { weekday: wd as Schedule['weekday'], time, cadence };
}

/**
 * Schüler aus einer Schülerdatei neu anlegen. Die Datei ist fremde Eingabe:
 * nur bekannte Felder, keine _-Schlüssel, type fest, alles unter neuen IDs.
 */
export async function restoreStudentFromExport(exp: StudentExport): Promise<Student> {
  const raw = exp as unknown;
  if (!isObj(raw) || raw.format !== 'pupils-student-export' || raw.version !== 1 ||
      !isObj(raw.student) || typeof raw.student.name !== 'string' || raw.student.name.trim() === '' ||
      !Array.isArray(raw.songs)) {
    throw new Error(INVALID_EXPORT);
  }
  const rs = raw.student;
  const ts = now();
  const newStudentId = studentId();

  const student: Student = {
    _id: newStudentId,
    type: 'student',
    name: rs.name as string,
    lessonSlot: str(rs.lessonSlot) ?? '',
    contractStart: str(rs.contractStart) ?? '',
    tariff: str(rs.tariff) ?? '',
    archived: false,
    createdAt: str(rs.createdAt) ?? ts,
    updatedAt: ts
  };
  const schedule = cleanSchedule(rs.schedule);
  if (schedule) student.schedule = schedule;
  const billing = cleanBilling(rs.billing, true);
  if (billing) student.billing = billing;
  if (Array.isArray(rs.billingHistory)) {
    const hist = rs.billingHistory.map(h => cleanBilling(h, false)).filter((h): h is Billing & { endedAt?: string } => !!h);
    if (hist.length) student.billingHistory = hist;
  }
  if (Array.isArray(rs.makeupDates)) {
    const makeups: Array<string | MakeupSlot> = [];
    for (const m of rs.makeupDates) {
      if (typeof m === 'string') makeups.push(m);
      else if (isObj(m) && typeof m.date === 'string') {
        makeups.push(typeof m.time === 'string' ? { date: m.date, time: m.time } : { date: m.date });
      }
    }
    if (makeups.length) student.makeupDates = makeups;
  }
  if (Array.isArray(rs.generalNotes)) {
    const notes: GeneralEntry[] = [];
    for (const n of rs.generalNotes) {
      if (!isObj(n) || typeof n.text !== 'string') continue;
      const g: GeneralEntry = {
        id: ulid(),
        entryDate: str(n.entryDate) ?? today(),
        text: n.text,
        createdAt: str(n.createdAt) ?? ts,
        updatedAt: str(n.updatedAt) ?? ts
      };
      const remark = str(n.remark); if (remark !== undefined) g.remark = remark;
      notes.push(g);
    }
    if (notes.length) student.generalNotes = notes;
  }

  const docs: Array<Student | Song | Entry> = [student];
  // Songs in ursprünglicher Reihenfolge (ULID in der alten ID = Anlagezeit), neue IDs aufsteigend
  const nextUlid = monotonicFactory();
  const rawSongs = (raw.songs as unknown[]).filter(isObj)
    .map((s, i) => ({ s, i }))
    .sort((a, b) => {
      const ia = typeof a.s._id === 'string' ? ulidOf(a.s._id) : '';
      const ib = typeof b.s._id === 'string' ? ulidOf(b.s._id) : '';
      return ia === ib ? a.i - b.i : ia.localeCompare(ib);
    });
  for (const { s: rsong } of rawSongs) {
    if (typeof rsong.title !== 'string') continue;
    const newSongId = songId(newStudentId, nextUlid());
    const song: Song = {
      _id: newSongId,
      type: 'song',
      studentId: newStudentId,
      title: rsong.title,
      createdAt: str(rsong.createdAt) ?? ts
    };
    if (rsong.archived === true) song.archived = true;
    docs.push(song);
    if (!Array.isArray(rsong.entries)) continue;
    for (const re of rsong.entries) {
      if (!isObj(re) || typeof re.text !== 'string') continue;
      const entryDate = str(re.entryDate) ?? today();
      const createdAt = str(re.createdAt);
      const entry: Entry = {
        _id: entryIdAt(newSongId, createdAt, entryDate),
        type: 'entry',
        songId: newSongId,
        studentId: newStudentId,
        entryDate,
        text: re.text,
        createdAt: createdAt ?? ts,
        updatedAt: str(re.updatedAt) ?? ts
      };
      const remark = str(re.remark); if (remark !== undefined) entry.remark = remark;
      docs.push(entry);
    }
  }

  const res = await getLocal().bulkDocs(docs);
  for (const r of res as Array<{ ok?: boolean }>) {
    if (!r.ok) throw new Error('Wiederherstellen fehlgeschlagen.');
  }
  return student;
}

// ---- General Entries (embedded in Student) ----

export async function addGeneralEntry(student: Student, text: string, remark?: string): Promise<Student> {
  const entry: GeneralEntry = {
    id: ulid(),
    entryDate: today(),
    text,
    remark,
    createdAt: now(),
    updatedAt: now()
  };
  
  const updatedNotes = [...(student.generalNotes || []), entry];
  return updateStudent(student, { generalNotes: updatedNotes });
}

export async function updateGeneralEntry(student: Student, entryId: string, text: string, remark?: string): Promise<Student> {
  const updatedNotes = (student.generalNotes || []).map(e => 
    e.id === entryId 
      ? { ...e, text, remark, updatedAt: now() }
      : e
  );
  return updateStudent(student, { generalNotes: updatedNotes });
}

export async function deleteGeneralEntry(student: Student, entryId: string): Promise<Student> {
  const updatedNotes = (student.generalNotes || []).filter(e => e.id !== entryId);
  return updateStudent(student, { generalNotes: updatedNotes });
}
