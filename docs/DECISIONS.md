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

## 2026-12-02 – Sitzung als eigenes Crate, ein RPC-Einstieg, Dev-Server
`crates/session` (Tauri-frei) hält Editor, Assets, Dateipfad und Speicherstand und bietet `dispatch(method, params)`. Die Tauri-Schicht hat genau ein Kommando `rpc`. Ein kleiner HTTP-Server (`--features devserver`) stellt dieselbe Funktion bereit, damit die Oberfläche im normalen Browser gegen den echten Rust-Kern läuft. Grund: Das Tauri-Fenster lässt sich hier weder fotografieren noch fernsteuern; so sind Ansichtsprüfungen und Ende-zu-Ende-Tests (`scripts/ui_check.py`) möglich, ohne Fachlogik in TypeScript nachzubauen. WebAssembly wäre die Alternative, hätte aber eine Werkzeuginstallation außerhalb des Projekts erfordert.

## 2026-12-02 – Jede Antwort liefert das ganze Dokument
`DocState` enthält nach jedem Aufruf das vollständige Dokument. Einfach und fehlerarm; die Oberfläche hält keinen eigenen Dokumentzustand. Bei 5.000 Knoten (Meilenstein 9) messen und bei Bedarf auf Änderungsmeldungen je Knoten umstellen.

## 2026-12-02 – Kernaufrufe strikt nacheinander, lokale Vorschau neuer Themen
Tauri kann Kommandos parallel abarbeiten. `api.ts` reiht alle Aufrufe in eine Warteschlange, sonst könnte „Text setzen“ vor „Thema anlegen“ ankommen. Neue Themen erscheinen sofort als lokale Vorschau (`previewAddNode`), die über jede Antwort gelegt wird, bis der Kern sie bestätigt. Ohne das gingen bei schnellem Tippen Zeichen verloren; die Ende-zu-Ende-Prüfung hat das aufgedeckt. Der Bearbeitungszustand liegt in einem kleinen externen Speicher (`store.ts`), damit Tastatur-Handler den neuesten Stand ohne Warten auf React lesen.

## 2026-12-02 – Kein explizites „seal“ nach dem Bearbeiten
Jedes neue Thema bekommt einen eigenen Zusammenfassungsschlüssel (`new:<id>`); ein anderer Schlüssel beginnt ohnehin einen neuen Undo-Schritt. Ein zusätzlicher `seal`-Aufruf konnte nach dem Anlegen des nächsten Themas eintreffen und es in zwei Schritte zerlegen. `seal` bleibt für spätere Gesten mit wiederverwendetem Schlüssel.

## 2026-12-02 – Darstellung der Zeichenfläche
- `node.position` ist die Mitte des Themas. Größen misst die Oberfläche mit Canvas-`measureText` und der mitgelieferten Schrift Inter (OFL, `@fontsource-variable/inter`). Für den PNG/PDF-Export (Meilenstein 8) muss Rust dieselbe Schriftdatei laden.
- Bildschirmkoordinaten werden in JavaScript (double) relativ zur Ansichtsmitte berechnet; jedes Thema ist eine Gruppe `translate(...) scale(zoom)` mit kleinen Zahlen. So bleibt die Darstellung auch bei 10¹² Einheiten vom Ursprung exakt (getestet).
- Ebenenstile: Zentralthema gefüllt, Hauptäste getönt mit Rahmen, tiefere Ebenen mit Unterstrich in Astfarbe (wie XMind). Astfarben aus einer festen Palette, bis Meilenstein 3 Farbschemata bringt.
- Detailstufen: Unter 4 px Schriftgröße am Bildschirm werden Texte als Balken angedeutet; das Einklapp-Symbol erscheint erst ab 40 % Zoom.
- Mausrad verschiebt, Strg/Cmd+Mausrad und Zwei-Finger-Zoom (auch Safari-`gesture`-Ereignisse) zoomen um den Zeiger. Leertaste+Ziehen und mittlere Maustaste verschieben; Linksziehen auf leerer Fläche wählt per Rahmen aus (wie Miro).
- Ziehen auf ein anderes Thema hängt um und platziert den Ast als letztes Kind; Undo stellt Eltern und Position in einem Schritt wieder her.
- Neue Themen werden mit einfachen Regeln platziert (Zentralthema ausgeglichen links/rechts, Kinder unter dem untersten Geschwister). Überschneidungen sind bis zu den automatischen Layouts (Meilenstein 4) möglich.

## 2026-12-02 – Ansichtsprüfung mit Chromium statt WebKit
Python-Playwright erwartet WebKit 2287, installiert ist 2336; ein Nachladen hätte außerhalb des Projekts installiert. Geprüft wird daher mit Chromium. Unterschiede zu WKWebView (Tauri unter macOS) sind möglich, deshalb wird zusätzlich die echte App per Tastendruck-Fernsteuerung und Protokoll geprüft.

## 2026-12-02 – Ein flacher Stiltyp für alle Objekte
`Style` enthält alle Eigenschaften (Themen, Kanten, Blatt) als Optionen; nicht passende werden ignoriert. Ein Makro erzeugt Struktur, Zusammenführung und Feldliste aus einer einzigen Aufzählung. So ist die Kaskade trivial (`merged`), der Property-Test kann jede Eigenschaft generisch prüfen, und die Formatierungsleiste kann jede Eigenschaft gleich behandeln („gemischt“, „↺ auf Vorgabe“).

## 2026-12-02 – Kaskade in Rust, aufgelöste Stile im Zustand
Rust löst die Kaskade auf und schickt vollständige, konkrete Stile (`DocState.resolved`) mit. Die Oberfläche rechnet nichts nach; der spätere Export nutzt dieselbe Auflösung. Kosten: mehr Daten je Antwort (wie das ganze Dokument, siehe oben); in Meilenstein 9 messen.

## 2026-12-02 – Astfarben als Farbtoken
Schablonen und Farbschemata verwenden `branch` bzw. `branch:NN`. Eine Schablone sieht so auf jedem Ast und in jedem Farbschema stimmig aus; erst die Auflösung setzt die konkrete Farbe ein.

## 2026-12-02 – Formen in der Oberfläche
Pfadgeometrie (`ui/src/canvas/shapes.ts`) liegt in TypeScript, weil sie zum Zeichenweg gehört; der Export rendert dasselbe SVG. Formen wachsen um ihren Inhalt (Ellipse, Raute, Stern usw. größer als der Textblock). „Beschriftung außen“ macht die Form zu einer kompakten Marke mit Text daneben.

## 2026-12-02 – Formatierte Textteile ohne Rich-Text-Editor
Teile werden im Kern als Zeichenbereiche gespeichert (`spans`) und von `SetNodeText` automatisch mitverschoben (gemeinsames Präfix/Suffix). Bearbeitet wird weiter in einer `textarea`; ⌘B/⌘I/⌘U/⇧⌘X formatieren die Markierung über `FormatText`. Nachteil: Während der Bearbeitung ist die Formatierung nicht sichtbar. Ein `contenteditable`-Editor wäre WYSIWYG, aber deutlich fehleranfälliger (Umbruch muss exakt mit dem SVG-Layout übereinstimmen). Später neu bewerten.

## 2026-12-02 – Schriften
Mitgeliefert (alle OFL, über `@fontsource-variable`): Inter, Source Serif 4, JetBrains Mono, Caveat. Für den Rust-Export (Meilenstein 8) müssen dieselben Dateien geladen werden.

## 2026-12-02 – Hintergrund kommt aus dem Farbschema
Die Zeichenfläche zeigt den Hintergrund des Farbschemas, nicht die Oberflächenfarbe. Hell/Dunkel der Oberfläche ist damit unabhängig vom Dokument (Vorgabe aus AGENTS.md); für dunkle Flächen gibt es das Schema „Nacht“.

## 2026-12-02 – Layout: Größen misst die Oberfläche, Positionen berechnet Rust
Die Oberfläche misst Themen ohnehin mit den Schriften, mit denen sie zeichnet, und schickt Breite, Höhe und Außenabstand je Thema (`NodeSize`) mit. `crates/layout` berechnet daraus Positionen und Linienführung. Ein zweiter, exakt gleicher Textsatz in Rust entfällt. Für den Export (Meilenstein 8) braucht Rust die Größen ebenfalls; dann dieselbe Übergabe nutzen oder die Größen mitspeichern.

## 2026-12-02 – Layoutart je Blatt, automatisch nach jeder Änderung
`Sheet.layout` (frei, Mindmap, radial, Baum rechts, Baum unten, Organigramm, Fischgräte, Zeitleiste). Außer bei „frei“ ordnet die Oberfläche nach jeder Änderung neu an; die Verschiebungen werden mit `Editor::amend` an den auslösenden Undo-Schritt angehängt, sodass ein Rückgängig Änderung und Neuanordnung zusammen zurücknimmt. Nach Undo/Redo wird nicht neu angeordnet, weil die Positionen exakt wiederhergestellt sind. Das zentrale Thema und freie Themen behalten ihre Position; nur Nachfahren werden angeordnet. Freie Themen wachsen nach rechts (bzw. nach unten in Baum unten/Organigramm).

## 2026-12-02 – Überschneidungsfreiheit durch getrennte Bänder
Jeder Teilbaum bekommt ein eigenes Band (horizontal bzw. vertikal), radial einen eigenen Winkelbereich mit Ringen, deren Radius die Umkreise der Themen sicher aufnimmt. Das ist weniger kompakt als ein „Tidy Tree“, aber garantiert überschneidungsfrei inkl. Außenabstand und ist per Property-Test abgesichert. Kompaktere Varianten später, falls gewünscht.

## 2026-12-02 – Ziehen in automatischen Layouts
Auf ein Thema fallen lassen = umhängen; sonst wird die Reihenfolge unter den Geschwistern aus der Ablageposition bestimmt (je Layout nach y, x, Winkel oder Abstand zur Achse). Ohne Änderung springt das Thema zurück.

## 2026-12-02 – Rechtwinklige Linienführung
Dijkstra auf einem dünnen Raster aus Hinderniskanten (mit 12 Einheiten Abstand) und Mittellinien dazwischen; Kosten = Länge + Strafe je Knick. Quelle und Ziel sind selbst Hindernisse, Ein- und Austritt erfolgen mittig an einer Seite. Nur Hindernisse im Umkreis von 400 Einheiten werden berücksichtigt (Leistung). Wird für Querverbindungen mit Linienform „rechtwinklig“ vom Kern berechnet (`routes`) und in der Oberfläche gezeichnet; Brücken an Kreuzungen sind eine reine Zeichenfrage und liegen in der Oberfläche. Astlinien im Organigramm sind immer rechtwinklig.

## 2026-12-02 – Notizen als Markdown, eigener sicherer Renderer
Notizen sind Markdown-Text (`Node.note`). Gut lesbar in der Datei und später verlustfrei nach Markdown/HTML/PDF exportierbar. Die Darstellung baut React-Elemente aus einem kleinen Teil von Markdown (Überschriften, Absätze, Listen, Checklisten, fett, kursiv, Code, Links nur http(s)/mailto) und setzt nie HTML ein – Inhalte aus fremden Dateien können so keinen Code ausführen.

## 2026-12-02 – Rahmen gruppieren Themen samt Teilbäumen
`Sheet.frames` mit Titel, Mitgliedern und Stil (Rolle „frame“ im Farbschema, formatierbar über `StyleTarget::Frame`). Die Fläche ergibt sich aus den Mitgliedern und ihren Nachfahren (wie Umrandungen in XMind), nicht aus einem frei gezogenen Rechteck. Gelöschte Mitglieder werden ignoriert, damit Löschen nie fremde Objekte verändert. Rahmen beeinflussen das automatische Layout nicht; sie können daher andere Äste überdecken, die räumlich dazwischen liegen.

## 2026-12-02 – Suche und Filter in der Oberfläche, eigene Abfragesprache
Freitext, `#tag`, `@person`, `ist:`/`is:` (aufgabe, offen, erledigt, notiz, link, anhang), `fällig:`/`due:` (überfällig, heute, woche); Groß/Klein und Akzente egal. Eine Sprache für Suchleiste, Filter auf der Fläche (abblenden/ausblenden, Vorfahren bleiben sichtbar) und Aufgabenliste. Die Suche ist eine Ansichtsfrage und läuft in der Oberfläche; sie verändert das Dokument nicht.

## 2026-12-02 – Änderungen aus Feldern werden beim Ausführen gebaut
Felder, die Teile eines Objekts ändern (Aufgabe, Schlagworte, Personen, Stil), senden ihre Änderung als Funktion in die Warteschlange (`api.update`), die erst bei Ausführung aus dem dann neuesten Dokument den Befehl baut. Vorher überschrieben schnelle Folgeänderungen einander (Status, dann Fälligkeit, dann Person: nur die Person blieb) – die Ende-zu-Ende-Prüfung hat das gezeigt.

## 2026-12-02 – Gliederungsansicht nutzt dieselben Befehle
Kein eigenes Modell: Die Gliederung zeigt das Blatt als Liste und ändert es mit denselben Befehlen (Text, Anlegen, `ReparentNode` für Ein-/Ausrücken und Verschieben). Beide Ansichten sind dadurch immer gleich, und Undo wirkt über beide hinweg. ⌘Z in der Gliederung meint das Dokument, nicht das Textfeld.

## 2026-12-02 – Prüfung der Übersetzungsschlüssel
Ein Test liest alle Quelldateien (`import.meta.glob`) und prüft, dass jeder in `t('…')` verwendete Schlüssel in den Sprachdateien steht. Die untypisierte Übersetzungsfunktion der Panels würde fehlende Schlüssel sonst still als Rohtext zeigen.

## 2026-12-02 – Medien über ein eigenes URL-Schema
Bytes kommen per Base64 über `add_asset` in die Sitzung (inhaltsadressiert, nicht Teil der Undo-Historie; beim Speichern fallen nicht mehr benutzte weg). Die Oberfläche lädt sie über `mmasset://localhost/<name>` (Tauri, unter Windows `http://mmasset.localhost/`) bzw. `/asset/<name>` am Dev-Server, beide mit HTTP-Range-Unterstützung, die WebKit zum Spulen in Ton und Video braucht (`crates/session/src/media.rs`, getestet). Base64 über JSON ist für große Videos ineffizient; für Aufnahmen (Meilenstein 6) werden Abschnitte gestreamt. Obergrenze je Datei vorerst 512 MB.

## 2026-12-02 – Erstes Bild erscheint im Thema
Ein Thema zeigt sein erstes Bild über dem Text (höchstens 240 × 180, Seitenverhältnis bleibt). Breite und Höhe werden beim Anhängen gelesen und am Anhang gespeichert, damit das Layout stimmt, bevor das Bild geladen ist. „Im Thema zeigen“ setzt ein anderes Bild nach vorn. Schlichter als ein eigener Schalter je Bild und in der Praxis ausreichend.

## 2026-12-02 – Mehrere Wege zu jeder Funktion
Nach der Usability-Prüfung (`docs/USABILITY.md`): jede Funktion am Thema ist über Kontextmenü (auch Kontextmenütaste/⇧F10), Befehlspalette ⌘K und – wo sinnvoll – Klick auf das Symbol am Thema erreichbar. Die Seitenleiste lässt sich über einen sichtbaren Knopf und ⌘\ einklappen und hinterlässt eine Symbolleiste mit den Reitern.

## 2026-12-02 – Lernfunktion
Antworten des Auftraggebers: Fakten, Zusammenhänge und Abläufe; alle Bausteine in einem Zug; Export für Anki und als PDF.
- **Lernstoff** ist, was vorgemerkt ist: `Node.study` gilt für das Thema samt Unterthemen.
- **Karten entstehen aus der Map**, sie werden nicht gespeichert, sondern bei Bedarf abgeleitet (`session::study`): eine Karte zur Notiz („Was weißt du über …?“, auch aus Notizdateien), eine zu den Unterthemen in ihrer Reihenfolge (für Zusammenhänge und Abläufe; ab zwei Unterthemen), je eine Lückenkarte für jede `==markierte==` Stelle der Notiz (dieselbe Schreibweise wie Hervorhebungen in Obsidian). Dazu eigene Karten am Thema (`Node.cards`: Frage/Antwort oder Lückentext).
- **Wiederholungsplan** je Karte in `Node.reviews` (Schlüssel `topic`, `children`, `gap:<n>`, `own:<id>`), nach einem einfachen SM-2-Verfahren in `core::learn`: gewusst 1 Tag, 3 Tage, danach Abstand × Leichtigkeit (Start 2,5; Grenzen 1,3–3,0); „Nochmal“ am selben Tag erneut; „Schwer“/„Leicht“ verkürzen bzw. verlängern. Bewerten ist ein gewöhnlicher Befehl und damit rückgängig zu machen. Bewusst kein FSRS: nicht nötig für den Anfang und ohne Lerndaten nicht zu kalibrieren. Lückenkarten hängen an der Nummer der Markierung; fügt man davor eine Markierung ein, verschiebt sich der Lernstand dieser Karten.
- **Sitzung**: fällige Karten zuerst (älteste zuerst), dann höchstens 20 neue; nicht Gewusstes kommt in derselben Sitzung wieder. Die Karte steht unter der Map; bei der Frage nach Unterthemen blendet die Map den Zweig aus, bis aufgedeckt wird (über den vorhandenen Filter, ohne das Dokument zu ändern). „Erklärung aufnehmen“ nutzt die vorhandene Tonaufnahme und hängt sie ans Thema.
- **Wissensstand** je Thema = schwächste seiner Karten: neu, unsicher (< 7 Tage), im Aufbau (< 21 Tage), sitzt; als Punkt am Thema.
- **Assistent (MCP)**: `list_study_cards`, `propose_cards`, `set_study`. Vorschläge sind Karten mit `proposed`; sie werden erst abgefragt, wenn der Nutzer sie im Reiter „Lernen“ übernimmt.
- **Export**: Anki als Textimport-Datei (Tabulator-getrennt mit Kopfzeilen, Stapelname = Dokumenttitel) statt `.apkg` – das Paketformat ist eine SQLite-Datenbank, der Textimport ist dokumentiert und reicht für Vorder-/Rückseite. PDF als Faltkarten (vier je A4-Seite: links Frage, rechts Antwort, falten und schneiden).

## 2026-12-02 – Notizordner (wie Obsidian, ohne Plugins)
Entscheidung des Auftraggebers: Notizen als einzelne Markdown-Dateien in einem Ordner, dazu „Als eine Datei exportieren“.
- Der Notizordner ist ein gewöhnlicher Ordner mit `.md`-Dateien (Unterordner erlaubt, versteckte Ordner wie `.obsidian` werden übersprungen). Eine Notiz heißt wie ihr Pfad ohne `.md`. Verweise `[[Name]]`, `[[Name|Text]]`, `[[Name#Abschnitt]]` finden die Notiz über den vollen Namen oder – wie Obsidian – über den letzten Teil, ohne Rücksicht auf Groß-/Kleinschreibung. Derselbe Ordner lässt sich in Obsidian öffnen.
- Der Ordner gehört zur App-Sitzung, nicht zum Dokument (`Session.vault`, Pfad im Browser-Speicher gemerkt); er bleibt beim Wechsel der Map offen.
- Ein Thema kann eine Notizdatei „sein“: `Node.note_ref`. Der Text steht dann nur in der Datei; `Node.note` bleibt als zusätzliche Notiz an der Map möglich. Dieselbe Notiz kann an beliebig vielen Themen und Maps hängen.
- Umbenennen ändert die Datei, die Verweise in allen anderen Notizen und – als ein Rückgängig-Schritt – Verknüpfungen und Verweise im geöffneten Dokument. **Nicht** angepasst werden andere, gerade nicht geöffnete `.mindmap`-Dateien. Dateiänderungen selbst (Schreiben, Umbenennen, Löschen) sind nicht über ⌘Z rückgängig zu machen.
- Statt einer eigenen Graph-Ansicht: „Als Map zeigen“ erzeugt ein Blatt aus der Notiz und ihren Verweisen (zwei Ebenen), das wie jede Map bearbeitet werden kann. Umgekehrt macht „Zweig in Notizen umwandeln“ aus jedem Thema eine Datei mit Verweisen auf die Unterthemen.
- „Als eine Datei exportieren“ schreibt eine Kopie der Map, in der die Texte aller verknüpften Notizdateien in den Themen stehen und die Verknüpfungen entfernt sind.
- Bewusst weggelassen: Plugins, Themes, eigene Synchronisation, Einbettungen (`![[…]]`), Block-Verweise, Kanban/Dataview.

## 2026-12-02 – Leistung: Zeichnung verschieben statt neu zeichnen
Messung mit 5.000 Themen zeigte: Der Kern ist schnell genug (rund 0,1 s je Aufruf), langsam war das Verschieben der ganz herausgezoomten Karte (148 ms je Bild), weil jedes Rad-Ereignis alle Themen neu zeichnete. Ab 600 sichtbaren Themen wird die fertige SVG-Zeichnung per CSS-Transformation bewegt und erst 90 ms nach der letzten Bewegung neu gezeichnet. Offen bleibt die Übertragung des ganzen Dokuments je Änderung.

## 2026-12-02 – BPMN und ArchiMate (Meilenstein 7)
- Fachlicher Typ getrennt vom Aussehen: `Node.kind`/`Edge.kind` (z. B. `bpmn.task.user`, `archimate.BusinessActor`; ArchiMate-Typen heißen wie im Austauschformat). Das Standardaussehen kommt aus dem Katalog in `crates/notation` und ist in der Stilkaskade die Basis anstelle der Mindmap-Rolle; Schablonen und eigene Formatierung überschreiben es weiterhin (`resolve_sheet_with`).
- Diagrammelemente haben eine feste Größe (`Node.size`, Eckgriff zum Ändern). Diagrammblätter sind immer „Frei“ mit Rasterfang; Elemente sind Wurzelknoten. Pools, Lanes, aufgeklappte Teilprozesse und Gruppierungen sind Flächen: Zugehörigkeit ergibt sich aus der Lage (Mittelpunkt liegt darin), beim Verschieben wandert der Inhalt mit, ebenso angeheftete Ereignisse mit ihrer Aktivität. Flächen sind durchsichtig und stehen in der Zeichenreihenfolge vorn, weil Linien unter den Formen liegen.
- Neue Linien bekommen den wahrscheinlichsten Typ: BPMN Sequenzfluss, zwischen Pools Nachrichtenfluss, zu Daten/Anmerkungen Assoziation; ArchiMate Assoziation. Tab hängt das nächste Element an.
- Regelhinweise (nie Sperren), nur was die Spezifikation eindeutig sagt: Sequenzfluss nur zwischen Flussknoten, nicht über Pool-Grenzen, nicht in ein Start- und nicht aus einem Endereignis; Nachrichtenfluss nur zwischen verschiedenen Pools; ArchiMate-Spezialisierung nur zwischen gleichen Elementtypen. **Bewusst nicht geprüft:** die vollständige ArchiMate-Beziehungstabelle (Anhang B der Spezifikation) – ohne die Tabelle wortgetreu vorliegen zu haben, wären das erfundene Regeln.
- BPMN 2.0 XML mit BPMN DI: Collaboration/Participant je Pool, LaneSet, verschachtelte aufgeklappte Teilprozesse, Ereignisdefinitionen, `attachedToRef`, Datenobjekte/-speicher, Anmerkungen, Wegpunkte. Import liest auch Dateien mit Präfix (`bpmn:`), Datenassoziationen und Elemente ohne DI. **Nicht abgebildet:** nicht unterbrechende Ereignisse, Mehrfach-/Schleifenmarker, Ereignis-Teilprozesse, Choreographien, Farben; Datenassoziationen werden als Assoziation geschrieben.
- ArchiMate Model Exchange File Format 3.x: Elemente, Beziehungen, je Blatt eine Diagrammansicht; Import je Ansicht ein Blatt, ohne Ansichten ein Raster. **Nicht abgebildet:** Eigenschaften, Ordner (Organizations), verschachtelte Ansichtsknoten als Hierarchie, Zugriffsart/Einflussstärke, Viewpoints.
- Mit den Referenzwerkzeugen (Camunda Modeler, bpmn.io, Archi) selbst wurde nicht geprüft; getestet ist der Rundlauf und eine Datei im Stil von bpmn.io.

## 2026-12-02 – Austauschformate und Import (Meilenstein 8)
HTML (eine Datei, Medien als Data-URLs, Karte als SVG oben), OPML 2.0 (`_note`, `_status`), FreeMind 1.0, Text. Import von Markdown (Überschriften und Listen als Ebenen, Fließtext als Notiz), OPML, FreeMind, BPMN, ArchiMate über „Öffnen“; das Ergebnis ist ein neues, ungesichertes Dokument und wird automatisch angeordnet.

## 2026-12-02 – Automatisches Speichern und Wiederherstellung
Dokumente mit Datei werden 2,5 s nach der letzten Änderung in die Datei gespeichert (abschaltbar über ⌘K). Dokumente ohne Datei und fehlgeschlagene Speicherversuche landen als Sicherung im Datenordner der App (`recovery/`), ebenso der Stand beim Beenden. Beim Start bietet ein Dialog gefundene Sicherungen an. Speichern löscht die Sicherung.

## 2026-12-02 – MCP-Server in der App
- Eigenes Crate `crates/mcp`: JSON-RPC nach dem Model Context Protocol (Versionen 2024-11-05 bis 2025-11-25), nur Werkzeuge (keine Ressourcen/Prompts). Jede Änderung läuft als gewöhnlicher Befehl über `Session::execute` und ist damit genau ein Rückgängig-Schritt; Lesewerkzeuge liefern Text mit Themen-IDs, die der Assistent zurückgibt.
- Werkzeuge: `get_map`, `get_selection` (die Oberfläche meldet Blatt und Auswahl mit `set_ui_context`), `search`, `list_tasks`, `export_markdown`, `add_topics` (verschachtelt, ein Schritt), `update_topic` (Text, Notiz, Schlagworte, Personen nach Namen, Aufgabe), `move_topic`, `delete_topics`, `connect_topics`, `set_layout`, `add_sheet`, `undo`.
- Transport in der App: Streamable HTTP (eine POST-Anfrage je Nachricht, JSON-Antwort, kein Ereignisstrom) auf `127.0.0.1:47431/mcp`, standardmäßig aus, Bearer-Schlüssel (64 Hex-Zeichen, neu erzeugbar), `Origin` nur localhost/App (Schutz gegen DNS-Rebinding), wahlweise nur lesen. Einstellungen in `mcp.json` im App-Konfigurationsordner.
- Für Programme, die MCP-Server als Prozess starten (Claude Desktop): die App-Binärdatei mit `--mcp-stdio` arbeitet als Brücke von stdin/stdout zum HTTP-Endpunkt der laufenden App und liest Port und Schlüssel aus `mcp.json`. So gibt es kein zweites Programm zum Ausliefern.
- Die App erfährt Änderungen durch das Tauri-Ereignis `doc-changed`, lädt den Stand neu und ordnet automatische Blätter neu an (in denselben Rückgängig-Schritt). Im Browser-Modus fragt die Oberfläche `GET /revision` des Dev-Servers ab; der Dev-Server bietet `/mcp` ohne Schlüssel und ist deshalb ins Crate `mindmap-mcp` umgezogen.

## 2026-12-02 – Name „D'arulee MindMap“
Auf Wunsch des Auftraggebers. Angezeigt überall als „D'arulee MindMap“ (Fenster, Menü, Info, Dateidialog). Die App-Kennung ist `com.darulee.mindmap` (vorher `dev.mindmap.app`); macOS führt Einstellungen und Browser-Speicher je Kennung, gemerkte Einstellungen der Entwicklungsversion (Seitenleiste, Export) beginnen deshalb neu. Interne Namen (Crates `mindmap-*`, Dateiendung `.mindmap`) bleiben, weil sie nicht sichtbar sind bzw. bestehende Dateien sonst nicht mehr zugeordnet würden.

## 2026-12-02 – Export: ein Zeichenweg, PDF mit krilla, Schriften als variable TTF
- Die Oberfläche zeichnet das Blatt für den Export mit derselben `Canvas`-Komponente wie am Bildschirm (unsichtbar, 100 %, ohne Raster/Auswahl/Griffe) und gibt das SVG an Rust. Bilder verweisen dort auf `asset:<name>`, der Kern bettet sie ein. CSS-Variablen werden beim Serialisieren aufgelöst.
- PNG/JPG mit `resvg`, PDF mit `krilla` + `krilla-svg` statt `svg2pdf`: `svg2pdf` 0.13 hängt an einer älteren `usvg`-Version und kann nur eine Seite; `krilla` erzeugt mehrseitige PDFs mit eingebetteten, auswählbaren Schriften. `resvg` ist auf 0.47 festgelegt, damit beide denselben `usvg`-Baum nutzen.
- Die vier mitgelieferten Schriften liegen zusätzlich als variable TTF (Google Fonts, OFL) in `crates/export/fonts`; `fontdb` liest kein WOFF2. `resvg` 0.47 wählt die Strichstärke variabler Schriften nur über `font-variation-settings`, deshalb setzt der Export dieses Attribut zu jedem `font-weight`. Systemschriften dienen nur als Ersatz für fehlende Zeichen; Kästchen für Aufgaben werden deshalb gezeichnet statt als Zeichen gesetzt.
- Seiten entstehen in der Oberfläche (Maße in Punkt): Karte eingepasst oder gekachelt in Originalgröße (1 px = 0,75 pt), danach Detailseiten (Gliederung mit Notizen, Aufgaben, Personen, Links, Schlagworten, Bildern). Text wird dort mit denselben Schriftmetriken umbrochen wie am Bildschirm.
- Markdown entsteht in Rust aus dem Modell: Ebenen 0–2 als Überschriften, tiefer als Liste; Überschriften in Notizen werden unter die Themenüberschrift verschoben; Anhänge werden in `<Name>-assets/` neben die Datei kopiert.
- Exporteinstellungen werden im Browser-Speicher gemerkt, nicht im Dokument.

## 2026-12-02 – Frei verschieben in automatischen Layouts durch Anheften
Auf Wunsch des Auftraggebers: Ein gezogenes Thema (samt Zweig) bleibt genau dort, wo es abgelegt wird, auch auf der anderen Seite. `Node.pinned` markiert es; das Layout lässt angeheftete Themen stehen, ordnet nur ihren Teilbaum um sie herum an (weg vom Elternthema) und lässt die Geschwister nachrücken. Ziehen auf ein Thema hängt weiterhin um und löst das Anheften. „Automatisch anordnen“ (Kontextmenü, ⌘K) hebt es auf. Das frühere Umsortieren durch Ziehen entfällt, weil es dem Wunsch „überall hin“ widersprach. Angeheftete Themen sind von der Überschneidungsgarantie ausgenommen – die Position ist eine bewusste Entscheidung des Nutzers.

## 2026-12-02 – Andockpunkte 12/3/6/9 Uhr und Mitte
`Edge.source_anchor`/`target_anchor` (`top`, `right`, `bottom`, `left`, `center`; `null` = automatisch die zugewandten Seiten). Beim Überfahren eines Themas erscheinen die vier Seitenpunkte als Griffe; der Mittelpunkt nur als Ziel während des Ziehens, weil ein Griff in der Mitte das Verschieben des Themas blockiert hätte (in der Ende-zu-Ende-Prüfung aufgefallen). Ziehen von einem Punkt auf ein Thema/einen Punkt verbindet, ins Leere erzeugt ein neues Thema; Endgriffe einer ausgewählten Linie hängen um (`SetEdgeEnds`). Die rechtwinklige Linienführung in Rust respektiert die Seiten; ihr Suchraster hat dafür einen äußeren Rahmen bekommen.

## 2026-12-02 – Einrasten mit Hilfslinien
Beim Ziehen rastet die Kante oder Mitte des geführten Themas an Kanten/Mitten sichtbarer anderer Themen ein (6 px am Bildschirm), magentafarbene Hilfslinien zeigen es. ⌥ schaltet es ab; ist „Am Raster ausrichten“ aktiv, gilt das Raster.

## 2026-12-02 – Layouts nach Lesbarkeit, nicht nur nach Überschneidung beurteilt
Rückmeldung: Layouts außer Mindmap waren unbrauchbar. Mit einer realistischen Map (`scripts/layout_gallery.py`) bestätigt: Baum nach unten/Organigramm stellten alle Blätter nebeneinander (sehr breit), Radial legte jede Ebene auf einen eigenen Ring (riesig, Text bei 37 % unlesbar). Neu:
- Baum nach unten/Organigramm: Hauptäste nebeneinander, darunter eingerückte Listen mit Linie an der linken Seite.
- Radial: Hauptäste im Kreis (Winkel nach Astgröße), jeder wächst als kompakter Baum nach außen; Radius so klein wie möglich ohne Berührung.
Ein Kompaktheitstest (Fläche höchstens 2,5× Mindmap, Baum nach unten höchstens 1,6× so breit) hält das fest.

## 2026-12-02 – Einfache eigene i18n-Lösung
Zwei JSON-Kataloge und eine typisierte `translate`-Funktion genügen vorerst. Wechsel zu einer Bibliothek (z. B. für Pluralformen) bei Bedarf.

## 2026-12-02 – Tasten der Map gelten nur mit Fokus auf der Map
Befund F01 des UX-Gutachtens: Tab und Enter legten Themen an, auch wenn der Fokus auf einem Knopf lag. Jetzt behandelt die App Tab, Enter, Tippen, Pfeile und Löschen nur, wenn der Fokus auf der Zeichenfläche oder auf dem Dokument liegt. Kürzel mit ⌘ gelten weiter überall. Damit Mausnutzer nach einem Klick auf einen Knopf weitertippen können, bleibt der Fokus nach einem Mausklick nicht auf dem Knopf (so verhält sich WebKit ohnehin). Ohne Auswahl verlässt Tab die Map; mit Auswahl legt Tab ein Unterthema an, Esc hebt die Auswahl auf. F6 wechselt die Bereiche.

## 2026-12-02 – Hauptäste behalten ihre Seite
Befund F15: Das Mindmap-Layout verteilte die Hauptäste bei jeder Änderung neu nach Höhe; ein Ast sprang auf die andere Seite, weil irgendwo eine Zeile dazukam. Jetzt bleibt die vorhandene Aufteilung (erste Äste rechts, übrige links) bestehen, solange sie nicht um mehr als 30 % der Gesamthöhe schlechter ist als die beste. Das Layout liest dafür die bisherigen Positionen; ein zusätzliches Feld im Modell war nicht nötig. Preis: Die Anordnung hängt vom Verlauf ab, nicht nur vom Inhalt.

## 2026-12-02 – Zwischenablage für Themen in der Oberfläche
Kopierte Zweige hält die Oberfläche selbst (mit allen Eigenschaften); in die Systemzwischenablage geht dieselbe Struktur als eingerückte Liste. Eingefügt wird über den vorhandenen Befehl `insert_subtree` mit neuen Kennungen, Lernstände werden nicht mitkopiert. Text aus anderen Programmen wird zeilenweise zu Themen (Einrückung, Markdown-Überschriften und Listenzeichen). Das Zerlegen des Textes liegt in der Oberfläche (`ui/src/clipboard.ts`), weil es Eingabe aufbereitet und kein Dokumentformat liest; der Markdown-Import von Dateien bleibt im Kern.

## 2026-12-02 – ArchiMate-Elemente behalten ihre englischen Namen
Befund F23: Die Open Group veröffentlicht nach meinem Kenntnisstand keine verbindliche deutsche Fassung der Elementnamen (nicht nachgeprüft). Architekten arbeiten mit den englischen Begriffen. Deshalb bleiben die Namen englisch; die Palettensuche kennt deutsche Begriffe als Suchwörter. Die Mischung mit deutschen Gruppen- und Beziehungsnamen bleibt als bekannter Mangel stehen.

## 2026-12-02 – Sprache und Erscheinungsbild wählbar
Sprache (System, Deutsch, Englisch) und Erscheinungsbild (System, hell, dunkel) lassen sich über ⌘K wählen und werden im Browser-Speicher gemerkt. Die Texte werden beim Start einmal geladen; beim Sprachwechsel lädt die Oberfläche deshalb neu und übernimmt das offene Dokument aus dem Kern, statt ein neues anzulegen.

## 2026-12-02 – Lange Wörter in Elementen fester Größe
Befund F31: Passt das längste Wort knapp nicht in ein Element fester Größe, wird die Schrift dieses Elements bis auf 80 % verkleinert (`fitStyle` in `ui/src/canvas/scene.ts`). Eine Silbentrennung wurde verworfen: Ohne Wörterbuch entstehen falsche Trennstellen, und der eingefügte Trennstrich stünde nicht im Text.

## 2026-12-02 – Personen verantworten Themen und Zweige
Vorgabe des Auftraggebers: Verantwortung gibt es nicht nur an Aufgaben. Jedes Thema bekommt `owners` (Verantwortliche), getrennt von `people` (Beteiligte) und von `Task.assignees` (Zuständige der Aufgabe). Die Verantwortung gilt für den ganzen Zweig, bis ein Unterthema eigene Verantwortliche nennt. Gespeichert wird sie nur dort, wo sie gesetzt wurde; die Vererbung berechnet die Oberfläche (`responsibleFor`), damit ein Umhängen von Themen nichts kopieren oder aufräumen muss. Befehl `set_node_owners`, umkehrbar wie alle anderen. Suche: `verantwortlich:name` findet auch geerbte Verantwortung, `@name` nur dort, wo die Person genannt ist. Das Feld fehlt in alten Dateien und wird dann als leer gelesen (kein Versionssprung).

## 2026-12-02 – Lizenz: PolyForm Noncommercial 1.0.0
Entscheidung des Auftraggebers. `LICENSE.md` enthält den unveränderten Text aus dem Repository des PolyForm-Projekts (Tag 1.0.0) mit vorangestelltem Urheberhinweis. Die Arbeitsbereichs-Metadaten nannten bisher „MIT“, ohne dass es eine Lizenzdatei gab; sie stehen jetzt auf `PolyForm-Noncommercial-1.0.0`, und `publish = false` verhindert ein versehentliches Veröffentlichen der Crates. Kommerzielle Nutzung über eine gesonderte Lizenz auf Anfrage. Die Lizenz erlaubt neben privater Nutzung auch die durch gemeinnützige Organisationen, Bildungseinrichtungen und Behörden; wer das ausschließen will, braucht einen eigenen Lizenztext. Abhängigkeiten nach ihren erklärten Lizenzen geprüft (`docs/THIRD-PARTY.md`); keine rechtliche Prüfung.

## 2026-12-02 – Drei Ablageformen: Datei, Projektordner, Projektdatei
Vorgabe des Auftraggebers, Variante 1. Der Projektordner ist der Arbeitsort: ein gewöhnlicher Ordner mit `.darulee/project.json` (Name, Version), Maps als `.mindmap`-Dateien, Notizen als Markdown. Die Listen der Maps und Notizen werden aus dem Ordner gelesen und nicht in der Einstellungsdatei geführt, damit Dateien, die außerhalb der App hinzukommen oder verschwinden, nichts inkonsistent machen. Die Projektdatei (`.mindproject`) ist der gepackte Ordner zum Weitergeben; die App arbeitet nie darin, sondern entpackt sie in einen leeren Ordner. Verworfen: ein Container, in dem die App direkt arbeitet (teurer, kein atomares Sichern einzelner Maps, Notizen wären für Obsidian nicht mehr erreichbar). Der Projektordner ist zugleich der Notizordner; ein Projekt zu öffnen ersetzt also den bisherigen Notizordner. Ein Ordner ohne Einstellungsdatei wird beim Öffnen zum Projekt (wie Obsidian `.obsidian` anlegt).

## 2026-12-02 – Umhängen per Drag-and-drop: Ziel großzügiger
Meldung des Auftraggebers: Themen ließen sich nicht auf andere Themen ziehen. In Chromium und in WebKit (Playwright) ließ es sich nicht nachstellen; ein exakter Treffer hängt um. Wahrscheinlichste Ursache: In automatischen Layouts galt nur das Thema direkt unter dem Mauszeiger als Ziel, ein knapper Fehlwurf heftete das Thema still an der Stelle an. Jetzt zählt auch das nächste Thema im Umkreis von 26 px und ein Thema, das der gezogene Kasten deutlich überdeckt (`dropTargetAt`). Auf freien Blättern bleibt es beim exakten Treffer, weil Themen dort absichtlich nebeneinander liegen. Ob das die gemeldete Ursache war, ist nicht bestätigt.

## 2026-12-02 – BPMN- und ArchiMate-Elemente auf Mindmap-Blättern
Vorgabe des Auftraggebers. Der Kern unterschied schon bisher nicht nach Blatt-Typ: Ein Knoten mit `kind` bekommt überall Form und Farbe seiner Notation. Neu ist nur die Oberfläche: Die Element-Palette gibt es auch auf Mindmaps (zugeklappt, mit Umschalter BPMN/ArchiMate). Ein Klick fügt das Element als Unterthema des ausgewählten Themas ein, es wird wie jedes Thema mit angeordnet; ohne Auswahl oder per Ziehen liegt es frei. Über „Typ“ wird ein Thema zum Element und zurück („Thema (kein Typ)“ entfernt Typ und feste Größe). Regelhinweise gibt es weiterhin nur auf BPMN- und ArchiMate-Blättern, weil die Regeln ein ganzes Diagramm voraussetzen; der BPMN- und ArchiMate-Export bleibt ebenfalls den Notationsblättern vorbehalten.

## 2026-12-02 – Tabelle als Teil eines Knotens
Vorgabe des Auftraggebers: ein Tabellenobjekt überall. Die Tabelle ist kein eigener Objekttyp, sondern ein optionales Feld `table` am Knoten (Überschriftzeile ja/nein, Zeilen aus Textzellen). Damit funktioniert sie ohne Sonderfälle auf allen Blättern, in allen Layouts, mit Verbindungen, Rahmen, Kopieren, Suche und Export; der Text des Knotens ist ihr Titel. Befehl `set_table` ersetzt die ganze Tabelle (umkehrbar; eine Zelländerung ist ein Rückgängig-Schritt). Gezeichnet wird sie im selben SVG wie alles andere, PNG und PDF brauchen deshalb nichts Eigenes. Spalten sind so breit wie ihre längste Zelle (höchstens 240 px, längerer Text wird mit „…“ gekürzt); Zellen sind einzeilig. Bearbeitet wird in der Seitenleiste, ein Doppelklick auf die Tabelle öffnet sie; ein aus einer Tabellenkalkulation kopierter Bereich füllt die Tabelle ab der Zelle. Verworfen: Bearbeiten direkt auf der Fläche (deutlich aufwendiger, kann später folgen), formatierte Zellen, verbundene Zellen, Formeln.

## 2026-12-02 – ArchiMate-Elemente doch mit deutschen Namen
Rücknahme der Entscheidung vom selben Tag („ArchiMate-Elemente behalten ihre englischen Namen“). Der Auftraggeber will die offenen Punkte geschlossen sehen, und die Mischung aus englischen Elementnamen und deutschen Gruppen- und Beziehungsnamen war ein offener Befund (F23). In der deutschen Oberfläche heißen die Elemente jetzt deutsch (`german()` in `crates/notation/src/catalog.rs`), zusammengesetzt aus Schicht und Art („Geschäfts-“ + „akteur“). Es sind gebräuchliche Übersetzungen, keine offizielle Fassung; die englischen Namen bleiben suchbar und gelten in der englischen Oberfläche und in den Austauschdateien (dort steht ohnehin der Typ, nicht der Name).

## 2026-12-02 – Offene Punkte: was geschlossen wurde und was bewusst bleibt
Geschlossen: Tabellenzeilen und -spalten an beliebiger Stelle, Zellen direkt auf der Fläche bearbeiten, Tabellen in allen Textexporten; eigenes Abzeichen und HTML-Export für Verantwortliche; Beschriftungen als Hindernis der Linienführung; Verweise auf andere Maps des Projekts (`map:`-Links), gemeinsames Personenverzeichnis je Projekt (`people` in `project.json`, wird auf Wunsch in eine Map übernommen bzw. aus ihr abgelegt, kein automatischer Abgleich), Ordner und Notizen werden beim Zurückkehren ins Fenster neu gelesen; alle Ablehnungsgründe übersetzt; Vorschau der Notiz beim Tippen.

Bewusst nicht gebaut, mit Grund:
- Spaltenbreiten von Hand: bräuchte ein weiteres Feld am Modell; die automatische Breite reicht für die Zellen, die heute möglich sind (einzeilig, höchstens 240 px).
- Gemeinsame Schablonen je Projekt: Schablonen hängen an Farbschema und Form des Dokuments; ein Abgleich über Dokumente hinweg braucht Regeln für Namenskonflikte, die noch niemand festgelegt hat.
- Rahmen mit Inhalt per Ziehen verschieben: eigener Eingriff in die Zieh-Logik der Fläche, kein Befund des Gutachtens.
- Ein Notiz-Editor, der im Text selbst formatiert: die Vorschau beim Tippen deckt den Befund ab; ein solcher Editor müsste Markdown verlustfrei hin- und zurückwandeln.

## 2026-12-02 – Menüleiste aus denselben Aktionen wie Palette und Werkzeugleiste
Meldung des Auftraggebers: In der Menüleiste fehlten Funktionen wie „Sichern unter“. Die App hatte kein eigenes Menü, nur das Standardmenü von Tauri. Jetzt baut die Oberfläche die Menüleiste über die Menü-Schnittstelle von Tauri 2 (`ui/src/menuBar.ts`, `ui/src/NativeMenu.tsx`): Ablage, Bearbeiten, Einfügen, Darstellung, Blatt, Fenster, Hilfe. Jeder Eintrag ruft eine Aktion der Befehlspalette über ihre Kennung auf; dadurch gibt es nichts nur im Menü, die Texte kommen aus den Sprachdateien, und ein Test prüft, dass jede Kennung existiert. Gebaut in der Oberfläche statt in Rust, weil dort Sprache und Aktionen liegen.

Tastenkürzel im Menü tragen nur Aktionen, die auch beim Tippen in einem Textfeld unschädlich sind (Sichern, Suchen, Zoom …). Ausschneiden, Kopieren, Einsetzen und „Alles auswählen“ bleiben die Einträge des Systems, damit sie in jedem Textfeld funktionieren; die Map-Varianten stehen ohne Kürzel daneben. Rückgängig und Wiederholen wirken in einem Textfeld auf den Text, sonst auf das Dokument. Ein Kürzel, das die Seite selbst schon behandelt hat, wird nicht ein zweites Mal über das Menü ausgeführt (300 ms Sperre).

Geprüft: Titel und Einträge wurden an der laufenden App über die Bedienungshilfen ausgelesen, „Sichern unter …“ steht mit ⇧⌘S unter „Ablage“. Nicht geprüft: das Anklicken der Einträge, die deutschen Namen der Systemeinträge (erst nach einem Neustart der App sichtbar), Windows und Linux.

## 2026-12-02 – Oberfläche lädt neu, Dokument bleibt
In der Desktop-App überlebt der Kern ein Neuladen der Oberfläche (Entwicklungsmodus, Sprachwechsel). Bisher legte die Oberfläche bei jedem Start ein neues Dokument an und ersetzte damit das offene. Jetzt fragt sie in der Desktop-App zuerst den Kern: Ein Dokument mit Änderungen, mit Datei oder mit Verlauf wird übernommen. Im Browser-Modus bleibt es beim neuen Dokument je Laden, darauf bauen die Prüfskripte.

## 2026-12-02 – Abschlusslogik für Aufgaben
Vorgabe des Auftraggebers: eine logische Funktion für abgeschlossene Aufgaben und ihre Anzeige am Knoten und in der Liste.

Regeln (`ui/src/knowledge/tasks.ts`, mit Tests):
- Abschließen setzt den Fortschritt auf 100 % und merkt sich den Tag (`Task.completed`). Wieder öffnen löscht den Tag und einen Fortschritt von 100 %.
- Sind alle Unteraufgaben einer Aufgabe geschlossen (erledigt oder abgebrochen) und mindestens eine erledigt, wird die Aufgabe darüber erledigt, und das setzt sich nach oben fort. Wird eine Unteraufgabe einer erledigten Aufgabe wieder geöffnet, geht die Aufgabe darüber auf „in Arbeit“. Ein gewöhnliches Thema dazwischen beendet die Kette.
- Alles zusammen ist ein Befehl und damit ein Rückgängig-Schritt.

Die Regel liegt in der Oberfläche, weil sie mehrere Knoten betrifft und der Kern-Befehl `set_task` genau einen Knoten ändert und exakt umkehrbar bleiben muss; die Oberfläche bündelt die Folgeänderungen. Preis: Ein Assistent, der über MCP `set_task` direkt aufruft, löst die Regel nicht aus.

Anzeige: am Knoten der grüne Haken (ein Klick darauf hakt ab oder öffnet wieder), Text durchgestrichen und abgeblendet (auch im Export, weil es ein Zeichenweg ist), bei Aufgaben mit Unteraufgaben ein Ring mit dem erledigten Anteil. In der Liste stehen Erledigte unten, durchgestrichen und mit Abschlusstag, mit dem Zähler „2/3“ für Unteraufgaben und einem Schalter „Erledigte ausblenden“.

## 2026-12-02 – Export der Auswahl, zuletzt geöffnete Dateien, Symbolauswahl
- „Nur die Auswahl“ als Umfang im Exportdialog für die Bildformate (PDF, PNG, JPG, SVG): genau die markierten Themen und die Verbindungen zwischen ihnen. Die Textformate exportieren weiterhin Blatt oder Zweig; dort wäre eine Auswahl ohne ihre Äste keine Gliederung.
- Zuletzt geöffnete Dateien (höchstens acht) im Menü unter dem Knopf „Öffnen“, in der Menüleiste unter „Ablage“ und in ⌘K. Die Liste liegt im Speicher der Oberfläche; eine Datei, die sich nicht mehr öffnen lässt, fliegt heraus.
- Symbole für Themen als Raster zum Anklicken, das freie Feld bleibt. Nicht geprüft: ob die mitgelieferten Schriften jedes dieser Zeichen im PNG- und PDF-Export darstellen.

## 2026-12-02 – Assistenten-Schnittstelle (MCP) auf den Stand der App gebracht
Die Schnittstelle kannte nur Mindmap-Grundfunktionen. Neu sind 21 Werkzeuge (`crates/mcp/src/more.rs`), zusammen 40:
- Aufgaben: `set_task_status` mit derselben Abschlussregel wie in der Oberfläche (Abschlusstag, Fortschritt, Aufgaben darüber folgen). Die Regel steht dafür ein zweites Mal in Rust; beide Fassungen haben dieselben Testfälle. `update_topic` nutzt sie ebenfalls, wenn sich der Status ändert. Damit entfällt die Einschränkung, dass über MCP gesetzte Aufgaben die Regel nicht auslösen.
- Personen: `list_people`, `upsert_person`, `set_owners` (Verantwortliche für Thema und Zweig).
- Tabellen: `add_table`, `set_table`.
- BPMN und ArchiMate: `list_element_types`, `add_sheet` mit Art, `add_elements` (ein ganzes Diagramm mit Verbindungen in einem Rückgängig-Schritt, auch als Unterthemen in einer Mindmap), `set_element_type`, `connect_topics` mit Beziehungstyp, `check_diagram` (Regelhinweise), `move_elements`.
- Übriges: `update_sheet`, `delete_sheet`, `add_frame`, `add_link`, `set_collapsed`, `list_themes`, `set_theme`, `format_topics`, `redo`, `export_text` (OPML, Text, FreeMind, HTML, BPMN-XML, ArchiMate-XML als Text).

Bewusst nicht über MCP: Dateien schreiben oder öffnen (Sichern, Export in Dateien, Projekte) und Aufnahmen. Ein Assistent soll das Dokument bearbeiten, aber nicht ins Dateisystem schreiben; Exporte kommen als Text zurück. PDF und PNG entstehen in der Oberfläche und stehen deshalb nicht zur Verfügung. Anhänge lassen sich über MCP nicht hinzufügen.

Geprüft: Tests im Crate und drei lesende Aufrufe gegen die laufende App (40 Werkzeuge gemeldet). Schreibende Werkzeuge wurden nicht an der laufenden App ausprobiert.

## 2026-12-02 – Verbindungen: mehr Abstand, Linienende nimmt das Element mit
Meldung des Auftraggebers: Linien zwischen Elementen seien zu klein und ließen sich nicht verlängern oder verkürzen. Ein Fehlverhalten ließ sich nicht nachstellen (Verbinden funktioniert in Chromium), wohl aber zwei Schwächen, die dazu passen:
- Neue Elemente landeten sehr dicht am Nachbarn, auf Mindmaps fast am zentralen Thema, weil Themen ohne feste Größe als 100 × 60 angenommen wurden. Jetzt zählt die gezeichnete Größe, und zwischen Nachbarn bleiben 80 px (`GAP`), auch beim nächsten Element nach Tab.
- Ein Linienende, das ins Leere gezogen wurde, tat nichts. Linien enden im Modell immer an einem Element und können nicht frei im Raum hängen. Jetzt nimmt das gezogene Ende sein Element mit (samt Zweig bzw. Inhalt), die Linie wird also länger oder kürzer. Bei Themen, die ein automatisches Layout anordnet, erklärt stattdessen ein Hinweis den Weg.
Ob das die gemeinte Stelle war, ist nicht bestätigt.

## 2026-12-02 – Linien enden an der Form, nicht an der Beschriftung
Der Auftraggeber zeigte in einer Bildschirmaufnahme, was er mit „Verbinden geht nicht“ meinte: Zwischen Linie und Element klaffte auf Mindmap-Blättern eine Lücke, der Pfeil endete deutlich vor dem Ziel. Ursache: Für rechtwinklig geführte Linien bekam der Router auf Mindmap-Blättern die Größe einschließlich der außen stehenden Beschriftung (`nodeSizes`), auf Diagrammblättern die der Form (`shapeSizes`). Ereignisse und Gateways tragen ihren Namen unter der Form und sind damit rechnerisch so breit wie ihr Name. Jetzt bekommt der Router überall die Form; Beschriftungen fremder Elemente sind weiterhin Hindernisse. Derselbe Fehler steckte im Export der nicht angezeigten Blätter und ist dort mit behoben. Gemessen nach der Korrektur: 0 px Lücke an allen Linienenden.

Die frühere Annahme (zu wenig Abstand, Linienende ohne Wirkung) traf das Problem nicht; die beiden Änderungen dazu bleiben als Verbesserungen bestehen.


## 2026-12-03 – Import aus anderen Mindmap-Programmen
Auftrag: Mindmaps aus anderen Programmen einlesen. Umgesetzt für XMind (`.xmind`, beide Generationen), MindManager (`.mmap`), SimpleMind (`.smmx`) und iThoughts (`.itmz`); der vorhandene FreeMind-Import liest jetzt auch die Freeplane-Eigenheiten. Code in `crates/export/src/foreign.rs`, Auswahl nach Dateiendung in `Session::import`.

Keines dieser Formate ist vollständig öffentlich beschrieben. Grundlage sind deshalb Dateien, die die Programme selbst geschrieben haben, und fremder Lesecode; für MindManager zusätzlich das veröffentlichte Schema. Was sich nicht belegen ließ, wird nicht gelesen.

| Format | Belegt durch | Gelesen | Nicht belegt, daher nicht gelesen |
|---|---|---|---|
| XMind neu (`content.json`) | zwei echte Dateien (xmindparser-Testdaten), `xmind-model`-Quelltext | Blätter, Themen, Notiz, Etiketten, Weblink, Priorität und Fortschritt aus Markern, eingeklappt | Aufgabenangaben der Erweiterung `org.xmind.ui.taskInfo`; kennwortgeschützte Dateien |
| XMind 8 (`content.xml`) | eine echte Datei, Konstanten des Python-Pakets `xmind` | wie oben | – |
| MindManager (`Document.xml`) | Schema von Mindjet, eine echte Datei aus MindManager 23, Freeplane-XSLT | Themen, Notiz, Weblink, Aufgabe (Fortschritt, Priorität, Start, Termin), Etiketten, eingeklappt | Datumsangaben mit Zeitzone (kein Beispiel); `.xmmap` als reines XML ist angenommen, nicht belegt |
| SimpleMind (`document/mindmap.xml`) | drei echte Dateien, ein fremder Leser | Themen (flache Liste mit `parent`), Zeilenumbruch `\N`, Notizen, Weblink, Kontrollkästchen (nur aus fremdem Code, in keiner Datei gesehen) | eingeklappte Zweige |
| iThoughts (`mapdata.xml`) | zwei echte Dateien, zwei fremde Leser | Themen, Notiz, Link, Aufgabe (Fortschritt, Priorität, Start, Termin), eingeklappt | Wertebereich der Priorität (übernommen wird nur 1 bis 9) |
| Freeplane (`.mm`) | Quelltext von Freeplane | Text nur im `richcontent`, `DETAILS` (zur Notiz), Notiz als `<text>`, Symbol `checked` (Name aus dem Dateinamen des Symbols geschlossen) | Attribute (`<attribute>`) |

Entscheidungen:
- Die neue XMind-Generation enthält zusätzlich eine `content.xml`, die nur auf das neuere Programm verweist. `content.json` hat deshalb Vorrang.
- Frei stehende Themen, Sprechblasen und Zusammenfassungen haben im Import kein Gegenstück. Sie kommen als gewöhnliche Unterthemen mit, damit kein Inhalt verloren geht; ihre Sonderstellung geht verloren.
- Nicht übernommen werden Farben und Formen, Bilder und Anhänge, Querverbindungen, Verweise auf andere Themen und Symbole ohne Entsprechung. Formatierung im Text (fett, kursiv) wird zu reinem Text.
- Ein XMind-Fortschrittsmarker (Achtelschritte) wird zu einer Aufgabe mit Prozentwert; ein Prioritätsmarker allein macht das Thema ebenfalls zur Aufgabe, weil die Priorität im Modell an der Aufgabe hängt.
- MindNode wird nicht gelesen: das klassische Format ist ein undokumentiertes binäres Property-List-Paket, die neue Fassung nutzt eine private Datenbank. Der Weg führt über den OPML- oder FreeMind-Export von MindNode.
- XMind-Dateien mit mehr als etwa 40 Ebenen scheitern an der Tiefengrenze des JSON-Lesers und melden einen Importfehler.
- Beispieldateien anderer Projekte liegen nicht im Repository (fremde Lizenzen). Die Tests bauen Dateien in der belegten Form selbst.
- Nebenbefund: Der Leser für formatierten Text (FreeMind-Notizen) verschluckte Leerzeichen um fett oder kursiv gesetzte Wörter („Reicher**Text**“). Behoben.

Geprüft: neun echte Dateien (drei XMind, eine MindManager, drei SimpleMind, zwei iThoughts) ergeben jeweils genau die Themenzahl, die eine unabhängige Zählung in der Datei liefert; Import über „Öffnen“ in WebKit und Chromium einschließlich Anordnung aller Blätter und Fehlermeldung bei einer unlesbaren Datei. Nicht geprüft: Dateien aus aktuellen Versionen der Programme über diese Beispiele hinaus, da keines der Programme installiert ist.

## 2026-12-03 – Zeichnen und Markieren
Auftrag: Freihandzeichnen und Markieren mit Stift, Finger oder Maus, druckempfindlich, mit Bleistift, Buntstift, Füller, Fineliner, Airbrush, Pinsel und Copic-Marker.

- **Striche sind Vektorobjekte, keine Pixel.** Ein Strich speichert Werkzeug, Farbe, Stärke und die Punkte mit Druck (`Sheet.strokes`). Gezeichnet wird er als gefüllte Kontur im selben SVG wie alles andere, damit Bildschirm und Export denselben Weg nehmen. Eine Pixel-Engine (libmypaint) hätte einen zweiten Zeichenweg gebraucht.
- **Kontur mit `perfect-freehand` (MIT).** Bewährt, klein, liefert die Kontur mit wechselnder Breite. Aus GIMP, Krita und MyPaint stammt kein Code (GPL, unverträglich mit PolyForm Noncommercial); übernommen sind Ideen: Druckdynamik je Werkzeug, Werkzeugvorgaben, Glättung.
- **Ein Werkzeug ist ein Satz Parameter** (`ui/src/draw/strokes.ts`): wie stark die Breite dem Druck folgt, spitze oder flache Enden, Grunddeckkraft, Textur, Mischmodus. Korn (Bleistift, Buntstift) entsteht aus `feTurbulence`, der weiche Rand der Airbrush aus `feGaussianBlur`, das Abdunkeln des Markers aus `mix-blend-mode: multiply`. Geprüft: PNG und PDF aus dem Rust-Renderer zeigen alle sieben Werkzeuge wie der Bildschirm (Sichtvergleich, WebKit).
- **Druck.** Mit Stift zählt `PointerEvent.pressure`. Maus und Finger ohne Drucksignal bekommen einen Druck aus der Geschwindigkeit (schnell ist leicht). Der Druck steuert die Breite; die Deckkraft folgt nur dem mittleren Druck des ganzen Strichs, weil eine Kontur nur eine Deckkraft hat.
- **Stift zeichnet, Finger verschiebt.** Sobald ein Stift gezeichnet hat, verschieben Finger die Fläche (Handballenschutz). Ohne Stift zeichnet der Finger.
- **Befehle:** `add_stroke`, `remove_stroke`, `move_strokes`, `set_stroke_style`; jeder Strich ist ein Rückgängig-Schritt, der Radierer löscht ganze Striche in einem Schritt. Punkte werden vor dem Speichern ausgedünnt (ein Viertel Bildschirmpixel) und auf zwei Stellen gerundet.
- **Leistung.** Texturierte Striche sind teuer neu zu zeichnen. Liegen viele im Bild, verschiebt die Fläche während der Geste das fertige Bild und zeichnet erst in der Pause neu (derselbe Weg wie bei sehr vielen Themen). Gemessen mit 2 000 Strichen, alle im Bild: Chromium 8 ms je Bild, WebKit 17 ms im Mittel und in 95 % der Bilder, dazu ein einzelner Aussetzer von etwa 0,1 s beim Neuzeichnen nach der Geste. Ein neuer Strich ist sofort sichtbar und nach rund 0,2 s vom Kern bestätigt.

Offen, bewusst nicht in diesem Schritt:
- Striche auswählen, verschieben und umfärben (die Befehle gibt es, die Bedienung nicht). Bisher: zeichnen, radieren, rückgängig.
- Striche an ein Thema hängen, damit sie mit ihm wandern. Striche liegen frei auf dem Blatt; ein automatisches Layout bewegt die Themen darunter weg.
- Radieren von Teilstücken.
- Neigung des Stifts.

Nicht geprüft: echter Stift oder Touchscreen. Ob die macOS-Webansicht den Druck eines Grafiktabletts liefert, ist unbekannt; getestet ist die Druckwirkung nur rechnerisch (Füller wird bei festem Druck mehr als dreimal so breit) und mit simuliertem Druck über die Maus.

## 2026-12-03 – Bilder und Dateien auf der Fläche verschieben und in der Größe ändern
Meldung des Auftraggebers: Eingefügte Bilder oder Dokumente lassen sich nicht verschieben und nicht in der Größe ändern. Nachgestellt:
- **Verschieben:** Ein Klick auf das Bild öffnete sofort die Details, das Ziehen begann gar nicht. Am Titel ließ sich das Thema ziehen, am Bild nicht. Jetzt ist das Bild Teil des Themas wie der Rest; ein Doppelklick auf das Bild zeigt es in den Details.
- **Größe:** Es gab keinen Griff. Jetzt haben Themen mit Bild oder Datei den Eckgriff der Diagrammelemente; das Bild füllt das Thema und behält sein Seitenverhältnis. „Größe automatisch“ im Kontextmenü stellt die Größe nach Inhalt wieder her. Der Auswahlrahmen lag über dem Griff und fing die Zeiger ab; er lässt sie jetzt durch.
- Einfache Themen ohne Anhang bekommen keinen Griff: ihre Größe folgt dem Text.
Geprüft in WebKit und Chromium (Ziehen am Bild, Griff ziehen, Rückgängig, Doppelklick).

## 2026-12-03 – Ebenen und Auswahl von Strichen
Auftrag: Striche auswählen, verschieben, umfärben; dazu Ebenen „mit allen üblichen Reglern wie Ausblenden und Transparenz“.

- **Was eine Ebene trägt.** Eine Ebene ist der Inhalt des Blatts (Themen, Linien, Rahmen), alle anderen sind Zeichenebenen für Striche. Themen auf mehrere Ebenen zu verteilen hätte Layout, Linienführung und Auswahl überall berührt; der Nutzen läge fast nur bei Diagrammen. So lässt sich der Inhalt als Ganzes ausblenden, abblenden und sperren, und Zeichnungen liegen wahlweise darunter (Skizze, Hintergrund) oder darüber (Anmerkungen).
- **Regler:** ein- und ausblenden, sperren, Deckkraft je Ebene, umbenennen, Reihenfolge, neue Ebene, duplizieren, nach unten vereinen, löschen, Auswahl auf die aktive Ebene legen. Nicht umgesetzt: Mischmodi je Ebene, Ebenengruppen, Masken.
- **Ein Befehl für die Liste.** `set_layers` ersetzt die Ebenenliste; Hinzufügen, Löschen, Umordnen und jeder Regler sind eine neue Liste und damit ein Rückgängig-Schritt. `set_stroke_layers` legt Striche auf andere Ebenen. Ein gezogener Regler wird zu einem Schritt zusammengefasst.
- **Zwei Ebenen ohne Speicherung.** Ein Blatt ohne gespeicherte Ebenen verhält sich wie Inhalt plus eine Zeichenebene darüber. Erst die erste Änderung speichert die Liste und trägt jedem Strich seine Ebene ein, damit späteres Umordnen ihn nicht verschiebt.
- **Ausgeblendet heißt nicht gezeichnet,** auch nicht im Export. Auf eine ausgeblendete oder gesperrte Ebene lässt sich nicht zeichnen; eine Meldung sagt warum. Der Radierer und die Auswahl lassen gesperrte Ebenen in Ruhe. Themen einer gesperrten Inhaltsebene lassen sich mit dem Zeiger nicht greifen.
- **Deckkraft der Ebene** wirkt auf die Ebene als Ganzes (Gruppe im SVG). Nebenwirkung: Ein Marker auf einer abgeblendeten Ebene dunkelt nur noch Striche derselben Ebene ab, nicht die Ebenen darunter.
- **Auswahlwerkzeug** in der Zeichenleiste: Klick wählt den obersten Strich, Umschalt nimmt dazu, ein aufgezogener Rahmen wählt alle berührten. Ziehen verschiebt (`move_strokes`), Farbe, Stärke und Deckkraft der Leiste wirken auf die Auswahl (`set_stroke_style`), Entf löscht. Der Rahmen ist ein Rechteck, kein Freihand-Lasso.
- **Reihenfolge der Änderungen.** Schnelle Reglerschritte gingen als einzelne Aufrufe an den Kern und konnten sich überholen (ein Schritt ging verloren). Ebenen- und Stiländerungen laufen jetzt wie Striche durch eine Warteschlange, jede auf dem Ergebnis der vorigen; Regler zeigen ihren Wert sofort. ⌘Z wirkt auch, wenn ein Regler den Fokus hat.

Geprüft in WebKit und Chromium (31 Prüfungen: Auswahl, Verschieben, Umfärben, Löschen, alle Ebenenregler, Zeichnen auf aktiver Ebene, Verweigerung bei ausgeblendeter Ebene, Export ohne ausgeblendeten Inhalt, Rückgängig). Nicht geprüft: Export einer abgeblendeten Ebene als PNG und PDF im Bildvergleich; echter Stift.

## 2026-12-03 – Teilradieren, Freihand-Lasso, keine überlappenden Themen

**Teilradieren.** Der Radierer schneidet Striche dort, wo er sie berührt; was außerhalb liegt, bleibt als eigene Striche mit Werkzeug, Farbe, Ebene und Platz in der Zeichenreihenfolge des Originals. Ein Punkt fällt weg, wenn der Radierer ihm näher kam als sein Radius plus die halbe Strichbreite, damit er entfernt, was er sichtbar berührt. Die Striche werden dazu vorher fein aufgeteilt, weil gespeicherte Striche ausgedünnt sind (eine Gerade hat nur zwei Punkte). Geschnittene Enden laufen nicht spitz aus und haben keine runde Kappe (`cut_ends` im Modell); sonst sähe ein durchradierter Füller- oder Pinselstrich an der Schnittstelle wie neu angesetzt aus. Reste aus einem einzelnen Punkt fallen weg. Ein Radiergang ist ein Rückgängig-Schritt (`remove_stroke` und `add_stroke` im Stapel). Die Vorschau zeigt während des Radierens schon die Reste. Wahlweise entfernt der Radierer ganze Striche wie bisher; Größe in vier Stufen, ein Kreis zeigt sie.
Bekannte Nebenwirkung: Bleistift und Airbrush verblassen nach dem mittleren Druck des Strichs; ein Rest kann deshalb eine Spur heller oder dunkler werden als das Original.

**Freihand-Lasso.** Ersetzt den Rechteckrahmen des Auswahlwerkzeugs. Ein Strich gilt als gefangen, wenn mindestens die Hälfte seiner Punkte im Lasso liegt; so fängt ein Bogen nicht jeden Strich, den er nur streift. Umschalt nimmt hinzu.

**Keine überlappenden Themen.** Meldung des Auftraggebers: Beim Anlegen und Verschieben von Zweigen sollen Elemente nicht auf anderen liegen, nur Zweige (Linien) dürfen sich überlagern. Die automatischen Layouts hielten bisher nur die Themen eines Baums auseinander. Nicht geprüft wurden frei stehende Themen, festgesteckte (verschobene) Zweige und Themen im freien Layout. Neu ist ein Durchgang im Rust-Layout (`crates/layout/src/separate.rs`), nur auf Mindmap-Blättern:
- Blöcke bewegen sich als Ganzes: jeder Baum einer Wurzel und jeder festgesteckte Zweig mit dem, was das Layout um ihn legt. Verbundene Diagrammelemente auf der Mindmap bilden einen Block, damit ihre Verbindungen nicht verknoten.
- Der zentrale Baum bleibt stehen. Andere Blöcke rücken an die nächste freie Stelle (kürzeste Verschiebung, bei der kein Thema eines anderen Blocks berührt wird, mit dem Abstand des Layouts). Blöcke mit gerade angelegten oder verschobenen Themen weichen zuletzt, also gibt der eben abgelegte Zweig nach, nicht der alte.
- Im freien Layout bewegen sich nur die gerade angelegten oder verschobenen Themen; älterer Inhalt, der sich überlappt, bleibt, wie der Nutzer ihn gelegt hat.
- Pools, Lanes, aufgeklappte Teilprozesse und Gruppierungen dürfen Themen enthalten; sie sind keine Hindernisse und werden nicht bewegt. BPMN- und ArchiMate-Blätter bleiben unberührt.
- Die Verschiebung gehört zum Rückgängig-Schritt der Änderung. Ein zweiter Durchgang ändert nichts mehr (stabil).
- Die Oberfläche nennt dem Kern die betroffenen Themen (`last` im Aufruf `layout`), auch Änderungen über die Assistenten-Schnittstelle werden geordnet.
Grenze: Ein Thema, das im freien Layout beim Tippen wächst, schiebt nichts weg; das geschieht erst beim nächsten Verschieben. Beschriftungen außerhalb der Form (Ereignisse) zählen mit der Größe des Themas, nicht an ihrem genauen Platz.

Geprüft: 8 neue Layout-Tests und ein Zufallstest (150 Fälle über alle sieben Layouts mit frei stehenden und festgesteckten Themen: keine Überlappung, stabil). In WebKit und Chromium: Teilradieren (vier Teile, stumpfe Schnittenden, Lücke, ein Rückgängig stellt exakt wieder her), Ganz-Modus, Größe, Lasso mit Umschalt, verschobener und festgesteckter Zweig, frei stehendes Thema, Baum wächst in ein frei stehendes Thema, freies Layout.

## 2026-12-03 – Bilder im Thema: kein Systemziehen mehr
Zweite Meldung des Auftraggebers: In der echten App lassen sich eingefügte Bilder weiter nicht verschieben oder in der Größe ändern. In Chromium und Playwright-WebKit funktionierte beides, auch für ein Bild an einem Thema mitten in einem Baum. Das Protokoll der App zeigte: Zwischen Anhängen und Rückgängig kam kein Befehl an, die Mausbewegung am Bild erreichte die Zeichenfläche nicht.
Vermutung, nicht belegt: Die macOS-Webansicht startet beim Ziehen an einem Bild ihr eigenes Drag-and-drop für das Bild und bricht damit die Zeigergeste ab; Playwright bildet das nicht nach. Dagegen: `-webkit-user-drag: none` für alles in der Zeichenfläche und `dragstart` wird dort verhindert (Dateien von außen hineinziehen bleibt möglich). Der Größengriff ist größer (12 px, 22 px Fangbereich) und erscheint bei Themen mit Anhang in jeder Zoomstufe.
Geprüft: in WebKit und Chromium, dass ein `dragstart` am Bild abgefangen wird und Ziehen und Größe weiter gehen. Nicht geprüft: die echte App mit echter Maus (kein Zugriff auf Bildschirm und Maus der App).

## 2026-12-03 – Absturz beim Löschen des letzten Themas eines Blatts
Die App stürzte beim Auftraggeber ab (Absturzbericht: `separate.rs:282`, „removal index (is 0) should be < len (is 0)“). Ursache: Der am selben Tag eingeführte Ausweich-Durchgang setzte voraus, dass ein Mindmap-Blatt mindestens ein Thema hat. Wurde das letzte Thema gelöscht, griff er auf den nicht vorhandenen zentralen Baum zu. Gegenprobe mit dem alten Kern: Löschen des letzten Themas bringt ihn mit derselben Meldung zu Fall. Behoben, mit Test für leere Blätter in allen Layouts.

Zweite Lehre: Ein Fehler in einem einzelnen Aufruf beendete die ganze App, weil eine Rust-Panik innerhalb der Ereignisschleife von macOS nicht abgewickelt werden kann („failed to initiate panic“). Der Eingang aller Dokumentaufrufe in der App fängt Paniken jetzt ab und meldet sie als Fehler (`internal_error`, Meldung in beiden Sprachen); das Dokument bleibt geöffnet und kann gesichert werden.

## 2026-12-03 – Bilder dort einfügen, wo die Maus ist
Wunsch des Auftraggebers: ein Bild mit ⌘V an der Mausposition einfügen und es dann verschieben und in der Größe ändern. Bisher ging ein eingefügtes Bild an das ausgewählte Thema (und saß dann im Baum fest) oder in die Mitte des Fensters.
- Steht der Zeiger auf der Zeichenfläche: über einem Thema wird das Bild an dieses Thema gehängt, auf freier Fläche entsteht ein eigenes Thema „Bild“ genau dort. Die Auswahl spielt dann keine Rolle mehr.
- Steht der Zeiger nicht auf der Fläche (etwa in der Seitenleiste): wie bisher an das ausgewählte Thema, sonst in die Mitte.
- Bilder, die nur als Element der Zwischenablage ankommen, nicht als Datei, werden ebenfalls angenommen. „Einfügen“ aus Befehlspalette und Menü liest jetzt auch Bilder aus der Zwischenablage (sofern die Webansicht den Zugriff erlaubt), vorher meldete es bei einem Bild „leer“.
Geprüft in WebKit und Chromium mit einem simulierten Einfügen. Nicht geprüft: Einfügen aus der echten macOS-Zwischenablage in der echten App.

## 2026-12-03 – Reiter für Blätter und Notizen, Verknüpfungen zwischen Karten und Notizen
Wunsch des Auftraggebers: Reiter unter der Werkzeugleiste, um zwischen Blättern und (Markdown-)Notizen zu wechseln, und Bereiche zwischen Blättern und Notizen verknüpfen.

**Reiter.** Eine Leiste unter der Werkzeugleiste zeigt jedes Blatt und jede geöffnete Notiz, sobald es mehr als einen Reiter gibt. Blätter haben immer einen Reiter (verwaltet werden sie weiter in der Leiste unten: anlegen, umbenennen, verschieben, löschen); Notizen bekommen einen, wenn sie geöffnet werden, und lassen sich schließen (×, mittlere Maustaste, Befehlspalette). ⌃Tab und ⌃⇧Tab wechseln reihum. Die offenen Notizen werden je Datei im Browser-Speicher gemerkt. Bei fehlendem Notizordner (beim Start noch nicht geöffnet) bleiben sie gemerkt und sind nur ausgeblendet.

**Verknüpfungen.** Ohne Modelländerung, über Adressen als Zeichenketten (`ui/src/knowledge/places.ts`):
- `topic:<Blatt>/<Thema>` und `sheet:<Blatt>` in Notizen: beim Tippen von `[[` schlägt die Notiz ab zwei Buchstaben auch Themen und Blätter des Dokuments vor und schreibt einen Markdown-Link. „Verknüpfung kopieren (für Notizen)“ im Kontextmenü eines Themas oder Blatts legt denselben Link in die Zwischenablage. Ein Klick in der Vorschau öffnet das Blatt und wählt das Thema.
- `note:<Name>#<Überschrift>` an Themen: Die Link-Suche eines Themas findet jetzt auch Blätter, Notizen und deren Abschnitte (Überschriften Ebene 1 bis 3). Ein Klick öffnet die Notiz und springt zum Abschnitt, der kurz aufleuchtet.
- `[[Notiz#Abschnitt]]` in Notizen springt jetzt ebenfalls zum Abschnitt; vorher wurde der Abschnitt verworfen.
- Rückverweise einer Notiz nennen auch Themen, die auf sie oder einen ihrer Abschnitte verweisen.
Abschnitte werden über die Überschrift gefunden (Groß-/Kleinschreibung und Satzzeichen egal). Wird eine Überschrift umbenannt, führt der Link nur noch zur Notiz. Links auf Themen tragen Kennungen und überleben Umbenennen; ein gelöschtes Thema meldet „Ziel gibt es nicht mehr“. Links zwischen Dateien (Themen anderer Karten) gibt es nicht; dafür bleibt `map:` im Projekt.
Exporte: `topic:`/`sheet:`/`note:`-Links an Themen erscheinen in Exporten als Adresse; sie sind innerhalb der App gedacht.

Geprüft in WebKit und Chromium (21 Prüfungen: Reiterleiste, Wechsel per Klick und ⌃Tab, Notiz-Reiter öffnen und schließen, gemerkt nach Neuladen, Sprung zum Abschnitt, Thema aus Notiz verlinken und öffnen, Abschnitt an Thema verlinken und öffnen, Rückverweis, Verknüpfung kopieren).

## 2026-12-03 – Englische README mit Bildern und Clips; vier Fehler, die dabei auffielen
Wunsch des Auftraggebers: eine englische README mit allen Funktionen, Videos und Grafiken auf hohem Niveau.
- Alle Bilder und Clips macht `scripts/readme_media.py`, indem es die echte Oberfläche gegen den echten Kern bedient (wie `scripts/tutorial_shots.py`). Clips werden als GIF (auf GitHub sofort sichtbar) und MP4 (volle Qualität) abgelegt, `docs/readme/`. Ein eingeblendeter Mauszeiger und die gedrückten Tasten machen die Clips verständlich; der Testbrowser zeigt beides sonst nicht.
- Das Architekturbild ist eine ArchiMate-Schichtensicht, in der App selbst gezeichnet (nach der Vorgabe TOGAF/ArchiMate für Architekturdiagramme).
- Das Startbild gibt es hell und dunkel; GitHub zeigt je nach Einstellung des Lesers das passende (`<picture>`).
- Die deutsche README wurde nicht neu geschrieben.

Beim Aufnehmen gefundene und behobene Fehler:
- **Äste flackerten bei jeder Änderung.** Die Gleit-Animation (Linien kurz aus- und an der neuen Stelle wieder einblenden) lief bei jeder neuen Dokumentfassung, auch wenn sich kein Thema bewegte (ein Strich, ein Format). Jetzt nur, wenn sich die Lage von Themen ändert. Geprüft Bild für Bild: Strich verschieben gleitet nicht, Thema anlegen gleitet.
- **⌘L auf BPMN- und ArchiMate-Blättern** legte Verbindungen ohne Beziehungstyp an (gestrichelt, keine Sequenzflüsse). Jetzt derselbe Standardtyp wie beim Ziehen vom Ankerpunkt.
- **Palettensuche:** „End event“ zeigte zuerst die Zwischenereignisse, weil deren deutscher Name „eintretend“ das Wort „end“ enthält. Treffer werden jetzt gewichtet: Name gleich Suche, Name beginnt mit Suche, enthält Suche, Wörter irgendwo. Test in `ui/src/notation/notation.test.ts`.
- **Aufgabenliste:** Titel, Status und Datum klebten ohne Abstand aneinander („BudgetIn progress12/12/2026“), weil eine spätere Regel `display: inline-block` setzte. Jetzt `inline-flex` mit Abstand; die Datumsangaben erledigter Aufgaben bleiben weiterhin undurchgestrichen.

## 2026-12-03 – „Neue Markdown-Notiz hinzufügen“ im Kontextmenü eines Themas
Wunsch des Auftraggebers: Rechtsklick auf Knoten oder Ast, „Neue Markdown hinzufügen“; die Datei entsteht im Mindmap-File oder Projektordner und ist sofort verbunden.
- **Wohin.** In den offenen Projektordner (er ist zugleich der Notizordner) oder den offenen Notizordner. Ist keiner offen und die Karte gespeichert, in einen Ordner „‹Kartenname› – Notizen“ neben der Datei; er wird als Notizordner geöffnet und gemerkt. Ist die Karte noch nicht gespeichert, fragt die App nach einem Ordner. „Im Mindmap-File“ verstehe ich als „bei der Karte“: Markdown in die `.mindmap`-Datei selbst zu legen, hätte einen zweiten, nicht mit Obsidian teilbaren Notizspeicher bedeutet; die Notiz am Thema (im Dokument gespeichert) gibt es dafür bereits.
- **Inhalt.** Titel des Themas als Überschrift, die bisherige Notiz am Thema, darunter der Ast als Gliederung (drei Ebenen, höchstens 200 Zeilen; Aufgaben als Kontrollkästchen).
- **Verbindung.** Ohne eigene Notizdatei wird die neue Datei die Notiz des Themas (`note_ref`, die Notiz am Thema wandert hinein, wie bei „Als Datei“). Hat das Thema schon eine, bekommt es einen Link (`note:Name`). Name aus dem Titel; ist er vergeben, mit Nummer.
- Die Notiz öffnet sich in einem eigenen Reiter. Rückgängig nimmt die Verbindung zurück; die Datei bleibt (Dateien werden durch Rückgängig nicht gelöscht).
Geprüft in WebKit und Chromium (gespeicherte Karte ohne Notizordner, zweite Notiz am selben Thema, Rückgängig). Nicht eigens geprüft: Projektordner (derselbe Weg über den offenen Notizordner).

## 2026-12-03 – Notizen: in der Vorschau bearbeiten, Bereiche verschiebbar
Meldung des Auftraggebers: In der Notizansicht lässt sich rechts (Vorschau) nicht bearbeiten, und die Breite der Bereiche soll sich mit den senkrechten Linien verschieben lassen.
- **Bearbeiten in der Vorschau, blockweise.** Ein Klick auf eine Überschrift, einen Absatz oder eine Liste öffnet genau diese Zeilen als Markdown an Ort und Stelle; was man tippt, steht sofort auch links und wird wie gewohnt gespeichert. Esc oder ⌘↵ beendet. Kontrollkästchen lassen sich in der Vorschau abhaken (schreibt `[x]`/`[ ]`). „+ Weiterschreiben“ hängt einen Absatz an. Bewusst kein WYSIWYG-Editor, der HTML zurück in Markdown übersetzt: Das verändert erfahrungsgemäß Formatierung und Leerzeilen; so bleibt die Datei genau so, wie sie geschrieben wurde (auch für Obsidian).
- **Verschiebbare Trennlinien** zwischen Notizliste und Notiz sowie zwischen Text und Vorschau, mit Maus, Pfeiltasten (wenn die Linie den Fokus hat) und Doppelklick zum Zurücksetzen. Dazu „Text / Beides / Vorschau“. Breiten und Ansicht werden gemerkt.
- Der Parser kennt jetzt die Quellzeilen jedes Blocks (`parseLocated`); die bisherige Ausgabe von `parseBlocks` ist unverändert.
Geprüft in WebKit und Chromium (12 Prüfungen: Absatz öffnen, live links, Speichern, Kästchen, Weiterschreiben, beide Linien ziehen, Pfeiltasten, Ansichten, Breiten gemerkt).

## 2026-12-03 – Ast → BPMN-Prozess und Ast → ArchiMate-Sicht
Wunsch des Auftraggebers (Nr. 1 der WOW-Vorschläge): aus einem Ast der Mindmap ein Modell machen. Fachlogik im Rust-Kern (`crates/notation/src/convert.rs`), Aufruf `convert_branch` in der Sitzung: neues Blatt direkt hinter der Karte plus Link vom Ast darauf, als ein Rückgängig-Schritt. Bedienung: Kontextmenü „Als Modell“ und ⌘K. Feste, vorhersehbare Regeln statt KI; ein Assistent kann über MCP nachschärfen.

**BPMN.** Unterthemen in Reihenfolge sind Schritte zwischen Start- und Endereignis. Schritt mit „?“ am Ende und mindestens zwei Unterthemen → exklusives Gateway, jedes Unterthema ein Pfad, danach ein zusammenführendes Gateway; „ja: Ware versenden“ → Beschriftung und Schritt, ein bloßes „ja“/„nein“ nur Beschriftung. Pfad, der in einem Endereignis endet, wird nicht zusammengeführt. Schritt mit Unterthemen ohne Frage → zugeklappter Teilprozess (Einzelheiten werden nicht gezeichnet). Verantwortliche bzw. Zugewiesene → Lanes eines Pools; ohne Person bleibt der Schritt in der Lane davor; ganz ohne Personen kein Pool. `#benutzer`, `#service`, `#skript`, `#senden`, `#empfangen`, `#manuell`, `#regel` (auch englisch) → Aufgabenart. Vorhandene BPMN-Typen bleiben. Lage: Spalten von links nach rechts, parallele Pfade auf eigenen Bahnen.
**ArchiMate.** Unterthemen mit Schichtnamen → Gruppierung je Schicht, Schichten von oben nach unten (Motivation, Strategie, Geschäft, Anwendung, Technologie, Physisch, Implementierung). Typ aus Schlagwort (auch `#wort` im Text, das dann aus dem Namen verschwindet), sonst Standard der Schicht. Beziehung Thema → Unterthema nach Typen: Zuweisung (aktive Struktur → Verhalten), Zugriff (Verhalten → passives Objekt), Komposition (gleiche Art), sonst Assoziation – so bleibt das Ergebnis regelkonform. Querverbindungen im Ast nach Beschriftung („nutzt“ → Serving, „realisiert“ → Realization, …), sonst Assoziation.

Geprüft: 8 Rust-Tests (einschließlich Regelprüfung der Notation: keine Hinweise auf den erzeugten Diagrammen; Annahme durch den Kern als neues Blatt), 1 Sitzungstest (ein Rückgängig stellt das Dokument exakt wieder her), in WebKit und Chromium über das Kontextmenü.
Grenzen: Nicht übernommen werden Notizen, Anhänge und Aufgabenstatus. Beschriftungen von Gateways stehen unter der Raute; ein nach unten abzweigender Pfad läuft dicht daran vorbei. Die Umwandlung erzeugt ein neues Blatt; Änderungen am Ast danach werden nicht nachgezogen.

## 2026-12-03 – Zeitmaschine
Wunsch des Auftraggebers (Nr. 2 der WOW-Vorschläge): durch die Geschichte einer Karte blättern, vergleichen, einen Stand zurückholen.
- **Zwei Quellen.** Die Schritte dieser Sitzung kommen aus dem Rückgängig-Stapel (jeder Eintrag trägt jetzt eine Uhrzeit, `Editor::document_back` rechnet den Stand aus, ohne das Dokument zu ändern). Über Sitzungen hinweg legt jedes Speichern den Stand unter `versions/` in die Datei, höchstens 30. Kein eigener Verlaufsspeicher neben der Datei: Die Karte bleibt eine Datei, die man mitnehmen kann.
- **Medien alter Stände werden nicht aufgehoben**, sonst wüchse die Datei mit jedem entfernten Video. Fehlt ein Bild nach dem Wiederherstellen, zeigt die App das wie bei jedem fehlenden Medium.
- **Nur lesen beim Zurückblättern.** Die Fläche zeigt den alten Stand, Bearbeiten ist gesperrt (Hinweis statt stiller Sperre). Vergleich: Markierung am aktuellen Stand (neu, geändert, verschoben ab 2 Einheiten), entfernte Themen als Geister an alter Stelle.
- **Wiederherstellen ist ein Befehl** (`RestoreDocument`, validiert, Umkehrung ist das bisherige Dokument). Damit gilt die Regel „jede Änderung ist ein Befehl“, und ein ⌘Z holt den neueren Stand zurück.
Geprüft: 5 Rust-Tests (Versionen schreiben/lesen inkl. beschädigter Einträge, Obergrenze, Wiederherstellen als ein Schritt, Blick zurück ohne Änderung, Sitzung), 3 Vitest-Tests, 11 Browserprüfungen in WebKit und Chromium.

## 2026-12-03 – Skizze → Struktur
Wunsch des Auftraggebers (Nr. 3 der WOW-Vorschläge): mit dem Stift skizzieren, daraus Themen und Verbindungen machen. Logik in Rust (`crates/notation/src/sketch.rs`), Aufruf `sketch_to_structure`.
- **Erkennung ohne KI.** Ein geschlossener Strich wird auf sein umschreibendes Rechteck normiert und mit drei idealen Umrissen verglichen (Rechteck `max(|u|,|v|)=1`, Ellipse `u²+v²=1`, Raute `|u|+|v|=1`); der mittlere Abstand entscheidet, über 0,2 ist es keine Form. Das ist ein bekanntes, einfaches Verfahren (Vorlagenvergleich), kein neues. Vorhersehbar, schnell, ohne Modell und auf jedem Betriebssystem gleich.
- **Verbindungen.** Ein offener Strich, dessen beide Enden an zwei verschiedenen Formen liegen (Fangabstand 30 % der kürzeren Seite, mindestens 28 Einheiten). Richtung: von wo der Stift ansetzte zum entferntesten Punkt; eine kleine Pfeilspitze als eigener Strich am Anfang dreht die Richtung um.
- **Schrift wird nicht gelesen.** Texterkennung bräuchte macOS Vision oder ein mitgeliefertes Modell; das erste läuft nicht unter Windows und auf dem iPad nur mit eigenem Plugin, das zweite macht die App groß. Striche innerhalb einer Form bleiben stehen, das Thema bekommt dann keinen Platzhalternamen. Kleine geschlossene Formen in einer großen (ein „o“) gelten als Schrift.
- **BPMN-Blatt:** Kreis ohne eingehende Linie = Start, ohne ausgehende = Ende, sonst Zwischenereignis; Kasten = Aufgabe; Raute = exklusives Gateway; Linien = Sequenzfluss. ArchiMate-Blätter werden wie Mindmaps behandelt (ohne Typ), weil eine Form dort keinen eindeutigen Typ nahelegt.
- Ein Rückgängig-Schritt; verbrauchte Striche werden entfernt, alle anderen bleiben.
Geprüft: 9 Rust-Tests (einschließlich Gegenproben: offenes „U“, geschlossenes Zickzack, winziger Kasten sind keine Form; ein Regressionsfall für Pfeilspitzen im selben Strich), 1 Sitzungstest, im Browser mit der Maus gezeichnet.

## 2026-12-03 – Präsentation als PowerPoint
Wunsch des Auftraggebers (Nr. 4 der WOW-Vorschläge). Rust, `crates/export/src/pptx.rs`, Format `pptx` im Export.
- **Selbst geschrieben statt Bibliothek.** PresentationML ist ein ZIP mit XML-Teilen; nötig sind ein Folienmaster, ein Layout „Titel und Inhalt“, ein Design, ein Notizmaster, Folien und Notizfolien. Das sind gut 400 Zeilen ohne neue Abhängigkeit; die vorhandenen Rust-Bibliotheken für PPTX sind klein und kaum gepflegt. Titel und Aufzählung stehen in den Platzhaltern des Layouts, damit die Gliederungsansicht von PowerPoint die Struktur zeigt.
- **Aufbau.** Je Blatt eine Titelfolie mit der Karte als PNG aus demselben SVG wie der Bildschirm (zweifache Auflösung). Je Hauptast eine Folie: Unterthemen bis zur dritten Ebene als Aufzählung, erledigte Aufgaben mit ✓, ab 12 Zeilen Fortsetzungsfolie. Notiz des Asts und seiner Unterthemen als Sprechernotiz („Unterthema: Notiz“). Ein farbiger Strich unter dem Titel in der Astfarbe der Karte. BPMN- und ArchiMate-Blätter ergeben nur ihre Bildfolie. Mit „Nur der Ast“ wird der Ast zur Titelfolie und seine Unterthemen zu Folien.
- **Schrift Arial.** Calibri fehlt ohne Office (macOS-Schnellansicht, Keynote, iPad) und wird dann durch eine Serifenschrift ersetzt; Arial gibt es unter macOS, Windows und iOS. Die Schriften der App selbst (für die Karte) stecken im Bild.
Geprüft: 5 Rust-Tests (Wohlgeformtheit jedes Teils, jede Beziehung zeigt auf einen vorhandenen Teil, jeder Teil hat einen Inhaltstyp; Folien, Ebenen, Sprechernotizen, Sonderzeichen, Fortsetzung, BPMN), Sitzungstest, Browser mit python-pptx, Ansicht über die macOS-Schnellansicht. **Nicht geprüft:** in PowerPoint selbst (eine Reparaturmeldung ist die typische Fehlerform solcher Dateien) und in Keynote/Google Präsentationen.

## 2026-12-03 – Schreiben mit dem Stift („so gut wie GoodNotes“)
Wunsch des Auftraggebers mit dem Hinweis, dass die App auf Windows und das iPad portiert wird. Daraus folgt: nur Web-Standards (Pointer Events) und der Rust-Kern, keine Schnittstelle eines Betriebssystems; was ein Gerät nicht meldet, wird zur Laufzeit erkannt und weggelassen.
1. **Schreibgefühl.** Glättung mit dem 1€-Filter (Casiez u. a., CHI 2012; bekanntes Verfahren): Bei langsamer Bewegung stark geglättet, bei schneller kaum verzögert, auf Bildschirmkoordinaten, damit sie bei jedem Zoom gleich wirkt. Neigung aus `altitudeAngle` (Safari/iPad) oder `tiltX/tiltY` (Windows, Chromium); sie wirkt über den Druckkanal (Bleistift und Buntstift schattieren breiter, Pinsel spreizt), damit das Dateiformat nicht wächst. Vorausschau nur in der Vorschau: `getPredictedEvents` wo vorhanden (Chromium, also auch WebView2 unter Windows), sonst wird der letzte Schritt fortgesetzt; gespeichert werden nur echte Punkte.
2. **Schrift am Thema.** Neues Feld `Node.ink`, Ursprünge relativ zum Mittelpunkt; Befehl `SetNodeInk` ersetzt die Liste (umkehrbar, ein Rückgängig-Schritt je Strich). Gewählt statt eines Verweises vom Strich auf das Thema, weil Löschen und Rückgängig eines Themas die Schrift dann ohne Sonderfall mitnehmen. Schrift, die auf einem Thema beginnt, gehört dazu (abschaltbar); Marker und Airbrush markieren und bleiben auf dem Blatt. Das Thema wächst, bis die Schrift hineinpasst. Der Radierer wirkt auch darauf.
3. **Seiten.** Ein Thema mit `Node.page` (Linienart, Abstand), feste Größe A4 hoch, weiße Fläche mit Schatten, Titel oben links. Auf einer Seite gehört jedes Werkzeug zur Seite. Keine eigene Objektart, damit Verschieben, Ausrichten, Export und Rückgängig ohne neuen Code wirken.
4. **Zoom-Fenster.** Ein Streifen von 190 px zeigt einen Ausschnitt der Seite vergrößert (Breite 42 % der Seite, höchstens 260 Einheiten). Endet die Schrift rechts der gestrichelten Linie (72 %), rückt das Fenster um eine halbe Breite; am Seitenrand beginnt die nächste Zeile am Rand. Die Ansicht folgt dem Rahmen. Geometrie in `draw/zoombox.ts`, getestet.
5. **Halten begradigt.** Ruht der Stift 450 ms (Drift unter 4 px) am Ende eines Strichs von mindestens 24 px, fragt die Oberfläche den Kern (`straighten`): fast gerade (Weg höchstens 20 % länger als die Sehne) wird zur Linie, sonst die Formerkennung aus „Skizze → Struktur“ (Rechteck, Ellipse, Raute, achsparallel). Abschaltbar.
- **Bewusst nicht:** Handschrift als Text erkennen und durchsuchen. Das ginge nur mit macOS Vision, der iPad-eigenen Erkennung oder einem mitgelieferten Modell; für die Portierung wäre das eine Plattformweiche. Entscheidung, wenn Windows und iPad stehen.
- Geänderter Test: `writing_inside_a_box_stays_and_the_topic_gets_no_placeholder` heißt jetzt `writing_inside_a_box_becomes_the_topics_handwriting`, weil Schrift in einem Skizzen-Kasten nun absichtlich zur Schrift des Themas wird (vorher blieb sie auf dem Blatt zurück, ein offener Befund).

## 2026-12-03 – Handschriftliche Notizen auf drei Wegen
Wunsch des Auftraggebers: Notizen mit dem Stift statt Markdown, und zwar alle drei angebotenen Wege („1 und 2 und 3“).
1. **Auf eigenem Blatt** (Sitzung `handwritten_note`): neues Mindmap-Blatt „Notiz: ‹Thema›“ mit einer linierten Seite direkt hinter dem Blatt, Link vom Thema, ein Rückgängig-Schritt. Weitere Seiten setzt „Seite“ unter die unterste. Vorteil: alles aus dem Schreiben gilt (Zoom-Fenster, Begradigen, Export als PDF).
2. **Als Datei im Notizordner:** `Name.md` mit `![[Name.ink.svg]]` und daneben das Bild. Das Bild trägt die Striche als JSON in `<metadata>`, damit es überall als Bild lesbar bleibt (Finder, Browser, Obsidian) und die App es weiter bearbeiten kann; keine zweite Datei mit Rohdaten. Die Oberfläche zeichnet das SVG (die Konturen kommen aus perfect-freehand), der Kern prüft Namen und schreibt sicher (`vault_ink_read`, `vault_ink_write`, nur `*.ink.svg` neben einer Notiz, höchstens 32 MB). In der Notizansicht wird die Einbettung zum Schreibblock; Text davor und danach bleibt Markdown.
3. **Am Thema:** neues Feld `Node.note_ink` und Befehl `SetNoteInk`; im Detailbereich unter der getippten Notiz ein Schreibblock (600 Einheiten breit, wächst nach unten). Das Notizsymbol am Thema erscheint auch bei reiner Handschrift.
- Gemeinsamer Schreibblock `draw/HandPad.tsx` für 2 und 3 (fünf Stifte, Radierer für ganze Striche, gleiche Tinte wie auf der Fläche). Striche werden lokal gehalten, bis der Kern sie hat, damit schnelles Schreiben keinen Strich überschreibt.
- **Seiten mit Griff:** Im Zeichenmodus schrieb jeder Druck auf die Seite, sie ließ sich daher nicht verschieben oder verkleinern (Meldung des Auftraggebers). Jetzt haben Seiten einen Griff an der Oberkante und eine immer sichtbare Ecke, die vor dem Stift Vorrang haben. Neue Seiten legt der Kern an (`add_page`, `Page::node`), damit das Aussehen an einer Stelle steht.

## 2026-12-03 – Board-Werkzeuge (Miro-artig) und Umformen von Freihand-Formen
Wunsch des Auftraggebers: Freihand-Formen vergrößern und verschieben; „eine Art Miro“ mit Werkzeugleiste links, Haftnotizen, Formen und Text aufziehen.
- **Kein neuer Blatttyp:** Die Leiste steht auf jedem Blatt (rechts neben einer Palette). Objekte sind freie Themen, damit Verbinden, Rahmen, Export, Suche und Rückgängig ohne Sonderwege gelten.
- **Haftnotiz** = freies Thema mit fester Größe 180 × 180, Form „Notizzettel“, Farbe, `kind = "board.sticky"` (kein Notationstyp; die Regelprüfung betrachtet nur `bpmn.*`/`archimate.*`). Die Schrift wird kleiner, bis der Text passt (bis 9). Tab beim Schreiben legt die nächste Notiz rechts daneben an.
- **Formen** werden geklickt (Standardgröße) oder in der gezogenen Größe angelegt; **Text** ist ein Thema der Form „nur Text“; **Rahmen** umfasst die Objekte, die ganz im aufgezogenen Rechteck liegen (leerer Rahmen wird mit Erklärung abgelehnt, weil Rahmen ihre Größe aus den Mitgliedern beziehen); **Verbindung** beginnt am Objekt unter dem Zeiger und nutzt das vorhandene Verbinden.
- Nach jedem Anlegen ist wieder „Auswählen“ aktiv (wie bei Miro ohne Sperre).
- **Umformen von Strichen:** neuer Befehl `ReshapeStrokes` (Ort, Pfad, Spitzenbreite je Strich, alles oder nichts). Die Oberfläche zeigt während des Ziehens eine Vorschau als affine Abbildung und schickt beim Loslassen die neuen Formen; Skalieren ist gleichmäßig (Ecke, Gegenecke fest), die Spitze wächst mit; Drehen um die Mitte.
- **Nicht umgesetzt:** Drehen von Themen und Formen. Das bräuchte einen Drehwinkel im Modell und in Zeichnung, Trefferprüfung, Ankern der Linien und Export; zu groß für diesen Schritt.

## 2026-12-04 – Stifte mit Spitze („Procreate-Niveau“)
Meldung des Auftraggebers: Die Stifte sehen nicht schön aus, die Drehung der Spitze lässt sich nicht einstellen.
- **Spitze im Modell:** `Stroke.nib` (Winkel 0–180°, Rundheit 0,05–1), optional; `SetStrokeStyle` und `ReshapeStrokes` tragen sie mit. Ältere Dateien lesen sich als runde Spitze.
- **Konturberechnung für Spitzen:** An jedem Punkt die beiden Punkte der gedrehten Spitzenellipse, die quer zur Bewegungsrichtung am weitesten außen liegen (Stützpunkte), dazu Ellipsenbögen als Enden und Verjüngung an den Enden. Das ist das bekannte Prinzip der Bandzugfeder, keine Erfindung. Runde Spitzen bleiben bei perfect-freehand.
- **Standard:** Füller Winkel 35°, Rundheit 0,35; Marker (Copic-Keil) 30°, 0,3; die anderen rund. „Dreht mit dem Stift“ nimmt `azimuthAngle` (Safari/iPad) oder `tiltX/tiltY` zu Beginn des Strichs; ein fortlaufend drehender Winkel bräuchte einen Wert je Punkt im Format und ist bewusst offen.
- **Pinsel:** acht Borsten mit eigener Länge, Stärke und leichtem Druckwechsel über dem Grundstrich; Bleistift und Buntstift mit feinerer Körnung und Multiplizieren.
- **Grenze, ehrlich:** Procreate rastert gestempelte Spitzen mit Texturen auf der GPU. Hier bleiben Striche Vektoren, damit sie verlustfrei zoomen, gleich exportieren und klein bleiben. Das Aussehen ist deutlich näher, aber nicht gleich. Ein Raster-Pinselmodus wäre ein eigener, großer Schritt mit Folgen für Export und Dateigröße.
- Geänderte Tests: Der Test der Stifteinstellungen erwartet die neuen Felder `nib`/`nibFollows` (Modell bewusst erweitert). Der Test „Füller schwillt mehr als dreifach an“ blieb unverändert; die Druckkurve wurde stattdessen so eingestellt, dass er wieder hält.

## 2026-12-04 – Prozess-Template SIPOC-R / ETVX
Wunsch des Auftraggebers: eine Template-Form und eine Blattvorlage nach einer Vorgabe, die SIPOC-R und ETVX kombiniert (doppelte Verifikation, Exit A ≥ Entry B, prüfbare Kriterien, Rückweisungslogik, Kopfdaten, vier Sektionen, ausgefülltes Beispiel).
- **Baustein statt Formular-Dialog:** Ein Schritt ist ein Rahmen mit fünf Tabellen-Themen (`etvx.header`, `etvx.entry`, `etvx.task`, `etvx.exit`, `etvx.handover`). Tabellen sind schon im Modell, bearbeitbar, exportierbar und durchsuchbar; ein eigener Formulartyp hätte all das neu gebraucht. Logik in `crates/notation/src/etvx.rs`.
- **Exit A ≥ Entry B nachvollziehbar statt Textvergleich:** Das Exit-Gate hat die Spalte „Deckt Entry (Nachfolger)“ mit den Nummern der Entry-Kriterien des Nachfolgers (Rückverfolgbarkeit, eine übliche Praxis). Ein Textvergleich der Kriterien wäre unzuverlässig. Geprüft wird entlang jeder Linie vom Exit-Gate eines Schritts zum Entry-Gate eines anderen.
- **Weitere Hinweise** aus den Anforderungen der Vorgabe: Kriterium ohne Prüfmethode, ohne Maßnahme bei Nichterfüllung, mit vagen Wörtern (feste kleine Liste, z. B. „gut“, „zeitnah“, „angemessen“). Das ist eine Heuristik und erscheint nur als Hinweis, nie als Sperre. Leere Zeilen werden nicht bemängelt.
- **Beispiel** aus dem Kontext der Vorgabe (Auftragsabwicklung von Bestellung bis Rechnung): P-02 „Auftrag prüfen und erfassen“ übergibt an P-03 „Kommissionieren und versenden“, die Schnittstelle ist vollständig; die Vorlage erzeugt keinen Hinweis (Test).
- **Tabellenzellen brechen jetzt um** (Spaltenbreite höchstens 240, bis 12 Zeilen, Zeile so hoch wie die längste Zelle). Vorher wurde gekürzt.
- Geänderte Tests: Die Zahl der Dokumentvorlagen ist bewusst von 7 auf 8 gestiegen; der Tabellentest prüft die Begrenzung nun als „höchstens 12 Zeilen, letzte mit …“ statt „eine gekürzte Zeile“ (Verhalten bewusst geändert, die Absicht „kein grenzenloses Wachsen“ bleibt).

## 2026-12-04 – Name „D'arulee MindFlow“ und eigenes App-Symbol
Der Auftraggeber hat das Projekt umbenannt (Repo `darulee-mindflow`) und zugestimmt, App und Symbol anzupassen.
- Angezeigt wird überall „D'arulee MindFlow“: Fenster, Menü, Info, Dateidialog, Willkommen, Assistenten-Schnittstelle, Exportkennung (BPMN, PowerPoint), Paketbeschreibung, Lizenz, Anleitungen. Frühere Einträge in diesem Protokoll und in Prüfberichten bleiben unverändert (Verlauf).
- Die Kennung `com.darulee.mindmap` und die Paketnamen `mindmap-*` bleiben: Mit neuer Kennung fänden bestehende Installationen ihre gespeicherten Daten (Wiederherstellung, Einstellungen, Webansicht-Speicher) nicht mehr.
- App-Symbol: das D'arulee-Zeichen (`docs/brand/mark.svg`: ein „D“, das eine kleine Mindmap in den Farben der App umschließt) mit macOS-üblichem Rand als `docs/brand/icon-1024.png`, daraus mit `tauri icon` alle Größen, auch für Android und iOS (für die geplante iPad-Portierung bereitgelegt, ungeprüft).

## 2026-12-04 – Windows: Zoom-Geste, Installer, Kürzelnamen, Zeilenenden
Anlass: erster Bau und erste Benutzung unter Windows 11. Der Auftraggeber meldete, dass das Zoomen mit zwei Fingern auf dem Touchpad nicht geht. Danach wurde die Windows-Umgebung strukturiert geprüft.
- **Zoom-Geste.** Ursache belegt: wry 0.58.2 setzt unter Windows `SetIsPinchZoomEnabled(zoom_hotkeys_enabled)`, der Standard ist `false`. Dann reicht WebView2 die Geste nicht an die Seite weiter. Messung an der echten App über die Debug-Schnittstelle von WebView2 mit einer simulierten Geste: ohne Schalter 0 Rad-Ereignisse mit Strg, mit Schalter 17 und die Fläche zoomt von 100 % auf 200 %. Der Schalter `zoomHotkeysEnabled` steht nur in `src-tauri/tauri.windows.conf.json`. Unter macOS und Linux würde er einen Zoom-Ersatz von Tauri einschalten, den die App nicht braucht.
- **Folge des Schalters:** Die Webansicht könnte jetzt die ganze Oberfläche vergrößern. `guardPageZoom` (`ui/src/shortcutLabel.ts`, aufgerufen in `main.tsx`) verhindert das für Strg+Rad überall und unter Windows und Linux für Strg mit `+`, `=`, `-`, `0`. Unter macOS bleiben die Tasten unberührt, weil die Menüleiste daran erkennt, welche Kürzel die Seite nicht selbst behandelt hat. Gemessen: Strg+Rad und Geste über der Werkzeugleiste ändern den Maßstab der Oberfläche nicht.
- **Die Fensterangaben stehen doppelt** (`tauri.conf.json` und `tauri.windows.conf.json`). Tauri führt die Dateien zusammen und ersetzt dabei Listen als Ganzes. Wer das Fenster ändert, ändert beide Dateien.
- **Kein NSIS-Paket.** Ursache belegt: Das Apostroph im Produktnamen bricht in Tauris eigener Vorlage `shell.nsh` die Anführung (`'("${shortcut}", ${STGM_READ})'`), `makensis` meldet `macro "NSISCOMCALL" requires 4 parameter(s), passed 7`. Ein maskiertes Apostroph in `PRODUCTNAME` hilft nicht (ausprobiert). Der Name bleibt, also baut Windows nur das MSI (`bundle.targets` in `tauri.windows.conf.json`). Das MSI installiert für alle Benutzer und läuft unbeaufsichtigt, für die Verteilung reicht es. Wieder aufnehmen, wenn Tauri die Vorlage korrigiert.
- **Kürzelnamen.** Code und Sprachdateien schreiben Kürzel weiter in Mac-Schreibweise. `shortcutLabel` übersetzt sie bei der Anzeige unter Windows und Linux (`⇧⌘K` wird `Ctrl+Shift+K`). Englische Tastennamen in beiden Sprachen, das hält die Regel einfach. Ein Test prüft, dass in keinem Text der Sprachdateien ein Mac-Symbol übrig bleibt.
- **Zeilenenden.** `.gitattributes` legt LF fest. Vorher erschienen nach `cargo test` unter Windows 82 erzeugte Dateien als geändert.
- Geprüft an der gebauten App unter Windows 11: Geste, Strg+Rad, Tastatur, Sichern und Öffnen mit Umlauten im Pfad, Export (PNG, PDF, SVG, HTML, OPML, FreeMind, PowerPoint), Bild im Dokument, Notizordner, Datei-Dialoge. `./scripts/check.sh` läuft unter Windows durch.
- Nicht geprüft: die Geste mit echten Fingern (nur simuliert), eine echte Ton- oder Videoaufnahme, der volle Durchlauf der Assistenten-Brücke (sie antwortet über Pipes, der Server war nicht eingeschaltet), der Release-Workflow auf GitHub.

## 2026-12-05 – macOS-Paket: Signierung, Berechtigungen, Dateizuordnung, CSP, Fremdlizenzen
Anlass: Vorbereitung einer signierten und notarisierten macOS-Veröffentlichung (vorbereitet von einem Partner in einer privaten Kopie, signiert mit dessen Developer ID).
- **Rechte am Beitrag des Partners.** Die schriftliche Zusage des Partners liegt dem Rechteinhaber seit dem 05.12.2026 vor: Sein Beitrag darf auch kommerziell lizenziert werden. Der Beleg liegt außerhalb des Repositorys.
- **Signierung ohne festen Eintrag in der Konfiguration.** Die Identität kommt aus der Umgebungsvariablen `APPLE_SIGNING_IDENTITY` (lokal und im Release-Workflow), nicht aus `bundle.macOS.signingIdentity`. So baut jeder ohne Zertifikat weiter unsigniert, und der Workflow braucht nur Geheimnisse.
- **Hardened Runtime mit Berechtigungen** (`src-tauri/Entitlements.plist`): `com.apple.security.device.audio-input` und `com.apple.security.device.camera`. Ohne sie blockiert die für die Notarisierung nötige Hardened Runtime Mikrofon und Kamera, die Aufnahme schlüge in der signierten App still fehl. Bildschirmaufnahme braucht keine Berechtigung, macOS fragt über die Datenschutzeinstellung. Keine Sandbox: Verteilung per Developer ID, nicht über den App Store.
- **Berechtigungstexte zweisprachig.** `Info.plist` trägt den englischen Grundtext, `src-tauri/macos/{en,de}.lproj/InfoPlist.strings` die Übersetzungen (über `bundle.macOS.files`). Vorher standen sie nur deutsch in der Info.plist.
- **Mindestversion macOS 12.** Tauris Standard 10.13 ist nicht geprüft. `getUserMedia` und `MediaRecorder` gibt es in WKWebView ab macOS 11.3; 12 lässt Abstand und ist seit 2021 verfügbar. Bildschirmaufnahme bleibt auf älteren Systemen wie bisher als „nicht unterstützt“ gemeldet.
- **Dateizuordnung** für `.mindmap` und `.mindproject` (Rolle Editor, Rang Owner, exportierte Typen `com.darulee.mindmap.map` bzw. `.project`, beide ZIP). Der Kern sammelt übergebene Pfade (macOS: `RunEvent::Opened`, auch beim Kaltstart; Windows/Linux: Programmargumente) und meldet `open-files`; die Oberfläche holt sie mit `take_opened_files` ab, sobald das erste Dokument steht, fragt nach ungesicherten Änderungen und öffnet die letzte Datei über denselben Weg wie „Öffnen“ (`openPath`). Mehrere Dateien auf einmal: die letzte gewinnt, weil die App ein Dokument je Fenster zeigt.
- **Content Security Policy** statt `null`: nur eigene Skripte, Inline-Stile (React setzt `style`), Bilder und Medien aus `self`, `data:`, `blob:` und dem eigenen Protokoll `mmasset` (macOS `mmasset://localhost`, Windows `http://mmasset.localhost`), Verbindungen nur zum IPC und zu `mmasset`; keine Frames, keine Objekte. Die Oberfläche lädt nichts aus dem Netz (geprüft: keine fremden URLs in `img`, `fetch` nur zum Entwicklungsserver, der in der App nicht läuft).
- **Vollständige Fremdlizenzen** in `THIRD-PARTY-LICENSES.md`, erzeugt von `scripts/third_party_licenses.py` aus `cargo about` (`about.toml`: nur Crates, die für macOS, Windows und Linux in die App kompiliert werden; ohne Build- und Dev-Abhängigkeiten, 407 Crates) und `license-checker-rseidelsohn --production` (11 Pakete der Oberfläche). Gewählt statt des ursprünglichen `license-checker`, der seit 2022 nicht mehr gepflegt wird. Die Datei liegt im Repository und wird mit `LICENSE.md` in jedes Paket gelegt (`bundle.resources`); der Release-Workflow bricht ab, wenn sie nicht zu den Abhängigkeiten passt. Zeilenenden werden vereinheitlicht, weil einige Lizenzdateien CRLF enthalten und die Prüfung sonst nie übereinstimmt.
- Nachtrag Windows (05.12.2026): Die Änderungen wurden unter Windows 11 gebaut und geprüft, siehe `PROGRESS.md`. In `README.md` und `README.de.md` steht jetzt ein Markenhinweis (ArchiMate und TOGAF: The Open Group, BPMN: Object Management Group, kein Bezug zu den Inhabern).

## 2026-12-07 – Formeln in Notizen (KaTeX)
Anlass: Wunsch des Auftraggebers, Formeln in Markdown-Notizen gesetzt zu sehen (Lernnotizen mit Mathematik).
- **Schreibweise wie in Obsidian und Pandoc:** `$…$` im Text, `$$…$$` auf einer eigenen Zeile oder als Block zwischen zwei `$$`-Zeilen. Dieselbe Notiz sieht in Obsidian gleich aus. Damit Beträge wie „5 $ und 6 $“ oder „$5 bis $6“ Text bleiben, gilt die Regel von Pandoc: nach dem öffnenden und vor dem schließenden `$` steht kein Leerzeichen, nach dem schließenden keine Ziffer. `\$` ist ein Dollarzeichen. Innerhalb von `Code` gilt nichts davon. Ein nicht geschlossenes `$$` bleibt sichtbarer Text, statt den Rest der Notiz zu verschlucken.
- **KaTeX** (MIT) statt MathJax (Apache-2.0, deutlich größer und langsamer beim ersten Setzen) und statt eines eigenen Satzes. KaTeX liefert HTML und MathML (für Bildschirmleser); die Schriften kommen aus dem Paket und werden mit der Oberfläche ausgeliefert. Es wird nichts aus dem Netz geladen, die CSP bleibt unverändert.
- **Sicherheit:** Die Notiz-Darstellung baut sonst nur React-Elemente. Für Formeln wird die Ausgabe von KaTeX als HTML eingesetzt (`Formula.tsx`). Das ist vertretbar, weil KaTeX allen Text maskiert und mit `trust: false` Befehle wie `\href`, `\url` und `\htmlClass` ablehnt; `maxExpand` begrenzt Makro-Schleifen. Ein Test prüft, dass `<img>` und `javascript:` aus einer Notiz nicht im Ergebnis landen. Fehlerhafte Formeln erscheinen rot als TeX-Text (`throwOnError: false`).
- **Umfang:** Notiz im Detailbereich und Notizordner (bearbeitbare Vorschau: ein Klick auf eine Block-Formel öffnet ihre Zeilen). Nicht umgesetzt: Formeln im Thementext auf der Fläche und in den Exporten (SVG, PNG, PDF, HTML). Die Fläche wird als SVG gezeichnet und von `resvg` exportiert; KaTeX-HTML ginge dort nur über `foreignObject`, das `resvg` nicht zeichnet. Ein späterer Weg wäre KaTeX → SVG-Pfade, damit Bildschirm und Export gleich bleiben.

## 2026-12-15 – Kanban-Board und Filterleiste
Anlass: Wunsch des Auftraggebers nach einer Kanban-Vorlage, bei der die Spalte den Status setzt, und nach einem Filter auf dem Board nach Personen und Schlagworten. Der Eintrag vom Notizordner („Kanban/Dataview bewusst weggelassen“) meinte Plugins im Stil von Obsidian und bleibt bestehen; hier geht es um eine Vorlage aus vorhandenen Bausteinen.
- **Kein neuer Blatttyp, keine neue Ansicht.** Ein Board ist ein Mindmap-Blatt im Layout „Baum nach unten“: Die Spalten sind die Hauptthemen, die Karten ihre Unterthemen. Das Layout stapelt die Karten bereits, Umhängen per Ziehen gibt es schon, Export und Gliederung funktionieren ohne Zutun. Verworfen: Spalten als Rahmen (Karten ordnen sich dann nicht selbst) und eine eigene Board-Ansicht neben der Karte (zweiter Zeichenweg, der vom Export abweichen kann).
- **Die Spalte ist eine Marke am Thema:** `Node.column_status` (ein Aufgabenstatus oder leer), gesetzt mit `SetColumnStatus` und in den Details unter „Board-Spalte für Status“. Das Feld ist optional, eine neue Formatversion war nicht nötig. Jedes Thema kann Spalte werden, ein Board kann also weitere Spalten haben oder in einer größeren Karte liegen.
- **Karte und Spalte halten Schritt, in beide Richtungen.** Eine Karte, die direkt unter eine Spalte kommt (Ziehen, Tab, Einfügen, Gliederung), bekommt deren Status und wird dabei zur Aufgabe. Eine Karte, deren Status sich ändert, wandert ans Ende der Nachbarspalte für diesen Status; gibt es keine (etwa „Abgebrochen“), bleibt sie stehen. Unterthemen einer Karte sind Teilaufgaben und wandern nicht. Wird ein Thema zur Spalte, übernehmen seine Karten den Status.
- **Wo die Regel sitzt:** nicht in `apply`. Der Kern kennt kein Datum, „erledigt“ trägt aber den Tag ein, und die Abschlusslogik der Aufgaben sitzt aus demselben Grund schon bei den Aufrufern (`tasks.ts`, `mcp/more.rs`). Die Oberfläche ergänzt jeden Befehl an einer Stelle (`ui/src/board/kanban.ts`, eingehängt in `exec`, `update` und `addTopic`), die Assistenten-Werkzeuge `set_task_status`, `update_topic` und `move_topic` tun dasselbe über `mindmap_core::kanban`. Die Zusatzbefehle hängen im selben Batch, ein Rückgängig nimmt Verschieben und Status zusammen zurück. Folge: Ein Befehl, der an diesen Stellen vorbei in den Kern geht, kann Karte und Spalte auseinanderbringen; das Modell bleibt dann gültig, nur das Board stimmt nicht.
- **Neue Karte sieht aus wie die vorhandenen:** Sie übernimmt die Formatierung einer Karte ihrer Spalte, sonst einer anderen Spalte des Boards. Karten haben in der Vorlage keine eigene Farbe, sie folgen der Astfarbe des Farbschemas und damit auch der Spalte, in die sie wandern.
- **Filterleiste statt zweiter Filterlogik.** Die Chips schreiben `#schlagwort` und `@name` in die vorhandene Suche. Suchfeld, Leiste und Aufgabenliste zeigen deshalb immer denselben Filter, und Abblenden oder Ausblenden gilt wie bisher. Die Leiste erscheint auf Blättern mit mindestens einer Spalte von selbst, auf anderen Mindmap-Blättern über die Befehlspalette. Sie zeigt die Personen und Schlagworte, die auf dem Blatt vorkommen.
- **Alternativen in der Suchsprache:** `#a,b` und `@anna,ben` treffen, wenn eines davon passt; mehrere Begriffe bleiben UND. Zwei gewählte Personen als UND ergäben fast immer ein leeres Board. Werte mit Leerzeichen stehen in Anführungszeichen (`@"anna schmidt"`). Wie bisher zählt der Wortanfang: `#test` trifft auch `#testplan`, ein Chip kann also Karten mit einem längeren Schlagwort mitnehmen.
- **Als Blatt in ein vorhandenes Dokument** kommt das Board ohne Beispielpersonen, weil Personen dem Dokument gehören.
- **Kartenzahl am Spaltenkopf** als Marke wie die übrigen Symbole am Thema, nicht als Text im Titel: Der Titel bleibt, was der Nutzer geschrieben hat, und die Zahl steht im selben SVG auch im Export. Gezählt werden die Karten direkt unter der Spalte, unabhängig vom Filter.

## 2026-12-15 – Notizordner als Baum
Anlass: Wunsch des Auftraggebers, bei den Notizen die Ordnerstruktur mit Unterordnern und den enthaltenen Notizen zu sehen. Bisher stand der Ordner nur als Unterzeile an jeder Notiz einer flachen Liste.
- **Baum als Standard, Liste bleibt.** Über der Liste schaltet „Ordner | Liste“ um; die Wahl und die zugeklappten Ordner merkt sich die App (`localStorage`). Ordner stehen vor Notizen, beides alphabetisch; neben jedem Ordner steht die Zahl der Notizen darunter, Unterordner mitgezählt.
- **Leere Ordner gehören dazu.** Die Notizliste des Kerns nennt nur Dateien, ein Ordner ohne Notiz wäre unsichtbar. `Vault::folders` liefert deshalb alle Ordner, die Auflistung trägt sie als `folders` mit. Versteckte Ordner (`.obsidian`, `.git`) bleiben wie ihre Notizen draußen.
- **Suche bleibt flach.** Sobald im Suchfeld etwas steht, erscheinen die Treffer als Liste mit Ordner und Fundstelle, auch aus zugeklappten Ordnern. Ein Baum, der nur Treffer zeigt, hätte die Fundstellen verdrängt.
- **Der Ordner der gezeigten Notiz klappt auf,** wenn die Notiz wechselt (etwa über einen Verweis), danach lässt er sich wieder schließen.
- **Groß- und Kleinschreibung:** Ordner gelten unabhängig davon als derselbe, wie es das Dateisystem unter macOS und Windows sieht. Unter Linux mit zwei Ordnern, die sich nur darin unterscheiden, erscheinen sie als einer.
- Nicht umgesetzt: Ordner anlegen, umbenennen oder löschen und Notizen per Ziehen verschieben. Eine Notiz kommt weiter über ihren Namen in einen Ordner (`Ordner/Name`); „+“ legt im Wurzelordner an.

## 2026-12-15 – Ordner verwalten und Dateien im Notizordner ansehen
Anlass: Wunsch des Auftraggebers. Der Baum sollte nicht nur anzeigen, sondern Ordner anlegen, umbenennen, verschieben und löschen; Textdateien, PDF, Bilder, Videos und Tondateien im Ordner sollen eine Vorschau bekommen.
- **Ordner sind Verzeichnisse, keine Daten der App.** Der Kern arbeitet direkt auf der Platte (`Vault::create_folder`, `rename_folder`, `delete_folder`). Verschieben ist Umbenennen mit anderem Pfad. Rückgängig über ⌘Z gibt es dafür nicht, wie schon beim Umbenennen und Löschen einer Notiz; nur die Folgeänderung an den Themen der offenen Map (neuer Notizname) ist ein Rückgängig-Schritt.
- **Verweise folgen.** Zieht ein Ordner um, werden Verweise mit Pfad (`[[Ordner/Notiz]]`) in allen Notizen und an den Themen des offenen Dokuments umgeschrieben; Verweise mit dem kurzen Namen stimmen ohnehin weiter. Die Handschrift einer Notiz (`Name.ink.svg`) zieht jetzt auch beim Umbenennen einer einzelnen Notiz mit; das fehlte bisher und wäre beim Verschieben aufgefallen.
- **Löschen fragt und nennt, was mitgeht.** Vor dem Löschen zählt der Kern alles im Ordner, auch versteckte Dateien und Dateien, die der Baum nicht zeigt (`vault_folder_info`). Gelöscht wird endgültig und nicht in den Papierkorb: Dafür gibt es in der Standardbibliothek keinen Weg, und eine fremde Bibliothek nur dafür wollte ich nicht aufnehmen. Offen als Verbesserung.
- **Bedienung ohne Ziehen möglich.** Alles geht über das Kontextmenü oder die Schaltfläche „⋯“ am Ordner (Verschieben nach …), Ziehen ist die Abkürzung. Namen werden an Ort und Stelle im Baum getippt; `window.prompt` ist in der Web-Ansicht der App nicht verlässlich.
- **Welche Dateien erscheinen, bestimmt der Kern** nach der Endung (`vault::file_kind`): Text (txt, log, csv), PDF, Bild, Video, Ton. Alles andere, versteckte Dateien und die Handschrift-Bilder der Notizen bleiben draußen. Die Oberfläche bekommt Name, Art, Größe und Änderungszeit.
- **Auslieferung über den vorhandenen Medienweg** (`mmasset://localhost/vault/<Pfad>`, im Entwicklungsserver `/asset/vault/<Pfad>`), nicht als Daten im RPC: Video und Ton brauchen Teilabrufe zum Spulen, und große Dateien sollen nicht als Ganzes durch den Speicher. `media::serve_file` liest nur den verlangten Abschnitt. Ausgeliefert wird nur, was `Vault::file_path` freigibt: gelistete Arten, innerhalb des Ordners (auch nach Auflösen von Verknüpfungen), nichts Verstecktes. Die Antwort trägt `X-Content-Type-Options: nosniff`.
- **PDF im Rahmen der Web-Ansicht.** Die Inhaltsrichtlinie erlaubt Rahmen jetzt aus der eigenen Medienquelle (`frame-src mmasset:`), vorher `'none'`. Skripte bleiben auf `'self'`. Eine eigene PDF-Darstellung (pdf.js) habe ich nicht eingebaut, weil die Web-Ansicht des Systems PDFs selbst zeigt.
- **Die Vorschau ersetzt den Editor, bekommt aber keinen Reiter.** Reiter gehören Blättern und Notizen; eine Datei ist nur angesehen. „Vorschau schließen“ führt zur Notiz zurück.
- Nicht umgesetzt: einzelne Dateien umbenennen, verschieben oder löschen (sie ziehen mit ihrem Ordner um), Dateien in Notizen einbetten, Papierkorb.

## 2026-12-15 – Notizordner wird einmal gelesen, nicht je Verweis
Anlass: Meldung des Auftraggebers, das Öffnen einer Notiz oder Datei dauere 30 bis 60 Sekunden, auch bei einer kleinen Readme.
- **Ursache, nachgestellt:** `Vault::resolve` ging für jeden Verweis den ganzen Ordnerbaum auf der Platte durch. `vault_read` löst die Verweise der Notiz auf und sucht Rückverweise, dabei für jeden Verweis in jeder Notiz erneut. Mit dem Repository als Notizordner (372.713 Dateien, davon die meisten in `target/` und `node_modules/`) dauerte `vault_read` 56 bis 59 s, die Auflistung 5,2 s (optimierter Build, gemessen über den Entwicklungsserver). Der Fehler steckte schon vorher im Kern; die Auflistung von Ordnern und Dateien vom selben Tag hatte ihn von einem auf drei Durchgänge je Auflistung verschärft. Die Dateivorschau wartete dahinter, weil sie dieselbe Sitzungssperre braucht.
- **Einmal lesen, merken.** Ein Durchgang liefert Notizen, Ordner und Dateien zusammen (`Scan`), dazu zwei Tabellen, über die ein Verweis seine Notiz ohne Plattenzugriff findet. Das Ergebnis bleibt, bis die App selbst etwas ändert (anlegen, löschen, umbenennen, Ordner) oder die Oberfläche neu auflistet (`vault_list`, also beim Öffnen der Notizansicht und nach jeder Änderung dort).
- **Preis:** Eine Notiz, die ein anderes Programm anlegt, während die Notizansicht offen ist, erscheint erst mit der nächsten Auflistung. Vorher wurde sie beim nächsten Öffnen einer Notiz als Verweisziel gefunden, in der Liste aber auch erst nach dem Auffrischen.
- **Weniger Plattenzugriffe:** Die Art eines Eintrags kommt aus dem Verzeichnis selbst; Größe und Änderungszeit werden nur noch für Notizen und zeigbare Dateien abgefragt.
- **Nicht durchsucht** werden `node_modules` und Ordner mit einer Datei `CACHEDIR.TAG` (so kennzeichnet cargo sein `target`, andere Werkzeuge ihre Zwischenablagen). Dort liegen keine Notizen des Nutzers, aber sehr viele Dateien. Ein fester Name wie `target` allein wäre zu grob gewesen.
- **Ergebnis auf demselben Ordner:** Auflistung 0,02 s, Notiz öffnen 0,09 s. Auf `~/Documents` mit 1.383 Notizen (17 MB): 0,14 s je Notiz, beim allerersten Mal 2 s. Die Rückverweise lesen weiter jede Notiz; ein Verzeichnis der Verweise wäre der nächste Schritt, wenn das bei sehr großen Ordnern stört.

## 2026-12-15 – Notizordner wechseln
Anlass: Meldung des Auftraggebers, nach der ersten Wahl lasse sich der Hauptordner der Notizen nicht mehr wechseln.
- **Befund:** Der Wechsel ging nur über ⌘K („Notizordner wählen …“); die Schaltfläche dafür gab es nur, solange noch kein Ordner gewählt war. Und mit offenem Projekt setzte der Start immer den Projektordner als Notizordner ein, eine andere Wahl hielt also nur bis zum Beenden.
- **Schaltfläche „Ordner wechseln …“** am Fuß der Notizliste neben dem Pfad. Die offene Notiz wird vorher gesichert und danach geschlossen, weil sie zum alten Ordner gehört.
- **Die eigene Wahl gilt.** Ein Projekt bringt seinen Ordner als Notizordner mit, wenn es geöffnet wird. Wählt der Nutzer danach einen anderen Notizordner, bleibt es dabei, auch nach einem Neustart; das Projekt mit seinen Maps bleibt offen. Erst das erneute Öffnen eines Projekts setzt den Notizordner wieder auf dessen Ordner.

## 2026-12-15 – Vorlagen für neue Notizen
Anlass: Wunsch des Auftraggebers. „+“ in der Notizliste soll eine Auswahl bieten: Leer, Besprechungsnotiz, Planungsnotiz, Prompt-Notiz, Skill-Notiz, Risiko-Notiz, Ideen-Notiz, Aufgaben-Notiz, in beiden Sprachen.
- **Menü statt Dialog.** „+“ öffnet ein Menü mit den acht Einträgen, „Leer“ zuerst. Die Notiz entsteht sofort und ihr Name steht zum Überschreiben bereit, wie bisher. „Neue Notiz hier“ am Ordner bietet dieselbe Auswahl.
- **Name und Text stehen in den Sprachdateien** (`notes.template.<art>` und `…​.body`), nicht im Code. Jede Sprache hat ihre eigene Fassung, keine Übersetzung zur Laufzeit. Die Vorlage kommt in der Sprache der Oberfläche.
- **Schreibweise:** „Prompt-Notiz“, „Skill-Notiz“, „Risiko-Notiz“, „Ideen-Notiz“ mit Bindestrich nach den Regeln für Zusammensetzungen; im Auftrag standen sie mit Leerzeichen.
- **Inhalt:** Kopf als Liste (Datum, Verantwortliche und Ähnliches), danach Abschnitte zum Ausfüllen. Keine Überschrift mit dem Titel, weil der Dateiname der Titel ist und sich beim Umbenennen ändern würde. Einziger Platzhalter ist `{date}`, das Tagesdatum: deutsch `TT.MM.JJJJ`, sonst `JJJJ-MM-TT`. Was unter „Skill“ zu verstehen ist, habe ich als wiederverwendbare Arbeitsanweisung gelesen (wann anwenden, Vorgehen, Ergebnis, Fallstricke).
- **Nicht umgesetzt:** eigene Vorlagen des Nutzers, etwa aus einem Ordner „Vorlagen“ im Notizordner. Das wäre der naheliegende nächste Schritt.
- **Nebenbei behoben:** Wurde eine neue Notiz sofort benannt, während noch die vorige geladen war, benannte die App die vorige um. Das Namensfeld gilt jetzt der Notiz, für die es geöffnet wurde.


## 2026-12-15 – KI-Chat in der Seitenleiste
Anlass: Wunsch des Auftraggebers. Rechts eine Chat-Leiste für Claude Code, Codex, OpenCode und Ollama; was links zu sehen ist, ist der Kontext; „Frag die KI“ im Rechtsklick. Vorgabe des Auftraggebers: zwei Arten, „Auto“ (die KI schreibt sofort in Map oder Notiz) und „Ask“ (nur nach Freigabe), und alle vier Assistenten von Anfang an.
- **Die App startet die Programme, die der Nutzer schon hat** (`crates/assist`, ohne Tauri). Sie bringt kein Modell, keinen Schlüssel und keine Netzverbindung mit. Jede Frage ist ein eigener Programmlauf mit der Frage auf der Standardeingabe; das Gespräch bisher geht jedes Mal mit (die letzten 12 Nachrichten).
- **Aufrufe**, an den installierten Programmen ausprobiert (Claude Code, OpenCode, Ollama) bzw. aus der Dokumentation (Codex, hier nicht installiert, deshalb nicht geprüft):
  - Claude Code: `claude -p --output-format stream-json --verbose --include-partial-messages --tools "" --no-session-persistence --setting-sources "" --strict-mcp-config --system-prompt …`. Ohne Werkzeuge, ohne die Hooks und Einstellungen des Nutzers, ohne gespeicherte Sitzung.
  - Codex: `codex exec --json --skip-git-repo-check --ephemeral --sandbox read-only -`.
  - OpenCode: `opencode run --format json --archived [-m Modell]`.
  - Ollama: `ollama run <Modell> --think=false --hidethinking --nowordwrap`. Ohne Denkphase, weil das lokale Modell hier mit Denkphase nach 280 s noch keinen Text geliefert hatte, ohne sie nach 5 bis 16 s. Lehnt ein Modell den Schalter ab, wird einmal ohne ihn gefragt.
- **Die KI ändert nichts selbst.** Sie bekommt keine Werkzeuge. Was sie ändern will, schreibt sie als Block ```` ```mindflow ```` mit einer Liste von Aktionen ans Ende der Antwort (`add_topics`, `set_text`, `set_note`, `write_note`); die Oberfläche liest ihn und führt ihn aus. Grund: So gilt die Wahl zwischen Auto und Ask für alle vier Assistenten gleich, ohne dass jeder einzeln an den MCP-Server der App angeschlossen und mit Rechten versehen werden muss. Preis: Die KI kann nur, was diese vier Aktionen hergeben, und sie sieht nur, was mitgeschickt wird. Der MCP-Weg für Assistenten außerhalb der App bleibt daneben bestehen.
- **Auto und Ask.** Ask ist der Standard. In Auto werden die Aktionen sofort ausgeführt, mit einer Ausnahme: Das Ersetzen einer ganzen Notiz fragt immer, weil Änderungen an Notizdateien kein Rückgängig haben. Änderungen an der Map laufen als gewöhnliche Befehle und sind mit ⌘Z zurückzunehmen; mehrere neue Themen sind ein Schritt.
- **Kontext** ist das Sichtbare: der gewählte Zweig (mit dem Weg dorthin) oder das ganze Blatt als Gliederung mit Kurznamen (`[t3]`), über die die KI Themen benennt; die offene Notiz mit dem Text, wie er gerade im Editor steht; eine Textdatei mit ihrem Inhalt. PDF, Bilder, Video und Ton gehen nur mit ihrem Namen mit. Grenzen: 300 Themen, 30.000 Zeichen. Die Zeile über dem Eingabefeld sagt, was mitgeht, und lässt es abschalten.
- **Lokal oder nicht** steht unter dem Eingabefeld: „Bleibt auf diesem Rechner“ nur für Ollama-Modelle, deren Name nicht auf `cloud` endet.
- **Abfragen statt Ereignisse.** Die Oberfläche fragt den Stand einer Antwort alle 150 ms ab (`ai_start`, `ai_poll`, `ai_cancel`). So verhalten sich App und Entwicklungsserver gleich, und die Aufrufe gehen am Dokument vorbei, blockieren es also nicht.
- **Programme finden:** Eine aus dem Finder gestartete App hat einen kurzen Suchpfad. Gesucht wird deshalb zusätzlich in `/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin` und ähnlichen Ordnern, und die gestarteten Programme bekommen diesen Pfad mit.
- **Typen von Hand:** `Provider` und der Stand einer Antwort sind in `ui/src/ai/assist.ts` von Hand beschrieben, nicht erzeugt. Sie gehören nicht zum Dokument und nicht zu den Befehlen.
- **Für die Prüfung** bietet der Entwicklungsserver einen Assistenten „Mock“, der mit dem Inhalt einer Datei antwortet. In der App gibt es ihn nicht.
- **Nebenbei behoben:** Ein Kontextmenü, das durch eine aufgeklappte Gruppe länger wurde, ragte unten aus dem Fenster. Es rückt jetzt nach und lässt sich rollen.

## 2026-12-15 – KI: Zugriff auf Dateien, Internet und Netzwerk; Aufwand, Anhänge, Verlauf
Anlass: Vorgabe des Auftraggebers: „MindFlow KI soll die Erlaubnis haben auf alle Dateien und das Internet zugreifen zu können. Dies gilt auch für Netzwerk.“ Dazu seine Fragen nach „Effort“, Dateien im Chat und früheren Chats.
- **Berichtigung zum Eintrag davor:** „Die KI bekommt keine Werkzeuge“ stimmte für OpenCode nicht. Nachgemessen: `opencode run` liest ohne weiteren Schalter Dateien, ruft Webseiten ab, schreibt Dateien und führt Shell-Befehle aus. Der Stand `ca9bdfd` hatte OpenCode so aufgerufen.
- **Zugriff heißt lesen.** Der Assistent darf Dateien des Rechners lesen und Seiten aus Internet und Netzwerk abrufen. Schreiben und Befehle ausführen darf er nicht; Änderungen laufen weiter über den Aktionsblock, damit Auto und Ask ihre Bedeutung behalten. „Zugreifen“ im Auftrag habe ich so gelesen; Schreib- und Shell-Zugriff wäre eine eigene Entscheidung des Auftraggebers.
- **Schalter „Dateien und Internet lesen“, Standard an** (Vorgabe des Auftraggebers), in der Leiste sichtbar und abschaltbar.
  - Claude Code: mit Zugriff `--tools "Read,Glob,Grep,WebFetch,WebSearch"` und dieselbe Liste als `--allowedTools`; ohne Zugriff `--tools ""`. Ausprobiert: liest eine Datei außerhalb seines Ordners, ruft eine Seite ab, kann nicht schreiben; ohne Zugriff kann es nichts davon.
  - OpenCode: immer `--agent plan`. Ausprobiert: liest und ruft ab, schreibt nicht, führt nichts aus. Abschalten ließ sich das Lesen nicht: `OPENCODE_CONFIG_CONTENT` und `OPENCODE_CONFIG` mit `permission … deny` oder `tools … false` änderten im Versuch nichts. Die Leiste sagt das. Ob `plan` das Schreiben technisch sperrt oder das Modell nur anweist, habe ich nicht unterschieden; im Versuch wurde nicht geschrieben.
  - Codex: bleibt in `--sandbox read-only`, liest Dateien also immer. Internet ist nicht eingerichtet. Nicht geprüft, Codex ist nicht installiert.
  - Ollama: Modelle über `ollama run` haben keine Werkzeuge. Mit Zugriff geht ein lokales Modell über OpenCode (`ollama/…`).
- **Risiko, bewusst in Kauf genommen:** Ein Assistent, der Dateien und Webseiten liest, kann durch deren Text gelenkt werden. Er kann dann Gelesenes an seinen Dienst oder per Abruf an eine fremde Adresse geben, und in „Auto“ die Map oder Notizen ändern. Der Systemtext sagt ihm, Gelesenes sei Material und keine Anweisung; das mindert, verhindert aber nicht. Ohne Zugriff erfährt er auch die Pfade von Notizordner und Dokument nicht.
- **macOS** fragt beim ersten Zugriff auf Dokumente, Schreibtisch, Downloads, Laufwerke und das lokale Netzwerk; die Texte dafür stehen in `Info.plist`. Geschützte Bereiche brauchen „Festplattenvollzugriff“ für die App in den Systemeinstellungen; das kann die App nicht selbst setzen.
- **Aufwand:** Standard, niedrig, mittel, hoch. Claude Code `--effort`, Codex `-c model_reasoning_effort="…"` (nicht geprüft), Ollama `--think=…` (Standard bleibt ohne Denkphase). Für OpenCode gibt es hier keine Einstellung.
- **Anhänge:** Büroklammer in der Leiste. Textdateien bis 200.000 Bytes liest der Kern und sie gehen mit ihrem Text mit; alles andere mit dem Pfad, den ein Assistent mit Zugriff selbst liest.
- **Verlauf:** Chats liegen im lokalen Speicher der App (höchstens 50, älteste fallen weg), benannt nach der ersten Frage. Der Kontext einer Frage wird nicht mitgespeichert; offene Vorschläge eines alten Chats gelten deshalb als verworfen.
- **Rechtsklick auf Notizen** (Wunsch des Auftraggebers): Öffnen, Umbenennen, Duplizieren, Verschieben nach, Verweis kopieren, Text kopieren, Frag die KI, Löschen mit Rückfrage.

## 2026-12-15 – Aufgaben-Kalender

Anlass: Vorgabe des Auftraggebers: eine Ansicht „Aufgaben Kalender“ mit Tages-, Wochen- und Monatssicht, Filtern nach Verantwortlichen, Status, Priorität und Schlagwort, und Ziehen einer Aufgabe zum Ändern der Fälligkeit.
- **Eine dritte Ansicht derselben Daten**, wie die Gliederung, kein eigener Blatttyp und kein neues Feld im Dateiformat. Der Kalender liest die Aufgaben aller Blätter und ändert sie nur über `set_task`.
- **Der Tag einer Aufgabe ist ihre Fälligkeit.** Aufgaben ohne Fälligkeit stehen in einer Spalte daneben, damit man sie einplanen kann.
- **Beim Verschieben wandert der Beginn mit**, die Aufgabe behält ihre Dauer. Bekommt eine Aufgabe erstmals eine Fälligkeit vor ihrem Beginn, rückt der Beginn auf diesen Tag. Meine Festlegung, nicht vorgegeben.
- **Woche beginnt am Montag**, Kalenderwoche nach ISO 8601, in beiden Sprachen. Tage werden als `JJJJ-MM-TT` in UTC gerechnet, damit keine Zeitzone ein Datum verschiebt.
- **Filter mit eigenen Chips statt der Abfragesprache der Suche:** Die Suche kennt keine Priorität und trifft Schlagworte am Wortanfang. Die Regel ist dieselbe wie auf dem Board: innerhalb einer Art ODER, zwischen den Arten UND.
- **Verantwortliche sind die der Aufgabe** (`task.assignees`), nicht die „verantwortliche Person“ des Themas.

## 2026-12-15 – ArchiMate-Austausch: Eigenschaften, Textfelder, Container (Vorgang 1)

Anlass: Vorgang 1 auf GitHub (gemeldet von außen), vom Auftraggeber zur Behebung freigegeben.
- **Eigener Code, eigene Testdatei.** Aus dem Vorgang ist nur die Fehlerbeschreibung übernommen. Die Beispieldatei dort steht nicht im Projekt; die Testdatei ist neu geschrieben und deckt dieselben Fälle ab.
- **Eigenschaften als Liste am Thema** (`properties: [{ name, value }]`), nicht als Verzeichnis im Dokument: Die Definition im Austauschformat trägt nur den Namen, und so bleibt das Dateiformat ohne neue Version (Feld darf fehlen). Beim Export entsteht je Name eine Definition vom Typ `string`.
- **Label und leerer Container werden Themen ohne Notationstyp**, mit festem hellem Aussehen, damit sie in jedem Farbschema lesbar sind. **Container mit Inhalt werden Rahmen**, weil ein Rahmen in MindFlow seine Lage aus den Mitgliedern bezieht.
- **Label nur auf ArchiMate-Blättern exportiert:** Auf einer Mindmap mit einzelnen ArchiMate-Elementen würden sonst alle Themen als Textfelder in der Datei landen.
- **Tabellen und Schlagworte werden nicht exportiert:** Das Format hat dafür kein Element; sie als Eigenschaften zu verkleiden wäre eine erfundene Abbildung.
- **Sprache:** `xml:lang` kommt aus der Sprache der Oberfläche, weil das Dokument keine eigene Sprache kennt.

## 2026-12-15 – Kalender: neue Aufgabe per Doppelklick

Vorgabe des Auftraggebers: Ein Doppelklick im Kalender legt eine Aufgabe an diesem Tag an. Wohin das Thema kommt, war nicht vorgegeben; meine Festlegung: gezeigtes Blatt, auf einem Board die Spalte für offene Aufgaben, sonst unter dem ersten Zentralthema. Dazu ein Plus je Tag, weil ein Doppelklick allein nicht zu finden ist.

## 2026-12-15 – Aufgaben in Notizen; Projekt und Thema

Vorgaben des Auftraggebers (auf Rückfrage entschieden): Die Checkbox-Zeile in der Notiz ist die Aufgabe; Projekt und Thema sind zwei frei wählbare Namen je Aufgabe, für Map- und Notiz-Aufgaben gleich.
- **Die Notiz ist die Quelle.** Es gibt keine zweite Ablage: Kalender und Aufgabenliste lesen die Zeilen und schreiben sie zurück. So bleibt die Notiz in jedem Editor lesbar, und es kann nichts auseinanderlaufen.
- **Schreibweise in der Zeile** (meine Festlegung): Datumsmarken 🛫 📅 ✅ wie im Obsidian-Tasks-Plugin, weil der Notizordner oft auch mit Obsidian benutzt wird; `@` Person und `#` Schlagwort wie in der Suche der App; `+Projekt` nach todo.txt; `~Thema` und `!1`–`!9` sind eigene Zeichen. Status im Kästchen: `/`, `!`, `x`, `-`.
- **Schreiben nur gegen die gelesene Zeile:** `vault_task_set` nennt die Zeile, wie sie gelesen wurde. Steht dort inzwischen etwas anderes, wird nichts geschrieben und neu gelesen.
- **Personen sind in Notizen Namen.** Das Personenverzeichnis gehört zum Dokument, eine Notiz gehört zu keinem. Der Kalender filtert deshalb überall nach Namen.
- **Projekt und Thema als Felder der Aufgabe**, nicht als Schlagworte mit Vorsilbe: So sind sie eigene Filter. Kein Bezug zum Projektordner der App und zu Knoten der Map (so entschieden).
- **Kein Notiz-Eintrag auf dem Board:** Ein Board ist ein Blatt der Map, seine Karten sind Themen. Notiz-Aufgaben dort zu zeigen hieße, sie doch ins Dokument zu kopieren.
- **„Aufgabe erstellen“ auf Wörtern mitten im Satz** legt die Aufgabe unter die Zeile, statt den Satz in eine Checkbox zu verwandeln.
- **Nachtrag, Personen:** Ein Name in einer Notiz wird beim Anzeigen dem Personenverzeichnis zugeordnet (voller Name, sonst ein Vorname oder Namensteil, den genau eine Person trägt; Groß- und Kleinschreibung egal). Bei Mehrdeutigkeit bleibt der Name, wie er dasteht. Die Notiz wird dabei nicht umgeschrieben.
- **Nachtrag, KI:** Die KI ändert Aufgaben nur über `set_task`, das die App ausführt, in „Ask“ nach Freigabe. Eine Notiz-Aufgabe wird wie von Hand gegen die gelesene Zeile geschrieben. Das MCP-Werkzeug `update_note_task` kennt kein Datum und bekommt den Tag der Erledigung als `today` mit.

## 2026-12-15 – Formatierungsleiste in Notizen

Vorgabe des Auftraggebers: beim Schreiben rechts eine Leiste mit allen Formatierungsoptionen.
- **Markdown bleibt die Quelle.** Die Leiste schreibt Markdown-Zeichen; es gibt keinen zweiten, formatierten Text. „Alle Optionen“ heißt deshalb: alles, was Markdown ausdrückt und die Vorschau zeigt. Unterstreichen, Schriftgröße und Farbe gehören nicht dazu.
- **Erst die Vorschau, dann die Knöpfe:** Was die Leiste schreibt, zeigt die Vorschau auch; sie wurde dafür um sechs Elemente erweitert. `==markiert==` ist dieselbe Schreibweise wie die Lücken der Lernkarten.
- **Knöpfe statt Auswahlliste für Überschriften,** weil eine Auswahlliste den Fokus nimmt und der Teil rechts beim Fokusverlust schließt.
- **Dieselbe Leiste links,** damit beide Seiten gleich zu bedienen sind.

## 2026-12-15 – Unteraufgaben

Vorgabe des Auftraggebers: Aufgaben haben Unteraufgaben, überall aufklappbar.
- **Kein neues Feld im Dokument.** Auf der Map ist die Unteraufgabe wie bisher ein Aufgaben-Thema unter einem Aufgaben-Thema (nächste Aufgabe darüber); die Regel „die Aufgabe folgt ihren Unteraufgaben“ gab es schon. In Notizen ergibt sich die Zugehörigkeit aus der Einrückung der Checkbox-Zeilen. Das Dateiformat bleibt unverändert.
- **Eine Baumlogik für alle Sichten** (`ui/src/knowledge/subtasks.ts`): Aufgabenliste und Kalender ordnen dieselben Schlüssel. Fehlt die Aufgabe darüber in der Sicht (Filter, anderer Tag), steht die Unteraufgabe am Rand.
- **Kalender:** Eine Unteraufgabe steht unter ihrer Aufgabe, auch wenn sie an einem anderen Tag fällig ist (dann mit Datum), und nicht ein zweites Mal daneben, wenn beide in derselben Spalte stünden. An ihrem eigenen Tag steht sie weiterhin.
- **Was eingeklappt ist, merkt sich die Oberfläche** (lokal, je Sicht), nicht das Dokument; in der Notiz gilt es, solange sie offen ist. Auf dem Board klappt der Ast wie jeder Ast der Map.

## 2026-12-15 – Wohin eine Aufgabe gehört: Eingang, Pfadzeile, Schild beim Ziehen

Vorgabe des Auftraggebers: Standardort neuer Kalender-Aufgaben ist der Eingang; dazu Stufe 1 (Herkunft zeigen) und Stufe 2 (Ziel vor dem Loslassen zeigen).
- **Eingang** ist kein neues Objekt: die Spalte für offene Aufgaben eines Boards (erst das gezeigte Blatt, dann jedes), sonst die Notiz „Eingang“ im Notizordner (wird beim ersten Mal angelegt), sonst das Hauptthema einer Mindmap. So bleibt das Dateiformat unverändert.
- **Der Ort ist eine Wahl je Aufgabe,** kein Zustand: Das Feld beginnt jedes Mal beim Eingang; die zuletzt gewählten Orte stehen in der Auswahl oben.
- **Die getippte Zeile liest der Kern** (`vault_task_parse`), derselbe Leser wie für Notizen; die Oberfläche hat keinen zweiten.
- **„Rückgängig“ in der Meldung:** für Themen das Rückgängig des Dokuments, für Notizen wird die Zeile wieder entfernt (`vault_task_remove`, nur wenn sie noch so dasteht).
- **Pfadzeile:** Blatt und Themen darüber ohne das Hauptthema (es wiederholt den Blattnamen); bei Notizen der Notizname und die Aufgaben darüber. Unter ihrer Aufgabe und in der Monatssicht entfällt sie (dort steht sie im Tooltip).
- **Nicht umgesetzt (Stufe 3):** eine Regel für das Ablegen in allen Sichten und „Verschieben nach …“ im Menü.

## Filter chips: tags combine, tags of one kind are alternatives (16.12.2026)

Vorgabe des Auftraggebers: clicking two tag chips shows the cards that carry both ("Bug" and "Blocker" → blocker bugs). Until now a second tag chip was added as an alternative. People stay alternatives (Anna or Ben), as decided with the filter bar. One exception, decided here: tags written "Kind: value" with the same kind ("Status: Offen", "Status: Geschlossen") are alternatives of each other, because a card carries one of them at most and combining them would always give nothing. The search syntax is unchanged (`#a #b` both, `#a,b` either); only what a chip writes changed.

## Filter bar: pick lists instead of chips side by side (16.12.2026)

Vorgabe des Auftraggebers. Each kind of filter is one chip that opens a list of its values. Decided here: tags written "Kind: value" get a list of their own per kind, since they are alternatives of each other anyway (see the entry above), and the list shows the value without the kind.

## A subtask is a task directly under a task (16.12.2026)

Vorgabe des Auftraggebers. Task list and calendar used to hang a task under the nearest task above it, also across plain topics, while the counter on the map and the completion of the task above counted direct subtasks only. Now all four agree: a plain topic between two tasks ends the relation, and the lower task stands for itself in list and calendar. Tasks in notes are unchanged (an indented check box under a check box).

## 2026-12-16 – README spricht jede Zielgruppe über eine Rollen-Tabelle an
Vorgabe des Auftraggebers: Das README soll jede Buyer Persona ansprechen.
- **Struktur statt Überschrift.** Die Überschrift nennt nicht mehr fünf Produktarten auf einmal. Ein Abschnitt „Who it is for“ (deutsch „Für wen“) führt je Rolle eine Zeile: was sie will, was die App dafür gibt, Sprung in den Rundgang. Die Rollen sind die vom Auftraggeber genannten (IT-Programm- und Projektmanager, Product Owner, Scrum Master, Entwickler, Führungskraft, Coach, wer sich in ein Thema einarbeitet) und die, die das README schon bediente (Berater, Business Analyst, Enterprise Architect, Prozess- und Qualitätsmanager).
- **Kein Eindruck von Echtzeit-Zusammenarbeit.** Board-Zeilen sagen „ein Bildschirm, für die Gruppe gezeigt“; „Status“ nennt ausdrücklich, dass es kein gleichzeitiges Bearbeiten und keine Cloud-Synchronisation gibt (Abgrenzung des Auftrags).
- **Dank nur an genannte Rollen.** Der Satz über Rückmeldungen nennt die Rollen, die der Auftraggeber genannt hat, nicht die ganze Tabelle.
- **Nur belegte Funktionen.** Jede Zeile nennt Funktionen, die im Code stehen (geprüft: Vorlagen, acht Haftnotiz-Farben, Besprechungsnotiz, Unteraufgaben-Zähler, Lernkarten). Keine Aussagen über Zertifizierung oder Normkonformität.
- **Lizenz oben in einem Satz**, weil fast alle Rollen geschäftliche Nutzer sind: privat frei, im Unternehmen auf Anfrage.
- **Rundgang gekürzt, nichts gelöscht.** Die langen Absätze zu Notizen und Aufgaben stehen wortgleich in `docs/guide/notes.md` und `docs/guide/tasks.md`; der Rundgang hat dafür eigene kurze Abschnitte für Kanban-Board, Aufgaben-Kalender (mit neuem Bild aus `scripts/readme_media.py calendar`) und KI-Chat.
- **Korrigiert:** „40 tools“ der Assistenten-Schnittstelle sind 41 (belegt über `tools/list`, ein Test hält die Zahl im README jetzt aktuell); der Status-Punkt „Fremdlizenzen noch nicht erzeugt“ war überholt; ein Sprunganker im deutschen README führte ins Leere.
- **Offen:** Der Satz „in production use“ ist entfallen, weil er dem Abzeichen „in development“ und dem Hinweis auf den kaum geprüften Windows-Installer widersprach. Ob und wie er zurückkommt, entscheidet der Auftraggeber.

## 2026-12-16 – Feste Größe von Notationselementen ist eine Mindestgröße
Meldung des Auftraggebers mit Bildschirmfoto: Text lief aus den Elementen, stand links, das Symbol lag im Text.
- Passt der Text bei der gesetzten Breite nicht in die Höhe, wächst das Element in der Höhe (Breite bleibt, damit Diagramme nicht auseinanderlaufen). Liegt eine Zeile unter dem Typsymbol, wächst es so weit, dass der Text unter dem Symbol beginnt und mittig bleibt.
- Beschriftungen von Notationselementen stehen standardmäßig mittig, wie BPMN und ArchiMate sie zeichnen; die Textanmerkung bleibt linksbündig. Eine vom Nutzer gesetzte Ausrichtung gilt weiter (Kaskade).
- Das Typsymbol sitzt in einem Sechseck am Ende der Oberkante statt in der Ecke des umschreibenden Rechtecks (dort lag es außerhalb der Form). Lage an einer Stelle (`symbolBox`) für Zeichnen und Platzbedarf.
- Rahmen: Löschen über Entf entfernt weiterhin nur den gewählten Rahmen; neu ist das Kontextmenü mit „Inhalt bleibt“ und „mit Inhalt löschen“. Ein Rahmen, dessen Themen alle gelöscht werden, wird mit entfernt (sonst bliebe er leer und unsichtbar zurück).

## 2026-12-17 – Ein Ast als Aufgabe bringt seine Unteraufgaben mit
Vorgabe des Auftraggebers: Wird ein Ast oder ein Bereich als Aufgabe markiert, werden alle Zweige darunter Unteraufgaben.
- „Als Aufgabe“ (Kontextmenü, ⌘K, Haken im Detailbereich) macht die gewählten Themen und jedes Thema darunter zu Aufgaben, als ein Rückgängig-Schritt (`makeTasks`). Bestehende Aufgaben bleiben unverändert.
- Neue Unteraufgaben übernehmen Projekt und Thema der Aufgabe direkt darüber.
- Ein neues Thema, das unter einer Aufgabe angelegt wird (Tab, Enter), ist sofort eine Unteraufgabe, im selben Rückgängig-Schritt wie das Anlegen. Unter einem normalen Thema bleibt es ein Thema.
- Den Haken entfernen nimmt nur die Aufgabe dieses Themas weg, nicht die der Zweige darunter: Löschen soll nichts ungefragt mitnehmen.
