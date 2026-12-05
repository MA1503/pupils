# Disaster Recovery

## Szenario A: Pi oder SD-Karte defekt — USB-Platte überlebt

**Datenverlust: keiner** (alles auf USB)  
**Downtime: ~30 Minuten**

1. Neuen Pi oder neue SD-Karte besorgen
2. HAOS flashen: https://www.home-assistant.io/installation/raspberrypi
3. USB-Platte einstecken, in HA unter Storage einbinden
4. Portainer- und Tailscale-Addons installieren
5. Stack wie in DEPLOY.md deployen — CouchDB findet seine Daten sofort wieder
6. `tailscale serve` Befehle wiederholen

## Szenario B: Pi UND USB-Platte defekt — Backup von filen.io

**Datenverlust: max. 24 Stunden** (Cron-Intervall)

Die Backups sind seit v1.4.0 **verschlüsselte 7-Zip-Archive** (`pupils-*.7z`, AES-256, auch die Dateinamen im Archiv sind verschlüsselt). Ohne das Backup-Kennwort (Add-on-Option `backup_password`) lassen sie sich nicht öffnen.

1. Letztes Backup von filen.io laden:
   - Webinterface: filen.io → `/pupils-backups/` (bzw. der Ordner aus `filen_remote_dir`) → neuestes `pupils-*.7z` herunterladen
   - Oder: `filen --email … --password … download /pupils-backups/pupils-YYYY….7z ./`
2. Archiv entpacken — mit 7-Zip (Windows), Keka (Mac) oder `7zz`/`7z` (Linux) und dem **Backup-Kennwort**:
   ```bash
   7zz x pupils-YYYY….7z        # fragt nach dem Backup-Kennwort
   ```
   Darin liegt die bekannte `pupils-YYYY….json`.
3. Frischen Docker-Host starten (oder neuen Pi aufsetzen wie in Szenario A)
4. Restore:
   ```bash
   ./scripts/restore.sh pupils-YYYY….json http://localhost:5984 admin <adminpassword>
   ```
   Alternativ in der App: Einstellungen → „Backup importieren" mit der entpackten `.json`.
5. Fertig — alle Daten wiederhergestellt

## Ohne diese drei Dinge sind die Sicherungen verloren

| Was | Wofür |
|---|---|
| **Backup-Kennwort** (`backup_password`) | öffnet die `pupils-*.7z`-Archive |
| **Filen-Passwort** | Zugang zu den Archiven bei filen.io |
| **HA-Notfallschlüssel** (Einstellungen → System → Sicherungen) | öffnet die verschlüsselten Home-Assistant-Sicherungen |

Alle drei **im Passwortmanager und ausgedruckt im Ordner** aufbewahren. Geht eines davon verloren, hilft auch das beste Backup nichts. Ein vergessenes Backup-Kennwort lässt sich nicht zurücksetzen.

## Läuft das Backup überhaupt?

In der App unter **Einstellungen → Letztes Backup** stehen der Stand und das Protokoll des letzten Laufs, egal ob nachts oder von Hand gestartet. Auf dem Server liegt es als `/data/backup-last.log` im Add-on. Ein Filen-Upload, der nicht antwortet, wird nach 30 Minuten abgebrochen und als Fehler gemeldet. Für das Spiegeln der Home-Assistant-Sicherungen (`mirror_ha_backups`) gelten 6 Stunden. Passt eine sehr große HA-Sicherung bei langsamem Upload nicht hinein, scheitert das Spiegeln jede Nacht. Dann die Option ausschalten oder ältere HA-Sicherungen löschen.

Bei Filen liegen die Pupils-Sicherungen der letzten 30 Tage, auch wenn der lokale Ordner leer ist (z. B. nach einer Wiederherstellung). Was laut Dateiname älter als 30 Tage ist, löscht das Backup bei Filen **endgültig** (nicht in den Papierkorb). Andere Dateien im Filen-Ordner fasst es nicht an. Gespiegelte HA-Sicherungen werden bei Filen gelöscht, sobald HA sie lokal löscht, aber nie die letzte.

## Szenario C: filen.io nicht verfügbar oder Account verloren

**Datenverlust: keiner** — das Handy hat die vollständige DB in IndexedDB

1. Chrome auf Handy → DevTools (via USB oder `chrome://inspect`)
2. Console:
   ```javascript
   const db = new PouchDB('pupils');
   const result = await db.allDocs({ include_docs: true });
   copy(JSON.stringify(result));
   ```
3. Inhalt der Zwischenablage als `pupils-manual-export.json` speichern
4. Weiter wie in Szenario B ab Schritt 2

## Szenario D: CouchDB-Format in 10+ Jahren obsolet

Das Backup-Format ist **CouchDB-neutrales JSON** — es steckt im verschlüsselten Archiv `pupils-*.7z` (vorher mit 7-Zip und dem Backup-Kennwort entpacken, siehe Szenario B):
```json
{ "total_rows": 47, "rows": [{ "id": "student:...", "doc": { ... } }, ...] }
```

Dieses Format lässt sich in <1 Stunde in jeden anderen Store importieren:
- **SQLite**: `node scripts/to-sqlite.js backup.json`  
- **Postgres**: Standard-JSON-Import  
- **Markdown-Dateien**: pro Student eine `.md`-Datei — lesbar in jedem Texteditor

Die Datenlongevität ist vollständig unabhängig von CouchDB, PouchDB oder dieser App.
