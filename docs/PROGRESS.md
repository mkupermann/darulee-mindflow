# Fortschritt

## Stand

**Aktueller Meilenstein:** 2 – Zeichenfläche (noch nicht begonnen)

### Meilenstein 0 – Gerüst: fertig (2026-12-02)
- Cargo-Workspace (Edition 2024): `crates/{core,layout,notation,io}` (Pakete `mindmap-*`), `src-tauri` (Paket `mindmap-app`).
- Tauri 2; Kommando `app_info` beweist die IPC-Strecke.
- `ui/`: React 19, TypeScript, Vite, oxlint, Vitest; Sprachdateien `ui/src/i18n/{de,en}.json`.
- `scripts/check.sh` führt alle Prüfungen aus.
- Start: `npm --prefix ui run tauri dev` im Projektwurzelverzeichnis.

### Meilenstein 1 – Kern: fertig (2026-12-02)
- `crates/core/src/model.rs`: `Document` → `Sheet` (Typ Mindmap/BPMN/ArchiMate) → `Node` (Baum über `parent`/`children`, mehrere Wurzeln) und `Edge` (Querverbindungen). UUID-Newtypes `SheetId`, `NodeId`, `EdgeId`.
- `crates/core/src/command.rs`: `Command`-Enum (Titel, Blätter hinzufügen/entfernen/umbenennen/verschieben, Knoten hinzufügen/entfernen/Teilbaum einfügen/Text/Position mehrerer Knoten/umhängen/einklappen, Kanten hinzufügen/entfernen/beschriften, `Batch`). `apply` liefert den inversen Befehl, ist atomar; `validate_document` prüft alle Invarianten.
- `crates/core/src/history.rs`: `Editor` mit Undo/Redo, Zusammenfassen per Schlüssel (`execute_merging` + `seal`), Revisionszähler für Autosave.
- `crates/io`: ZIP-Format `.mindmap` mit `document.json` (Version 1), `assets/` (SHA-256-Namen), `preview.png`; atomisches Speichern; Migrationsgerüst; Beschreibung in `docs/FORMAT.md`.
- TypeScript-Typen in `ui/src/generated/` (ts-rs, erzeugt durch `cargo test`).
- Tests:
  - `crates/core/tests/commands.rs`: jeder Befehl Anwenden → Umkehren → exakt gleich; ungültige Befehle ändern nichts; Batch-Rollback; Editor-Undo/Redo/Zusammenfassen; JSON-Tag.
  - `crates/core/tests/random_sequences.rs`: 512 zufällige Folgen à bis 60 Befehle; nach jedem Schritt gültig; vollständiges Undo trifft jeden Zwischenstand, Redo ebenso; JSON-Roundtrip. Generator geprüft: ca. 75 % der Befehle gelten, im Schnitt 11 Knoten pro Dokument; Rest sind absichtlich ungültige Befehle.
  - `crates/io/tests/package.rs`: Roundtrip im Speicher und auf Platte, Deduplizierung, fehlgeschlagenes Speichern lässt alte Datei intakt, 10 Arten beschädigter Dateien werden abgelehnt, abgeschnittene/bitgekippte Dateien führen nie zur Panik.

### Nachtrag zu Meilenstein 1 (2026-12-02, Wunsch des Auftraggebers)
- Modell: `Document.people`, je Knoten `task`, `people`, `links`, `attachments` (siehe `docs/FORMAT.md`).
- Befehle: `AddPerson`, `UpdatePerson`, `RemovePerson`, `SetTask`, `SetNodePeople`, `AddLink`/`UpdateLink`/`RemoveLink`, `AddAttachment`/`UpdateAttachment`/`RemoveAttachment`; alle umkehrbar und validiert. Positionen müssen endlich sein (unendliche Fläche).
- `Package::without_unused_assets` und `missing_assets` in `crates/io`.
- Tests: 9 neue Befehlstests (inkl. Datumsprüfung, Person in Verwendung, Undo eines gelöschten Asts mit Inhalt), Zufallstest um alle neuen Befehle erweitert (im Mittel ~1 Person, Aufgabe, Link, Anhang je Dokument), IO-Roundtrip mit allen Inhalten.
- AGENTS.md um Aufgaben/Personen/Links/Anhänge und die unendliche Fläche ergänzt; Formatentscheidung JSON festgehalten.
- Fehler behoben: `npm --prefix ui run tauri dev` startete nicht (CLI lief in `ui/`). Skript lautet jetzt `cd .. && tauri`.

## Als Nächstes (Meilenstein 2 – Zeichenfläche)
0. Unendliche Fläche gemäß AGENTS.md (Zoom 2–4000 %, Verschieben per Leertaste/Mitteltaste/Trackpad, adaptives Raster, Rechnen relativ zum Ausschnitt, „zum Inhalt zurück“).
1. Tauri-Schicht: `Editor` im App-State (`Mutex`), Kommandos `new_document`, `get_document`, `execute(cmd, merge_key?)`, `seal`, `undo`, `redo`, `open`, `save` (mit Dialog-Plugin). Fehler als lesbare Meldungen an die UI.
2. UI: SVG-Zeichenfläche (Knoten, Baumverbindungen, Querkanten), Auswahl/Mehrfachauswahl, Zoom und Verschieben, Ziehen mit lokaler Vorschau → `MoveNodes` beim Loslassen.
3. Tastatur: Tab = Kind, Enter = Geschwister, F2/Tippen = Bearbeiten, Entf, Pfeile = Navigation, Strg/Cmd+Z / Umschalt+Strg/Cmd+Z.
4. Texte bearbeiten inline; Tippen als zusammengefasster Undo-Schritt.
5. Knotengröße: bis Meilenstein 4 misst die UI Text selbst; das Modell hat noch keine Größe (bewusst offen, siehe unten).

## Offene Fragen für spätere Meilensteine
- Knotengröße/Textmessung: Layout (Rust) braucht Knotengrößen. Plan: UI misst und meldet Größen, oder Rust misst mit den mitgelieferten Schriften (passt zum Ziel „ein Zeichenweg“). Entscheidung spätestens in Meilenstein 4.
- Stil, Notizen, Schlagworte, Anhänge fehlen im Modell noch; kommen mit Meilenstein 3, 5, 6 inklusive Formatversion 2 und Migration.

## Bekannte Fehler
- keine

## Nicht geprüft
- Aussehen des Fensters (Meilenstein 0): kein Bildschirmfoto möglich, fehlende Berechtigung zur Bildschirmaufnahme.
- `save`: Verzeichnis wird nach `rename` nicht per fsync synchronisiert; bei Stromausfall unter Linux theoretisch relevant.
- Windows und Linux: nicht gebaut. Installationspaket: nicht gebaut. App-Symbole sind Platzhalter.
