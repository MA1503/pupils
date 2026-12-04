#!/bin/bash
# Nächtliches Backup (supercronic) und „Backup jetzt starten" (api.js).
# Ausgabe erscheint in der App — kurz und deutsch halten. Kein set -x:
# das Backup-Kennwort darf nie ins Log.
set -euo pipefail

OPTIONS=/data/options.json
BACKUP_DIR=/data/backups
HA_BACKUP_DIR=/backup
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"

# --- 0. Sperre: Cron und Knopf dürfen nie gleichzeitig laufen ---
exec 9>/tmp/pupils-backup.flock
flock -n 9 || { echo "Backup läuft bereits."; exit 1; }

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
trap 'rm -rf "${WORK}"' EXIT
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

# --- 9. Upload: sync ohne Filter (löscht bei Filen, was lokal weg ist) ---
if [[ -z "${FILEN_EMAIL}" ]] || [[ -z "${FILEN_PASSWORD}" ]]; then
  echo "Upload: übersprungen (keine Filen-Zugangsdaten gesetzt)"
  if [[ "${MIRROR_HA_BACKUPS}" == "true" ]]; then
    echo "HA-Sicherungen: übersprungen (keine Filen-Zugangsdaten gesetzt)"
  fi
  echo "=== Backup Ende: OK ==="
  exit 0
fi

FILEN_OUT=0
filen \
  --email "${FILEN_EMAIL}" \
  --password "${FILEN_PASSWORD}" \
  --config-dir /data/filen-cli \
  --skip-update \
  rclone sync "${BACKUP_DIR}/" "filen:${FILEN_REMOTE_DIR}" 2>&1 || FILEN_OUT=$?
if [[ "${FILEN_OUT}" -ne 0 ]]; then
  echo "FEHLER: Filen-Upload fehlgeschlagen (exit ${FILEN_OUT})"
  exit 1
fi
echo "Upload: OK → ${FILEN_REMOTE_DIR}"

# --- 10. HA-Sicherungen spiegeln (HA verschlüsselt selbst) ---
if [[ "${MIRROR_HA_BACKUPS}" == "true" ]]; then
  if [[ ! -d "${HA_BACKUP_DIR}" ]]; then
    echo "FEHLER: ${HA_BACKUP_DIR} ist nicht vorhanden — HA-Sicherungen nicht gespiegelt"
    exit 1
  fi
  HA_OUT=0
  filen \
    --email "${FILEN_EMAIL}" \
    --password "${FILEN_PASSWORD}" \
    --config-dir /data/filen-cli \
    --skip-update \
    rclone sync "${HA_BACKUP_DIR}/" "filen:${FILEN_HA_REMOTE_DIR}" 2>&1 || HA_OUT=$?
  if [[ "${HA_OUT}" -ne 0 ]]; then
    echo "FEHLER: HA-Sicherungen spiegeln fehlgeschlagen (exit ${HA_OUT})"
    exit 1
  fi
  echo "HA-Sicherungen: OK → ${FILEN_HA_REMOTE_DIR}"
fi

echo "=== Backup Ende: OK ==="
