const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9000;
const LOCK = '/tmp/backup-running.lock';
const LOG  = '/tmp/backup-last.log';
const LAST_LOG = '/data/backup-last.log';          // schreibt backup.sh selbst (auch Cron)
const FLOCK = '/tmp/pupils-backup.flock';           // dieselbe Sperre wie in backup.sh
const MAX_LOG_CHARS = 64 * 1024;
const COUCHDB_VERIFY_URL = 'http://127.0.0.1:5984/pupils/';
const COUCHDB_COMPACT_URL = 'http://127.0.0.1:5984/pupils/_compact';
const MAX_BODY = 25 * 1024 * 1024;      // wie client_max_body_size in nginx
const MAX_UNPACK = 20 * 1024 * 1024;    // daten.json höchstens 20 MB
const EXPORT_FILES = ['daten.json', 'uebersicht.html'];

if (fs.existsSync(LOCK)) {
  const pid = Number(fs.readFileSync(LOCK, 'utf8'));
  try { process.kill(pid, 0); } catch { fs.unlinkSync(LOCK); }
}

async function verifyAuth(authHeader) {
  if (!authHeader || !authHeader.startsWith('Basic ')) return false;
  try {
    const res = await fetch(COUCHDB_VERIFY_URL, { headers: { Authorization: authHeader } });
    return res.status === 200;
  } catch { return false; }
}

function runBackup() {
  return new Promise((resolve) => {
    const out = fs.openSync(LOG, 'w');
    const proc = spawn('/bin/bash', ['/app/backup.sh'], { stdio: ['ignore', out, out] });
    proc.on('exit', (code) => {
      fs.closeSync(out);
      resolve(code ?? 1);
    });
  });
}

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** Body mit Größengrenze lesen */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let failed = false;
    req.on('data', (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > limit) {
        failed = true;
        reject(new HttpError(413, 'Die Datei ist zu groß.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => { if (!failed) resolve(Buffer.concat(chunks)); });
    req.on('error', (e) => { if (!failed) { failed = true; reject(e); } });
  });
}

async function readJson(req) {
  const buf = await readBody(req, MAX_BODY);
  try {
    const data = JSON.parse(buf.toString('utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('kein Objekt');
    return data;
  } catch {
    throw new HttpError(400, 'Ungültige Anfrage.');
  }
}

/** Temporäres Verzeichnis nur unter /tmp, nie unter /data/backups (wird zu Filen synchronisiert) */
function makeTmpDir() {
  return fs.mkdtempSync('/tmp/pupils-api-');
}

/**
 * 7zz ohne Shell aufrufen (Argument-Array), stdin geschlossen.
 * stdout wird mit Größengrenze gesammelt; Kennwörter erscheinen nie im Log.
 */
function run7zz(args, maxStdout = 1024 * 1024) {
  return new Promise((resolve) => {
    const proc = spawn('7zz', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const out = [];
    let outSize = 0;
    let tooBig = false;
    proc.stdout.on('data', (chunk) => {
      if (tooBig) return;
      outSize += chunk.length;
      if (outSize > maxStdout) {
        tooBig = true;
        proc.kill('SIGKILL');
        return;
      }
      out.push(chunk);
    });
    proc.stderr.on('data', () => {});   // verwerfen — könnte Dateinamen enthalten, nie Kennwörter loggen
    proc.on('error', () => resolve({ code: 1, stdout: Buffer.alloc(0), tooBig }));
    proc.on('close', (code) => resolve({ code: code ?? 1, stdout: Buffer.concat(out), tooBig }));
  });
}

async function handleCompact(req, res) {
  const pw = process.env.COUCHDB_PASSWORD || '';
  const r = await fetch(COUCHDB_COMPACT_URL, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`admin:${pw}`).toString('base64'),
      'Content-Type': 'application/json'
    }
  });
  const body = await r.text();
  if (r.status === 202 || r.status === 200) {
    res.writeHead(r.status, { 'Content-Type': 'application/json' });
    return res.end(body);
  }
  return sendText(res, 502, 'Kompaktierung auf dem Server fehlgeschlagen.');
}

async function handleExport(req, res) {
  const data = await readJson(req);
  const password = data.password;
  const files = data.files;
  if (typeof password !== 'string' || password.length < 8) {
    throw new HttpError(400, 'Das Kennwort muss mindestens 8 Zeichen lang sein.');
  }
  if (!files || typeof files !== 'object' || Array.isArray(files)) {
    throw new HttpError(400, 'Ungültige Anfrage.');
  }
  const names = Object.keys(files);
  if (names.length !== EXPORT_FILES.length || !EXPORT_FILES.every(n => typeof files[n] === 'string')) {
    throw new HttpError(400, 'Ungültige Anfrage: erwartet werden genau daten.json und uebersicht.html.');
  }

  const tmp = makeTmpDir();
  try {
    for (const name of EXPORT_FILES) {
      fs.writeFileSync(path.join(tmp, name), files[name], { mode: 0o600 });
    }
    const zip = path.join(tmp, 'export.zip');
    const r = await run7zz([
      'a', '-tzip', '-mem=AES256', `-p${password}`, '-bso0', '-bsp0',
      zip, path.join(tmp, 'daten.json'), path.join(tmp, 'uebersicht.html')
    ]);
    if (r.code !== 0 || !fs.existsSync(zip)) {
      throw new HttpError(500, 'Die ZIP-Datei konnte nicht erstellt werden.');
    }
    const buf = fs.readFileSync(zip);
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': buf.length });
    res.end(buf);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function handleUnpack(req, res) {
  const data = await readJson(req);
  const password = data.password;
  const zipBase64 = data.zipBase64;
  if (typeof password !== 'string' || password === '' || typeof zipBase64 !== 'string' || zipBase64 === '') {
    throw new HttpError(400, 'Bitte Datei und Kennwort angeben.');
  }
  const tmp = makeTmpDir();
  try {
    const zip = path.join(tmp, 'in.zip');
    fs.writeFileSync(zip, Buffer.from(zipBase64, 'base64'), { mode: 0o600 });
    // Nur daten.json nach stdout — nichts wird auf die Platte entpackt
    const r = await run7zz(['x', '-so', `-p${password}`, zip, 'daten.json'], MAX_UNPACK);
    if (r.tooBig) throw new HttpError(400, 'Die Exportdatei ist zu groß.');
    if (r.code !== 0 || r.stdout.length === 0) {
      throw new HttpError(400, 'Falsches Kennwort oder keine Pupils-Exportdatei.');
    }
    try {
      JSON.parse(r.stdout.toString('utf8'));
    } catch {
      throw new HttpError(400, 'Falsches Kennwort oder keine Pupils-Exportdatei.');
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(r.stdout);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function handleBackup(req, res) {
  if (fs.existsSync(LOCK)) {
    return sendText(res, 409, 'Backup läuft bereits.');
  }
  fs.writeFileSync(LOCK, String(process.pid));
  try {
    const code = await runBackup();
    const log = fs.readFileSync(LOG, 'utf8');
    sendText(res, code === 0 ? 200 : 500, log);
  } finally {
    try { fs.unlinkSync(LOCK); } catch {}
  }
}

/** Läuft gerade ein Backup? flock -n auf dieselbe Datei wie backup.sh; 75 = belegt */
function backupLocked() {
  return new Promise((resolve) => {
    const proc = spawn('flock', ['-n', '-E', '75', FLOCK, 'true'], { stdio: 'ignore' });
    proc.on('error', () => resolve(false));
    proc.on('exit', (code) => resolve(code === 75));
  });
}

/** Stand des letzten Backups — auch wenn die App beim Warten aufgegeben hat */
async function handleBackupStatus(req, res) {
  const running = await backupLocked();
  let log = '';
  let updatedAt = null;
  try {
    const st = fs.statSync(LAST_LOG);
    updatedAt = st.mtime.toISOString();
    log = fs.readFileSync(LAST_LOG, 'utf8');
    if (log.length > MAX_LOG_CHARS) log = '…\n' + log.slice(-MAX_LOG_CHARS);
  } catch { /* noch nie gelaufen */ }
  let state = 'none';
  if (running) state = 'running';
  else if (/=== Backup Ende: OK/.test(log)) state = 'ok';
  else if (/=== Backup Ende: FEHLER/.test(log)) state = 'error';
  else if (log) state = 'aborted';   // kein Ende-Eintrag, keine Sperre → z. B. Neustart
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ state, updatedAt, log }));
}

const ROUTES = {
  '/backup': handleBackup,
  '/backup-status': handleBackupStatus,
  '/compact': handleCompact,
  '/export': handleExport,
  '/unpack': handleUnpack
};

const server = http.createServer(async (req, res) => {
  const handler = req.method === 'POST' ? ROUTES[req.url] : undefined;
  if (!handler) {
    res.writeHead(404); return res.end();
  }
  if (!(await verifyAuth(req.headers.authorization))) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic' }); return res.end('unauthorized');
  }
  try {
    await handler(req, res);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    const msg = e instanceof HttpError ? e.message : 'Interner Fehler.';
    if (!(e instanceof HttpError)) console.error(`[api] ${req.url}: ${e && e.message ? e.message : e}`);
    if (!res.headersSent) sendText(res, status, msg);
    else res.end();
  }
});

server.listen(PORT, '127.0.0.1', () => console.log(`[api] listening on 127.0.0.1:${PORT}`));
