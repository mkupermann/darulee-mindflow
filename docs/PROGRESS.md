# Fortschritt

## Stand

**Aktueller Meilenstein:** 6 – Medien (noch nicht begonnen)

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

### Meilenstein 3 – Formatierung: fertig (2026-12-02)
- Kern: `style.rs` (Stil mit 50 Eigenschaften, Farben mit Asttoken, Füllungen, Pfeile, Linienformen, Raster), `theme.rs` (9 Farbschemata inkl. Hoher Kontrast und Druckfreundlich; 39 eingebaute Schablonen = 13 Formen × gefüllt/Umriss/weich), `resolve.rs` (Kaskade), `spans.rs` (formatierte Textteile).
- Befehle: `SetStyle`, `SetTemplate`, `Add/Update/RemoveTemplate`, `SetTheme`, `SetDefaultTemplate`, `SetTextSpans`, `FormatText`; `SetNodeText` verschiebt Textformatierung mit.
- Sitzung: `catalog`, aufgelöste Stile in `DocState`, Dokumentvorlagen (Leer, Brainstorming, Projektplan, Besprechungsnotiz, SWOT).
- Oberfläche: 15 Formen, Füllungen (Farbe, Verlauf, radial, Muster), Rahmen (Strich, Doppellinie, Radius), Schatten/Leuchten, Symbol, Beschriftung außen, Textformat inkl. Textteile, Texthintergrund und Kontur, Astlinien (gerade/gebogen/rechtwinklig, verjüngt), Verbindungen mit 9 Pfeilspitzen und Beschriftungsstil, Hintergrund und Raster aus dem Farbschema, Fang am Raster.
- Formatierungsleiste (⇧⌘F) für Themen, Verbindungen und Blatt: gemischte Werte bei Mehrfachauswahl, ↺ je Eigenschaft zurück zur Vorgabe, Schablonen-Galerie je Form, eigene Schablonen speichern, Standard je Form, Format kopieren/einfügen (⌥⌘C/⌥⌘V), Formatierung zurücksetzen. ⌘B/⌘I/⌘U wirken auf ganze Themen bzw. beim Bearbeiten auf die Markierung.
- „Neu“ öffnet ein Menü mit Dokumentvorlagen.
- Tests: 10 Kaskadentests (inkl. Property-Test „jede Stufe überschreibt nur, was sie setzt“), Zufallsfolgen um Stilbefehle und Emoji-Texte erweitert, 6 Sitzungstests, 39 Vitest-Tests, 24 Ende-zu-Ende-Prüfungen (10 neu für Formatierung).
- Behobene Fehler: Doppelklick auf ein Thema legte seit Meilenstein 2 ein neues freies Thema an, statt zu bearbeiten (Zeigererfassung); Knöpfe K/U/S hatten keinen zugänglichen Namen; React-Warnung im Texteditor; Aufgabensymbole im Schema „Nacht“ kaum sichtbar.

### Meilenstein 4 – Layout: fertig (2026-12-02)
- `crates/layout`: `arrange` (Mindmap ausgeglichen, radial, Baum rechts/unten, Organigramm, Fischgräte, Zeitleiste) und `route_orthogonal` (Linienführung um Hindernisse).
- Kern: `Sheet.layout`, Befehl `SetLayout`, `Editor::amend`. Sitzung: `layout` und `routes`. Dokumentvorlagen nutzen „Mindmap“ (SWOT: frei).
- Oberfläche: Auswahl „Anordnung“ in der Werkzeugleiste; automatische Neuanordnung nach jeder Änderung im selben Undo-Schritt; Ziehen = umhängen oder umsortieren; passende Astlinien je Layout (Gräten mit Rückgrat, Zeitachse mit Pfeil, rechtwinklige Organigramm-Linien, gerade radiale Linien); geführte rechtwinklige Querverbindungen mit Brücken an Kreuzungen.
- Tests: Property-Test „keine Überlappung, Wurzel bleibt, erneutes Anordnen ändert nichts“ für alle 7 Layouts (300 zufällige Bäume mit zufälligen Größen und eingeklappten Ästen); Property-Test Routing (rechtwinklig, Start/Ende auf dem Rand, kein Segment durch ein Thema; 200 Fälle); Gegenprobe mit absichtlich falschem Abstand schlägt an. Sitzung: Undo nimmt Thema samt Neuanordnung zurück. Vitest: Umsortieren, Brücken. Ende-zu-Ende: 21 neue Prüfungen, insgesamt 45.
- Behobene Fehler: Bei nur einem Hauptast wuchs die Mindmap nach links statt rechts; Rückgrat und Zeitachse waren weiß und unsichtbar.

### Meilenstein 5 – Wissen: fertig (2026-12-02)
- Kern: `Node.note`, `Node.tags`, `Sheet.frames`; Befehle `SetNote`, `SetTags`, `AddFrame`, `UpdateFrame`, `RemoveFrame`; `StyleTarget::Frame`; Rolle „frame“ in allen Farbschemata.
- Seitenleiste mit Reitern Format · Thema · Aufgaben · Personen:
  - Thema: Notiz (Markdown mit Vorschau), Schlagworte (mit Vorschlägen), Aufgabe (Status, Priorität, Beginn, Fällig, Fortschritt, Verantwortliche), Beteiligte, Links (Web/E-Mail, Thema auch auf anderem Blatt, defekte Ziele markiert, Klick springt/öffnet), Anhänge (Liste, Entfernen).
  - Aufgaben: Liste für Dokument/Blatt/Ast, Filter mit Abfragesprache, überfällig rot, Abhaken.
  - Personen: Verzeichnis anlegen/bearbeiten/entfernen (Verweise werden im selben Schritt entfernt), „Aufgaben zeigen“.
- Suchleiste (⌘F) über alle Blätter mit Trefferliste, Weiterspringen (Enter), Filter „abblenden“/„ausblenden“.
- Gliederungsansicht (⇧⌘O): Enter, Tab, ⇧Tab, ⌥⇧↑↓, ⌫, Pfeile; Aufgaben abhaken; wirkt in beide Richtungen.
- Rahmen (⌘G) um Auswahl, Titel per Doppelklick, auswählbar über Titelleiste, formatierbar, löschbar.
- Blattreiter: Doppelklick benennt um, Rechtsklick-Menü (umbenennen, verschieben, löschen mit Rückfrage).
- Sprung zu Themen klappt eingeklappte Vorfahren auf und zentriert.
- Weblinks öffnen über `tauri-plugin-opener`.
- Tests: Kern +2 (Notizen/Schlagworte, Rahmen), Zufallsfolgen um Notiz/Schlagworte/Rahmen erweitert; Vitest +11 (Abfragesprache, Markdown, Gliederung, Übersetzungsschlüssel); Ende-zu-Ende +21, insgesamt 66, stabil in mehreren Läufen.
- Behobene Fehler: schnelle Folgeänderungen an Aufgabe/Schlagworten/Personen/Stil überschrieben einander; Fokusverlust in der Gliederung nach dem Einrücken.

### Zwischenschritt nach Rückmeldung (2026-12-02): Usability, Anhänge, Bilder
- Usability-Prüfung nach Nielsen, Befunde und Status in `docs/USABILITY.md`; Prüfpflicht je Meilenstein in AGENTS.md ergänzt.
- Seitenleiste: »/« zum Einklappen, Symbolleiste mit Reitern im eingeklappten Zustand, ⌘\, Zustand wird gespeichert.
- Kontextmenü am Thema und auf der Fläche (auch per Tastatur), Befehlspalette ⌘K, klickbare Symbole am Thema, Notizvorschau als Tooltip, Rückgängig-Hinweis nach dem Löschen, Suchhilfe mit Beispielen.
- Anhänge aus Meilenstein 6 vorgezogen: Dateien per Dialog, Ziehen (auf Thema oder Fläche) und Einfügen; Bildgröße und Ton-/Videolänge werden gelesen; erstes Bild im Thema; Großansicht; Ton- und Videospieler; „Sichern unter …“; Medien bleiben beim Speichern/Öffnen erhalten.
- Kern/Sitzung: `add_asset`, `save_asset`, Medienauslieferung mit Range (Tauri-Protokoll `mmasset`, Dev-Server `/asset/`), `Attachment.width/height`.
- Tests: Sitzung +1, Medien-Range +1, Vitest +3 (Palette), Ende-zu-Ende +20 (insgesamt 86).

### Zwischenschritt nach Rückmeldung (2026-12-02): Verschieben, Andockpunkte, Layouts
- Frei verschieben überall: Ziehen heftet Thema/Zweig in automatischen Layouts an (`Node.pinned`, `SetPinned`), Teilbaum wächst weg vom Elternthema, Geschwister rücken nach; „Automatisch anordnen“ im Kontextmenü und ⌘K.
- Andockpunkte 12/3/6/9 Uhr und Mitte (`Edge.*_anchor`, `SetEdgeEnds`): Linien von Punkt zu Punkt ziehen, ins Leere = neues Thema, Endgriffe umhängen; rechtwinklige Führung respektiert die Seiten.
- Einrasten mit Hilfslinien beim Ziehen (⌥ aus).
- Layouts überarbeitet: Organigramm/Baum nach unten als Listen, Radial mit Bäumen nach außen; Galerie-Skript `scripts/layout_gallery.py` mit realistischer Map; Kompaktheitstest.
- Behoben: Linienführung fand keinen Weg zu einer abgewandten Seite (fehlender Außenrahmen im Suchraster).
- Tests: Kern +1, Layout +3 (Anheften, Anker-Routing, Kompaktheit), Vitest +7 (Anker, Einrasten), Ende-zu-Ende +9 (insgesamt 91).

### Meilenstein 6 – Medien (abgeschlossen 2026-12-02)
- Bild als Füllung für Themen, Rahmen und Blatthintergrund (Ausfüllen, Ganz zeigen, Kacheln).
- Ton-, Video- und Bildschirmaufnahme (Kontextmenü, ⌘K, Reiter „Thema“): Format wird zur Laufzeit gewählt (`MediaRecorder.isTypeSupported`), Abschnitte jede Sekunde an Rust (`begin/append/finish/cancel_recording`, temporäre Datei), Aufnahmeleiste mit Zeit, Vorschau, Beenden/Verwerfen; Ergebnis als Anhang, rückgängig machbar.
- macOS: `src-tauri/Info.plist` mit Mikrofon-/Kamera-Begründung.
- Behoben: Base64 für Blobs, deren MIME-Typ ein Komma enthält (`video/webm;codecs=vp9,opus`).
- Tests: Sitzung +1, Ende-zu-Ende +8 (insgesamt 99, mit simulierter Kamera/Mikrofon in Chromium).

### Export (Auftrag 2026-12-02, Teil von Meilenstein 8 vorgezogen)
- Dialog „Exportieren“ (⌘E, Werkzeugleiste, ⌘K) mit Vorschau der ersten Seite und Seitenzahl/Pixelmaß.
- Formate: PDF (mehrseitig, Text auswählbar, Schriften eingebettet), PNG (transparent möglich), JPG (Qualität), SVG (eigenständig, Bilder eingebettet), Markdown (mit Anhang-Ordner).
- Umfang: aktuelles Blatt, alle Blätter (PDF/Markdown), ausgewählter Zweig.
- Seite: A3, A4, A5, US Letter, US Legal oder an Inhalt anpassen; Hoch/Quer/automatisch; Rand; Karte eingepasst oder gekachelt in Originalgröße; Titel und Seitenzahlen. Bilder auf Papier mit 72–600 dpi, sonst 1–4×.
- Inhalte (PDF-Detailseiten, Markdown): Notizen, Anhänge und Bilder, Aufgaben, Personen, Links, Schlagworte, eingeklappte Zweige.
- Neues Crate `crates/export` (resvg, krilla); Sitzung: Methode `export`.
- Tests: Export-Crate 6, Sitzung +1, Vitest +5, Ende-zu-Ende +9 (insgesamt 107).

### Umbenennung (2026-12-02)
- „D'arulee MindMap“ in Fenster, Menü, Info, Dateidialog; Kennung `com.darulee.mindmap`.

### MCP-Server (2026-12-02)
- Assistenten (Claude, OpenCode, Claude Code …) lesen und bearbeiten die geöffnete Map: 13 Werkzeuge, jede Änderung ein Rückgängig-Schritt, erscheint sofort in der App.
- Dialog „Assistenten verbinden (MCP)“ (⌘K): an/aus, nur lesen, Status, fertige Konfiguration zum Kopieren, neuer Schlüssel; Anzeige in der Blattleiste.
- HTTP auf 127.0.0.1 mit Schlüssel und Origin-Prüfung; stdio-Brücke `--mcp-stdio`.
- In der echten App geprüft: Schlüssel und Origin werden abgewiesen, `get_map` über HTTP, `add_topics` über die stdio-Brücke, die App ordnet danach neu an.
- Tests: MCP-Crate 4, Ende-zu-Ende +7.

### Autosave, Meilenstein 8 und Meilenstein 7 (2026-12-02, Autopilot)
- Automatisches Speichern, Sicherungen und Wiederherstellungsdialog; Speicherstatus in der Werkzeugleiste.
- Export HTML/OPML/FreeMind/Text; Import Markdown/OPML/FreeMind über „Öffnen oder importieren“.
- BPMN- und ArchiMate-Blätter: Elementpalette mit Suche, 44 BPMN- und 62 ArchiMate-Elemente, alle Beziehungstypen, Typ ändern, Größe ändern, Flächen nehmen Inhalt mit, Regelhinweise mit Markierung, Export/Import BPMN 2.0 XML und ArchiMate-Austauschformat.
- Tests: Notation 6, Export/Interchange +4, Sitzung +1, Kern +1, Ende-zu-Ende 131.

### Meilenstein 9 – Feinschliff (2026-12-02, Autopilot)
- **Leistung mit 5.000 Themen gemessen** (Release-Build, M-Prozessor): Aufbau 107 ms, Neuanordnung 96–208 ms je nach Layout, eine Änderung 88 ms (Antwort 7,5 MB), Rückgängig 97 ms, Speichern 126 ms, Öffnen 105 ms. In der Oberfläche: Verschieben/Zoomen der ganz herausgezoomten Karte von 148 ms auf 8 ms je Bild (fertige Zeichnung wird verschoben, neu gezeichnet erst in der Pause; ab 600 sichtbaren Themen). Bei 100 % sind nur sichtbare Themen im Bild (8 ms).
- Ausrichten (6 Arten) und gleichmäßig Verteilen (2) für Mehrfachauswahl auf freien Blättern: Kontextmenü und ⌘K.
- Animation beim Neuanordnen (Themen gleiten, Linien blenden ein), abschaltbar über ⌘K, aus bei „Bewegung reduzieren“ und über 1.500 Themen.
- Tastatur: Dialoge halten den Fokus, Tab bleibt darin, Esc schließt, Fokus kehrt zurück; sichtbarer Fokusrahmen überall; Auswahllisten geben die Tastatur nach der Wahl an die Karte zurück.
- Wiederherstellung nach Absturz: siehe oben (Autosave).
- Installationspakete: `scripts/package.sh` baut für das eigene System; macOS-Paket gebaut und gestartet (`.app` 26 MB, `.dmg` 10 MB, Apple Silicon). Windows/Linux/universelles macOS über `.github/workflows/release.yml` (bei Versions-Tag).
- Release-Workflow: reicht noch keine Signier- und Notarisierungsgeheimnisse an `tauri-action` weiter; das macOS-Paket aus dem Workflow ist deshalb unsigniert. Lokal signiert `APPLE_SIGNING_IDENTITY` (siehe `DECISIONS.md` vom 05.12.2026).
- Usability: Willkommenskarte mit drei Tipps beim ersten Start; „⋯“ am aktiven Blattreiter.

### Notizordner (2026-12-02, auf Wunsch vor der Lernfunktion)
- Notizansicht (Werkzeugleiste, ⌘⇧N, ⌘K): Dateiliste mit Volltextsuche, Markdown-Editor mit Vorschau, `[[`-Vorschläge, anklickbare Verweise (legen fehlende Notizen an), „Verweise hierher“ aus Notizen und Themen, Umbenennen mit Anpassung der Verweise, Löschen, Tagesnotiz.
- Themen mit Notizdatei verknüpfen („Als Datei“ im Reiter Thema), Vorschau der Datei am Thema, „Als Map zeigen“, „Zweig in Notizen umwandeln“, „Als eine Datei exportieren (Notizen eingebettet)“.
- MCP: `list_notes`, `read_note`, `write_note`.
- Tests: Sitzung +3 (Vault), MCP +1, Vitest +3, Ende-zu-Ende +11 (insgesamt 144).

### Lernfunktion (2026-12-02)
- Reiter „Lernen“: fällig/neu/später, Umfang, Zweige mischen, Sitzung starten, Wissensstand auf der Map, Vorschläge des Assistenten, eigene Karten am Thema, Export.
- „Zum Lernen vormerken“ im Kontextmenü und über ⌘K; Karten aus Notiz, Unterthemen, `==Lücken==` und eigenen Karten.
- Sitzung unter der Map mit Tastatur (Leertaste aufdecken, 1–4 bewerten, Esc beenden); Abfragen der Unterthemen direkt auf der Map; Erklärung aufnehmen.
- MCP: drei Werkzeuge; Export für Anki (Textimport) und PDF-Faltkarten.
- Nebenbei behoben: Die Werkzeugleiste wurde breiter als das Fenster (Seite ließ sich seitlich verschieben); Titel, Status und Suche geben jetzt nach.
- Tests: Kern +3, Sitzung +2, MCP +1, Vitest +3, Ende-zu-Ende +13 (insgesamt 157).

### Import aus anderen Mindmap-Programmen (2026-12-03)
- XMind (`.xmind`, `content.json` und `content.xml`), MindManager (`.mmap`), SimpleMind (`.smmx`), iThoughts (`.itmz`); FreeMind-Import um Freeplane ergänzt. Übernommen werden Themen, Notizen, Weblinks, Schlagworte, eingeklappte Zweige und Aufgabenangaben; XMind bringt alle Blätter mit.
- „Öffnen oder importieren“ zeigt die neuen Dateiarten und einen eigenen Filter „Mindmaps anderer Programme“.
- Grundlagen, Grenzen und Unbelegtes stehen in `docs/DECISIONS.md` (2026-12-03).

### Zeichnen und Markieren (2026-12-03)
- Werkzeugleiste „Zeichnen“ mit Bleistift, Buntstift, Füller, Fineliner, Pinsel, Marker, Airbrush und Radierer; je Werkzeug eigene Farbe, Stärke und Deckkraft (bleiben erhalten). Erreichbar über die Werkzeugleiste und ⌘K, Esc beendet.
- Striche sind Befehle im Kern (`add_stroke`, `remove_stroke`, `move_strokes`, `set_stroke_style`) und Vektorobjekte im Dateiformat; Export wie am Bildschirm.
- Auswahlwerkzeug: Striche anklicken oder per Rahmen wählen, verschieben, umfärben, Stärke und Deckkraft ändern, löschen.
- Ebenen (Palette über die Zeichenleiste oder ⌘K „Ebenen“): Inhalt und beliebig viele Zeichenebenen; ein- und ausblenden, sperren, Deckkraft, umbenennen, Reihenfolge, duplizieren, nach unten vereinen, löschen. Befehle `set_layers`, `set_stroke_layers`.
- Radierer schneidet Teile heraus (oder entfernt ganze Striche), vier Größen; Auswahl mit Freihand-Lasso.
- Mindmaps: Themen liegen nie aufeinander; frei stehende und verschobene Zweige weichen an die nächste freie Stelle aus (`crates/layout/src/separate.rs`).
- Offen: Striche an Themen hängen; Mischmodi und Gruppen für Ebenen. Siehe `docs/DECISIONS.md` (2026-12-03).

### Bilder und Dateien auf der Fläche (2026-12-03)
- Themen mit Bild lassen sich am Bild ziehen; Themen mit Bild oder Datei haben einen Griff zum Ändern der Größe, das Bild wächst mit.

### Reiter und Verknüpfungen (2026-12-03)
- Reiterleiste für Blätter und geöffnete Notizen, ⌃Tab/⌃⇧Tab, Notiz-Reiter schließen und merken.
- Notizen verlinken Themen und Blätter (`[[` schlägt sie vor, „Verknüpfung kopieren“); Themen verlinken Notizen und deren Abschnitte; Sprung zum Abschnitt; Rückverweise.

### Neue Markdown-Notiz am Thema (2026-12-03)
- Kontextmenü und ⌘K: neue Notizdatei im Projekt- oder Notizordner (sonst neben der Karte), mit Titel und Ast, sofort mit dem Thema verbunden.

### Ast → Modell (2026-12-03)
- Kontextmenü „Als Modell“: BPMN-Prozess oder ArchiMate-Sicht aus einem Ast, neues Blatt mit Link, ein Rückgängig-Schritt. Regeln in `docs/DECISIONS.md`.

### Zeitmaschine (2026-12-03)
- Knopf „Verlauf“ und ⌘K: Regler über gespeicherte Stände (bis 30, in der Datei unter `versions/`) und die Schritte dieser Sitzung; Abspielen, Vergleichen mit jetzt, Wiederherstellen als ein Rückgängig-Schritt. Geprüft: Rust-Tests in core, io, session; 11 Browserprüfungen in WebKit und Chromium. Nicht geprüft: in der echten Tauri-App.

### Skizze → Struktur (2026-12-03)
- Knopf „Struktur“ in der Zeichenleiste und ⌘K: gezeichnete Kästen, Kreise, Rauten werden Themen (auf BPMN-Blättern Ereignis, Aufgabe, Gateway), Linien und Pfeile zwischen zwei Formen Verbindungen; ein Rückgängig-Schritt. Geprüft: 9 Rust-Tests, 1 Sitzungstest, mit der Maus gezeichnet in WebKit und Chromium (10 Prüfungen). Nicht geprüft: mit echtem Stift und echter Handzeichnung verschiedener Menschen; die Schwellen sind an synthetischen, leicht verwackelten Formen eingestellt.

### Präsentation als PowerPoint (2026-12-03)
- Export „PowerPoint“ im Exportdialog und ⌘K: Titelfolie je Blatt mit der Karte als Bild, eine Folie je Hauptast (drei Ebenen Aufzählung, Fortsetzungsfolien ab 12 Zeilen), Notizen als Sprechernotizen. Geprüft: 5 Rust-Tests (alle Teile wohlgeformt, alle Beziehungen aufgelöst, Inhalte), 1 Sitzungstest, Browser in WebKit und Chromium mit Prüfung der Datei durch python-pptx, Darstellung über die macOS-Schnellansicht. Nicht geprüft: Öffnen in PowerPoint selbst, Keynote und Google Präsentationen.

### Schreiben mit dem Stift (2026-12-03)
- Schreibgefühl: Glättung (1€-Filter, Aus/Leicht/Stark), Neigung (Bleistift, Buntstift, Pinsel), Vorausschau für die Vorschau (`getPredictedEvents`, sonst der letzte Schritt fortgesetzt).
- Schrift am Thema (`Node.ink`), Seiten (`Node.page`, liniert/kariert/gepunktet/blanko), Zoom-Fenster mit Weiterrücken und neuer Zeile, Halten begradigt (Rust `straighten`).
- Radierer wirkt auf Schrift an Themen; Größenänderung einer Seite lässt die Schrift an ihrem Platz; Schrift in Skizzen-Kästen wird Schrift des neuen Themas.
- Geprüft: Rust (Befehle mit Rückgängig, Zufallsfolgen, Validierung, Begradigen, Skizze), Vitest (Filter, Neigung, Vorausschau, Zoom-Fenster-Geometrie), Browser WebKit und Chromium (21 Prüfungen mit der Maus, Export als SVG).
- **Nicht geprüft:** echte Stifte. Weder Apple Pencil noch Windows Ink noch ein Grafiktablett standen zur Verfügung; Druck, Neigung (`altitudeAngle`, `tiltX/tiltY`) und die Handballen-Erkennung sind nur mit der Maus und in Unit-Tests geprüft. Die Glättungswerte sind an synthetischem Zittern eingestellt, nicht an echter Handschrift. iPad und Windows nicht ausprobiert.

### Handschriftliche Notizen (2026-12-03)
- Drei Wege (Kontextmenü „Handschriftliche Notiz“ und ⌘K): am Thema (`Node.note_ink`, Schreibblock im Detailbereich), auf eigenem Blatt (`handwritten_note`: neues Blatt mit Seite, Link vom Thema; „Seite“ hängt weitere Seiten darunter an), als Datei im Notizordner (`Name.md` + `Name.ink.svg`, im Notizfenster beschreibbar).
- Fehler behoben: Seiten ließen sich im Zeichenmodus nicht verschieben oder verkleinern (Griff oben, Ecke unten rechts).
- Geprüft: Rust (Befehl, Seite, Sitzung, Notizordner inkl. abgelehnter Namen), Vitest (SVG hin und zurück, Einbettung), Browser WebKit und Chromium (13 Prüfungen, dazu die früheren Schreibtests).
- Nicht geprüft: Anzeige der `.ink.svg` in Obsidian selbst; echte Stifte (siehe oben).

### Board-Werkzeuge und Freihand-Formen umformen (2026-12-03)
- Leiste links (Auswählen, Hand, Haftnotiz, Text, Form, Stift, Verbindung, Rahmen), Haftnotizen (`kind = board.sticky`, acht Farben, Tab = nächste, Text schrumpft bis er passt), Formen klicken oder aufziehen, Textfeld, Rahmen um Objekte, Verbindung ziehen; ⌘K-Einträge.
- Ausgewählte Striche: Ecken skalieren (mit Spitze), Knauf dreht (⇧ 15°); Befehl `ReshapeStrokes`.
- Geprüft: Rust (Befehl, alles oder nichts, Zufallsfolgen), Vitest (Abbildungen), Browser WebKit und Chromium (14 Prüfungen).
- Nicht umgesetzt: Drehen von Themen und Formen (nur Freihand-Striche drehen); Anfasser an allen vier Ecken von Formen (weiterhin die Ecke unten rechts).

### Stifte mit Spitze (2026-12-04)
- Spitze mit Winkel und Rundheit (`Stroke.nib`), eigene Konturberechnung für ovale/flache Spitzen; Regler in der Zeichenleiste (Rund/Feder, Winkel, Rundheit, „dreht mit dem Stift“); Drehen eines Strichs dreht seine Spitze.
- Pinsel mit acht Borsten unterschiedlicher Länge und Stärke; Bleistift und Buntstift mit feinerer Körnung und Abdunkeln beim Überlagern; weichere Druckkurve.
- Geprüft: Rust (Spitze gespeichert, geprüft, ältere Dateien ohne Feld), Vitest (Federprinzip mit Gegenprobe: runde Spitze gleich breit), Browser WebKit und Chromium (5 Prüfungen), Ansicht aller Werkzeuge.
- **Nicht erreicht:** Procreate-Niveau im strengen Sinn. Procreate stempelt gerasterte Pinselspitzen mit Papier- und Spitzentextur auf der GPU; hier sind Striche Vektorkonturen (damit Zoom, Export und Dateigröße stimmen). Körnung und Borsten sind angenähert. „Dreht mit dem Stift“ nimmt die Drehung zu Beginn des Strichs, nicht fortlaufend. Mit echtem Stift nicht geprüft.

### Prozess-Template SIPOC-R / ETVX (2026-12-04)
- Blattvorlage (Reiterleiste „+ ETVX“, ⌘K, auch als Dokumentvorlage) mit Kontext, leerem Schritt und ausgefülltem Beispiel P-02 → P-03; Baustein „ETVX-Prozessschritt“ (⌘K, Rechtsklick auf die Fläche), verketteter Schritt per Rechtsklick (Exit → Entry, Outputs werden Inputs).
- Prüfhinweise: Schnittstellenlücke (Exit A ≥ Entry B über „Deckt Entry“), fehlende Prüfmethode, fehlende Maßnahme, vage Begriffe; auch auf Mindmap-Blättern mit ETVX-Schritten.
- Tabellenzellen brechen um (höchstens 12 Zeilen), Zeilen wachsen mit.
- Geprüft: Rust (Aufbau, Beispiel ohne Hinweis, je eine Gegenprobe pro Regel, Vorlage beider Sprachen, Sitzung mit Rückgängig), Vitest (Umbruch), Browser WebKit und Chromium (6 Prüfungen, keine Überlappung der 16 Tabellen), Ansicht bei 61 %.

## KI-Chat in der Seitenleiste (2026-12-15, Wunsch des Auftraggebers)
- Fertig: Reiter „KI“ (auch neben der Notizansicht), Assistenten Claude Code, Codex, OpenCode, Ollama, Arten Ask und Auto, Kontext aus Zweig/Blatt/Notiz/Textdatei, „Frag die KI“ im Rechtsklick auf Thema, Notiz, Datei und in ⌘K. Kern in `crates/assist`, Oberfläche in `ui/src/ai`.
- Geprüft: 7 Tests im Kern (Ausgabe lesen, Aufrufe, Programme finden, Stoppen, Rückfall), 12 Unit-Tests der Oberfläche, 30 Browser-Prüfungen mit dem Platzhalter-Assistenten. Von Hand in der Leiste (Browser gegen den echten Kern): Claude Code (erster Text nach 9 s), OpenCode mit `anthropic/claude-haiku-5-5` (2 s), Ollama `qwen3.6:27b` (erster Text nach 5 bis 16 s, fertig nach 63 bis 74 s); jeweils Vorschlag mit drei Unterthemen, übernommen.
- Nicht geprüft: Codex (nicht installiert; Aufruf und Ausgabeformat nur nach Dokumentation). Die Leiste im echten App-Fenster. Der Fall „kein Assistent installiert“ (nur im Code). Ollama-Modelle, die `--think=false` ablehnen (Rückfall nur mit einem nachgestellten Programm getestet). Windows.
- Bekannt: OpenCode streamt nicht, die Antwort kommt am Stück. Das Standardmodell von OpenCode war auf diesem Rechner abgekündigt; dann zeigt die Leiste dessen Fehlermeldung und man wählt ein Modell. Wird die App mitten in einer Antwort beendet, läuft das gestartete Programm zu Ende. Fragen an Claude Code laufen ohne gespeicherte Sitzung.
- Offen: kein README-Bild der Leiste; Tutorial und Hilfe nennen sie noch nicht; die KI kann keine Themen löschen oder verschieben und keine Aufgabenfelder setzen; auf Diagrammblättern legt sie nichts an.

## KI: Zugriff, Aufwand, Anhänge, Verlauf; Rechtsklick auf Notizen (2026-12-15, Vorgabe des Auftraggebers)
- Fertig: Schalter „Dateien und Internet lesen“ (Standard an), Aufwand, Dateien anhängen, Verlauf früherer Chats, Menü an Notizen im Baum. OpenCode läuft jetzt als Nur-Lese-Agent; vorher konnte es schreiben und Befehle ausführen.
- Geprüft: 9 Tests im Kern, 17 Unit-Tests in `ui/src/ai`, 45 Browser-Prüfungen im KI-Szenario. Von Hand über den Kern: Claude Code mit Zugriff liest Datei und Webseite und schreibt nicht, ohne Zugriff nichts davon; OpenCode liest beides und schreibt nicht.
- Nicht geprüft: Codex. Das echte App-Fenster, darunter der Dateidialog für Anhänge und die Abfragen von macOS für Ordner und Netzwerk. Zugriff auf Adressen im lokalen Netzwerk (nur eine öffentliche Seite abgerufen). Aufwand „mittel“ und „hoch“ bei Claude Code, alle Stufen bei Ollama.
- Offen: Anhänge per Ziehen in den Chat; eigene Namen für Chats; Dateien im Notizbaum umbenennen oder löschen.

### README für jede Zielgruppe (2026-12-16)
- Abschnitt „Who it is for“ / „Für wen“: je Rolle eine Zeile mit Sprung in den Rundgang; Lizenz oben in einem Satz. Rundgang gekürzt, die langen Absätze stehen wortgleich in `docs/guide/notes.md` und `docs/guide/tasks.md`. Neue kurze Abschnitte Kanban-Board, Aufgaben-Kalender (neues Bild), KI-Chat. „Status“ nennt jetzt: kein gleichzeitiges Bearbeiten, keine Cloud-Synchronisation.
- Geprüft: alle Sprunganker und Dateiverweise in beiden READMEs und den Leitfäden (Skript), jede Funktion der Tabelle am Code, die Werkzeugzahl 41 über einen Test mit Gegenprobe. Nicht geprüft: Darstellung der Tabelle auf GitHub im schmalen Fenster und auf dem Handy.
- Offen: Das deutsche README heißt „Kurzfassung“, führt die Aufgaben aber weiter ausführlich; seine Tabelle hat keine Sprunglinks, weil der deutsche Rundgang keine Zwischenüberschriften hat. Der Satz „in production use“ ist entfallen (Widerspruch zu „in development“); Entscheidung des Auftraggebers.

### Vier Meldungen vom 16.12.2026
- Notationselemente: Mindestgröße statt fester Größe, wenn der Text nicht passt; Beschriftung mittig (Katalog, `text_align: Center`, Anmerkung bleibt links); Typsymbol über `symbolBox` innerhalb der Form (Sechseck: am Ende der Oberkante), Text weicht ihm aus.
- Suchergebnisse innerhalb des Fensters; Rahmen-Kontextmenü; Präsentation mit sichtbaren Reitern.
- Geprüft: Vitest (Wachsen, Symbol frei, Sechseck), Rust (Ausrichtung), Browser WebKit und Chromium für jeden Punkt; `scripts/ui_check.py` um `board_scenario` erweitert (441 Prüfungen grün, jetzt auch mit `UI_URL`/`RPC_PORT` gegen andere Ports lauffähig). Nachgestellt mit einer Kopie der Datei des Auftraggebers, die Datei selbst nicht verändert.
- Nicht geprüft: im echten App-Fenster. Bestehende Elemente, deren Ausrichtung der Nutzer selbst auf „links“ gesetzt hat, bleiben links (Überschreibung am Objekt).

### Ast als Aufgabe (17.12.2026)
- Markieren eines Asts als Aufgabe macht alle Zweige darunter zu Unteraufgaben; neue Themen unter einer Aufgabe werden Unteraufgaben.
- Geprüft: Vitest (5 Fälle), Browser WebKit und Chromium, ein Rückgängig-Schritt; `board_scenario` in `scripts/ui_check.py` erweitert.
- Nicht geprüft: im echten App-Fenster.

## Als Nächstes
1. Rückmeldung des Auftraggebers zu Lernfunktion und Notizordner einarbeiten.
2. Leistung: Antworten des Kerns als Änderungen statt als ganzes Dokument (bei 5.000 Themen kostet jede Änderung rund 0,2 s plus Verarbeitung in der Oberfläche).
3. Offene Usability-Befunde (Werkzeugleiste beschriften, WYSIWYG-Notizen), Dateizuordnung `.mindmap` im Finder, Signierung/Notarisierung der Pakete.

## UX-Gutachten vom 02.12.2026 und seine Umsetzung

Ein unabhängiger Gutachter-Agent (`.claude/agents/ux-gutachter.md`) hat die App im Browser begangen: `docs/ux-gutachten/BERICHT.md`, 35 Befunde (5 mit Grad 3, 22 mit Grad 2, 8 mit Grad 1). Die Umsetzung steht je Befund in `docs/ux-gutachten/UMSETZUNG.md`: 29 erledigt, 6 teilweise, keiner offen.

Neu in der App dadurch: Kopieren/Einfügen/Duplizieren von Themen, Einfügen von Listen, Schnellerfassung (⇧⌘K), Präsentation (⇧⌘P), Übersichtskarte (⇧⌘M), Hilfe mit Kürzeln (?), Vorlagen „BPMN-Prozess“ und „ArchiMate-Schichtensicht“, Ziehen aus der Element-Palette, Sprache und Erscheinungsbild wählbar, Werkzeugleiste mit Beschriftung, Seitenleiste als Überlagerung in kleinen Fenstern.

Zweiter Durchgang am selben Tag: alle 35 erledigt; die Messung zu Kontrast und Klickflächen (F27) steht im Bericht des Veröffentlichungs-Testers (`docs/release/REPORT.md`). Im Browser nicht gezielt nachgestellt: F21 (Linien um Beschriftungen).

Nicht geprüft: alles davon in der echten Tauri-App (Chromium und WebKit über Playwright gegen den Kern).

## Als Nächstes (vom Auftraggeber am 02.12.2026 genannt)

1. ~~Personen verantworten auch Themen und Zweige~~ – umgesetzt am 02.12.2026: Feld `owners` am Thema, Befehl `set_node_owners`, Abschnitt „Verantwortlich“ im Reiter „Thema“ (mit Anzeige geerbter Verantwortung), Avatare am Thema, Suche `verantwortlich:name`, „Verantwortete Themen zeigen“ im Personenverzeichnis, Markdown-Export und MCP-Ausgabe. Nachgezogen: eigenes Abzeichen für Verantwortliche am Thema, Verantwortliche im HTML-Export. OPML und FreeMind kennen kein Feld dafür; dort fehlen sie.
2. ~~Drei Ablageformen~~ – umgesetzt am 02.12.2026: Projektordner (`.darulee/project.json`), Projektdatei `.mindproject` (packen/entpacken), Dialog „Projekt“ (Knopf links in der Blattleiste, ⌘K), Maps des Projekts öffnen, neue Maps landen im Projektordner, Notizen des Projekts. Format in `docs/FORMAT.md`. Nicht geprüft: die Ordner- und Dateidialoge der echten App (im Browser mit Pfadabfrage geprüft). Nachgezogen: gemeinsames Personenverzeichnis je Projekt, Verweise auf andere Maps des Projekts, Neuladen von Ordner und Notizen beim Zurückkehren ins Fenster. Bewusst offen: gemeinsame Schablonen je Projekt (siehe `DECISIONS.md`).
3. **Veröffentlichung vorbereiten** – Stand 02.12.2026: Lizenz (PolyForm Noncommercial 1.0.0), englisches `README.md` (deutsches unter `README.de.md`), sieben englische Tutorials unter `docs/tutorials/` mit Bildschirmfotos aus `scripts/tutorial_shots.py`, und der Veröffentlichungs-Tester: `python3 scripts/release_check.py` (Bericht nach `docs/release/REPORT.md`), dazu der Agent `release-tester`, der das Urteil nach `docs/release/VERDICT.md` schreibt, und die Checkliste `docs/release/CHECKLIST.md` mit den Prüfungen, die nur ein Mensch machen kann. Offen: Videos, vollständige Liste der Fremdlizenzen mit Texten, Signierung der Installationspakete, Inhaltssicherheitsrichtlinie (CSP) der App, alle manuellen Prüfungen der Checkliste.
4. ~~BPMN- und ArchiMate-Elemente in der Mindmap~~ – umgesetzt am 02.12.2026: Palette „Elemente“ auf Mindmap-Blättern (BPMN/ArchiMate umschaltbar), Element als Unterthema oder frei, Thema zu Element umwandeln und zurück. Nachgezogen: Beziehungstyp zwischen zwei Elementen derselben Notation, Äste in Astfarbe, „Einpassen“ hält die Übersichtskarte frei, Knopf „Elemente“ in der Werkzeugleiste.
5. ~~Tabellenobjekt auf allen Blättern~~ – umgesetzt am 02.12.2026: Feld `table` am Knoten, Befehl `set_table`, Darstellung auf der Fläche, Editor im Reiter „Thema“ (Zeilen, Spalten, Überschrift, Einfügen aus Tabellenkalkulation), Einfügen über Werkzeugleiste, Kontextmenü und ⌘K, Suche in Zellen, Markdown-Export als Tabelle, Ausgabe für Assistenten. Nachgezogen: Zellen direkt auf der Fläche bearbeiten, Zeilen und Spalten an beliebiger Stelle, Tabelle in HTML-, OPML-, FreeMind- und Textexport, Markierung in der Gliederung. Bewusst offen: Spaltenbreiten von Hand (siehe `DECISIONS.md`).
9. Assistenten-Schnittstelle (MCP) erweitert (Auftraggeber, 02.12.2026): 40 Werkzeuge, siehe `DECISIONS.md`. Offen: schreibende Werkzeuge an der laufenden App ausprobieren; `README.md` und Tutorials nennen die neuen Werkzeuge noch nicht.
8. Abschlusslogik für Aufgaben, Export der Auswahl, zuletzt geöffnete Dateien, Symbolauswahl (Auftraggeber, 02.12.2026): umgesetzt, siehe `DECISIONS.md`. Offen: Die Tutorials erwähnen diese vier Dinge noch nicht; Symbole im PNG-/PDF-Export nicht geprüft.
7. Menüleiste (Auftraggeber, 02.12.2026): umgesetzt, siehe `DECISIONS.md`. Nicht geprüft: Anklicken der Einträge in der echten App, Windows und Linux.
6. Umhängen per Drag-and-drop: Der Auftraggeber meldete, es gehe nicht. In Chromium und WebKit ließ es sich nicht nachstellen; behoben wurde die wahrscheinlichste Ursache (das Ziel musste exakt getroffen werden). Rückmeldung des Auftraggebers steht aus.

## Offene Fragen für spätere Meilensteine
- Knotengröße/Textmessung: Layout (Rust) braucht Knotengrößen. Plan: UI misst und meldet Größen, oder Rust misst mit den mitgelieferten Schriften (passt zum Ziel „ein Zeichenweg“). Entscheidung spätestens in Meilenstein 4.
- Stil, Notizen, Schlagworte, Anhänge fehlen im Modell noch; kommen mit Meilenstein 3, 5, 6 inklusive Formatversion 2 und Migration.

## Formeln in Notizen (2026-12-07, Wunsch des Auftraggebers)
- `$…$` und `$$…$$` in Markdown-Notizen werden mit KaTeX gesetzt (`ui/src/knowledge/math.ts`, `Formula.tsx`, Parser in `markdownRender.tsx`). Begründung und Grenzen in `DECISIONS.md`.
- Tests: `ui/src/knowledge/math.test.ts` (6 Fälle: Satz im Text, Beträge und `\$`, Code und Hervorhebung, Block-Formeln mit Zeilenangaben, offenes `$$`, Fehler und Sicherheit).
- Geprüft unter Windows 11: Darstellung einer echten Lernnotiz und einer Themennotiz in der Oberfläche gegen den echten Kern (Chromium, Bildschirmfotos), `./scripts/check.sh` grün, MSI gebaut. `scripts/ui_check.py` 157/157 ok; unter Windows nur mit einer Seite, die sich als macOS ausgibt, weil die Prüfung Mac-Kürzel (⌘N) sucht. Zwei Konsolenfehler im Medientest (HTTP 400) treten unter Windows auch ohne diese Änderung auf (Gegenprobe auf `main`). Nicht geprüft: WebKit (macOS-App). Nicht umgesetzt: Formeln im Thementext auf der Fläche und in den Exporten.

## Kanban-Board und Filterleiste (2026-12-15, Wunsch des Auftraggebers)
- Vorlage „Kanban-Board“ (neues Dokument und „+ Kanban“ als Blatt): `crates/session/src/templates.rs`. Spalten sind Themen mit `Node.column_status` (Befehl `SetColumnStatus`), Regel in `crates/core/src/kanban.rs` und `ui/src/board/kanban.ts`. Filterleiste: `ui/src/board/FilterBar.tsx`, `filter.ts`; Alternativen in der Suche (`#a,b`, `@anna,ben`) in `ui/src/knowledge/query.ts`. Begründung und Grenzen in `DECISIONS.md`.
- Tests: Kern +3 (Befehl, Board-Regel), Sitzung +1 und ein erweiterter, MCP +1, Vitest +9 (insgesamt 236), Ende-zu-Ende +26 (insgesamt 183).
- Geprüft unter macOS (Chromium gegen den echten Kern): `./scripts/check.sh` grün, `scripts/ui_check.py` 183/183 ohne Konsolenfehler, PNG- und SVG-Export des Boards angesehen, App gebaut und gestartet.
- Nicht geprüft: das Board in der echten App per Hand (WKWebView), Windows und Linux, Boards mit sehr vielen Karten, ein Board mit zwei Spalten für denselben Status (die erste gewinnt).
- Nachtrag am selben Tag: Kartenzahl am Spaltenkopf (Marke `cards` in `ui/src/canvas/scene.ts`), „Board-Spalte für Status“ im Kontextmenü und über ⌘K, Hinweis im Hilfe-Dialog, Abschnitt 8 in `docs/tutorials/02-notes-tasks-people.md`. Vitest +1 (237), Ende-zu-Ende +6 (189). Das Tutorial-Bild `02-kanban.png` entstand mit den Schritten, die jetzt in `scripts/tutorial_shots.py` stehen; das ganze Skript lief dafür nicht, die übrigen Bilder sind unverändert.
- Offen: Ein Chip trifft wie die Suche auf den Wortanfang, `#test` nimmt also `#testplan` mit. Die ⌘K-Einträge für Spalten sind nicht im Browser durchgeklickt. Kein Limit je Spalte.

## Notizordner als Baum (2026-12-15, Wunsch des Auftraggebers)
- Die Notizliste zeigt Ordner, Unterordner (auch leere) und ihre Notizen als Baum, umschaltbar auf die flache Liste: `ui/src/notes/tree.ts`, `NotesView.tsx`; der Kern meldet die Ordner (`Vault::folders`, Feld `folders` der Auflistung). Begründung und Grenzen in `DECISIONS.md`.
- Tests: Sitzung +1, Vitest +6 (243), Ende-zu-Ende +7 (196).
- Geprüft unter macOS (Chromium gegen den echten Kern): `./scripts/check.sh` grün, `scripts/ui_check.py` 196/196 ohne Konsolenfehler.
- Nicht geprüft: Ordner mit sehr vielen Notizen (die Liste wird nicht virtualisiert), Tastaturbedienung des Baums mit Pfeiltasten (es gibt nur Tab und Enter), die echte App per Hand.
- Die offenen Punkte dieses Abschnitts (Ordner anlegen, umbenennen, löschen, Notizen verschieben, neue Notiz im Ordner) sind im nächsten Abschnitt erledigt.

## Ordner verwalten und Dateivorschau im Notizordner (2026-12-15, Wunsch des Auftraggebers)
- Ordner im Baum anlegen, umbenennen (F2), verschieben (Ziehen oder „Verschieben nach“) und nach Rückfrage löschen; Notizen in Ordner verschieben; „Neue Notiz hier“. Kern: `Vault::create_folder`, `rename_folder`, `folder_contents`, `delete_folder`, Aufrufe `vault_folder_*`. Oberfläche: `ui/src/notes/NoteTree.tsx`.
- Vorschau für Text, PDF, Bild, Video und Ton im Notizordner: `Vault::files`, `file_path`, `media::serve_file`, Weg `mmasset://localhost/vault/…`; Oberfläche `ui/src/notes/FilePreview.tsx`. Begründung und Grenzen in `DECISIONS.md`.
- Nebenbei behoben: Beim Umbenennen einer Notiz blieb ihre Handschrift-Datei (`.ink.svg`) am alten Ort liegen.
- Tests: Sitzung +6 (Ordner, Handschrift, Dateiliste, Aufrufe, Teilabrufe, Pfade), Vitest +7 (250), Ende-zu-Ende +22 (218).
- Geprüft unter macOS (Chromium gegen den echten Kern): `./scripts/check.sh` grün, `scripts/ui_check.py` 218/218 ohne Konsolenfehler. Im Browser belegt: Text, Bild, Ton (WAV) und Video (WebM, mit Spulen) werden geladen; beim PDF nur, dass der Rahmen die Datei mit richtigem Typ bekommt, denn Chromium ohne Fenster zeigt keine PDFs.
- **Umgesetzt, aber nicht geprüft:** die Vorschau in der echten App (WKWebView), insbesondere PDF im Rahmen und MP4/MOV/MP3; Ziehen im App-Fenster; Windows und Linux.
- Offen: Löschen in den Papierkorb statt endgültig; einzelne Dateien umbenennen, verschieben, löschen; Dateien, die die App nicht zeigen kann, mit dem Standardprogramm öffnen.

## Tempo im Notizordner (2026-12-15, Fehlermeldung des Auftraggebers)
- Behoben: Notiz oder Datei öffnen dauerte in einem großen Notizordner 30 bis 60 s. Ursache und Messwerte in `DECISIONS.md` („Notizordner wird einmal gelesen“). Kern: `Scan` in `crates/session/src/vault.rs`.
- Test: `the_folder_is_read_once_and_build_output_is_left_out` (ein Durchgang je Auflistung, keiner beim Lesen und Suchen, eigene Änderungen sofort sichtbar).
- Gemessen mit dem Entwicklungsserver im optimierten Build; **nicht gemessen in der installierten App**.
- Offen: Die Rückverweise lesen bei jedem Öffnen alle Notizen. Der Baum zeichnet alle Zeilen, auch bei sehr vielen Ordnern.

## Notizordner wechseln (2026-12-15, Fehlermeldung des Auftraggebers)
- Behoben: Der Notizordner ließ sich nach der ersten Wahl nur über ⌘K wechseln, und neben einem offenen Projekt hielt die Wahl nicht über den Neustart. Jetzt „Ordner wechseln …“ am Fuß der Notizliste; Begründung in `DECISIONS.md`.
- Ende-zu-Ende +3 (221), im Browser gegen den echten Kern; die Ordnerwahl dort über `prompt`, **der Auswahldialog der App ist nicht geprüft**.

## Vorlagen für neue Notizen (2026-12-15, Wunsch des Auftraggebers)
- „+“ in der Notizliste und „Neue Notiz hier“ am Ordner bieten acht Vorlagen in Deutsch und Englisch: `ui/src/notes/templates.ts`, Texte in den Sprachdateien. Begründung in `DECISIONS.md`.
- Behoben: Sofortiges Benennen einer neuen Notiz benannte die zuvor gezeigte Notiz um (`NotesView.tsx`, Namensfeld).
- Tests: Vitest +4 (254), Ende-zu-Ende +6 (227). Im Browser belegt sind die deutsche Auswahl, Besprechungs- und Risiko-Notiz; die übrigen Vorlagen und die englischen Fassungen nur über die Unit-Tests (vorhanden, eigener Text, gleiche Zahl von Abschnitten).
- Angepasst: `scripts/tutorial_shots.py` wählt nach „+“ jetzt „Blank“; das Skript lief danach nicht.

## Aufgaben-Kalender (2026-12-15, Wunsch des Auftraggebers)

- Neue Ansicht „Aufgaben-Kalender“ neben Map und Gliederung: Werkzeugleiste „Kalender“ und ⌘K. Zeigt die Aufgaben aller Blätter am Tag ihrer Fälligkeit, als Tag, Woche (Montag bis Sonntag, mit Kalenderwoche) oder Monat.
- Filter als Chips: Verantwortliche, Status, Priorität, Schlagworte. Mehrere Werte einer Art heißen „einer davon“, verschiedene Arten grenzen weiter ein.
- Ziehen auf einen anderen Tag ändert die Fälligkeit über den vorhandenen Befehl `set_task` (ein Rückgängig-Schritt); ein Beginn wandert mit. Aufgaben ohne Termin stehen in der Spalte „Ohne Termin“; dorthin ziehen nimmt den Termin weg. Dieselben Schritte stehen im Rechtsklick-Menü einer Aufgabe.
- Klick öffnet die Details in der Seitenleiste, Doppelklick zeigt das Thema auf der Map.
- Logik in `ui/src/calendar/calendar.ts` (9 Unit-Tests), Ansicht in `CalendarView.tsx`, 29 Browser-Prüfungen in `ui_check.py` (`calendar_scenario`).
- Nicht geprüft: das echte App-Fenster (Ziehen in WKWebView), Dokumente mit sehr vielen Aufgaben, englische Oberfläche nur über den Schlüsseltest.
- Offen: kein Bild im README, Hilfe und Tutorials nennen den Kalender nicht; die Hinweiszeile unten zeigt weiter die Tasten der Map; Aufgaben werden nur am Fälligkeitstag gezeigt, nicht als Balken von Beginn bis Fälligkeit; der Filter wird nicht gemerkt.

## ArchiMate-Austausch: Eigenschaften, Textfelder, Container, Sprache (2026-12-15, Vorgang 1 auf GitHub)

- Themen haben `properties` (Name, Wert), Befehl `set_properties`, in der Leiste im Reiter „Element“ unter „Eigenschaften“ zu sehen und zu ändern (nur bei Elementen einer Notation oder wenn schon Eigenschaften da sind).
- Import liest `propertyDefinitions` und `properties` je Element; ein Wert ohne bekannte Definition behält die Referenz als Namen. Export schreibt je Name eine Definition (`type="string"`) nach den Beziehungen und die Werte am Element.
- Sichtknoten ohne `elementRef`: `Label` wird ein Kasten ohne Notationstyp, `Container` mit Inhalt ein Rahmen um seine Elemente, ein leerer `Container` ein gestrichelter Kasten. Zurück: Rahmen werden `Container`, typlose Themen auf ArchiMate-Blättern `Label`.
- `xml:lang` folgt der Sprache der Oberfläche; über die Assistenten-Schnittstelle (MCP) bleibt es `en`, sie kennt keine Sprache.
- Geprüft: 1 Kerntest, 1 Austauschtest mit eigener Beispieldatei (`crates/notation/tests/data/archimate_properties.xml`), 10 Browser-Prüfungen (`properties_scenario`).
- Nicht geprüft: Öffnen der exportierten Datei in Archi; Prüfung gegen das XSD der Open Group (die Reihenfolge der Elemente folgt der Beispieldatei aus dem Vorgang und meiner Kenntnis des Schemas); die Datei aus dem Vorgang selbst (nicht ins Projekt übernommen).
- Offen: Eigenschaften an Beziehungen und am Modell werden nicht gelesen; Tabellen und Schlagworte werden nicht exportiert (kein Gegenstück im Format); die Lage eines importierten Containers ergibt sich aus seinen Elementen, seine eigene Größe geht verloren; verschachtelte Container werden zu einzelnen Rahmen.

## Aufgaben-Kalender: neue Aufgabe am Tag (2026-12-15, Wunsch des Auftraggebers)

- Doppelklick auf die freie Fläche eines Tages oder das Plus dort öffnet ein Eingabefeld; Enter legt ein Thema mit Aufgabe und dieser Fälligkeit an (ein Rückgängig-Schritt), Escape nichts.
- Ziel: das gezeigte Blatt, bei einem Diagramm das erste Mindmap-Blatt; auf einem Board die Spalte für „Offen“, sonst unter dem ersten Zentralthema. Ohne Mindmap-Blatt sagt eine Meldung, was fehlt.
- Geprüft: 3 Unit-Tests, 5 Browser-Prüfungen. Nicht geprüft: echtes App-Fenster.

## Aufgaben in Notizen, Projekt und Thema (2026-12-15, Wunsch des Auftraggebers)

- **Checkbox = Aufgabe:** `crates/session/src/note_tasks.rs` liest Checkbox-Zeilen der Notizen als Aufgaben und schreibt sie zurück (Aufrufe `vault_tasks`, `vault_task_set`). Die Schreibweise steht in `docs/FORMAT.md`. Geschrieben wird nur, wenn die Zeile noch so dasteht, wie sie gelesen wurde.
- **Kalender und Aufgabenliste** zeigen Notiz-Aufgaben neben den Aufgaben der Map (Kalender: Notiz-Symbol am Eintrag; Liste: Abschnitt „Aus Notizen“, nur im Bereich „Dokument“). Ziehen, Rechtsklick und ein Formular (Klick) ändern die Zeile in der Notiz; Doppelklick öffnet die Notiz.
- **„Aufgabe erstellen“** im Kopf des Notiz-Editors: markierte Zeilen werden Checkboxen, markierte Wörter eine eigene Aufgabe unter der Zeile. Die Vorschau zeigt auch `[/]`, `[!]`, `[-]` als Kästchen.
- **Projekt und Thema:** zwei neue Felder an jeder Aufgabe (`project`, `subject`), im Reiter „Thema“ bei der Aufgabe einstellbar, in Notizen als `+Name` und `~Name`. Filter: Chips im Kalender und in der Filterleiste des Boards, Auswahlfelder in der Aufgabenliste, in der Suche `projekt:` / `thema:` (englisch `project:` / `subject:`).
- Geprüft: 5 Rust-Tests (4 Notiz-Aufgaben, 1 Kern), 14 neue Unit-Tests der Oberfläche, 20 Browser-Prüfungen (`note_tasks_scenario`).
- Nicht geprüft: das echte App-Fenster; Notizordner mit sehr vielen Notizen (jede Auflistung liest alle Notizen); Notizen, die ein anderes Programm ändert, während das Formular offen ist (die Änderung wird dann abgelehnt und neu gelesen, das ist nur im Rust-Test belegt); englische Oberfläche nur über den Schlüsseltest.
- Offen: Notiz-Aufgaben erscheinen nicht als Karten auf dem Kanban-Board und nicht in der Suche der Map (⌘F); keine Wiederholungen, keine Unteraufgaben; aus dem Kalender legt der Doppelklick weiter eine Map-Aufgabe an, keine Notiz-Aufgabe.

### Nachtrag am selben Tag: drei offene Punkte geschlossen

- **KI-Leiste:** Die Gliederung nennt Priorität, Projekt und Thema einer Aufgabe. Ist der Kalender zu sehen, bekommt die KI alle Aufgaben (Map: `t1` …, Notizen: `n1` …). Neue Aktion `set_task` (Status, Beginn, Fälligkeit, Priorität, Projekt, Thema) für Themen und Notiz-Aufgaben; `add_topics` nimmt bei `task` auch ein Objekt mit diesen Feldern. Der Auftrag an die KI nennt die Schreibweise der Aufgabenzeile.
- **Assistenten-Schnittstelle (MCP):** `list_tasks` nennt Projekt und Thema und listet danach die Aufgaben aus Notizen mit Notiz und Zeile; `update_topic` setzt `project` und `subject`; neues Werkzeug `update_note_task`.
- **Personen:** Ein Name in einer Notiz gilt als Person des Verzeichnisses, wenn er ihr voller Name ist oder ein Namensteil, den nur eine Person trägt (`personName`). Kalender und Aufgabenliste zeigen dann einen Chip und eine Farbe; die Notiz bleibt, wie sie geschrieben ist. Das Formular bietet die Personen des Verzeichnisses als Knöpfe an.
- **Hilfe und Tutorial:** zwei Hinweise im Hilfe-Dialog; Tutorial 2 hat die Abschnitte 9 (Kalender) und 10 (Aufgaben in Notizen, Projekt und Thema) mit zwei Bildern (`calendar_shots` in `scripts/tutorial_shots.py`, einzeln ausgeführt; das ganze Skript lief nicht).
- Geprüft: 1 Rust-Test der Schnittstelle, 6 Unit-Tests, 7 Browser-Prüfungen (KI gegen den Mock-Assistenten). Nicht geprüft: ein echter Assistent mit `set_task`; die Werkzeuge über einen echten MCP-Client; die englische Hilfe im Bild.

## Blatt merkt sich Zoom und Position (2026-12-16, Fehlermeldung des Auftraggebers)

Ursache: Jeder Wechsel zu einem Blatt passte es neu ins Fenster ein. Behoben: Die Oberfläche merkt sich je Blatt Zoom und Position und zeigt sie beim Zurückkommen wieder (Blattleiste, Reiter, Blattwechsel per Tastatur, Verweis auf ein Blatt). Ein Blatt, das noch nicht gezeigt wurde, wird eingepasst; „An Fenster anpassen“ passt weiter ein. Gemerkt wird für die Sitzung, nicht in der Datei: Nach dem Öffnen eines Dokuments wird wieder eingepasst.

Geprüft: Szenario `sheet_view` mit 6 Prüfungen in Chromium und WebKit; `ui_check.py` gesamt 405 (Chromium).

## Ortswahl schloss sich in der App (2026-12-15, Fehlermeldung des Auftraggebers)

Ursache: WebKit (die Web-Ansicht der App) gibt einem angeklickten Knopf keinen Fokus. Das Eingabefeld der neuen Kalender-Aufgabe verlor ihn deshalb „an nichts“ und das Formular schloss sich, bevor die Ortswahl aufging. In Chromium trat das nicht auf, dort liefen bisher alle Browser-Prüfungen. Behoben: Knöpfe im Formular nehmen den Fokus nicht; nach der Ortswahl geht er zurück ins Feld.

WebKit ist für Playwright inzwischen vorhanden (`ENGINE=webkit`). Einzeln in WebKit bestanden: places 22, calendar 34, subtasks 18, note_tasks 27, kanban 32, notes 19, files 30, note format 16. Der ganze Lauf in WebKit geht nicht durch: Das Aufnahme-Szenario läuft dort unzuverlässig in eine Zeitüberschreitung, das KI-Szenario scheitert am Lesen der Zwischenablage (36 Prüfungen davor bestehen). Beides ist nicht untersucht. Merke: Formulare, die beim Fokusverlust handeln, immer auch in WebKit prüfen.

## Wohin eine Aufgabe gehört (2026-12-15, Wunsch des Auftraggebers)

Fertig: Pfadzeile an jeder Aufgabe (Kalender, Aufgabenliste), Gruppieren nach Herkunft/Projekt/Person/Status (Aufgabenliste, „Ohne Termin“), Eingang als Standardort neuer Kalender-Aufgaben mit Ortswahl am Feld (`PlacePicker`), Kurzschreibweise im Feld, Schild am Mauszeiger beim Ziehen (Kalender und Board), Meldung mit „Rückgängig“ nach Anlegen, Verschieben und Ablegen auf dem Board. Kern: `vault_task_parse`, `vault_task_new`, `vault_task_remove`.

Geprüft: 1 Rust-Test, 8 Unit-Tests (`places.test.ts`), Browser-Szenario `places` mit 22 Prüfungen; `ui_check.py` gesamt 399.

Nicht geprüft: echtes App-Fenster (das Ziehen im Kalender ist im Test mit nachgestellten Ereignissen geprüft). Offen: Stufe 3 (eine Regel für das Ablegen, „Verschieben nach …“); in der Monatssicht steht die Pfadzeile nur im Tooltip; in schmalen Wochenspalten wird sie abgeschnitten; „Ohne Termin“ hat kein eigenes „+“.

## Unteraufgaben (2026-12-15, Wunsch des Auftraggebers)

Fertig: Unteraufgaben in Notizen (eingerückte Checkbox, `NoteTask.parent`, `vault_task_add`), Baum mit Griff und Zähler in der Aufgabenliste (Map und „Aus Notizen“), im Kalender und in der Notiz-Vorschau, „+“ in der Liste und „Unteraufgabe hinzufügen“ im Kalendermenü. `list_tasks` der Assistenten-Schnittstelle nennt die Zeile der Aufgabe darüber.

Geprüft: 1 Rust-Test, 13 Unit-Tests, Browser-Szenario `subtasks` mit 18 Prüfungen; `ui_check.py` gesamt 377.

Nebenbefund: In `ui_check.py` hieß das Szenario der Notiz-Formatleiste wie das ältere Format-Szenario und hat es verdeckt; das ältere (11 Prüfungen) lief seit `af0dc37` nicht, das neue doppelt. Umbenannt in `note_format_scenario`; beide laufen wieder.

Nicht geprüft: echtes App-Fenster. Offen: Die KI-Leiste kann keine Unteraufgabe in einer Notiz anlegen; im Kalender lässt sich eine Unteraufgabe nicht per Ziehen einer anderen Aufgabe zuordnen; die Gliederung zeigt keinen Zähler.

## Formatierungsleiste in Notizen (2026-12-15, Wunsch des Auftraggebers)

- **Leiste:** `ui/src/notes/FormatBar.tsx`, 19 Formate in vier Gruppen, über der Vorschau rechts (bleibt beim Rollen stehen) und über dem Text links. Die Logik steht als reine Funktion in `ui/src/notes/format.ts` (`applyFormat`): Zeichenformate umschließen die Markierung und nehmen sich wieder weg, Zeilenformate (Überschrift, Listen, Checkbox, Zitat) gelten für alle berührten Zeilen, Tabelle und Trennlinie kommen auf eigene Zeilen.
- **Rechts schreiben:** Die Leiste wirkt auf den Teil, der gerade offen ist. Ist keiner offen, beginnt ein Knopf einen neuen Teil am Ende. Per Maus bleibt die Markierung erhalten; per Tastatur darf die Leiste den Fokus nehmen, ohne dass der Teil schließt. ⌘B und ⌘I auf beiden Seiten.
- **Vorschau** (`markdownRender.tsx`, auch im KI-Chat): neu `~~…~~`, `==…==`, Zitat, Codeblock mit Zäunen, Tabelle mit Ausrichtung, Trennlinie.
- Nebenbei: Die Schreibmarke wird beim Öffnen eines Teils sofort ans Ende gesetzt, nicht mehr einen Moment später (das überschrieb eine gleich danach gesetzte Markierung).
- Geprüft: 9 Unit-Tests für die Formate, 5 für die Vorschau, 16 Browser-Prüfungen (`format_scenario`), Bild angesehen. Nicht geprüft: das echte App-Fenster; die englische Leiste im Bild; sehr schmale Fenster (die Leiste bricht in zwei Zeilen um).
- Offen: keine Tabellenbearbeitung über Knöpfe (Zeile/Spalte einfügen); Überschriften nur bis Stufe 3; verschachtelte Listen werden in der Vorschau flach gezeigt; kein Unterstreichen und keine Textfarbe, weil Markdown das nicht kennt; die Knöpfe zeigen nicht an, welches Format an der Schreibmarke gilt; ein `---` als erste Zeile (Kopfdaten anderer Programme) erscheint jetzt als Linie; der HTML-Export einer Map nutzt einen eigenen Weg für Notizen und kennt die neuen Elemente nicht.

## Bekannte Fehler
- Behoben 2026-12-03: Absturz der App beim Löschen des letzten Themas eines Mindmap-Blatts (Ausweich-Durchgang des Layouts). Programmfehler in einem Aufruf beenden die App nicht mehr, sondern erscheinen als Meldung.
- keine

## Nicht geprüft
- Zeichnen mit echtem Stift oder Touchscreen (Druck, Handballenschutz, Zeichnen mit dem Finger): nicht geprüft, nur Maus mit simuliertem Druck in WebKit und Chromium. Ob WKWebView den Druck eines Grafiktabletts meldet, ist offen.
- Zeichnen in der echten App (Tauri-Fenster): nicht durchgeklickt.
- Import aus anderen Mindmap-Programmen: gegen neun echte Beispieldateien aus fremden Projekten geprüft, nicht gegen Dateien aus selbst installierten Programmen (XMind, MindManager, SimpleMind, iThoughts, Freeplane sind nicht installiert). SimpleMind-Kontrollkästchen, MindManager-Termine und `.xmmap` sind nur aus Schema oder fremdem Code abgeleitet.
- Gesamter Prüflauf `scripts/ui_check.py` in WebKit: bricht im Aufnahme-Szenario ab, weil der Test-WebKit kein simuliertes Mikrofon kennt (`getUserMedia` antwortet dort nie; die Schalter dafür gibt es nur in Chromium). Die Szenarien danach sind in WebKit deshalb nicht gelaufen.
- Anki-Import nicht in Anki selbst ausprobiert (nicht installiert); die Datei folgt dem dokumentierten Textimport. PDF-Faltkarten nicht ausgedruckt.
- Lernplan nur mit simulierten Tagen in Tests geprüft, nicht über echte Wochen.
- Notizordner mit einem echten Obsidian-Vault nicht ausprobiert (nur mit selbst angelegten Dateien); Ordnerauswahl der echten App nicht durchgeklickt. Änderungen an Dateien von außen (Obsidian, Cloud-Abgleich) werden erst beim erneuten Öffnen der Notiz bzw. der Liste gesehen, es gibt keine Dateiüberwachung und keine Konflikterkennung.
- Windows, Stand 04.12.2026: gebaut und geprüft unter Windows 11 (Rust 1.100, Node 26). `./scripts/check.sh` läuft durch. `npm --prefix ui run tauri build` endet ohne Fehler und liefert das MSI (11 MB, x64, unsigniert). Zoom-Geste, Kürzelnamen und Zeilenenden sind korrigiert, siehe `DECISIONS.md` vom 04.12.2026. An der gebauten App geprüft: Geste (simuliert), Tastatur, Sichern, Öffnen, Export, Bilder, Notizordner, Datei-Dialoge.
- Windows, nicht geprüft: die Zoom-Geste mit echten Fingern, eine echte Ton- oder Videoaufnahme, Stift und Touch, die Assistenten-Brücke im vollen Durchlauf, der Release-Workflow.
- Windows, bewusst offen: kein NSIS-Paket (`-setup.exe`), weil das Apostroph im Produktnamen Tauris Vorlage bricht. Kein ARM-Build. Keine Signierung.
- Windows, Stand 05.12.2026 mit den Änderungen vom macOS-Paket: Prüfsuite grün, MSI gebaut und installiert. `LICENSE.md` und `THIRD-PARTY-LICENSES.md` liegen im Installationsordner. Ein Doppelklick auf eine `.mindmap`-Datei öffnet sie in der App. Die Content Security Policy meldet im Prüflauf (Start, Bearbeiten, Sichern, Öffnen, Bild im Dokument, Export, Notizordner) keinen Verstoß. Nicht geprüft unter der neuen Policy: Aufnahme und Wiedergabe von Ton und Video, Handschrift, `.mindproject` per Doppelklick.
- Installationspakete für Linux nicht gebaut (nur Workflow geschrieben, nicht ausgeführt).
- macOS, Stand 05.12.2026: universelles Paket (Intel und Apple Silicon) lokal gebaut und mit der Developer ID eines Partners signiert; Hardened Runtime mit Berechtigungen für Mikrofon und Kamera. `codesign --verify --deep --strict` und `spctl --assess` akzeptieren die App, die `.dmg` (22 MB) ist signiert, die App startet aus der `.dmg`. Noch nicht notarisiert (keine Zugangsdaten); eine aus dem Netz geladene Kopie wird Gatekeeper deshalb noch aufhalten.
- macOS, nicht geprüft: Fensterinhalt und CSP per Augenschein (kein Bildschirmfoto möglich), Aufnahme in der signierten App, Doppelklick auf `.mindmap`/`.mindproject` im Finder, Intel-Hardware, Release-Workflow mit Signier-Geheimnissen.
- Bearbeiten in der Oberfläche mit 5.000 Themen nicht als Ganzes gemessen (nur Kernaufrufe und Bildrate); spürbare Verzögerung je Änderung ist zu erwarten.
- Tastaturbedienung nicht mit einem Screenreader geprüft.
- BPMN-/ArchiMate-Dateien nicht in Camunda Modeler, bpmn.io oder Archi geöffnet (nicht installiert); nur Rundlauf und Strukturprüfung.
- Symbole der ArchiMate-Elemente sind vereinfachte eigene Zeichnungen, nicht die Normsymbole im Detail.
- MCP mit echtem Claude Desktop / OpenCode nicht verbunden (Protokoll über HTTP und stdio-Brücke von Hand geprüft). Unter Windows schreibt die Release-Version ohne Konsole; ob die stdio-Brücke dort mit Pipes funktioniert, ist ungetestet.
- Export in der echten App (Sichern-Dialog von Tauri) nicht durchgeklickt; im Browser-Modus mit Pfadabfrage geprüft. PDF-Darstellung nur mit `pdftoppm` angesehen, nicht in Acrobat/Vorschau.
- Export großer Karten (Grenze 16 384 px je Kante für PNG/JPG) nicht gemessen.
- Aufnahme in der echten App (WKWebView): Bildschirmaufnahme per `getDisplayMedia` braucht neuere macOS-Versionen; die App meldet dann „wird hier nicht unterstützt“. Nur in Chromium mit simulierten Geräten geprüft; Bildschirmaufnahme gar nicht automatisch.
- Anhänge liegen im Kern im Arbeitsspeicher; die Aufnahme selbst wird beim Aufnehmen auf die Platte gestreamt, erst beim Beenden geladen.
- Bildfüllungen (`fill: image`) für Themen und Hintergrund: im Modell vorhanden, Darstellung folgt mit den Medien (Meilenstein 6).
- Rahmen verschieben (mit Inhalt) per Ziehen gibt es nicht; Rahmen folgen ihren Themen.
- Weblinks öffnen in der echten App (opener-Plugin): nicht ausprobiert, im Browser-Modus geprüft.
- Medien in der echten App (Protokoll `mmasset`, Abspielen in WKWebView, „Sichern unter“ mit Dialog): nicht ausprobiert; im Browser-Modus über den Dev-Server geprüft.
- Drag-and-drop aus dem Finder in die echte App: nur mit synthetischem Ereignis im Browser geprüft.
- Notiz-Editor ist reiner Text mit Vorschau, kein WYSIWYG.
- Linienbrücken gibt es nur für rechtwinklig geführte Querverbindungen, nicht für gerade/gebogene Linien.
- Während des Tippens in einem Thema wird nicht neu angeordnet, erst beim Bestätigen; ein wachsendes Thema kann bis dahin Nachbarn überdecken.
- Leistung der Neuanordnung und Linienführung bei großen Blättern nicht gemessen (Meilenstein 9); jede Änderung löst zwei weitere Kernaufrufe aus.
- Schatten und Leuchten nutzen `feDropShadow`; in Chromium geprüft, in WKWebView nicht.
- Ansichtsprüfung lief in Chromium, nicht in WebKit (passende WebKit-Version fehlt). In der echten App sind nur Tastatur und Titel per Protokoll geprüft, nicht das Aussehen.
- Zwei-Finger-Zoom und Trackpad-Wischen in WKWebView: Code vorhanden (Safari-`gesture`-Ereignisse), aber nicht mit echtem Trackpad getestet.
- Dateidialoge „Öffnen“/„Sichern“ der echten App: nicht durchgeklickt (Speichern/Öffnen selbst ist im Kern getestet).
- Im Entwicklungsmodus ruft React (StrictMode) `new_document` beim Start zweimal auf; harmlos, im Release-Build nicht vorhanden.
- Leistung mit vielen Knoten: nicht gemessen (Meilenstein 9). Jede Antwort überträgt das ganze Dokument.
- Aussehen des Fensters (Meilenstein 0): kein Bildschirmfoto möglich, fehlende Berechtigung zur Bildschirmaufnahme.
- `save`: Verzeichnis wird nach `rename` nicht per fsync synchronisiert; bei Stromausfall unter Linux theoretisch relevant.
- Windows und Linux: nicht gebaut. Installationspaket: nicht gebaut. App-Symbole sind Platzhalter.

## 16.12.2026 – filter chips combine tags

- `toggleChip` writes a second tag as its own term (`#bug #"wichtigkeit: blocker"`); tags of one "Kind:" share a term; people as before. Unit tests in `board/filter.test.ts` (one old expectation changed: two tag chips used to give `#a,b`), two new checks in the Kanban scenario.
- Not checked in the app window by hand.

## 16.12.2026 – links with an @ in the path

- A web address whose path carries an @ (Teams message links: `…/19:…@thread.v2/…`) was read as an e-mail address and stored as `mailto:https://…`. `isEmail` no longer accepts a slash or colon. Unit test and one check in the knowledge scenario.

## 16.12.2026 – right mouse button drags the view

- Canvas: pressing the right button and dragging pans like a hand; released within 4 px it opens the context menu as before (Ctrl+click and the menu key open it directly). The menu ignores the late context-menu event of the click that opened it.
- Found on the way: a pan added each step to the last drawn view, so steps were lost when several moves arrived before the next render (seen in WebKit: 12 of 120 px). A pan is now reckoned from where it began; this also covers Space+drag and the middle button.
- New scenario `right_drag_scenario` (6 checks), green in Chromium and WebKit. Not tried with a real mouse in the app window.

## 16.12.2026 – filter bar as pick lists; links open in the app

- Filter bar: one pick list per kind of filter instead of all values side by side (people, plain tags, one list per "Kind: value" tag kind, project, subject). A list stays open for several picks, shows a field to narrow it down from nine values, closes on a press outside or Escape; the closed chip names the first pick and "+n". `tagGroups` in `board/filter.ts` with a unit test. The Kanban and note-task scenarios click through the lists now (their old selectors addressed the spread-out chips).
- Links: `opener:allow-open-url` alone allows the command but no address, so every web link in the built app ended in "Not allowed to open url". Added `opener:allow-default-urls` (http, https, mailto, tel). A unit test reads the capability file. Not clicked in the app window by me.

## 16.12.2026 – outline shows long texts in full

- The outline's text field had a fixed height of one line, so a text that wraps was cut after its first line (`height: 28px` beat `field-sizing: content`). It is as high as its lines now. Engines without `field-sizing` get the height from the app (`fitFields` in `Outline.tsx`: after every drawing, while typing, on a change of width).
- `outline_wrap_scenario` (16 checks): a row with a tag, a person and a date beside its text; typed and stored text; narrow and wide window; reopening the outline; all of it once more with `field-sizing` switched off. Green in Chromium and WebKit. Not looked at in the app window.
- Seen, not changed: the root row has an 18 px font on an 18 px line, so its lines sit tight when it wraps.

## 16.12.2026 – a subtask is a task directly under a task

- `taskAbove` (task list) and `collectTasks` (calendar) look at the direct parent only. One expectation in `calendar.test.ts` changed with the rule; new test for `taskAbove`. Subtask and calendar scenarios green in Chromium and WebKit.
