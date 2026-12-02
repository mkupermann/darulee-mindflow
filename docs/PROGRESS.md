# Fortschritt

## Stand

**Aktueller Meilenstein:** 3 – Formatierung (noch nicht begonnen)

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

### Meilenstein 2 – Zeichenfläche: fertig (2026-12-02)
- `crates/session`: Sitzung (Editor, Assets, Pfad, Speicherstand) mit `dispatch`; Tauri-Kommando `rpc`; Dev-Server `--features devserver` für den Browser. 5 Tests.
- Dateidialoge über `tauri-plugin-dialog`; Fenstertitel mit „•“ bei ungesicherten Änderungen; Nachfrage vor Verwerfen.
- Unendliche Fläche (`ui/src/canvas/`): Zoom 2–4000 % um den Zeiger (⌘+Mausrad, Pinch, Safari-Gesten, ⌘+/−/0), Verschieben per Mausrad/Leertaste/mittlerer Taste, Punktraster passt Dichte an, Culling außerhalb des Ausschnitts, Detailstufe beim Herauszoomen, „Zurück zum Inhalt“, Einpassen (⇧1).
- Themen: drei Ebenenstile, Astfarben, Abzeichen für Aufgabe/Priorität/Personen/Links/Anhänge, Ein-/Ausklappen mit Zähler, Querverbindungen mit Pfeil und Beschriftung.
- Bedienung: Tab/Enter/F2/Tippen, Pfeiltasten, ⌫, /, ⌘L, ⌘A, ⌘Z/⇧⌘Z, ⌘N/O/S; Klick/Umschalt-Klick, Rahmenauswahl, Ziehen mit lokaler Vorschau (Teilbaum zieht mit), Ziehen auf Thema = umhängen, Doppelklick = freies Thema bzw. Bearbeiten; Blatt-Reiter mit „+“.
- Tests: 27 Vitest-Tests (Ansichtsmathematik inkl. 10¹² vom Ursprung, Umbruch, Szene, Navigation, Platzierung, Befehlsbau); `scripts/ui_check.py` (Playwright/Chromium gegen echten Kern): Tastatur-Szenario hell+dunkel, 13 Maus-Prüfungen. In 6 Folgeläufen stabil.
- Echte Tauri-App unter macOS geprüft per Fernsteuerung + Protokoll: Tab, Tippen, Enter, ⌘Z, ⇧⌘Z kommen korrekt an; ⌘Z nimmt neues Thema samt Text in einem Schritt zurück; Fenstertitel stimmt.
- Behobene Fehler aus der Ansichtsprüfung: verlorene Zeichen nach Tab/Enter, Rückgängig nur halb wirksam, Absturz beim Anlegen unter einem gerade erst angelegten Thema, umgehängte Themen lagen deckungsgleich auf dem Ziel, Einklapp-Symbol bei kleinem Zoom zu groß.

## Als Nächstes (Meilenstein 3 – Formatierung)
1. Stilmodell in `crates/core`: Eigenschaften für Form, Füllung, Rahmen, Text, Kante, Blatt-Hintergrund, alle optional; Kaskade Farbschema → Schablone → Objekt; Befehle `SetStyle`/`ResetStyle`; Formatversion bleibt 1 bis zur ersten Veröffentlichung.
2. Die festen Ebenenstile und Astfarben aus `ui/src/canvas/scene.ts` werden zum Standard-Farbschema; CSS-Variablen in der Zeichnung durch aufgelöste Farben ersetzen (Voraussetzung für identischen Export).
3. Formenbibliothek (13 Formen, siehe AGENTS.md) als SVG-Pfadgeneratoren, Schablonen je Form, Farbschemata (≥ 8).
4. Formatierungsleiste mit Anzeige gemischter Werte bei Mehrfachauswahl; Format übertragen.

## Offene Fragen für spätere Meilensteine
- Knotengröße/Textmessung: Layout (Rust) braucht Knotengrößen. Plan: UI misst und meldet Größen, oder Rust misst mit den mitgelieferten Schriften (passt zum Ziel „ein Zeichenweg“). Entscheidung spätestens in Meilenstein 4.
- Stil, Notizen, Schlagworte, Anhänge fehlen im Modell noch; kommen mit Meilenstein 3, 5, 6 inklusive Formatversion 2 und Migration.

## Bekannte Fehler
- keine

## Nicht geprüft
- Ansichtsprüfung lief in Chromium, nicht in WebKit (passende WebKit-Version fehlt). In der echten App sind nur Tastatur und Titel per Protokoll geprüft, nicht das Aussehen.
- Zwei-Finger-Zoom und Trackpad-Wischen in WKWebView: Code vorhanden (Safari-`gesture`-Ereignisse), aber nicht mit echtem Trackpad getestet.
- Dateidialoge „Öffnen“/„Sichern“ der echten App: nicht durchgeklickt (Speichern/Öffnen selbst ist im Kern getestet).
- Im Entwicklungsmodus ruft React (StrictMode) `new_document` beim Start zweimal auf; harmlos, im Release-Build nicht vorhanden.
- Leistung mit vielen Knoten: nicht gemessen (Meilenstein 9). Jede Antwort überträgt das ganze Dokument.
- Aussehen des Fensters (Meilenstein 0): kein Bildschirmfoto möglich, fehlende Berechtigung zur Bildschirmaufnahme.
- `save`: Verzeichnis wird nach `rename` nicht per fsync synchronisiert; bei Stromausfall unter Linux theoretisch relevant.
- Windows und Linux: nicht gebaut. Installationspaket: nicht gebaut. App-Symbole sind Platzhalter.
