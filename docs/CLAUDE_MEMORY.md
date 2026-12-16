# Gedächtnis für Assistenten (Claude Code und andere)

Was ein Assistent über dieses Repo wissen muss, das nicht schon im Code, in `CLAUDE.md` (Auftrag), `AGENTS.md`, `docs/DECISIONS.md` oder `docs/PROGRESS.md` steht: Arbeitsweise, Prüfwege, Stolperfallen und wo welche Funktion liegt. Zu Beginn jeder Sitzung zusammen mit `docs/PROGRESS.md`, `docs/DECISIONS.md` und `git log --oneline -20` lesen. Das Repo ist öffentlich: hier stehen keine persönlichen Daten.

## Arbeitsweise, die sich bewährt hat

- **Erst prüfen, dann committen.** Commit nur, wenn `./scripts/check.sh` grün ist **und** die Oberflächen-Regression (`scripts/ui_check.py`, 157 Prüfungen) grün ist. Einmal wurde vor dem Ende der Prüfungen committet; das ist der Fehler, den diese Regel verhindert.
- **Tests nie abschwächen.** Schlägt ein Test fehl, wird der Code repariert. Ändert sich Verhalten bewusst (z. B. neue Vorlage, neue Felder), wird der Test angepasst und die Änderung **in der Commit-Nachricht begründet**. Beispiel: Der Test „Füller schwillt mehr als dreifach an“ blieb, die Druckkurve wurde angepasst.
- **Commit-Nachrichten** englisch, aussagekräftig, ohne `Co-Authored-By`-Zeile und ohne Hinweis auf den Assistenten (Vorgabe der Organisation).
- **Nicht anfassen:** unversionierte Dateien des Auftraggebers im Projektordner (z. B. eigene `.mindmap`-Dateien, eigene Ordner). Nie committen, nie löschen.
- **Jede Funktion:** Rust-Kern + Befehl + Tests, Oberfläche, beide Sprachdateien (`ui/src/i18n/de.json`, `en.json`), Doku (`DECISIONS`, `PROGRESS`, `USABILITY`, bei Formatänderung `FORMAT`), README-Zeile; erreichbar über Werkzeugleiste oder Kontextmenü **und** ⌘K.
- **Ehrlich berichten:** Was nicht mit echter Hardware oder in Fremdprogrammen geprüft wurde (Stift, iPad, Windows, PowerPoint, Obsidian, Camunda, Archi), steht ausdrücklich in `PROGRESS.md` und im README unter „Status and limitations“.
- **Ansehen, nicht nur testen:** Nach Oberflächenänderungen Bildschirmfotos machen und beurteilen (Abstände, Lesbarkeit, Überdeckung durch Leisten). Mehrere Fehler wurden nur so gefunden (versetzte Tabellen, gestrichelte Schleifen, Zoom-Rahmen unter der Leiste).

## Neues Feld im Modell – die Checkliste

1. `crates/core/src/model.rs`: Feld mit `#[serde(default)]` (ältere Dateien bleiben lesbar, keine neue Formatversion nötig), in `Node::new` bzw. Konstruktor setzen, Gültigkeit prüfen (`validate_node_content` / `Stroke::validate`).
2. Befehl in `crates/core/src/command.rs`: Variante, Eintrag in der Liste der betroffenen Blätter, `apply` liefert die Umkehrung, Validierung vor jeder Änderung (alles oder nichts).
3. Tests: Rundlauf in `crates/core/tests/commands.rs` (`roundtrip`, `rejected`), Fall in `crates/core/tests/random_sequences.rs` (auch absichtlich ungültige Werte).
4. `cargo test -p mindmap-core` erzeugt die TypeScript-Typen neu (`ui/src/generated/`, ts-rs).
5. Oberfläche: Alle Stellen, die Knoten- oder Strich-Literale bauen, brauchen das neue Feld (u. a. `clipboard.ts`, `ops.ts`, `canvas/scene.ts`, mehrere `*.test.ts`); `npx tsc -b` findet sie.
6. `docs/FORMAT.md` ergänzen.

## Prüfen im Browser

- Kern als Entwicklungsserver bauen: `cargo build -p mindmap-mcp --features devserver --bin devserver` (das Feature liegt im Paket `mindmap-mcp`, nicht in `mindmap-session`). Nach Kernänderungen den laufenden Server beenden und neu starten, sonst testet man alten Code.
- Oberfläche statisch bauen mit `VITE_DEVSERVER_URL=http://127.0.0.1:<port>/rpc npx vite build --outDir <ordner>` und per `python3 -m http.server` ausliefern. Die Ports 5173/5174 gehören dem `tauri dev` des Auftraggebers; für eigene Prüfungen andere Ports nehmen.
- Hilfen für Playwright-Skripte: `docs/ux-gutachten/skripte/common.py` (`rpc`, `state`, `UI`, `RPC`). Immer in **WebKit** (die Engine der macOS-App) und **Chromium** prüfen.
- README-Bilder und -Clips: `scripts/readme_media.py [namen …]` mit `UI_URL` und `RPC_URL`; braucht ffmpeg. Clips nacheinander, der Kern ist für alle derselbe.

## Stolperfallen (jede hat schon Zeit gekostet)

- `npx tsc --noEmit -p .` im Ordner `ui` prüft **nichts** (Projektreferenzen). Richtig: `npx tsc -b`.
- SVG-Text hat in WebKit kein `innerText`; `textContent` nehmen.
- Mit `record_video` hält Playwright Elemente nie für „stabil“: über Mauskoordinaten klicken (`bounding_box` + `mouse.click`).
- Bei Zoom unter etwa 30 % zeichnet die Fläche keinen Text (Detailstufe): Themen dann über ihre Kennung aus dem Kernzustand ansprechen, nicht über `has_text`.
- Die Zeichenleiste verdeckt oben etwa 220 px, die Seitenleiste beginnt bei x ≈ 1092 (Fenster 1440 × 900). Testkoordinaten dort hinein treffen die Leiste, nicht die Fläche.
- `page.reload()` im Test kann ein neues Dokument anlegen; Zustand über `rpc("execute", …)` setzen, ohne neu zu laden.
- Begrenzungsrahmen eines Themas (`[data-node]`) schließt Schatten und Hilfslinien ein; für Koordinaten die Umrisslinie nehmen: `[data-node='…'] > g > path`.
- Nach `cargo fmt` stimmen Text-Anker für Skript-Patches nicht mehr; Datei neu lesen.
- clippy mit `-D warnings`: `chunks_exact(3)` → `as_chunks::<3>()`, komplexe Tupeltypen → `type`-Alias.
- `zip` 9: `file_names()` und `ZipFile::name()` liefern `Result`.
- oxlint: keine neuen Warnungen gegenüber `HEAD` (Vergleich mit `git show HEAD:<datei>`); Komponenten-Dateien exportieren nur Komponenten (Konstanten in eigene Module, z. B. `board/tools.ts`, `draw/zoombox.ts`).
- Eingaben ohne Druck (Maus) melden 0,5; `hasPressure` unterscheidet. Tests mit der Maus prüfen nicht Druck, Neigung und Drehung echter Stifte.

## Wo was liegt (seit Meilenstein 6 dazugekommen)

| Funktion | Kern (Rust) | Oberfläche |
|---|---|---|
| Ast → BPMN/ArchiMate | `crates/notation/src/convert.rs`, Sitzung `convert_branch` | Kontextmenü „Als Modell“ |
| Zeitmaschine | `history.rs` (`step_times`, `document_back`), `RestoreDocument`, `io/package.rs` (`versions/`) | `ui/src/history/` |
| Skizze → Struktur, Begradigen | `crates/notation/src/sketch.rs` (`sketch_to_structure`, `straighten`) | Zeichenleiste „Struktur“, Halten |
| PowerPoint | `crates/export/src/pptx.rs` (PresentationML von Hand) | Export „PowerPoint“, ⌘K |
| Schreibgefühl | – | `draw/ink.ts` (1€-Filter, Neigung, Vorausschau, `tipFor`) |
| Feder (Spitze) | `Stroke.nib` | `draw/strokes.ts` (`nibOutline`, Borsten), Zeichenleiste |
| Schrift am Thema, Seiten | `Node.ink`, `Node.page`, `SetNodeInk`, `SetPage`, `Page::node`, Sitzung `add_page` | `canvas/NodeView.tsx` (`PageLines`, Tinte), `canvas/Canvas.tsx` (Schreibziel) |
| Zoom-Fenster | – | `draw/ZoomWriter.tsx`, `draw/zoombox.ts` |
| Handschriftliche Notizen | `Node.note_ink`, Sitzung `handwritten_note`, Notizordner `*.ink.svg` (`vault_ink_read/write`) | `draw/HandPad.tsx`, `draw/inkfile.ts`, `knowledge/DetailsPanel.tsx`, `notes/EditablePreview.tsx` |
| Board | Haftnotiz = Thema mit `kind = "board.sticky"` | `board/BoardBar.tsx`, `board/tools.ts`, `App.tsx` (`placeOnBoard`) |
| Striche skalieren/drehen | `ReshapeStrokes` | `draw/transform.ts`, Anfasser in `Canvas.tsx` |
| SIPOC-R / ETVX | `crates/notation/src/etvx.rs` (Aufbau, Beispiel, Prüfung), `session/templates.rs` (`etvx_sheet`), Sitzung `insert_etvx_step`, `add_template_sheet` | Reiterleiste „+ ETVX“, ⌘K, Kontextmenü |
| Tabellen mit Umbruch | – | `canvas/scene.ts` (`layoutTable`: `rows` als Zeilen, `tops`, `heights`) |
| Logo | – | `docs/brand/` (Zeichen und Schriftzug, hell/dunkel) |
| README und Leitfäden | Test `the_readme_names_the_real_number_of_tools` (`crates/mcp/tests/mcp.rs`) hält die Werkzeugzahl im README aktuell | README: Rollen-Tabelle „Who it is for“, kurzer Rundgang; Einzelheiten in `docs/guide/notes.md` und `docs/guide/tasks.md`; Bilder über `scripts/readme_media.py` |

## Offen (Stand dieses Gedächtnisses)

- App-Symbol = D'arulee-Zeichen (`docs/brand/mark.svg`, gerendert nach `docs/brand/icon-1024.png`, daraus `npx tauri icon`).
- Name: „D'arulee MindFlow“ (App, README, Repo `darulee-mindflow`). Die Kennung `com.darulee.mindmap` und die Paketnamen `mindmap-*` bleiben, sonst finden bestehende Installationen ihre Daten nicht.
- Drehen von Themen und Formen (nur Freihand-Striche drehen); Raster-Pinselmodus für Procreate-nahe Texturen; Handschrifterkennung (bewusst zurückgestellt bis zur Windows-/iPad-Portierung).
- Portierung auf Windows und iPad findet auf einem anderen Rechner statt: nur Web-Standards und Rust-Kern verwenden, keine macOS-Schnittstellen.
