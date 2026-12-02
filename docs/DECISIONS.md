# Entscheidungen

Jede Entscheidung: Datum, Entscheidung, Begründung.

## 2026-12-02 – Architektur laut AGENTS.md Abschnitt 3
Tauri 2, Rust-Kern in getrennten Crates, React/TypeScript/Vite-Oberfläche. Vorgabe aus dem Auftrag.

## 2026-12-02 – Paketnamen mit Präfix `mindmap-`
Das Crate in `crates/core` heißt `mindmap-core`, weil `core` mit der Rust-Standardbibliothek kollidiert. Die anderen Crates folgen demselben Schema.

## 2026-12-02 – Rust-Edition 2024
`tauri init` erzeugt Edition 2024; der Toolchain (1.99) unterstützt sie. Einheitlich im ganzen Workspace, über `[workspace.package]` vererbt.

## 2026-12-02 – Paketmanager npm, Linter oxlint
npm ist vorhanden, pnpm nicht. oxlint kommt mit der aktuellen Vite-Vorlage und ist schnell. Die Tauri-CLI liegt als Dev-Abhängigkeit in `ui/` statt global, damit sie mit dem Projekt versioniert ist.

## 2026-12-02 – Ein Prüfskript
`scripts/check.sh` bündelt alle Prüfungen aus AGENTS.md Abschnitt 4, damit keine vergessen wird.

## 2026-12-02 – Befehle liefern ihre Umkehrung selbst
`apply(doc, cmd)` gibt den inversen Befehl zurück, statt Schnappschüsse zu speichern. Das hält den Undo-Stapel klein und macht jede Änderung als Daten sichtbar (später nützlich für Zusammenarbeit). Löschen liefert `InsertSubtree` mit dem vollständigen Teilbaum samt Kanten zurück. Jeder Befehl prüft erst alles und ändert dann; `Batch` rollt bei Fehlern zurück. Damit ist jeder Befehl atomar.

## 2026-12-02 – IDs werden vom Aufrufer vergeben
`AddNode`, `AddEdge`, `AddSheet` enthalten die neue UUID. So sind Befehle deterministisch, wiederholbar und testbar, und die Oberfläche kennt die ID sofort (lokale Vorschau, Auswahl).

## 2026-12-02 – Baum im Knoten, Querverbindungen als Kanten
Eltern-Kind-Beziehung liegt in `parent`/`children` der Knoten (geordnet), nicht als Kante. Mehrere Wurzeln pro Blatt sind erlaubt (freie Themen, Diagrammelemente). Kanten sind nur Querverbindungen bzw. Diagrammflüsse.

## 2026-12-02 – Zusammenfassen von Undo-Schritten per Schlüssel
`Editor::execute_merging(cmd, key)` hängt an den letzten Schritt an, solange der Schlüssel gleich ist und nicht `seal()` gerufen wurde. Undo/Redo schließen die Gruppe. Einfacher als explizite Transaktionen und passt zu Ziehen und Tippen.

## 2026-12-02 – Rückmeldung „geänderte Objekte“ vorerst auf Blattebene
`Outcome.touched_sheets` meldet die betroffenen Blätter. Feinere Rückmeldung (einzelne Knoten) erst, wenn Meilenstein 2 oder 9 zeigt, dass das Neuladen eines Blatts zu langsam ist.

## 2026-12-02 – TypeScript-Typen mit ts-rs
ts-rs statt tauri-specta: unabhängig von Tauri, daher direkt im Kern nutzbar, und stabil. Ausgabe nach `ui/src/generated/` über `TS_RS_EXPORT_DIR` in `.cargo/config.toml`; erzeugt bei `cargo test`. Die Dateien werden eingecheckt und nicht von Hand bearbeitet.

## 2026-12-02 – Dateiendung `.mindmap`, Gleitkommazahlen bitgenau
Selbsterklärend und frei. serde_json braucht das Feature `float_roundtrip`, sonst ändern sich Koordinaten beim Laden in der letzten Stelle; der Property-Test hat das aufgedeckt.

## 2026-12-02 – JSON statt XML für das eigene Format
- JSON bildet das Rust-Modell direkt ab (serde), die Oberfläche liest es ohne Umweg, und die TypeScript-Typen passen eins zu eins.
- Kompakter und schneller zu lesen und zu schreiben als XML; im ZIP ohnehin komprimiert.
- XML brächte nur für Austauschformate etwas, und dort ist es Pflicht: BPMN 2.0, ArchiMate Exchange, FreeMind, OPML werden als XML im- und exportiert (`crates/io`). Ein eigenes XML-Schema hätte keinen zusätzlichen Leser.
- Nachteil: kein Schema-Standard wie XSD. Ausgleich: Versionsnummer, Migrationen und `validate_document` beim Laden; bei Bedarf lässt sich ein JSON Schema aus den Rust-Typen erzeugen.

## 2026-12-02 – Aufgaben, Personen, Links, Anhänge am Knoten
Jeder Knoten hat `task: Option<Task>`, `people`, `links`, `attachments`. Ein „Zweig“ ist ein Knoten samt Teilbaum, deshalb braucht es kein eigenes Zweig-Objekt; Zweigsichten (Aufgabenliste eines Asts) werden aus dem Baum berechnet.
- Personen liegen einmal je Dokument (`Document.people`) und werden per ID referenziert, damit Umbenennen überall wirkt. `RemovePerson` scheitert, solange Verweise bestehen; die Oberfläche entfernt Verweise und Person in einem `Batch`, damit es ein Undo-Schritt bleibt.
- `Node.people` = Beteiligte, `Task.assignees` = Verantwortliche. Getrennt, weil eine beteiligte Person nicht verantwortlich sein muss.
- Links auf Knoten oder Blätter dürfen ins Leere zeigen, wenn das Ziel gelöscht wird; die Oberfläche zeigt sie dann als defekt an. Ein Löschen dürfte sonst fremde Knoten verändern, was Undo und Nachvollziehbarkeit erschwert.
- Datum als Text `YYYY-MM-DD` (geprüft, inkl. Schaltjahr): keine Zeitzonenprobleme, sortierbar, ohne zusätzliche Bibliothek.
- Anhänge verweisen über den SHA-256-Namen auf `assets/`. Beim Speichern werden nicht mehr referenzierte Medien weggelassen (`Package::without_unused_assets`); im Speicher bleiben sie, damit Undo eines Löschens die Medien wiederfindet.
- Formatversion bleibt 1: Es gibt noch keine ausgelieferten Dateien. Ab der ersten Veröffentlichung erhöht jede Modelländerung die Version samt Migration.

## 2026-12-02 – Unendliche Fläche
Das Modell kennt keine Blattgröße; Positionen sind beliebige endliche `f64` (NaN/∞ werden abgelehnt). `f64` reicht bei ±10¹² noch für etwa 10⁻⁴ Einheiten Genauigkeit. Die Oberfläche muss relativ zum sichtbaren Ausschnitt rechnen, weil Browser SVG-Koordinaten teils mit 32-Bit-Genauigkeit verarbeiten und es weit vom Ursprung sonst zittert.

## 2026-12-02 – Einfache eigene i18n-Lösung
Zwei JSON-Kataloge und eine typisierte `translate`-Funktion genügen vorerst. Wechsel zu einer Bibliothek (z. B. für Pluralformen) bei Bedarf.
