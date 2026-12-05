#!/bin/bash
# Nächtliches Backup (supercronic) und „Backup jetzt starten" (api.js).
# Ausgabe erscheint in der App — kurz und deutsch halten. Kein set -x:
# das Backup-Kennwort darf nie ins Log.
set -euo pipefail

OPTIONS=/data/options.json
BACKUP_DIR=/data/backups
HA_BACKUP_DIR=/backup
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
LAST_LOG=/data/backup-last.log          # bleibt über Neustarts; App zeigt es an
FILEN_TIMEOUT="${FILEN_TIMEOUT:-30m}"   # hängt Filen, blockiert es nicht jedes weitere Backup
FILEN_HA_TIMEOUT="${FILEN_HA_TIMEOUT:-6h}"  # HA-Sicherungen sind groß (GB) — eigenes Limit

# --- 0. Sperre: Cron und Knopf dürfen nie gleichzeitig laufen ---
exec 9>/tmp/pupils-backup.flock
# -w 5: die Statusabfrage der App hält die Sperre kurz selbst
flock -w 5 9 || { echo "Backup läuft bereits."; exit 1; }

# Ab hier alles zusätzlich nach ${LAST_LOG} — egal ob Cron oder App startet.
# tee bekommt fd 9 nicht mit, sonst hielte es die Sperre fest.
exec > >(tee "${LAST_LOG}" 9>&-) 2>&1
TEE_PID=$!

WORK=""
FILEN_PID=""
BEAT_PID=""
finish() {
  local code=$?
  # Bei Abbruch (SIGTERM) laufendes Filen und Heartbeat mitnehmen
  if [[ -n "${FILEN_PID}" ]]; then kill "${FILEN_PID}" 2>/dev/null || true; fi
  if [[ -n "${BEAT_PID}" ]]; then kill "${BEAT_PID}" 2>/dev/null || true; fi
  if [[ -n "${WORK}" ]]; then rm -rf "${WORK}"; fi
  if [[ ${code} -ne 0 ]]; then
    echo "=== Backup Ende: FEHLER (exit ${code}) ==="
  fi
  # Sperre sofort freigeben, dann tee höchstens 10 s fertig schreiben lassen.
  # (Hält ein Überlebender die Pipe offen, nicht ewig warten.)
  exec >&- 2>&- 9>&-
  local i
  for i in $(seq 1 20); do
    kill -0 "${TEE_PID}" 2>/dev/null || break
    sleep 0.5
  done
}
trap finish EXIT
trap 'echo "Abgebrochen (Signal)."; exit 143' TERM INT

TS=$(date -u +%Y%m%dT%H%M%SZ)
echo "=== Backup Start: ${TS} ==="

# Optionen direkt aus options.json lesen (robust gegen HAOS-Template-Substitution)
opt() { jq -r --arg k "$1" '.[$k] // empty' "${OPTIONS}"; }
FILEN_EMAIL=$(opt filen_email)
FILEN_PASSWORD=$(opt filen_password)
BACKUP_PASSWORD=$(opt backup_password)
FILEN_REMOTE_DIR=$(jq -r '.filen_remote_dir // "/pupils-backups"' "${OPTIONS}")
FILEN_HA_REMOTE_DIR=$(jq -r '.filen_ha_remote_dir // "/pupils-ha-backups"' "${OPTIONS}")
MIRROR_HA_BACKUPS=$(jq -r 'if .mirror_ha_backups == true then "true" else "false" end' "${OPTIONS}")

mkdir -p "${BACKUP_DIR}"

# --- 1. Lokale Frist — läuft immer, auch ohne Kennwort ---
# -mtime +N trifft erst ab N+1 vollen Tagen → mit +28 ist eine Datei
# beim täglichen Lauf spätestens nach 29–30 Tagen weg.
MTIME_DAYS=$((RETENTION_DAYS - 2))
DELETED=$(find "${BACKUP_DIR}" -maxdepth 1 -type f \
  \( -name 'pupils-*.7z' -o -name 'pupils-*.json' \) \
  -mtime "+${MTIME_DAYS}" -print -delete | wc -l)
echo "Frist: ${DELETED} Datei(en) älter als ${RETENTION_DAYS} Tage gelöscht"

# --- 2. Ohne Kennwort keine Sicherung ---
if [[ -z "${BACKUP_PASSWORD}" ]]; then
  echo "FEHLER: Kein Backup-Kennwort gesetzt (Option backup_password). Es wird nichts gesichert und nichts hochgeladen."
  exit 1
fi

# --- 3. Filen-Zielordner prüfen (rclone sync löscht im Ziel alles, was lokal fehlt) ---
check_remote_dir() {
  local name="$1" dir="$2"
  if [[ -z "${dir}" ]]; then
    echo "FEHLER: Option ${name} ist leer. Abbruch, nichts hochgeladen."; exit 1
  fi
  if [[ "${dir}" != /* ]]; then
    echo "FEHLER: Option ${name} (\"${dir}\") muss mit / beginnen. Abbruch, nichts hochgeladen."; exit 1
  fi
  if [[ "${dir}" =~ ^/+$ ]]; then
    echo "FEHLER: Option ${name} darf nicht / sein (das wäre das ganze Filen-Konto). Abbruch, nichts hochgeladen."; exit 1
  fi
  if [[ "/${dir}/" == *"/../"* || "/${dir}/" == *"/./"* ]]; then
    echo "FEHLER: Option ${name} (\"${dir}\") darf kein . oder .. enthalten. Abbruch, nichts hochgeladen."; exit 1
  fi
}
strip_slash() { local d="$1"; while [[ "${d}" == */ ]]; do d="${d%/}"; done; printf '%s' "${d}"; }

check_remote_dir filen_remote_dir "${FILEN_REMOTE_DIR}"
FILEN_REMOTE_DIR=$(strip_slash "${FILEN_REMOTE_DIR}")
if [[ "${MIRROR_HA_BACKUPS}" == "true" ]]; then
  check_remote_dir filen_ha_remote_dir "${FILEN_HA_REMOTE_DIR}"
  FILEN_HA_REMOTE_DIR=$(strip_slash "${FILEN_HA_REMOTE_DIR}")
  if [[ "${FILEN_REMOTE_DIR}/" == "${FILEN_HA_REMOTE_DIR}/"* || "${FILEN_HA_REMOTE_DIR}/" == "${FILEN_REMOTE_DIR}/"* ]]; then
    echo "FEHLER: filen_remote_dir (${FILEN_REMOTE_DIR}) und filen_ha_remote_dir (${FILEN_HA_REMOTE_DIR}) sind gleich oder liegen ineinander. Abbruch, nichts hochgeladen."
    exit 1
  fi
fi

# --- 4. Server-Kompaktierung (Sicherheitsnetz: alte Fassungen mit Namen entfernen) ---
if curl -sf -o /dev/null -u "${COUCHDB_USER}:${COUCHDB_PASSWORD}" -X POST \
     -H 'Content-Type: application/json' "${COUCHDB_URL}/pupils/_compact"; then
  echo "Kompaktierung: gestartet"
else
  echo "Kompaktierung: fehlgeschlagen (kein Abbruch)"
fi

# --- 5. Altbestand: unverschlüsselte pupils-*.json einmalig umpacken ---
shopt -s nullglob
for json in "${BACKUP_DIR}"/pupils-*.json; do
  [[ -f "${json}" ]] || continue   # keine reguläre Datei → bleibt liegen, Schritt 8 stoppt den Upload
  sevenz="${json%.json}.7z"
  rm -f "${sevenz}" 2>/dev/null || true
  if 7zz a -t7z -mhe=on -p"${BACKUP_PASSWORD}" -bso0 -bsp0 "${sevenz}" "${json}" </dev/null \
     && touch -r "${json}" "${sevenz}" \
     && 7zz t -p"${BACKUP_PASSWORD}" -bso0 -bsp0 "${sevenz}" </dev/null; then
    rm -f "${json}"
    echo "Umgepackt: $(basename "${json}") → $(basename "${sevenz}")"
  else
    rm -f "${sevenz}" 2>/dev/null || true
    echo "WARNUNG: $(basename "${json}") konnte nicht umgepackt werden (bleibt liegen, kein Upload)"
  fi
done
shopt -u nullglob

# --- 6. Dump in ein temporäres Verzeichnis außerhalb von /data/backups ---
WORK=$(mktemp -d)
DUMP="${WORK}/pupils-${TS}.json"
ARCHIVE="${BACKUP_DIR}/pupils-${TS}.7z"

if ! curl -sf -u "${COUCHDB_USER}:${COUCHDB_PASSWORD}" \
     "${COUCHDB_URL}/pupils/_all_docs?include_docs=true" > "${DUMP}"; then
  echo "FEHLER: Dump von CouchDB fehlgeschlagen"
  exit 1
fi

DUMP="${DUMP}" node -e "
  const fs = require('fs');
  const j = JSON.parse(fs.readFileSync(process.env.DUMP, 'utf8'));
  if (!j.rows || j.rows.length === 0) {
    console.error('Backup leer oder ungültig!');
    process.exit(1);
  }
  console.log('Dump: ' + j.total_rows + ' Dokumente');
"

# --- 7. Verschlüsselt packen (AES-256, auch Dateinamen verschlüsselt) ---
rm -f "${ARCHIVE}"   # 7zz a würde ein vorhandenes Archiv sonst ergänzen
if ! 7zz a -t7z -mhe=on -p"${BACKUP_PASSWORD}" -bso0 -bsp0 "${ARCHIVE}" "${DUMP}" </dev/null \
   || ! 7zz t -p"${BACKUP_PASSWORD}" -bso0 -bsp0 "${ARCHIVE}" </dev/null; then
  rm -f "${ARCHIVE}"
  echo "FEHLER: Verschlüsseln oder Prüfen des Archivs fehlgeschlagen"
  exit 1
fi
rm -f "${DUMP}"
echo "Archiv: $(basename "${ARCHIVE}") (verschlüsselt, geprüft)"

# --- 8. Klartext-Sperre: nur pupils-*.7z darf hochgehen ---
STRAY=$(find "${BACKUP_DIR}" -mindepth 1 ! \( -type f -name 'pupils-*.7z' \) -printf '%P ' )
if [[ -n "${STRAY}" ]]; then
  echo "FEHLER: Unverschlüsselte Datei in /data/backups (${STRAY% }) — kein Upload."
  exit 1
fi

# --- 9. Upload: hochladen, dann bei Filen löschen, was lokal weg ist (siehe mirror_to_filen) ---
if [[ -z "${FILEN_EMAIL}" ]] || [[ -z "${FILEN_PASSWORD}" ]]; then
  echo "Upload: übersprungen (keine Filen-Zugangsdaten gesetzt)"
  if [[ "${MIRROR_HA_BACKUPS}" == "true" ]]; then
    echo "HA-Sicherungen: übersprungen (keine Filen-Zugangsdaten gesetzt)"
  fi
  echo "=== Backup Ende: OK ==="
  exit 0
fi

# Filen-Aufruf mit Zeitlimit. timeout beendet die ganze Prozessgruppe
# (auch den rclone-Kindprozess); fd 9 wird nicht vererbt, damit ein
# Überlebender die Sperre nicht festhält. stdin zu: nie auf Eingabe warten.
# Im Hintergrund + wait: so unterbricht ein SIGTERM sofort (sonst erst nach Filen).
filen_run() {   # $1 Zeitlimit, Rest: Filen-Befehl
  local limit="$1" rc=0
  shift
  # Die CLI überschreibt ihr Log, ohne es zu kürzen → vorher leeren, sonst Reste alter Läufe
  { : > /data/filen-cli/logs/latest.log; } 2>/dev/null || true   # fehlt logs/ → still
  # Zugangsdaten per Umgebung (nicht in der Prozessliste); --yes beantwortet
  # Bestätigungen wie bei „rm -p", --no-input lässt jede andere Rückfrage sofort
  # scheitern (Exit 2) statt zu warten.
  FILEN_CLI_EMAIL="${FILEN_EMAIL}" FILEN_CLI_PASSWORD="${FILEN_PASSWORD}" \
  timeout --kill-after=60 "${limit}" \
    filen \
      --config-dir /data/filen-cli \
      --skip-update \
      --yes --no-input \
      "$@" \
      </dev/null 9>&- 2>&1 &
  FILEN_PID=$!
  wait "${FILEN_PID}" || rc=$?
  FILEN_PID=""
  return "${rc}"
}
# Lebenszeichen alle 5 Min., damit im Log sichtbar ist, ab wann es hängt
# (sleep im Hintergrund + wait, damit kill auch den sleep beendet — sonst
# hielte er die Log-Pipe bis zu 5 Min. offen)
heartbeat_start() {
  ( sp=""; trap '[[ -n "${sp}" ]] && kill "${sp}" 2>/dev/null; exit 0' TERM
    n=0
    while :; do
      sleep 300 & sp=$!; wait "${sp}"
      kill -0 "$$" 2>/dev/null || exit 0   # Skript weg (z. B. SIGTERM) → nicht als Waise weiterschreiben
      n=$((n + 5)); echo "… Filen arbeitet noch (${n} Min.)"
    done
  ) 9>&- &
  BEAT_PID=$!
}
heartbeat_stop() {
  kill "${BEAT_PID}" 2>/dev/null || true
  wait "${BEAT_PID}" 2>/dev/null || true
  BEAT_PID=""
}
filen_error() {
  local what="$1" code="$2" limit="$3"
  if [[ "${code}" -eq 124 || "${code}" -eq 137 ]]; then
    echo "FEHLER: ${what} nach ${limit} abgebrochen (Zeitlimit — Filen hat nicht geantwortet)"
  else
    echo "FEHLER: ${what} fehlgeschlagen (exit ${code})"
  fi
  filen_log_tail
}
# Die Filen-CLI schreibt pro Lauf ein eigenes Debug-Log. Bei Fehlern das Ende
# davon zeigen — gefiltert: keine Zeilen mit Zugangsdaten, keine E-Mail-Adressen.
filen_log_tail() {
  local f=/data/filen-cli/logs/latest.log
  [[ -f "${f}" ]] || { echo "(kein Filen-Protokoll vorhanden)"; return 0; }
  # Leeres Muster würde bei grep -F alles treffen → Platzhalter, der nie vorkommt
  local pw1="${FILEN_PASSWORD:-\x01never\x01}" pw2="${BACKUP_PASSWORD:-\x01never\x01}"
  echo "--- Filen-Protokoll (Stand $(date -u -r "${f}" +%d.%m.\ %H:%M:%SZ), letzte Zeilen, gefiltert) ---"
  tail -n 40 "${f}" \
    | grep -vF -e "${pw1}" -e "${pw2}" \
    | grep -viE 'passw|key|token|secret|bearer|cookie|salt|master|private|auth|credential|session|mnemonic|recovery|kek|dek|hmac' \
    | sed -E -e 's/[[:alnum:]._%+-]+(@|%40)[[:alnum:].-]+\.[[:alpha:]]+/<e-mail>/g' \
             -e 's#[A-Za-z0-9+/_=-]{24,}#<…>#g' \
             -e 's/\[[0-9, ]{20,}\]/[<…>]/g' \
    | cut -c1-300 || true
  echo "--- Ende Filen-Protokoll ---"
}

# Ordner zu Filen spiegeln. Nicht mit „rclone sync": Löschen über filen-rclone
# hängt (schon bei einer Datei, getestet 12/2026). Daher:
#   1. rclone copy  — lädt Neues hoch, löscht nie
#   2. rclone lsf   — was liegt bei Filen?
#   3. filen rm -p  — löscht endgültig, aber NUR Dateien, deren Name zum Muster
#                     passt (fremde Dateien bleiben), und nur nach der Regel:
#      age:     Pupils — .json (Klartext) immer; .7z, wenn der Zeitstempel im
#               Namen älter als die Frist ist. Unabhängig vom lokalen Ordner:
#               nach einer HA-Wiederherstellung ist /data/backups leer, die
#               Historie bei Filen muss dann erhalten bleiben.
#      missing: HA — was lokal fehlt (Namen tragen kein verlässliches Datum),
#               aber nur, wenn danach bei Filen mindestens eine Sicherung bleibt.
mirror_to_filen() {   # $1 Bezeichnung, $2 lokaler Ordner, $3 Filen-Ordner, $4 Zeitlimit, $5 Namensmuster (ERE), $6 age|missing
  local label="$1" src="$2" dst="$3" limit="$4" pattern="$5" mode="$6" rc=0
  echo "${label}: startet → ${dst} ($(date -u +%H:%M:%SZ), Zeitlimit ${limit})"
  heartbeat_start
  filen_run "${limit}" rclone copy "${src}/" "filen:${dst}" \
    --log-level INFO --stats 1m --stats-one-line || rc=$?
  heartbeat_stop
  if [[ "${rc}" -ne 0 ]]; then
    filen_error "${label}" "${rc}" "${limit}"
    return 1
  fi

  local listing="${WORK}/filen-list.txt"
  filen_run 5m rclone lsf --files-only "filen:${dst}" > "${listing}" || rc=$?
  if [[ "${rc}" -ne 0 ]]; then
    filen_error "${label}: Dateiliste von Filen" "${rc}" "5m"
    return 1
  fi

  # Welche Dateien bei Filen sollen weg?
  local name stamp cutoff keep=0
  local -a doomed=()
  cutoff=$(date -u -d "-$((RETENTION_DAYS - 1)) days" +%Y%m%dT%H%M%SZ)
  while IFS= read -r name; do
    [[ "${name}" =~ ^${pattern}$ ]] || continue     # fremde Datei oder Ausgabezeile der CLI
    if [[ "${mode}" == "age" ]]; then
      stamp="${name#pupils-}"; stamp="${stamp%%.*}"
      if [[ "${name}" == *.json || "${stamp}" < "${cutoff}" ]]; then
        doomed+=("${name}")
      else
        keep=$((keep + 1))
      fi
    else
      if [[ -e "${src}/${name}" ]]; then keep=$((keep + 1)); else doomed+=("${name}"); fi
    fi
  done < "${listing}"

  # Sicherungen gegen das Leerräumen. Zuerst (immer, auch ohne Kandidaten):
  # liegt das neue Archiv wirklich bei Filen? Zugleich die tägliche Bestätigung.
  if [[ "${mode}" == "age" ]] && ! grep -qxF "$(basename "${ARCHIVE}")" "${listing}"; then
    echo "FEHLER: ${label}: Das neue Archiv fehlt in der Filen-Liste — zur Sicherheit nichts gelöscht."
    return 1
  fi
  if [[ "${#doomed[@]}" -gt 0 && "${keep}" -eq 0 ]]; then
    echo "WARNUNG: ${label}: Bei Filen bliebe keine Sicherung übrig — nichts gelöscht (${#doomed[@]} Kandidat(en))."
    doomed=()
  fi

  local deleted=0 failed=0
  for name in "${doomed[@]}"; do
    rc=0
    filen_run 2m rm --permanent "${dst}/${name}" > /dev/null || rc=$?
    if [[ "${rc}" -eq 0 ]]; then
      echo "Bei Filen gelöscht: ${name}"
      deleted=$((deleted + 1))
    else
      failed=$((failed + 1))
      filen_error "Löschen von ${name} bei Filen" "${rc}" "2m"
      if [[ "${rc}" -eq 124 || "${rc}" -eq 137 ]]; then
        echo "Weitere Löschungen übersprungen (Filen antwortet nicht)."
        break
      fi
    fi
  done

  if [[ "${failed}" -gt 0 ]]; then
    echo "FEHLER: ${label}: ${failed} alte Datei(en) bei Filen nicht gelöscht (Upload selbst OK, nächster Lauf versucht es erneut)"
    return 1
  fi
  echo "${label}: OK → ${dst} (${deleted} alte Datei(en) bei Filen gelöscht, ${keep} bleiben)"
}

mirror_to_filen "Upload" "${BACKUP_DIR}" "${FILEN_REMOTE_DIR}" "${FILEN_TIMEOUT}" \
  'pupils-[0-9]{8}T[0-9]{6}Z\.(7z|json)' age || exit 1

# --- 10. HA-Sicherungen spiegeln (HA verschlüsselt selbst) ---
if [[ "${MIRROR_HA_BACKUPS}" == "true" ]]; then
  if [[ ! -d "${HA_BACKUP_DIR}" ]]; then
    echo "FEHLER: ${HA_BACKUP_DIR} ist nicht vorhanden — HA-Sicherungen nicht gespiegelt"
    exit 1
  fi
  mirror_to_filen "HA-Sicherungen" "${HA_BACKUP_DIR}" "${FILEN_HA_REMOTE_DIR}" "${FILEN_HA_TIMEOUT}" \
    '[A-Za-z0-9._-]+\.tar' missing || exit 1
fi

echo "=== Backup Ende: OK ($(date -u +%H:%M:%SZ)) ==="
