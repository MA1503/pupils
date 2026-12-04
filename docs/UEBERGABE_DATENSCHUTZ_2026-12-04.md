# Übergabe: Datenschutz-Änderungen für Pupils

Stand: 04.12.2026. Herkunft: Prüfung von Yasmins Datenschutzhinweisen in der Research-Sitzung.
Den Code von Pupils habe ich dort nur gelesen. Zeilenangaben beziehen sich auf den Stand v1.3.1.

## Worum es geht

Yasmin hat überarbeitete Datenschutzhinweise für ihre Schüler und Eltern. Einige Sätze darin
stimmen erst, wenn Pupils sie umsetzt. Sie verteilt die Fassung erst, wenn das erledigt ist.
Das sind die Sätze, die der Code wahr machen muss:

> Zur Datensicherheit werden regelmäßige Sicherungskopien (Backups) der lokalen Anwendungsdaten
> […] vor der Übertragung verschlüsselt und bei dem Cloud-Dienst Filen […] abgelegt. Der Anbieter
> hat keinen Zugriff auf die Inhalte. Sicherungskopien werden nach spätestens 30 Tagen gelöscht.

> Nach Beendigung des Unterrichtsverhältnisses lösche ich in meiner Unterrichtsanwendung den
> Vornamen, Unterrichtsbeginn und -zeitpunkt, das Unterrichtsmodell mit den genutzten Stunden,
> Nachhol- und Pausentermine sowie die allgemeinen Notizen. Die gesangstechnischen Notizen zu
> einzelnen Liedern bewahre ich ohne Namen und ohne Datumsangaben auf, nachdem ich sie von
> persönlichen Angaben bereinigt habe […]. Aus den Sicherungskopien verschwinden die gelöschten
> Angaben nach spätestens 30 Tagen.

Matthias hat keinen Zugang zu Yasmins HAOS. Sie bekommt nur Updates über dieses Repo.
Alles, was sich im laufenden Betrieb prüfen lässt, prüft also sie, oder Matthias mit ihr zusammen.

## Befunde im aktuellen Code

1. **Filen löscht nie.** `pupils/rootfs/app/backup.sh` lädt mit `filen … rclone copy` hoch. Die
   Aufbewahrungsfrist (`BACKUP_RETENTION_DAYS=30`) gilt nur für `/data/backups` lokal. Bei Filen
   liegt jeder Tagesdump seit Inbetriebnahme, auch von Schülern, die längst gelöscht sind.
2. **Die Dumps sind Klartext.** `_all_docs?include_docs=true` landet als lesbares JSON in
   `/data/backups/`. Bei Filen ist das Ende-zu-Ende-verschlüsselt, weil die Filen-CLI auf dem
   Gerät verschlüsselt. Eine eigene Schicht gibt es nicht.
3. **Eine Anonymisierung gibt es nicht.** `archiveStudent` setzt nur `archived: true`.
   `deleteStudentCascade` (`app/src/lib/repo.ts:248`) löscht alles, auch die Liednotizen.
   Yasmin anonymisiert bisher von Hand: Sie benennt den Schüler um und geht die Notizen durch.
4. **Die IDs verraten Zeit und Zuordnung** (`app/src/lib/ids.ts`):
   - `student:<ulid>`: Die ULID kodiert in den ersten 48 Bit den Anlagezeitpunkt.
   - `song:<studentUlid>:<songUlid>`: Jedes Lied trägt die Schüler-ULID.
   - `entry:<songUlid>:<invTimestamp>:<entryUlid>`: Jeder Eintrag trägt einen Zeitstempel im Klartext.

   Datumsfelder zu leeren reicht deshalb nicht. Die bereinigten Lieder und Notizen brauchen neue IDs.
5. **Alte Revisionen bleiben stehen.** `new PouchDB('pupils')` (`app/src/lib/db.ts:10`) läuft
   ohne `auto_compaction`. Nach dem Umbenennen hält jedes Gerät, auf dem bearbeitet wurde, die
   alten Fassungen mit dem Namen. CouchDB räumt erst bei der Kompaktierung auf.
6. **Vorgabe-Passwörter.** `teacher_password` und `couchdb_password` stehen in
   `pupils/config.yaml` auf `changeme`.

## Aufgaben

### A. Backup (zuerst, kleiner Umfang)

1. **Verschlüsseln vor dem Upload.**
   - Verfahren: 7z mit AES-256 und `-mhe=on`. Damit sind auch die Dateinamen im Archiv
     verschlüsselt, und Yasmin kann es im Notfall mit 7-Zip auf jedem PC öffnen.
   - Nicht `zip -e`, das nutzt ZipCrypto, und das gilt als geknackt.
   - **Paket vorher prüfen** (globale Regel): Die Basis `couchdb:3.3.3` ist Debian Bookworm. Dort
     gibt es `7zip` (neuer) und `p7zip-full` (älter). Exakten Namen und Version in der Debian-
     Paketdatenbank nachsehen und Matthias vor der Installation sagen, was woher kommt.
   - Das Kennwort kommt aus einer neuen Add-on-Option `backup_password` (Schema `password`) und
     wird aus `/data/options.json` gelesen, wie die Filen-Zugangsdaten auch. **Nie in Code, Image
     oder Repo.** Das Image auf ghcr.io ist öffentlich.
   - Ist kein Kennwort gesetzt: nicht unverschlüsselt hochladen, sondern mit einer klaren
     Fehlermeldung abbrechen.
   - Den JSON-Klartext nur vorübergehend erzeugen und nach dem Packen löschen. In
     `/data/backups/` liegen danach nur noch `.7z`-Dateien.
   - Keine personenbezogenen Daten in Datei- oder Ordnernamen, das verlangt Ziffer 3.6 des
     Filen-AVV. `pupils-<Zeitstempel>.7z` ist in Ordnung.
2. **`rclone sync` statt `rclone copy`.** Dann folgt Filen dem lokalen 30-Tage-Stand.
   - **Achtung:** Der erste `sync`-Lauf löscht bei Filen alle alten Klartext-Dumps. Das ist
     gewollt, aber dabei verschwinden ihre einzigen alten Stände. Erst ausliefern, wenn
     Matthias zugestimmt hat und ein neues, verschlüsseltes Backup nachweislich bei Filen liegt.
     Am besten in zwei Schritten: erst verschlüsselt hochladen, dann umstellen.
3. **Papierkorb und Dateiversionen bei Filen klären.** Das ist bisher ungeprüft. Wenn Filen bei
   `sync` gelöschte Dateien in den Papierkorb legt oder alte Versionen behält, stimmen die
   „spätestens 30 Tage“ nicht. Herausfinden (Doku der Filen-CLI bzw. Testkonto). Falls nötig, den
   Papierkorb per CLI leeren oder Matthias melden, dass die Frist im Text angepasst werden muss.
4. **Home-Assistant-Sicherungen mitspiegeln.**
   - In `pupils/config.yaml` unter `map:` zusätzlich `backup:ro` eintragen.
   - `backup.sh` spiegelt `/backup` per `rclone sync` in einen eigenen Filen-Ordner, etwa
     `/ha-backups`.
   - HA verschlüsselt seine eigenen Backups seit 2025.1 standardmäßig. Eine zweite Schicht ist
     dort nicht nötig.
   - Wie viele Sicherungen HA behält, stellt Yasmin in HA ein, höchstens 30 Tage. Das in
     `docs/FIRST_RUN.md` oder `docs/DEPLOY.md` beschreiben.
5. **`docs/DISASTER_RECOVERY.md` anpassen.** Dort steht noch das Herunterladen von `pupils-*.json`.
   Ergänzen: Archiv mit 7-Zip und dem Backup-Kennwort öffnen. Außerdem, dass Backup-Kennwort,
   Filen-Passwort und der HA-Notfallschlüssel im Passwortmanager und ausgedruckt im Ordner liegen
   müssen. Ohne sie sind die Sicherungen verloren.

### B. Funktion „Schüler anonymisieren“ (eigenes Release)

Vorschlag. Die Bedienung entscheidet Matthias mit Yasmin.

1. **Automatisch löschen:**
   - beim Schüler `name`, `lessonSlot`, `contractStart`, `tariff`, `schedule`, `billing`,
     `billingHistory`, `makeupDates`, `pausedFrom`, `generalNotes`, `createdAt`, `updatedAt`
   - Die allgemeinen Notizen betreffen die Person, nicht das Lied. Sie werden gelöscht, nicht
     übernommen.
2. **Liednotizen bereinigen:**
   - Liedtitel und Notiztext bleiben.
   - `entryDate`, `createdAt` und `updatedAt` werden entfernt oder auf das Jahr gekürzt.
     Die Vorlage sagt „ohne Datumsangaben“, also lieber entfernen.
   - Die Dokumente bekommen **neue IDs ohne Bezug zum Schüler und ohne Zeitstempel** (siehe
     Befund 4). Danach die alten Dokumente löschen.
   - Wo die bereinigten Notizen landen, ist offen. Denkbar ist ein neutraler Sammelbereich,
     etwa in der Bibliothek. Sie dürfen nicht mehr an einer `studentId` hängen.
3. **Prüfschritt:**
   - Vor dem Abschluss zeigt die Funktion alle übernommenen Notiztexte in einer Liste.
   - Yasmin bearbeitet sie oder löscht sie einzeln und bestätigt dann.
   - Freitext kann keine Funktion zuverlässig säubern. Der Prüfschritt sorgt nur dafür, dass
     sie nichts übersieht.
4. **Altversionen entfernen:**
   - nach der Anonymisierung `db.compact()` lokal und die Kompaktierung der CouchDB-Datenbank
     auf dem Server, z. B. über `api.js`, weil dafür Admin-Rechte nötig sind
   - für die übrigen Geräte `auto_compaction: true` setzen oder beim Start kompaktieren
   - Das hilft auch Yasmins bisherigem Weg, dem Umbenennen von Hand.
5. **Tombstones:** Gelöschte Dokumente behalten ihre alte ID, und darin stecken Zeitstempel,
   aber kein Name. Das ist hinnehmbar. Nur bitte keinen Namen in eine ID schreiben.
6. **Tests:** nur mit erfundenen Namen, keine echten Schülerdaten in Repo, Tests oder Screenshots.

### C. Kleinigkeiten

- Das Add-on soll beim Start deutlich warnen, im Log und in der Oberfläche, wenn
  `teacher_password` oder `couchdb_password` noch `changeme` ist.

## Wer was macht (nicht der Agent)

- **Matthias:** Zwei-Faktor-Anmeldung auf dem GitHub-Konto, über das die Updates kommen. Mit
  jedem Update läuft Code aus diesem Repo mit Zugriff auf alle Schülerdaten.
- **Yasmin:**
  - Filen-AVV unterschreiben und zurückschicken
  - HA-Sicherungen einschalten
  - Kennwörter ablegen
  - Displaysperre auf allen Geräten mit der App
  - keine Gesundheitsangaben in den Notizen

## Abnahme

- [ ] Bei Filen liegen nur verschlüsselte `.7z`-Dateien. Die älteste ist höchstens 30 Tage alt,
      Papierkorb und Versionen geprüft.
- [ ] Ein Archiv lässt sich auf einem normalen PC mit 7-Zip und dem Kennwort öffnen.
- [ ] Ohne `backup_password` wird nichts hochgeladen, und das Log sagt warum.
- [ ] Die HA-Sicherungen liegen in einem eigenen Filen-Ordner.
- [ ] Nach dem Anonymisieren eines Testschülers: Im CouchDB-Dump und in der PouchDB eines
      zweiten Geräts steht nach dem Kompaktieren weder der Name noch ein Datum aus seinen
      Notizen. Kein Dokument trägt mehr seine ULID.
- [ ] `DISASTER_RECOVERY.md` beschreibt den Weg über 7-Zip.

Sobald A erledigt ist, an Matthias melden. Er gibt dann die überarbeiteten Datenschutzhinweise frei.
