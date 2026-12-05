# Changelog

## v1.4.6 — 2026-12-05

### Backup: Filen-Werkzeug aktualisiert
- Das Filen-Werkzeug im Add-on ist auf Version 0.3.1 aktualisiert. Damit klappt das endgültige Löschen alter Sicherungen bei Filen. In 1.4.5 scheiterte es an einer Rückfrage, die ohne Bildschirm niemand beantworten konnte.
- Für Uploads nutzt das Werkzeug jetzt das offizielle rclone statt einer Filen-eigenen Variante.
- Das Filen-Passwort wird intern nicht mehr als Befehlszeile übergeben und ist damit für andere Prozesse nicht mehr sichtbar.

## v1.4.5 — 2026-12-05

### Backup: Löschen bei Filen repariert
- Alte Sicherungen werden bei Filen jetzt zuverlässig gelöscht. Bisher blieb der Upload beim Löschen hängen, sogar bei einer einzigen Datei. Die neue Sicherung kam zwar an, aber nichts Altes wurde entfernt und das Backup meldete nach 30 Minuten einen Fehler.
- Gelöscht wird **endgültig**, nicht in den Filen-Papierkorb. Sicherungen, die laut Dateiname älter als 30 Tage sind, sind damit auch bei Filen weg. Alte unverschlüsselte Sicherungen (`pupils-….json`) werden sofort gelöscht.
- Jüngere Sicherungen bleiben bei Filen, auch wenn sie lokal fehlen, z. B. nach einer Wiederherstellung des Add-ons. Andere Dateien im Filen-Ordner bleiben unangetastet.
- Bei den gespiegelten HA-Sicherungen bleibt bei Filen immer mindestens eine erhalten.
- Liegen bei Filen noch viele alte unverschlüsselte Sicherungen, dauert das **erste Backup nach dem Update deutlich länger** (etwa 10–20 Minuten). Das ist kein Hänger. Bricht „Backup jetzt starten" vorher ab, erscheint das Ergebnis unter „Letztes Backup", sobald es fertig ist. Was nicht gelöscht werden konnte, holt die nächste Nacht nach.
- Das Protokoll nennt jede bei Filen gelöschte Datei.

## v1.4.4 — 2026-12-05

### Backup: ausführlicheres Protokoll
- Das Protokoll unter „Letztes Backup" zeigt jetzt jede zu Filen hochgeladene und dort gelöschte Datei sowie jede Minute den Fortschritt.

## v1.4.3 — 2026-12-04

### Backup: genauere Fehlersuche
- Scheitert der Upload zu Filen oder bricht er ab, zeigt das Protokoll unter „Letztes Backup" jetzt auch die letzten Zeilen des Filen-Protokolls. Zeilen mit Zugangsdaten werden vorher entfernt, E-Mail-Adressen unkenntlich gemacht.

## v1.4.2 — 2026-12-04

### Backup: sichtbarer Stand, kein Dauerhänger mehr
- In den Einstellungen steht jetzt **„Letztes Backup"**: ob es geklappt hat, wann es lief und das Protokoll dazu. Das gilt auch für die nächtliche Sicherung und wenn die App beim Warten aufgegeben hat.
- Dauert „Backup jetzt starten" länger, kann die Seite verlassen werden. Die App zeigt das Ergebnis, sobald das Backup fertig ist.
- Antwortet Filen nicht, wird der Upload nach **30 Minuten abgebrochen** und als Fehler gemeldet. Vorher konnte ein hängender Upload alle weiteren Sicherungen blockieren, auch die nächtliche. Für das Spiegeln der (großen) Home-Assistant-Sicherungen gilt ein Limit von 6 Stunden.
- Protokolle in der App lassen sich jetzt scrollen, statt die Seite zu verlängern.

## v1.4.1 — 2026-12-04

### Unterricht beenden: Feinschliff
- Im Prüfschritt lässt sich jetzt auch der **Liedtitel** bearbeiten (falls dort ein Name steht), das Feld hat die volle Breite.
- Vor dem Anonymisieren der Hinweis, vorher alle Geräte einmal mit Verbindung zu öffnen.
- Liednotizen, die ein anderes Gerät noch offline zu einem inzwischen gelöschten Schüler geschrieben hat, werden beim nächsten Start **automatisch gelöscht**, statt unsichtbar liegen zu bleiben.

## v1.4.0 — 2026-12-04

> **Vor dem Update:** In den Add-on-Einstellungen ein **Backup-Kennwort** (`backup_password`) eintragen und sicher aufbewahren — im Passwortmanager und ausgedruckt. Ohne Kennwort werden keine Sicherungen mehr erstellt. Ohne das Kennwort lassen sich vorhandene Sicherungen nicht mehr öffnen.

### Sicherungen sind jetzt verschlüsselt
- Jede Sicherung wird **vor dem Hochladen verschlüsselt** (7-Zip, AES-256). Im Notfall lässt sie sich auf jedem PC mit 7-Zip und dem Backup-Kennwort öffnen.
- Bei Filen liegt jetzt genau das, was auch lokal liegt: Sicherungen, die älter als 30 Tage sind, werden **auch dort gelöscht**. Die alten, unverschlüsselten Sicherungen bei Filen verschwinden beim ersten Lauf.
- Das erste Backup nach dem Update dauert länger, weil alle alten Sicherungen verschlüsselt werden. Wenn „Backup jetzt starten" abbricht: die nächtliche Sicherung abwarten.
- Neu und optional: die Home-Assistant-Sicherungen ebenfalls zu Filen spiegeln (`mirror_ha_backups`).
- Eine rote Leiste warnt, wenn noch ein Vorgabe-Passwort (`changeme`) gesetzt ist oder das Backup-Kennwort fehlt.

### Stundenkarten: Verlauf und „+ Karte"
- Bei jedem Kartenschüler steht jetzt ein **Verlauf**: wann die Karte gekauft wurde und jede abgerechnete Stunde mit Datum. Frühere Karten sind eingeklappt darunter.
- Neuer Knopf **„+ Karte"**: Kauft jemand eine neue Karte, bevor die alte leer ist, wird sie vorgemerkt. Erst werden die restlichen Stunden der alten Karte abgerechnet, dann geht es automatisch auf der neuen weiter. Das Kärtchen zeigt dann z. B. „10er · noch 2 +10".
- Stunden, die nachträglich über „Abgerechnet" eingetragen werden, stehen im Verlauf als „nachgetragen".

### Unterricht beenden
- Neu im Bearbeiten-Bereich eines Schülers: **„Unterricht beenden …"**. In zwei Schritten und einer Bestätigung:
  1. Auf Wunsch eine **passwortgeschützte ZIP-Datei** mit allen Daten erstellen, zum Mitgeben. Pupils behält keine Kopie.
  2. Die **Liednotizen durchsehen** und alles entfernen, was auf die Person schließen lässt.
  3. **Anonymisieren:** Name, Termine, Abrechnung und allgemeine Notizen werden auf allen Geräten gelöscht. Die Liednotizen bleiben ohne Namen und ohne Datum in der **Bibliothek** unter „Aus früherem Unterricht".
- Fängt jemand wieder an: In den Einstellungen **„Schüler aus Datei wiederherstellen"**, die ZIP-Datei und das Kennwort angeben, und alles ist wieder da.
- Beim Löschen werden jetzt auch ältere Fassungen auf Server und Geräten aufgeräumt, damit nichts davon übrig bleibt.

## v1.3.1 — 2026-09-30

### Repertoire: „weitere" klappt wieder auf
- Der Knopf „4 weitere" unter den Songs tat nichts — es wurden ohnehin immer alle Songs gezeigt. Jetzt klappt die Liste wirklich ein und aus: Zu sehen sind „Allgemein" und die ersten **12 Songs**, der Rest kommt per Knopf dazu. Bei bis zu 12 Songs gibt es keinen Knopf.
- In der **Bibliothek** öffnete ein Klick auf einen Schüler den falschen Song (den daneben, beim ersten Song „Allgemein"). Jetzt öffnet sich genau der angeklickte Song.
- Wer die Bearbeiten-Leiste eines Songs offen hatte und dann einen neuen Song anlegte, benannte beim Haken versehentlich den **neuen** Song um. Die Leiste schließt sich jetzt beim Anlegen.

### Nachholtermine sind jetzt sichtbar
- Ein über „Verschieben" eingetragener Nachholtermin tauchte bisher erst am Tag selbst auf der Heute-Seite auf. Jetzt steht er **auf der Schüler-Seite** unter den Knöpfen und **in der Schülerliste** unter dem regulären Termin.
- Auf der Schüler-Seite lässt er sich mit ✕ löschen (mit „Rückgängig"). Denselben Termin zweimal einzutragen geht nicht mehr.
- Nachholtermine finden **auch in den Ferien** statt: An einem Ferientag zeigt „Heute" den Ferien-Hinweis und darunter die Nachholtermine des Tages.
- „Nächstes Mal" auf der Heute-Seite überspringt jetzt Ferientage und zeigt auch Nachholtermine.

### Abrechnung
- **Volle Stundenkarte:** Beim Abrechnen auf eine volle Karte beginnt jetzt eine **neue Karte** gleicher Größe mit dieser Stunde. Die alte Karte steht im Verlauf. Vorher lief die Karte ins Minus („noch -1").
- **Festvertrag:** Beim Speichern eines Schülers (auch nur bei einer Namensänderung) gingen die abgerechneten Stunden verloren und im Verlauf erschien ein doppelter „Festvertrag". Behoben.
- Kleine Korrekturen (Kartengröße ändern, „Abgerechnet" von 3 auf 4 korrigieren) erzeugen keinen Verlaufs-Eintrag mehr — nur ein echter Wechsel oder „Zurücksetzen" einer angefangenen Karte.

### Unterrichtstermin
- Die **Uhrzeit** ließ sich nicht normal tippen: Aus „17:00" wurde „01:007:00". Beim Wochentag wurde aus „Montag" „Montagntag". Beide Felder übernehmen die Eingabe jetzt so, wie sie getippt wird, und runden erst beim Verlassen des Feldes ab („17" → „17:00", „Mo" → „Montag").
- Ein gelöschter Termin kam nach dem nächsten Öffnen der App zurück. Er bleibt jetzt leer.
- „2-wöchig ungerade KW" wurde in manchen Fällen zu „gerade". Behoben.

### Pausieren
- Eine geplante Pause („Pausieren ab …") greift jetzt **genau am Stichtag**. Vorher stand der Schüler noch in der Liste und auf der Heute-Seite, bis die App neu geladen wurde.

### Sonstiges
- **„Rückgängig" ist wieder sichtbar:** Die Meldung nach dem Abrechnen (und jetzt auch nach dem Löschen eines Nachholtermins) mit dem Knopf „Rückgängig" war durchsichtig und landete ganz unten auf der Seite, oft außerhalb des Bildschirms. Sie erscheint jetzt wie vorgesehen als helle Leiste über der Navigation.
- **Einstellungen:** Die Versionsnummer wird wieder richtig angezeigt (vorher eine lange Zahl).
- **Ferien:** Ein manuell eingetragener freier Tag lässt sich jetzt auf ein anderes Datum verschieben. Vorher galt er weiter am alten Datum und ließ sich danach nicht mehr löschen.
- **Endgültig löschen:** Die Abfrage zählt jetzt die Allgemein-Notizen mit und keine längst gelöschten Songs mehr.
- **Wochenplan:** Schüler ohne Termin stehen jetzt am Ende statt zwischen Montag und Dienstag.
- Notizen und Abrechnungen zwischen Mitternacht und 2 Uhr bekommen jetzt das richtige Datum statt das vom Vortag.

## v1.3.0 — 2026-07-12

### Neu: Abrechnungs-Verlauf
- Auf der Schüler-Seite gibt es jetzt einen aufklappbaren **„Verlauf"**: Er zeigt das aktuelle Abrechnungsmodell und alle früheren — z.B. „Festvertrag · seit 04.2021" gefolgt von „10er Karte · 10 von 10 abgerechnet · bis 03.2026". So bleibt sichtbar, dass jemand seit Jahren dabei ist, auch wenn zwischendurch mal auf Karte gewechselt wurde.
- Die Vergangenheit ist teilweise schon da: Modellwechsel wurden intern bereits seit längerem aufgezeichnet, nur nie angezeigt. Bei älteren Einträgen kann das „bis"-Datum fehlen — ab jetzt wird es bei jedem Wechsel mitgespeichert.
- Der Verlauf erscheint nur bei Schülern, die schon mal gewechselt haben — sonst bleibt die Seite wie bisher.

### Neu: Schüler endgültig löschen
- Pausierte Schüler können jetzt gelöscht werden: Bearbeiten öffnen → im Status-Kasten **„Endgültig löschen"**. Aktive Schüler zeigen den Knopf bewusst nicht — erst pausieren, dann löschen (Schutz vor Versehen).
- Vor dem Löschen zeigt eine Abfrage, was mitgelöscht wird (z.B. „…mit 3 Songs und 24 Notizen"). Gelöscht wird überall: lokal, auf dem Server und auf allen synchronisierten Geräten.
- Songs verschwinden nur bei diesem Schüler. Singt eine andere Schülerin denselben Song, bleibt er bei ihr und in der Bibliothek erhalten.

## v1.2.11 — 2026-07-12

### Schutz vor Datenverlust im Browser
- Die App bittet den Browser jetzt, ihre lokalen Daten dauerhaft zu behalten. Vorher durfte der Browser sie bei Speichermangel ungefragt löschen — dann wirkte die App plötzlich leer, obwohl auf dem Server alles da war. Firefox fragt dafür einmalig um Erlaubnis, bitte mit „Erlauben" bestätigen.

### Verbindungsprobleme werden endlich angezeigt
- Bisher zeigte nur ein kleiner Farbpunkt oben rechts, ob die Verbindung zum Server steht — Ausfälle blieben praktisch unsichtbar. Jetzt erscheint ein deutlicher Hinweis:
  - **„Anmeldung fehlgeschlagen"** (rot, mit Knopf „Verbindung ändern"), wenn das gespeicherte Passwort nicht mehr stimmt.
  - **„Keine Verbindung zum Server"**, wenn der Server nicht erreichbar ist. Änderungen gehen dabei nicht verloren — sie werden lokal gespeichert und später übertragen.
- Die App prüft die Verbindung beim Start und danach jede Minute.

### Passwort-Änderung in den Add-on-Optionen wirkt jetzt
- Wer das `teacher_password` in den Add-on-Einstellungen ändert, ändert damit ab jetzt wirklich das Passwort (nach Neustart des Add-ons). Vorher wurde die Änderung stillschweigend ignoriert — das Passwort blieb für immer das von der allerersten Installation.
- **Hinweis:** Falls in den Add-on-Optionen ein anderes Passwort steht als das, mit dem die App aktuell verbunden ist, gilt nach diesem Update das aus den Optionen. Die App zeigt dann den roten Hinweis — einmal über „Verbindung ändern" das Passwort aus den Add-on-Optionen eintragen, fertig.

## v1.2.10 — 2026-07-12

### Schülerliste
- Am Ende der Liste wurde der letzte Schüler vom „+ Schüler"-Knopf verdeckt. Man kann jetzt ein Stück weiter scrollen — die letzte Karte steht frei über dem Knopf.

## v1.2.9 — 2026-07-12

### Abrechnung aufgeräumt (beim Bearbeiten eines Schülers)
- „Bereits abgerechnet" brach auf dem Handy in zwei Zeilen um und schob dadurch das Eingabefeld nach unten. Die Beschriftung heißt jetzt kurz **„Abgerechnet"** und passt in eine Zeile — beide Felder stehen wieder auf gleicher Höhe.
- **„Zurücksetzen"** sitzt jetzt unten rechts, auf einer Linie mit „Verbleibend: X Stunden". Dadurch bleibt oben Platz für die Beschriftungen.

### Unterrichtstermin
- Das Feld „Wochentag" war auf dem Handy zu schmal — die Beschriftung wurde abgeschnitten. Das Uhrzeit-Feld ist jetzt schmaler, „Wochentag" wieder vollständig lesbar.

## v1.2.8 — 2026-07-12

### Handy-Ansicht
- Die vier Knöpfe über der Schülerliste (Name, Vertragsbeginn, Wochenplan, Auge) passten auf dem Handy nicht nebeneinander — der letzte war abgeschnitten. Sie stehen jetzt in **zwei Reihen zu je zwei Knöpfen**. Auf größeren Bildschirmen bleibt es bei einer Reihe.

### Karten wieder richtig ausgerichtet
- Auf allen Karten (Schülerliste, Heute, Bibliothek) rutschten Pfeil und „Aktiv"-Kennzeichnung **unter** den Namen statt rechts daneben zu stehen. Sie sitzen jetzt wieder an der richtigen Stelle.
- Die Karten waren dadurch unnötig hoch und hatten eine Lücke zwischen Name und Uhrzeit. Sie sind jetzt kompakt.

### Restliche Abstände repariert
- Im Nachgang zu v1.2.7: Es fehlten noch **33 weitere** interne Abstands- und Größen-Regeln. Betroffen waren u.a. die Innenabstände der Karten auf der Heute-Seite, die Seitenränder in Bibliothek und Einstellungen sowie die kleinen Bearbeiten- und Löschen-Knöpfe.
- Die App wurde einmal komplett durchgeprüft: Es fehlt jetzt keine dieser Regeln mehr.

## v1.2.7 — 2026-07-12

### Abstände: die eigentliche Ursache behoben
- In der App fehlten intern mehrere Abstands-Regeln. Dadurch wurden Abstände, die eigentlich vorgesehen waren, an rund 25 Stellen einfach ignoriert — deshalb klebte vieles aneinander.
- Diese Regeln sind jetzt ergänzt. Betroffen waren u.a. die Knöpfe in den Einstellungen, die Auswahl-Felder und diverse kleinere Abstände in der ganzen App.

### Auswahl-Felder
- Die Felder („wöchentlich", „Stundenkarte" …) sind jetzt auch in der **Breite** großzügiger, nicht nur in der Höhe.
- Sie kleben nicht mehr am Feld für den Unterrichtstermin, sondern haben deutlich Abstand.

### Einstellungen
- „Verbindung ändern", „Backup jetzt starten" und „Backup importieren" haben jetzt sichtbaren Abstand zueinander.

## v1.2.6 — 2026-07-12

### Pausieren: jetzt mit Datum
- Beim Pausieren kann ein Datum angegeben werden — z.B. der 31.08., wenn die Sommerpause erst dann beginnt.
- **Datum eingetragen und „Pausieren" gedrückt:** Die Schülerin bleibt ganz normal sichtbar und verschwindet erst automatisch, wenn der Tag da ist. In der Schülerliste steht bis dahin „Pausiert ab 31.08.".
- **Kein Datum eingetragen:** Die Schülerin wird sofort pausiert — wie bisher.
- **„Aktivieren":** Holt die Schülerin zurück und löscht das Datum wieder. Egal ob die Pause schon läuft oder nur geplant war.
- Die Rückfrage „Wirklich pausieren?" ist weg. Pausieren lässt sich ja jederzeit rückgängig machen — stattdessen erscheint nur noch eine kurze Bestätigung unten am Bildschirm.

### Backup wieder einspielen
- Neu in den Einstellungen: **„Backup importieren"**. Damit lässt sich eine Backup-Datei auswählen und wieder einlesen — für den Fall, dass mal etwas verloren geht.
- Vorhandene Schüler und Notizen werden dabei **nie überschrieben**. Es wird nur ergänzt, was fehlt. Ein versehentlicher zweiter Import richtet also keinen Schaden an.

### Optik
- Die Auswahl-Felder („wöchentlich", „Stundenkarte" …) sind etwas größer — vorher war der farbige Hintergrund zu knapp für den Text.
- Auf der Heute-Seite haben die Kästchen unter „Alle anderen" jetzt Abstand zueinander und eine feine Umrandung, statt als ein Block zusammenzukleben.

## v1.2.5 — 2026-04-19

### Fix: Bibliothek-Optik
- Avatar aus aufgeklappten Song-Karten entfernt
- Songtitel und Schüler-Karten jetzt bündig (px-6 statt px-4)
- Mehr Abstand unterhalb der letzten Schüler-Karte (pb-6)

### Feature: Abrechnung direkt bearbeitbar
- Kein zweistufiges "Ändern → Speichern" mehr — Abrechnungsfelder direkt im Bearbeitungsformular
- Nur noch ein "Speichern"-Knopf für alle Änderungen
- Neuer "Zurücksetzen"-Button setzt Kartenzähler auf 0
- Fix: Manuelle Änderung von "Bereits abgerechnet" greift jetzt auch bei befülltem Zähler
- Freundlichere Bestätigung beim Abrechnen über Kartenende

## v1.2.4 — 2026-04-19

### Feature: Versionsnummer in Einstellungen
- Einstellungen-Seite zeigt jetzt die aktuelle App-Version (z.B. "v1.2.4")
- `package.json` wird ab jetzt mit `config.yaml` synchron gehalten

### UI: Bibliothek-Optik wie Schüler-Liste
- Abstand unter dem letzten Schüler im aufgeklappten Song gleich groß wie Abstand zwischen Schülern
- `rounded-xl` statt `rounded-lg` für konsistenteres Kartendesign

## v1.2.3 — 2026-04-19

### Fix: Sonntags-Schüler zeigten "undefined" im Termin
- `WEEKDAY_NAMES` war ein 0–6-Array; ISO-Weekday 7 (Sonntag) ergab `undefined`
- Umgestellt auf Record `{ 1: 'Mo' … 7: 'So' }`

### Feature: Verschieben mit Uhrzeit
- Verschieben-Form hat jetzt ein zweites Feld für die Uhrzeit
- Ohne Uhrzeit: Verhalten wie bisher (reguläre Unterrichtszeit gilt)
- Mit Uhrzeit: Schüler erscheint in Heute mit der angegebenen Zeit
- Toast zeigt "Termin auf 25. April um 12:00 verschoben"

### Feature: Doppelstunden in Heute
- Schüler kann sowohl regulär als auch als Nachholtermin am gleichen Tag erscheinen
- Mehrere Nachholtermine am gleichen Tag = mehrere Karten, sortiert nach Uhrzeit
- Rückwärtskompatibel mit bestehenden `makeupDates`-Strings

## v1.2.2 — 2026-04-19

### Fix: Wochentag-Eingabe akzeptiert volle Namen
- "Montag", "Dienstag" etc. funktionieren jetzt genauso wie "Mo", "Di"
- Dropdown zeigt volle Namen; nach Auswahl bleibt der volle Name stehen
- Mehr Abstand zwischen Wochentag/Zeit-Inputs und Cadence-Pills (`space-y-5`)

### Fix: Billing-Label dynamisch
- Anzeige zeigt jetzt "Stundenkarte · 4er" / "Stundenkarte · 10er" statt immer "10er-Karte"
- Typ-Selector im Editor heißt generisch "Stundenkarte"

### Fix: Cadence-Anzeige zeigt gerade/ungerade
- Termin-Kachel zeigt jetzt "Mo 14:00 · 2-wöchig gerade" bzw. "· 2-wöchig ungerade"

### Fix: Verschieben-Feedback
- Toast-Meldung nach erfolgreichem Verschieben: "Termin auf 25. April verschoben"

### Fix: Makeup-Datum Timezone-sicher
- `todayISO` in Heute-Ansicht nutzt jetzt lokales Datum (nicht UTC) — verhindert Mismatch zwischen 00:00–02:00 Uhr

### Feinschliff
- Bibliothek: Abstand zwischen Schüler-Karten bei mehrfach belegten Songs vergrößert (`space-y-4`)

## v1.2.1 — 2026-04-19

### Fix: Abrechnen & Verschieben Buttons sichtbar
- Buttons waren hinter `billing !== 'free'` versteckt — da Migration alle auf `free` setzte, sah man sie nie
- "Verschieben" jetzt immer sichtbar; "Abrechnen" nur für Karte/Vertrag (pink)
- Toast mit 5s Undo nach Abrechnen; Bestätigungs-Dialog wenn Karte leer

### Fix: Billing-Migration
- Gelbe Warnung wenn altes `tariff`-Feld noch nicht in neues Billing-Modell migriert
- "Einrichten" öffnet Editor vorbefüllt (z.B. "4er Karte" → Typ=Karte, Größe=4)
- Neues Feld „Bereits abgerechnet" setzt Zählerstand direkt beim Speichern

### Fix: Schulferien
- `schulferien-api.de` als zweite Quelle — vorher wurden nur Feiertage geladen, keine Schulferien
- Schulferien als Range-Dokumente gespeichert, Heute-Ansicht erkennt sie korrekt
- Einstellungen zeigen jetzt Statuszeile mit Anzahl (Feiertage / Ferientage)

### Fix: Manuelle Feiertage editierbar
- Inline-Edit für manuelle Einträge in Einstellungen
- Ausklappbare Liste aller API-geladenen Einträge mit Badge „Ferien"/„Feiertag"
- Benutzer-Feld in Einstellungen war leer — config wird jetzt in `onMount` geladen

### Feinschliff
- Schülerkarten auf Heute-Seite: `space-y` → `flex gap-4` (Abstände konsistent)
- Bibliothek: Song-Eintrags-Padding von 12px auf 16px
- „Nächstes Mal"-Block: gleiche Optik wie aktuelle Schüler-Karten, vollständig tappbar

## v1.2.0 — 2026-04-18

### Feature: Termin strukturiert + Cadence
- Neuer `Schedule` Typ mit `weekday`, `time`, `cadence` (weekly/biweekly-even/biweekly-odd)
- `parseSlotToSchedule()` parst Freitext-Termine automatisch → strukturiertes Format
- `ScheduleInput.svelte` Komponente für strukturierte Eingabe
- Unterstützung für zweiwöchentliche Termine (gerade/ungerade Kalenderwochen)
- Kalenderwoche und gerade/ungerade Anzeige in Einstellungen

### Feature: Abrechnungsmodelle (Billing)
- Drei Modelltypen: `free`, `card` (10er-Karte), `contract` (Festvertrag)
- `BillingBadge.svelte` zeigt Status an (verbleibende Stunden, Vertragsbeginn)
- "Stunde abrechnen" Button reduziert 10er-Karte
- Modellwechsel speichert Historie in `billingHistory`

### Feature: Verschieben / Nachholtermine
- "Verschieben" Button öffnet Datums-Input
- Makeup-Datum erscheint in "Heute" unabhängig vom regulären Termin
- Vergangene Makeup-Daten werden automatisch ausgefiltert

### Feature: Repertoire "Allgemein"
- Neuer "Allgemein"-Tab auf Schüler-Detailseite (Position 0, grau statt pink)
- `generalNotes` als eingebettetes Array im Student-Doc (keine separate PouchDB-Docs)
- Einträge in "Allgemein" erscheinen nicht in der Bibliothek

### Feature: Bibliothek-Gruppierung
- Songs werden nach normalisiertem Titel gruppiert
- `<details>`-Element pro Songtitel zeigt Anzahl der Schüler
- Aufklappen zeigt alle Schüler mit Links

### Feature: Ferien + Feiertage
- Bundesland-Auswahl in Einstellungen (16 deutsche Bundesländer)
- Automatischer API-Abruf von openholidaysapi.org / ferien-api.de
- Manuelle Feiertage können hinzugefügt werden (bleiben bei API-Refresh erhalten)
- Ferien werden in "Heute" erkannt und angezeigt
- Nächster Schultag wird angezeigt wenn heute keine Schüler

### Feature: Sync-Status-Dot + Studio-Name
- Farbiger Status-Dot in Header (grün=aktiv, gelb=pausiert, rot=fehler, grau=idle)
- Tap auf Dot navigiert zu Einstellungen
- Studio-Name via `/studio.json` Runtime-Config (von `run.sh` geschrieben)
- Header zeigt Studio-Name an (leer wenn nicht gesetzt)

### Migrationen (einmalig, idempotent)
- **Migration 1**: `lessonSlot` → `schedule` (automatische Konvertierung)
- **Migration 2**: Billing-Default (`free` für alle bestehenden Schüler)
- **Migration 3**: "Allg."/"Allgemein" Songs → `generalNotes` (Song wird archiviert)

### Files Changed
- `app/src/lib/date.ts` — NEU: Schedule-Parser, ISO-Wochennummer
- `app/src/lib/types.ts` — Schedule, Billing, GeneralEntry, Holiday, AppSettings
- `app/src/lib/stores.ts` — lessonSortKey nutzt schedule
- `app/src/lib/repo.ts` — Billing + GeneralEntry CRUD Funktionen
- `app/src/lib/holidays.ts` — NEU: Ferien-API, Bundesländer
- `app/src/lib/components/ScheduleInput.svelte` — NEU
- `app/src/lib/components/BillingBadge.svelte` — NEU
- `app/src/routes/+layout.svelte` — Sync-Dot, Studio-Name, Migrations
- `app/src/routes/+page.svelte` — BillingBadge in Liste
- `app/src/routes/s/[id]/+page.svelte` — ScheduleInput, Billing, General-Tab
- `app/src/routes/heute/+page.svelte` — Ferien, Cadence, Next School Day
- `app/src/routes/bibliothek/+page.svelte` — Gruppierung
- `app/src/routes/einstellungen/+page.svelte` — Ferien, Bundesland
- `pupils/rootfs/run.sh` — `/studio.json` schreiben
- `pupils/config.yaml` — Version 1.2.0

## v1.1.8 — 2026-04-18

### Fix: Schwarzer Bildschirm beim Anlegen eines neuen Schülers
- **Root Cause**: `+layout.server.ts` (in v1.1.0 für Studio-Name eingeführt) erzeugte bei `adapter-static` nur für prerendered Routes ein `__data.json`. `/s/[id]` ist `prerender=false` → keine Datei → nginx liefert SPA-Fallback (`index.html`) → `JSON.parse('<!doctype html>…')` → Crash → schwarze Seite.
- **Fix**: `+layout.server.ts` gelöscht, `data.studioName`-Nutzung aus `+layout.svelte` entfernt. Studio-Name wird vorläufig **nicht** mehr angezeigt (Titel-Leiste ist leer, statt die App zu brechen).
- **Hinweis zu v1.1.7**: War ein No-Op. `adapter-static` liest `$env/dynamic/private` zur **Build-Zeit** im Docker-Image, nicht zur Runtime im Container — die Env-Variable wurde baked-in als `''` und erreichte den Client nie.
- **TODO für v1.1.9**: Studio-Name-Anzeige via Runtime-Mechanismus wieder einbauen (z.B. `run.sh` schreibt `studio.json` in den nginx-Docroot, Layout fetched on mount).

## v1.1.6 — 2026-04-17

### Fix: Repertoire nicht mehr scrollbar, jetzt Wrap-Grid
- **Root Cause**: `w-[120px]` war keine definierte CSS-Utility (handgeschriebenes CSS, kein Tailwind). Spacer-Div hatte `width: 0` → `scrollWidth === clientWidth` → kein Overflow → Browser konnte nicht scrollen.
- **Lösung**: Horizontaler Scroll entfernt. Songs werden jetzt als Wrap-Grid angezeigt (2–3 pro Zeile, `flex-grow: 1` + `min-width: 140px`).
- Bei mehr als 6 Songs: Collapse-Button "▼ X weitere". Aktiver Song wird automatisch sichtbar gehalten (Auto-Expand).
- Plus/Edit-Buttons aus absolute-positioned Overlay in den Section-Header verschoben.
- `.flex-wrap { flex-wrap: wrap; }` Utility zu `app/src/app.css` hinzugefügt.

## v1.1.5 — 2026-04-17

### Fix: Repertoire-Scroll wirklich repariert
- `pr-[120px]` durch einen `flex-shrink-0`-Spacer-Div ersetzt. Grund: Safari/WebKit ignoriert `padding-right` beim Berechnen des Scroll-Extents in Flex-Containern — Scrollbereich endete am letzten Chip, nicht am Padding.
- `touch-action: pan-x` explizit gesetzt, damit der Browser horizontale Swipes eindeutig dem Tab-Scroll zuordnet und nicht z.B. als Back-Gesture interpretiert.
- `overscroll-behavior-x: contain` verhindert Scroll-Chaining auf den Parent.

## v1.1.4 — 2026-04-17

### Fix: Repertoire-Scrolling repariert
- Flex-Container-Breiten-Problem behoben; Songs scrollen jetzt reibungslos horizontal
- Mausrad-Support für Desktop hinzugefügt (vertikales Scrollen → horizontale Tab-Navigation)

### Feature: Neue Songs erscheinen vorne
- Neuer Song wird an erster Position eingefügt (`activeSongIndex = 0`)
- `listSongs` gibt Songs in umgekehrter Reihenfolge zurück (neueste zuerst)

## v1.1.3 — 2026-04-17

### Fix: Repertoire-Bereich umstrukturiert
- Song-Chips scrollen links, Edit/Add-Buttons sind rechts fixiert mit Gradient-Overlay
- Edit-Icon aus aktivem Chip entfernt; zentrale Edit-Schaltfläche rechts

### Fix: Song-Edit-Buttons (Dunkel-Stil)
- Alle 3 Buttons (Save/Delete/Cancel) auf `bg-surface-container-low` mit farbigen Icons: rosa Check, gedämpftes Rot für Löschen, grau für Abbrechen

### Fix: text-error-dim Utility hinzugefügt
- Fehlende CSS-Klasse für `--error-dim` Token ergänzt

## v1.1.2 — 2026-04-17

### Fix: Button-Reset (app.css)
- Alle Buttons sind jetzt standardmäßig transparent ohne Rahmen/Padding. Verhindert Browser-Default-Styling bei Icon-Buttons ohne Hintergrundklasse.

### Fix: Song-Icon im aktiven Pill
- Edit-Icon sitzt jetzt in einem runden Container (`bg-black/10`), konsistent mit anderen Edit-Buttons.

### Fix: Song-Edit-Buttons einheitlich
- Alle drei Buttons (Speichern, Löschen, Abbrechen) jetzt `w-9 h-9` quadratisch mit zentriertem Icon.

### Fix: Datum-Edit-Buttons einheitlich
- Save/Cancel-Buttons beim Datum-Bearbeiten jetzt `w-9 h-9`, Datum-Input nimmt den restlichen Platz.

### Fix: Datum-Edit-Trigger sauber
- Das Edit-Icon neben dem Datum sitzt jetzt in einem klickbaren Container (`w-7 h-7`) mit Hover-State.

### Fix: Entry-Delete-Button konsistent
- Löschen-Button beim Entry-Edit jetzt `w-12 h-12` quadratisch.

## v1.1.1 — 2026-04-17

### Fix: Datum-Edit-Buttons gestylt
- Save/Cancel-Buttons beim Datum-Bearbeiten hatten keine CSS-Klassen → native Browser-Elemente. Jetzt als Icon-Buttons (`bg-primary` / `bg-surface-container-low`) gestylt.

### Fix: studio_name Default leer
- Default-Wert "Yasmins Vocal Lab" aus config.yaml entfernt, damit das Feld bei Neuinstallationen leer ist.

## v1.1.0 — 2026-04-17

### Fix: Song-Edit-Icon
- pencil.png entfernt; Material Symbol `edit` (grau, kein Hintergrund) wie der Schüler-Name-Edit-Button

### Fix: Entry-Edit-Buttons als Icons
- "Speichern"/"Abbrechen" → ✓/✗ Icons, konsistent mit Song-Edit-Form

### Fix: Layout-Einzug Bibliothek + Einstellungen
- Doppeltes px-6 entfernt; beide Seiten nun bündig mit Heute-Seite

### Fix: Heading-Größe
- Bibliothek + Einstellungen auf text-5xl (wie Heute) vereinheitlicht

### Fix: Karten-Abstände + Glow
- space-y-5 statt space-y-4; shadow-primary Opacity leicht reduziert

### Feature: Datum eines Eintrags editierbar
- Kleines edit-Icon neben dem Datum; öffnet date-Input; speichert via updateEntry

### Feature: Bibliothek Suche
- Suchfeld filtert nach Song-Titel oder Schülername (client-seitig)

### Feature: Wochenplan-Sortierung
- Neuer Sort-Button auf Schülerseite; sortiert nach Wochentag + Uhrzeit (Mo→Fr)

### Feature: Konfigurierbarer Studio-Name
- HAOS-Option `studio_name`; leer = kein Text im Top-Bar; Standard: "Yasmins Vocal Lab"

## v1.0.23 — 2026-04-16

### Fix: Stift-Icon Größe + Bibliothek Card-Styling
- pencil.png: Inline-Style statt fehlender w-4/h-4 CSS-Klassen; invert-Filter für dunklen Hintergrund
- Bibliothek: Karten jetzt mit shadow-primary (rosa Shimmer), bg-surface-container-highest, mehr Abstand

## v1.0.22 — 2026-04-16

### Feature: Hinweis-Feld pro Unterrichtseintrag
- Optionales zweites Textfeld pro Eintrag. Wenn gefüllt erscheint im Anzeigemodus eine eingebettete Box mit HINWEIS-Label (Primary-Akzent, leicht erhöhter Hintergrund).

### Feature: Bibliothek aktiviert
- Alle Songs aller Schüler alphabetisch. Klick öffnet Schülerdetail mit dem Song aktiv.

### Refactor: Einstellungen als eigene Seite
- Profil-Tab entfernt. Einstellungen-Icon in Bottom-Nav öffnet `/einstellungen` statt Overlay.

### Fix: Song-Edit-Button
- Eigenes pencil.png statt Material-Icon. OK-Button → Häkchen-Icon.

## v1.0.21 — 2026-04-16

### Fix: Song-Bearbeiten-Button sichtbar gemacht
- **Problem:** Edit-Icon im aktiven Song-Chip hatte keinen Hintergrund und nur 70% Opacity — kaum erkennbar als Button.
- **Entscheidung:** Kleiner weißer Kreis (`bg-white/20`, `rounded-full`) mit Hover-Feedback. Passt zum Primary-Pill-Design.

## v1.0.20 — 2026-04-16

### Fix: Filen-Upload — Credentials direkt aus options.json lesen
- **Problem:** HAOS `environment`-Block substituierte `{{filen_email}}`/`{{filen_password}}` nicht korrekt — `backup.sh` bekam die Literal-Strings `{{filen_email}}` statt der echten Zugangsdaten. Debug: `email='{{filen_email}}' pass_len=18` (18 = Länge von `{{filen_password}}`), echtes Passwort hat 15 Zeichen.
- **Root Cause:** HAOS Template-Substitution in `environment`-Block ist unzuverlässig nach Schema-Änderungen.
- **Entscheidung:** `backup.sh` liest `filen_email` und `filen_password` jetzt direkt aus `/data/options.json` via `jq` — dasselbe robuste Muster wie `teacher_password` in `run.sh`.

## v1.0.19 — 2026-04-16

### Debug: Filen-Credentials-Diagnose
- Temporärer Debug-Output in `backup.sh` um HAOS Template-Substitution zu verifizieren.
- Bestätigt: `{{filen_email}}` wurde literal übergeben. Fix in v1.0.20.

## v1.0.18 — 2026-04-16

### Fix: Filen-Upload — Rust CLI mit managed rclone statt offiziellem rclone
- **Problem:** Offizielles rclone Filen-Backend lehnte api_key ab (`Invalid API key`), auch mit exportiertem Key vom neuen Filen-CLI.
- **Root Cause:** Das rclone-Filen-Backend (`filen-rclone`-Fork von Filen) ist ein anderes Produkt als das offizielle rclone mit Filen-Provider. `export-api-key` ist explizit für "non-managed rclone" — aber das offizielle rclone-Backend hat Bugs mit der API-Key-Auth.
- **Entscheidung:** Rust Filen CLI (v0.2.5) direkt ins Image, nutzt sein eigenes managed `filen-rclone`. Auth via `--email`/`--password` Flags, kein api_key nötig. `--config-dir /data/filen-cli` für persistenten filen-rclone-Cache über Container-Neustarts.
- **Aufgeräumt:** rclone, unzip, libsecret-1-0, filen_api_key-Option entfernt. Nur email+password wie vorher.

## v1.0.17 — 2026-04-16

### Fix: api_key optional — rclone versucht zunächst mit email+password allein
- **Problem:** v1.0.16 verlangte FILEN_API_KEY als Pflichtfeld, der nur über das neue Filen-Rust-CLI (`filen export-api-key`) geholt werden kann — unnötige Hürde falls rclone ihn intern ableitet.
- **Entscheidung:** api_key bleibt als optionales Feld. Falls nicht gesetzt, versucht rclone mit email+password (Go-SDK leitet Auth-Keys intern ab). Falls doch nötig, kann er nachgetragen werden.

## v1.0.16 — 2026-04-16

### Fix: Filen-Upload komplett neu — rclone statt Node-CLI
- **Problem:** Filen hat Auth v1 deprecated. Alle `@filen/cli`-Versionen (v0.0.30 und v0.0.36) nutzen noch Auth v1 (altes SDK) → `Invalid credentials!` trotz korrekter Zugangsdaten. Das gesamte Node-CLI ist von Filen offiziell abgekündigt.
- **Root Cause:** Filen API nutzt heute Auth v2 (PBKDF2 + SHA-512 Key-Derivation). Das alte Node-SDK schickt das Klartext-Passwort → API lehnt ab.
- **Entscheidung:** `@filen/cli` vollständig ersetzt durch `rclone` ≥ 1.73, das das offizielle Filen-Backend (`filen-sdk-go`, Auth v2) enthält. Kein Keyring, kein D-Bus, kein glibc-Problem.
- **Neues Feld:** `filen_api_key` in den Add-on-Optionen (optional).
- **backup.sh:** Generiert `rclone.conf` mit obfuskierten Credentials zur Laufzeit in tmpfs, löscht sie nach dem Upload.

## v1.0.15 — 2026-04-16

### Fix: Filen CLI auf v0.0.36 gepinnt + libsecret
- **Problem:** v0.0.30 (alte SDK v0.1.x) → "Invalid credentials" wegen Filen API-Änderung. v0.0.39 (@latest) → Crash wegen `@jupiterpi/node-keyring` braucht glibc 2.38+, Bookworm hat 2.36.
- **Entscheidung:** v0.0.36 gepinnt (SDK v0.3.x, nutzt `keytar` statt `node-keyring`). `libsecret-1-0` ins Image für keytar-Runtime.

## v1.0.14 — 2026-04-16

### Fix: Filen CLI auf @latest aktualisiert (rückgängig gemacht in v1.0.15)
- @latest war v0.0.39 — crashte mit glibc-Inkompatibilität.

## v1.0.13 — 2026-04-16

### Feature: Backup-Trigger-Button in den App-Einstellungen
- **Problem:** HAOS-Container sind aus der SSH-Shell nicht ohne weiteres erreichbar — Backup-Verifikation ging nur via Nacht-Cron + Log-Check am nächsten Tag.
- **Entscheidung:** Neuer Button "Backup jetzt starten" im Einstellungen-Bottom-Sheet, der denselben `/app/backup.sh` anstößt wie supercronic. Output (Erfolg/Fehler + Log) wird direkt in der UI angezeigt.
- **Architektur:** Mini-Node.js-HTTP-Server (`api.js`) auf `127.0.0.1:9000`, gestartet aus `run.sh`. nginx proxied `/api/backup` weiter. Auth via Basic-Auth gegen CouchDB (`teacher`-User).
- **Concurrency:** Lockfile `/tmp/backup-running.lock` verhindert parallele Runs (HTTP 409). Stale-Lock-Erkennung beim Start.
- **Security:** api.js bindet auf `127.0.0.1`, Auth vor Lock/Spawn, kein User-Input an Shell, `try/finally` für Lockfile-Cleanup.

## v1.0.12 — 2026-04-16

### Fix: UI — doppeltes `+` beim FAB-Button + Letzter Eintrag unter Button verdeckt
- **Problem 1:** Schüler-FAB zeigte `+ + Schüler` (Material-Icon `add` + Text `+ Schüler`). Text auf `Schüler` gekürzt.
- **Problem 2:** Letzter Stundenprotokoll-Eintrag wurde vom `+ Heute`-Button überdeckt. `pb-32` zur Notizen-Section hinzugefügt.

## v1.0.11 — 2026-04-16

### Fix: Zeilenumbrüche in Notizen (fehlende CSS-Klasse)
- **Problem:** `whitespace-pre-wrap` wurde in der Vorlage gesetzt, existierte aber nicht in `app.css` (kein Tailwind-Build, sondern handgeschriebene Utility-Klassen).
- **Entscheidung:** `.whitespace-pre-wrap { white-space: pre-wrap; }` in `app.css` hinzugefügt.

## v1.0.10 — 2026-04-16

### Fix: Node 18 → 20 — Filen CLI lief nicht auf Pi
- **Problem:** CouchDB-Base-Image (Debian Bookworm) liefert `nodejs` v18 per apt. `@filen/cli` benötigt Node ≥20 — das CLI crashte sofort, der Fehler war unsichtbar weil `set -e` abbrach bevor der Output geloggt wurde.
- **Entscheidung:** Node 20 (LTS) via NodeSource in Dockerfile installiert statt apt-Paket. Filen-Fehlerausgabe wird jetzt auch bei Exit-Code ≠ 0 geloggt.

## v1.0.9 — 2026-04-16

### Fix: Backup schlägt fehl wenn Filen-Zugangsdaten nicht gesetzt
- **Problem:** `backup.sh` lief mit `set -e` und brach bei leerem `FILEN_EMAIL`/`FILEN_PASSWORD` sofort ab.
- **Entscheidung:** Filen-Upload wird übersprungen wenn keine Zugangsdaten gesetzt. Lokaler Dump in `/data/backups/` wird immer erstellt.

### Fix: Zeilenumbrüche in Unterrichtsnotizen
- **Problem:** Tailwind setzt `white-space: normal` per Default — Zeilenumbrüche aus dem Textarea wurden in der Anzeige ignoriert.
- **Entscheidung:** `whitespace-pre-wrap` zu den Notiz-`<p>`-Tags in der Schülerdetailseite hinzugefügt.

## v1.0.8 — 2026-04-15

### Fix: Ingress entfernt — UI war nach Install von 1.0.7 gebrochen
- **Problem:** nginx-Regex-Rewrite für HAOS-Ingress-Pfade funktionierte nicht mit SvelteKit: Assets wurden gegen `homeassistant.local:8123/_app/...` statt den Addon-Port aufgelöst → White Screen.
- **Entscheidung:** `ingress: false` + `webui`-Link (direkter Port 8099). Kein Sidebar-Panel, aber stabiler „Open Web UI"-Button in der Add-on-Seite.

### Security-Fixes
- **Supercronic SHA-Verifikation:** SHA1-Check nach Download für amd64 + arm64 (GLM-5 Finding 3)
- **backup.env entfernt:** Credentials persistieren nicht mehr im Container-FS — HAOS-Env-Vars werden direkt an `backup.sh` weitergereicht (Finding 2)
- **nginx server_tokens off:** Versionsinformation im Server-Header unterdrückt (Finding 5)

## v1.0.0 — 2026-04-15

### MVP
- SvelteKit PWA mit PouchDB-Sync gegen CouchDB
- /heute-Seite mit Tagesansicht nach Wochentag
- Archiv-Toggle für inaktive Schüler
- Backup nach filen.io via supercronic (täglich 02:00 Europe/Berlin)
- Setup-Seite für CouchDB-Verbindungsconfig
- Docker-Stack (nginx + CouchDB + Backup) mit Security-Hardening
- Restore-Script für Notfälle

### HAOS Add-on
- HAOS Add-on für Raspberry Pi: CouchDB + nginx + Backup in einem Container
- Multi-Arch-Build (amd64 + arm64) via GitHub Actions → GHCR
- nginx reverse proxy auf Port 8099, CouchDB hinter `/couchdb/`
- HAOS Auto-Erkennung in Setup-URL (nginx-Proxy)

## v1.0.1 — 2026-04-15

### Fix: s6-overlay PID 1 Fehler
- **Problem:** `s6-overlay-suexec: fatal: can only run as pid 1` — s6-overlay erwartet als PID 1 zu laufen, aber HAOS verwaltet den Container-Einstieg selbst.
- **Entscheidung:** s6-overlay komplett entfernt. Stattdessen ein einfaches `run.sh`-Script als ENTRYPOINT, das CouchDB, nginx und supercronic als Hintergrundprozesse startet und nginx im Vordergrund hält (Main-Prozess). Damit wird der Container einfacher und kompatibler mit HAOS.

### Fix: GHCR Image-Tag mit Quotes
- **Problem:** Version-Extraktion im CI-Workflow produzierte `"1.0.0"` mit YAML-Quotes → invalid Docker tag.
- **Entscheidung:** `tr -d '"'` zum Extraktionsscript hinzugefügt.

### Fix: GHCR Username Lowercase
- **Problem:** Docker/ghcr.io erfordert Lowercase-Reponames, aber `MA1503` war groß.
- **Entscheidung:** Überall `ma1503` statt `MA1503` für Image-URLs.

### Fix: Attestation Step entfernt
- **Problem:** `actions/attest-build-provenance@v1` braucht OIDC `id-token: write` Permission, die nicht verfügbar war.
- **Entscheidung:** Attestation entfernt — nicht nötig für unser Use-Case.

### Fix: Sidebar-Ingress (erste Version)
- **Problem:** Add-on erschien nicht in der HAOS-Sidebar.
- **Entscheidung:** `ingress: true` und `ingress_port: 8099` in config.yaml hinzugefügt.

## v1.0.2 — 2026-04-15

### Fix: White Screen mit HAOS Ingress
- **Problem:** Mit `ingress: true` wurde die SvelteKit-App über `/api/hassio_ingress/[HASH]/` erreichbar. Alle JS/CSS-Dateien (`/_app/immutable/...`) wurden mit 404 beantwortet, weil SvelteKit absolute Pfade erzeugt die nicht hinter dem Ingress-Prefix aufgelöst werden.
- **Entscheidung:** Ingress entfernt, App direkt über Port 8099 zugreifbar. `webui`-Feld hinzugefügt ("Open Web UI" Link in Sidebar).

### Fix: Changelog in HAOS
- **Problem:** `No changelog found for app 7da1d1ca_pupils!` — HAOS erwartet eine Changelog-URL in der config.yaml.
- **Entscheidung:** `changelog`-Feld hinzugefügt, zeigt auf `CHANGELOG.md` im Repository (raw GitHub URL).

## v1.0.3 — 2026-04-15

### Fix: HAOS erkennt Add-on-Updates nicht
- **Problem:** HAOS bot kein Update an. Zwei Ursachen: (1) Fehlende Docker-Labels `io.hass.version` / `io.hass.type` / `io.hass.arch`. (2) Docker-Cache hat alte Layer wiederverwendet.
- **Entscheidung:** HAOS-Labels als `LABEL` im Dockerfile hinzugefügt. `BUILD_VERSION` als Build-Arg im CI-Workflow. Version auf 1.0.3 erhöht für Cache-Bust.

## v1.0.4 — 2026-04-15

### Fix: HAOS "Add-on aus Repository entfernt"
- **Problem:** HAOS zeigte Warnung "App wurde aus dem Repository entfernt". Add-on-Ordner hieß `haos-addon/`, slug war `pupils`. HAOS identifiziert Add-ons über den Ordnerpfad.
- **Entscheidung:** Ordner von `haos-addon/` zu `pupils/` umbenannt (slug = Ordnername). Alle Pfade in Dockerfile und CI-Workflow angepasst.

## v1.0.5 — 2026-04-15

### Fix: Add-on nicht in HAOS Store sichtbar
- **Problem:** Nach Umbenennung des Ordners wurde das Add-on nicht im Store angezeigt. Zwei Ursachen: (1) HAOS erwartet `init: true` (s6-overlay) als Default — ohne s6-overlay muss `init: false` gesetzt werden. (2) `webui`-Format war falsch: `http://[HOST]:8099` statt `http://[HOST]:[PORT:8099]` — HAOS ignorierte die gesamte config.yaml.
- **Entscheidung:** `init: false`, `startup: "application"`, korrektes `webui`-Format.

## v1.0.6 — 2026-04-15

### Fix: Falscher GHCR-Image-Name
- **Problem:** Beim Umbenennen von `haos-addon` → `pupils` wurde `replaceAll` auch auf den Image-Namen im CI-Workflow angewendet: `pupils-haos-addon` → `pupils-pupils`. HAOS konnte das Image nicht pullen (404 manifest unknown). Zusätzlich hat der Docker-Cache alte Layer wiederverwendet und keine neuen Tags gepusht.
- **Entscheidung:** Image-Name korrigiert zu `pupils-haos-addon`. `no-cache: true` im CI-Workflow gesetzt um stale Docker-Cache zu verhindern.

## v1.0.7 — 2026-04-15 (aktuell)

### Fix: Sidebar-Ingress mit nginx Path-Stripping
- **Problem:** HAOS Ingress proxyt die App unter `/api/hassio_ingress/HASH/`. SvelteKit erzeugt absolute Asset-Pfade (`/_app/...`) die im Ingress-Kontext nicht aufgelöst werden → White Screen.
- **Entscheidung:** nginx rewrite-Regel die den Ingress-Prefix (`/api/hassio_ingress/HASH/`) vor dem Servieren entfernt. App funktioniert sowohl direkt (Port 8099) als auch via Ingress. `ingress: true` und `ingress_port: 8099` in config.yaml.

### Fix: Pausierte Schüler nicht sichtbar
- **Problem:** Pausierte Schüler wurden aus der Liste gefiltert (`listStudents()` schloss `archived: true` aus) und waren weder sichtbar noch wieder aktivierbar.
- **Entscheidung:** `listStudents()` bekommt `includeArchived`-Parameter (Default: `false`). Auge-Button in der Schülerliste zum Ein-/Ausblenden pausierter Schüler. Pausierte Schüler erscheinen mit "Pausiert"-Badge und können über die Detailseite wieder aktiviert werden.