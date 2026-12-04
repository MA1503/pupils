// src/lib/ids.ts
import { ulid } from 'ulid';
import { todayISO } from './date';

/** Extrahiert den ULID-Teil aus einer prefixed ID */
export function ulidOf(prefixedId: string): string {
  const parts = prefixedId.split(':');
  return parts[parts.length - 1];
}

/** "student:01HX..." */
export function studentId(): string {
  return `student:${ulid()}`;
}

/** "song:<studentUlid>:<songUlid>" */
export function songId(studentId: string, songUlid: string = ulid()): string {
  return `song:${ulidOf(studentId)}:${songUlid}`;
}

/**
 * "entry:<songUlid>:<invTimestamp>:<entryUlid>"
 * invTimestamp = (9999999999999 - Date.now()).toString().padStart(13,'0')
 * → ASC-Sort in allDocs liefert neueste Einträge ZUERST
 */
export function entryId(songId: string): string {
  const inv = (9999999999999 - Date.now()).toString().padStart(13, '0');
  return `entry:${ulidOf(songId)}:${inv}:${ulid()}`;
}

export function now(): string {
  return new Date().toISOString();
}

export function today(): string {
  return todayISO(); // lokal, nicht UTC — sonst bekommen Einträge zwischen 0 und 2 Uhr das Datum von gestern
}

/** Zufällige ID ohne Zeitbezug. crypto.getRandomValues — randomUUID gibt es über http://IP:8099 nicht (kein Secure Context). */
export function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

/** Wie entryId, aber mit vorgegebenem Zeitpunkt (für die Wiederaufnahme, Teil D) */
export function entryIdAt(songId: string, isoDateTime: string | undefined, fallbackDate?: string): string {
  let t = typeof isoDateTime === 'string' ? Date.parse(isoDateTime) : NaN;
  if (!Number.isFinite(t) && typeof fallbackDate === 'string') {
    // Reines Datum mittags lokal — wie überall in der App
    t = Date.parse(fallbackDate.length === 10 ? fallbackDate + 'T12:00:00' : fallbackDate);
  }
  if (!Number.isFinite(t) || t < 0 || t > 9999999999999) t = Date.now();
  const inv = (9999999999999 - Math.floor(t)).toString().padStart(13, '0');
  return `entry:${ulidOf(songId)}:${inv}:${ulid()}`;
}
