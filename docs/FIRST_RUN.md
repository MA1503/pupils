# Ersteinrichtung auf dem Handy (Android Chrome)

**Voraussetzung**: Tailscale ist auf dem Handy installiert und du bist mit demselben Tailscale-Account angemeldet.

## Schritt 1: App öffnen

In Chrome auf deinem Handy öffnen:  
`https://<pi-hostname>.ts.net/`

Du siehst den Einrichtungsbildschirm.

## Schritt 2: Verbindung einrichten

Fülle die Felder aus:

| Feld | Wert |
|---|---|
| **Server-URL** | `https://<pi-hostname>.ts.net/couchdb/pupils` |
| **Benutzer** | `teacher` |
| **Passwort** | Das `TEACHER_PASSWORD` aus dem Stack |

Tipp auf **Verbinden**.  
Bei Erfolg siehst du sofort die Schülerliste.

## Schritt 3: App installieren

Chrome-Menü (⋮) → **„Zum Startbildschirm hinzufügen"**  
→ App erscheint auf dem Homescreen und startet fortan wie eine normale App.

## Schritt 4: Offline-Test

Flugmodus aktivieren → App öffnen → Eintrag schreiben → Flugmodus aus → 
Sync-Symbol oben rechts wird kurz grün → Eintrag erscheint in Fauxton auf dem Pi.

## Fehler-Lösungen

| Fehler | Ursache | Lösung |
|---|---|---|
| „Server nicht erreichbar" | Tailscale nicht verbunden | Tailscale auf Handy öffnen, verbinden |
| „401: Falsches Passwort" | Falsches TEACHER_PASSWORD | Passwort in Portainer Stack-Env prüfen |
| CORS-Fehler | COUCHDB_CORS_ORIGIN fehlt oder falsch | Env-Var in Portainer setzen: `COUCHDB_CORS_ORIGIN=https://<tailnet>.ts.net` |

## Add-on-Optionen (Home Assistant)

In Home Assistant unter Einstellungen → Add-ons → Pupils → **Konfiguration**:

| Option | Bedeutung |
|---|---|
| `teacher_password` | App-Passwort (Benutzer `teacher`). **Nach einer Änderung müssen sich alle Geräte neu anmelden** (in der App: Einstellungen → Verbindung ändern). Nicht `changeme` lassen — sonst zeigt die App eine rote Warnung. |
| `couchdb_password` | Admin-Passwort der Datenbank. Nicht `changeme` lassen. |
| `filen_email` / `filen_password` | Zugang zu filen.io. Leer = es wird nur lokal gesichert, nichts hochgeladen. |
| `studio_name` | Name oben in der App. |
| `backup_password` | **Pflicht.** Damit werden die nächtlichen Backups vor dem Hochladen verschlüsselt (7-Zip, AES-256). Ohne Kennwort wird **gar nichts** gesichert, und die App zeigt eine rote Warnung. Im Passwortmanager **und** ausgedruckt aufbewahren — ohne Kennwort lassen sich die Backups nie mehr öffnen (siehe `DISASTER_RECOVERY.md`). |
| `filen_remote_dir` | Ordner bei filen.io, Vorgabe `/pupils-backups`. Muss mit `/` beginnen und darf nicht `/` sein. Der Ordner wird **gespiegelt**: was lokal nach 30 Tagen gelöscht wird, verschwindet auch bei Filen. Deshalb nur für Pupils verwenden, und zwei Pupils-Installationen (z. B. Test und echt) nie in denselben Ordner sichern lassen. |
| `mirror_ha_backups` | `true` = die Home-Assistant-Sicherungen (`/backup`) zusätzlich zu filen.io spiegeln. Vorgabe `false`. |
| `filen_ha_remote_dir` | Ordner bei filen.io für die HA-Sicherungen, Vorgabe `/pupils-ha-backups`. Gleiche Regeln wie oben; darf weder gleich `filen_remote_dir` sein noch darin liegen (oder umgekehrt). |

**Hinweise zu `mirror_ha_backups`:**

- In Home Assistant unter Einstellungen → System → Sicherungen **automatische Sicherungen einschalten** und sie **höchstens 30 Tage** aufbewahren lassen. Was HA löscht, wird auch bei Filen gelöscht.
- `/backup` enthält **alle** HA-Sicherungen des Geräts, nicht nur die von Pupils. Sicher verschlüsselt sind nur die automatischen Sicherungen (mit dem HA-Notfallschlüssel). Eine **manuell angelegte Sicherung ohne Kennwort ginge unverschlüsselt zu Filen** — solche Sicherungen nicht anlegen oder vorher löschen.
- Die HA-Sicherungen des Pupils-Add-ons enthalten den Ordner `/data/backups` absichtlich nicht (die Archive liegen ja schon bei Filen).
