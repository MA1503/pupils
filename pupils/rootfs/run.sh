#!/bin/bash
set -euo pipefail

# ============================================================
# Pupils HAOS Add-on — Main entry script
# Runs as PID 1 in the HAOS container.
# Replaces s6-overlay: HAOS manages its own init, s6-overlay
# cannot be PID 1 when HAOS passes entrypoint args.
# ============================================================

OPTIONS=/data/options.json

# --- Read & validate config from HAOS supervisor ---
# Credentials come as env vars (set via config.yaml environment block by HAOS supervisor)
# TEACHER_PASSWORD is only in options.json, not needed as env var for backup
TEACHER_PASSWORD=$(jq -r '.teacher_password // empty' "${OPTIONS}")
export STUDIO_NAME=$(jq -r '.studio_name // empty' "${OPTIONS}")
BACKUP_PASSWORD=$(jq -r '.backup_password // empty' "${OPTIONS}")

if [[ -z "${TEACHER_PASSWORD}" ]] || [[ -z "${COUCHDB_PASSWORD:-}" ]]; then
  echo "[init] FEHLER: teacher_password und couchdb_password müssen gesetzt sein!"
  exit 1
fi

# --- Warnungen (Log + rote Leiste in der App über studio.json) ---
WARNINGS=()
if [[ "${TEACHER_PASSWORD}" == "changeme" ]] || [[ "${COUCHDB_PASSWORD}" == "changeme" ]]; then
  echo "[init] WARNUNG: teacher_password oder couchdb_password ist noch das Vorgabe-Passwort changeme — bitte in den Add-on-Einstellungen ändern."
  WARNINGS+=("default-password")
fi
if [[ -z "${BACKUP_PASSWORD}" ]]; then
  echo "[init] WARNUNG: Kein Backup-Kennwort gesetzt — Backups schlagen fehl."
  WARNINGS+=("no-backup-password")
fi
unset BACKUP_PASSWORD
if [[ ${#WARNINGS[@]} -gt 0 ]]; then
  WARNINGS_JSON=$(printf '%s\n' "${WARNINGS[@]}" | jq -R . | jq -sc .)
else
  WARNINGS_JSON='[]'
fi

# --- CouchDB Konfiguration ---
mkdir -p /data/couchdb-data /data/backups /data/filen-cli
chmod 700 /data/filen-cli   # Filen-Login/rclone-Config: nur für root

mkdir -p /opt/couchdb/etc/local.d
cat > /opt/couchdb/etc/local.d/local.ini << EOF
[couchdb]
database_dir = /data/couchdb-data
view_index_dir = /data/couchdb-data

[chttpd]
bind_address = 127.0.0.1
port = 5984

[cors]
enable = false
EOF

chown -R couchdb:couchdb /data/couchdb-data
chmod 755 /data/couchdb-data
chmod 755 /data/backups

echo "[init] Konfiguration abgeschlossen."

# --- CouchDB starten (Hintergrund) ---
echo "[run] CouchDB startet..."
COUCHDB_USER=admin COUCHDB_PASSWORD="${COUCHDB_PASSWORD}" \
  /docker-entrypoint.sh /opt/couchdb/bin/couchdb &
COUCHDB_PID=$!

# --- Warten bis CouchDB bereit ist ---
until curl -sf http://127.0.0.1:5984/ > /dev/null 2>&1; do
  echo "[run] Warte auf CouchDB..."
  sleep 2
done
echo "[run] CouchDB bereit."

# --- DBs und Teacher-User anlegen (idempotent) ---
curl -sf -u "admin:${COUCHDB_PASSWORD}" -X PUT http://127.0.0.1:5984/pupils || true
curl -sf -u "admin:${COUCHDB_PASSWORD}" -X PUT http://127.0.0.1:5984/_users || true

# Teacher-User anlegen ODER Passwort aus den Add-on-Optionen durchsetzen.
# Ohne _rev antwortet CouchDB bei existierendem User mit 409 — Passwort-
# Änderungen in den Optionen blieben dadurch früher wirkungslos.
TEACHER_URL="http://127.0.0.1:5984/_users/org.couchdb.user:teacher"
TEACHER_REV=$(curl -sf -u "admin:${COUCHDB_PASSWORD}" "${TEACHER_URL}" | jq -r '._rev // empty' 2>/dev/null || true)
if [[ -n "${TEACHER_REV}" ]]; then
  curl -sf -u "admin:${COUCHDB_PASSWORD}" \
    -X PUT "${TEACHER_URL}" \
    -H "Content-Type: application/json" \
    -d "{\"_rev\":\"${TEACHER_REV}\",\"name\":\"teacher\",\"password\":\"${TEACHER_PASSWORD}\",\"roles\":[],\"type\":\"user\"}" || true
else
  curl -sf -u "admin:${COUCHDB_PASSWORD}" \
    -X PUT "${TEACHER_URL}" \
    -H "Content-Type: application/json" \
    -d "{\"name\":\"teacher\",\"password\":\"${TEACHER_PASSWORD}\",\"roles\":[],\"type\":\"user\"}" || true
fi

curl -sf -u "admin:${COUCHDB_PASSWORD}" \
  -X PUT http://127.0.0.1:5984/pupils/_security \
  -H "Content-Type: application/json" \
  -d '{"admins":{"names":[],"roles":[]},"members":{"names":["teacher"],"roles":[]}}' || true

echo "[run] DB und Users konfiguriert."

# Studio-Name als JSON für das Frontend (Runtime-Config, nicht Build-Time)
jq -n --arg name "${STUDIO_NAME:-}" --argjson warnings "${WARNINGS_JSON}" \
  '{studioName: $name, warnings: $warnings}' > /var/www/pupils/studio.json
echo "[run] studio.json geschrieben."

# --- Backup-Cron starten (Hintergrund) ---
supercronic /app/crontab &
echo "[run] Backup-Cron gestartet."

# --- Mini-API für manuellen Backup-Trigger ---
node /app/api.js &
echo "[run] Backup-API gestartet (intern 9000)."

# --- nginx im Vordergrund starten ---
# nginx wird zum Hauptprozess — wenn er stirbt, stirbt der Container.
# CouchDB und supercronic laufen als Kinder und sterben mit.
echo "[run] nginx startet..."
exec nginx -g "daemon off;"
