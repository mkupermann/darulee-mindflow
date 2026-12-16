<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/wordmark-dark.svg">
  <img alt="D'arulee MindFlow" src="docs/brand/wordmark-light.svg" width="460">
</picture>

**In Mindmaps denken. Von Hand schreiben. In Diagrammen abschließen.**

Eine Desktop-App, um Ideen schnell festzuhalten, in Maps und auf Boards zu ordnen, von Hand zu schreiben und zu skizzieren<br>
und die guten Teile in echte BPMN-Prozesse, ArchiMate-Sichten und prüffähige Prozess-Templates zu überführen – in einem Dokument.

*[English](README.md) · Deutsch*

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/img/hero-dark.png">
  <img alt="Das App-Fenster: ein Projektplan als Mindmap mit Aufgaben und Personen" src="docs/readme/img/hero.png">
</picture>

Die ausführliche Beschreibung mit allen Funktionen steht im [englischen README](README.md). Hier die Kurzfassung mit allen Clips; jeder Clip führt zu einem MP4 in voller Qualität. Alle Bilder und Clips macht die App selbst ([`scripts/readme_media.py`](scripts/readme_media.py)).

> [!NOTE]
> **Windows-Vorschau:** Das [MSI-Installationspaket für Windows (x64)](https://github.com/mkupermann/darulee-mindflow/releases/tag/windows-0.1.0-preview) steht zum Laden bereit. Es ist nicht signiert und kaum geprüft. Für macOS und Linux gibt es noch kein Release. Die App lässt sich unter macOS und Windows [aus dem Quelltext bauen](#bauen-und-prüfen). Linux ist vorbereitet, aber nicht gebaut.

## Für wen

Die Anforderungen und viele Entscheidungen zur Bedienung stammen aus Rückmeldungen von IT-Programm- und Projektmanagern, Product Ownern, Scrum Mastern, Entwicklern, Führungskräften, Coaches und Menschen, die sich in ein Thema einarbeiten. Danke dafür – mehr ist als [Issue](https://github.com/mkupermann/darulee-mindflow/issues) willkommen. Die Tabelle nennt auch Rollen, denen die App mit ihren Modellierungs- und Prozesswerkzeugen dient.

| Du bist … | Du willst … | Was die App dir gibt |
|---|---|---|
| **IT-Programm- oder Projektmanager** | Plan, Aufgaben, Verantwortliche und Termine in einem Bild halten und darüber berichten | Vorlage Projektplan; Aufgaben mit Status, Priorität, Fortschritt und Terminen; Verantwortliche für ganze Äste; Kalender nach Tag, Woche, Monat; Export als PowerPoint oder PDF; Zeitmaschine zum Vergleich mit einem früheren Stand |
| **Product Owner** | lose Ideen in ein geordnetes Backlog bringen | Schnellerfassung ganzer Gliederungen; jedes Thema wird zur Aufgabe; Kanban-Board, dessen Spalten den Status setzen; Schlagworte, Prioritäten und Filter |
| **Scrum Master** | sehen, wer woran arbeitet, und die Punkte eines Teams auf einem Bildschirm sammeln | Das Board gefiltert nach Person, Schlagwort oder Projekt; Unteraufgaben mit Zähler der erledigten; Haftnotizen, Rahmen und Verbindungen auf einem Board, das du der Gruppe zeigst und für sie füllst |
| **Entwickler** | neben dem Code denken, ohne einfache Dateien zu verlassen | Notizen als Markdown-Dateien mit Verknüpfungen und Formeln; KI-Chat mit Claude Code, Codex, OpenCode oder einem lokalen Ollama-Modell; MCP für eigene Assistenten; ein beschriebenes Dateiformat (ZIP mit JSON) und ein lesbarer Rust-Kern |
| **Führungskraft** | wissen, wer wofür verantwortlich ist, und Besprechungen mit ihren Folgeaufgaben zusammenhalten | Personenverzeichnis je Dokument; Aufgaben je Person in Liste, Board und Kalender; Vorlage Besprechungsnotiz; Checkboxen in einer Notiz, die echte Aufgaben sind (`@Anna`, Fälligkeit) |
| **Coach, Trainer oder Moderator** | vor einer Gruppe ein Bild zeigen und aufbauen, von Hand, wo das schneller ist | Ein Whiteboard mit Haftnotizen in acht Farben; sieben Stifte, Seiten und handschriftliche Notizen; Präsentationsmodus, der eine Map Ast für Ast zeigt |
| **Berater oder Business Analyst** | von Workshop-Notizen zu einem Prozess kommen, den der Kunde lesen kann | Ein Ast wird mit einem Rechtsklick zum BPMN-Prozess; eine Handskizze wird zu Themen und Verbindungen; BPMN-2.0-XML, PDF und PowerPoint zur Übergabe |
| **Enterprise Architect** | eine Landschaft richtig modellieren, nicht nur Kästen zeichnen | ArchiMate 3 mit allen Schichten und Beziehungstypen, Hinweise, wo der Standard eine Beziehung ausschließt, das Austauschformat der Open Group und ein Ast als Schichtensicht |
| **Prozess- oder Qualitätsmanager** | jede Übergabe zwischen Prozessschritten prüfbar machen | Das Template SIPOC-R / ETVX mit Entry- und Exit-Gate je Schritt und Hinweisen auf Lücken an den Schnittstellen, Kriterien ohne Prüfmethode und vage Begriffe |
| **Alle, die sich in ein Thema einarbeiten** | lesen, verknüpfen und behalten | Verknüpfte Notizen mit Rückverweisen; Bilder, Aufnahmen und Dateien an jedem Thema; Lernkarten mit verteilter Wiederholung und Export für Anki; Handschrift, wo Tippen im Weg ist |

**Lizenz in einem Satz:** frei für private Nutzung, Lernen, Forschung, gemeinnützige Organisationen, Bildungseinrichtungen und Behörden. Die Nutzung in einem Unternehmen braucht eine kommerzielle Lizenz, auf Anfrage – siehe [Lizenz](#lizenz--license).

## Rundgang

**Mindmap → Modell.** Rechtsklick auf einen Ast → *Als Modell*: aus Schritten, Fragen und Verantwortlichen wird ein BPMN-Prozess, aus Schichten und Schlagworten eine ArchiMate-Sicht – auf neuem Blatt, ein ⌘Z nimmt alles zurück.

<a href="docs/readme/video/convert.mp4"><img src="docs/readme/video/convert.gif" alt="Ein Ast wird mit einem Rechtsklick zum BPMN-Prozess" width="100%"></a>

**Schnell erfassen.** Schnellerfassung (⇧⌘K): eine Zeile je Gedanke, Einrückung für Unterthemen. Auf der Map: Tab für ein Unterthema, Enter für das nächste Thema. Maps aus XMind, MindManager, FreeMind, Freeplane, SimpleMind und iThoughts öffnen direkt.

<a href="docs/readme/video/capture.mp4"><img src="docs/readme/video/capture.gif" alt="Schnellerfassung einer eingerückten Liste" width="100%"></a>

**Sieben Layouts, keine Überlappung.** Mindmap, radial, Baum, Organigramm, Fischgräte, Zeitleiste oder frei. Themen liegen nie übereinander; nur Linien dürfen sich kreuzen.

<a href="docs/readme/video/layout-switch.mp4"><img src="docs/readme/video/layout-switch.gif" alt="Wechsel durch die Layouts" width="100%"></a>

**Board wie ein Whiteboard.** Leiste links: Auswählen, Hand, Haftnotiz, Text, Form, Stift, Verbindung, Rahmen. Haftnotizen in acht Farben (Tab beim Schreiben macht die nächste, langer Text wird kleiner), Formen aufziehen, Rahmen um Objekte ziehen.

<a href="docs/readme/video/board.mp4"><img src="docs/readme/video/board.gif" alt="Haftnotizen, eine Ellipse, eine Verbindung und ein Rahmen" width="100%"></a>

**Zeichnen mit echten Stiften.** Bleistift, Buntstift, Füller, Fineliner, Pinsel, Marker, Airbrush – mit Druck und Neigung. Füller und Marker haben eine Feder mit einstellbarem Winkel und Rundheit (oder sie dreht mit dem Stift). Ausgewählte Striche lassen sich an den Ecken skalieren und am Knauf drehen; Ebenen wie in einem Zeichenprogramm.

<a href="docs/readme/video/pens.mp4"><img src="docs/readme/video/pens.gif" alt="Dieselbe Welle mit fünf Werkzeugen, dann mit gedrehter Feder" width="100%"></a>

<a href="docs/readme/video/draw.mp4"><img src="docs/readme/video/draw.gif" alt="Markieren, Zeichnen, Radieren und Auswählen mit dem Lasso" width="100%"></a>

**Von Hand schreiben: Seiten und Zoom-Fenster.** Schrift, die auf einem Thema beginnt, gehört zum Thema. Seiten (liniert, kariert, gepunktet, blanko) liegen wie Papier auf der Fläche. Im Zoom-Fenster schreibt man groß, auf der Seite landet die Schrift klein; es rückt von selbst weiter. Stift am Strichende ruhen lassen begradigt den Strich.

<a href="docs/readme/video/writing.mp4"><img src="docs/readme/video/writing.gif" alt="Schreiben auf einer linierten Seite und im Zoom-Fenster" width="100%"></a>

**Handschriftliche Notizen.** Rechtsklick → *Handschriftliche Notiz*: am Thema (Schreibblock im Detailbereich), auf eigenem Blatt (mehrere Seiten) oder als Datei im Notizordner (`Name.md` mit `![[Name.ink.svg]]`, Obsidian zeigt das Bild).

<a href="docs/readme/video/handnote.mp4"><img src="docs/readme/video/handnote.gif" alt="Handschriftliche Notiz am Thema Budget" width="100%"></a>

**Kanban-Board.** Die Vorlage *Kanban-Board* (Neu, oder **+ Kanban** als Blatt im offenen Dokument) ordnet Aufgaben in Spalten: Backlog, In Arbeit, Blockiert, Erledigt. Die Spalte setzt den Status: Eine Karte, die auf eine Spalte gezogen wird, bekommt deren Status, und eine Karte, deren Status sich ändert, wandert in ihre Spalte. Beides ist ein Rückgängig-Schritt. Jedes Thema lässt sich in den Details zur Spalte machen (*Board-Spalte für Status*). Die Filterleiste über dem Board hat je Filterart eine Auswahlliste: Personen, Schlagworte, Projekt, Thema und eine je Schlagwort-Art in der Form `Art: Wert` (*Status*, *Prio* …). *Anna* in der Liste *Personen* zeigt ihre Karten, *Ben* dazu die Karten von beiden, ein Schlagwort grenzt weiter ein. Schlagworte wirken zusammen: *Bug* und *Blocker* zeigen nur Karten mit beiden. Nur Schlagworte einer Art in der Form `Art: Wert` (`Status: Offen`, `Status: Geschlossen`) sind Alternativen. Die Chips schreiben nur in die Suche (`@anna,ben #einkauf`).

<img src="docs/readme/img/kanban.png" alt="Die Vorlage Kanban-Board mit vier Spalten; in der Filterleiste ist Anna gewählt, ihre zwei Karten sind hervorgehoben, der Rest ist abgeblendet" width="100%">

**Aufgaben-Kalender.** *Kalender* in der Werkzeugleiste (oder ⌘K) zeigt die Aufgaben des ganzen Dokuments an dem Tag, an dem sie fällig sind, als Tag, Woche oder Monat. Chips filtern nach Verantwortlichen, Status, Priorität und Schlagwort. Eine Aufgabe auf einen anderen Tag ziehen ändert ihre Fälligkeit; Aufgaben ohne Termin stehen in einer Spalte daneben. Ein Doppelklick auf einen Tag oder das Plus dort legt eine neue Aufgabe mit dieser Fälligkeit an. Ein Klick öffnet die Details der Aufgabe, ein Doppelklick zeigt das Thema auf der Map.

<img src="docs/readme/img/calendar.png" alt="Der Aufgaben-Kalender in der Monatsansicht Dezember 2026: drei Aufgaben stehen an ihren Fälligkeitstagen, mit Priorität und verantwortlicher Person" width="100%">

**Wohin eine Aufgabe gehört.** Jede Aufgabe trägt eine Zeile, die sagt, wo sie liegt: „Kanban-Board › Backlog“ für ein Thema, „Notiz Plan › Umzug“ für eine Zeile in einer Notiz. Aufgabenliste und „Ohne Termin“ im Kalender lassen sich nach Herkunft, Projekt, Person oder Status gruppieren. Eine neue Aufgabe im Kalender geht in den Eingang (die Spalte für offene Aufgaben des Boards, sonst die Notiz „Eingang“); das Feld nennt den Ort schon vor dem Tippen, ein Klick darauf bietet Spalten, Notizen und, per Suche, eine Aufgabe als übergeordnete an. `+Projekt @Person !2 #schlagwort` im Feld setzt das gleich mit. Beim Ziehen zeigt jeder Tag, dass er eine Aufgabe annimmt, und ein Schild am Mauszeiger sagt, was das Loslassen bewirkt („Fällig am Do., 17.12.“, auf dem Board „Status: In Arbeit“); danach nennt eine Meldung das Ergebnis und bietet „Rückgängig“.

**Unteraufgaben.** Eine Aufgabe hat Unteraufgaben: auf der Map eine Aufgabe unter einer Aufgabe, in einer Notiz eine eingerückte Checkbox unter einer Checkbox. Aufgabenliste, Kalender und Notiz-Vorschau zeigen sie unter ihrer Aufgabe, mit einem Griff zum Ein- und Ausklappen und der Zahl der erledigten; auf dem Board ist die Unteraufgabe eine Karte unter ihrer Karte. „+“ in der Aufgabenliste und „Unteraufgabe hinzufügen“ im Menü des Kalenders legen eine an, am Thema oder in der Notiz. Passt nur die Unteraufgabe zu einem Filter, steht sie allein.

**Formatierungsleiste in Notizen.** Beide Seiten einer Notiz haben eine Formatierungsleiste: fett, kursiv, durchgestrichen, markiert, Code im Text, Überschrift 1–3, normaler Text, Liste, nummerierte Liste, Checkbox, Zitat, Codeblock, Link, Verweis auf eine Notiz, Tabelle, Trennlinie und Formel. Sie formatiert, was markiert ist, auch beim Schreiben in der Vorschau rechts; ein zweiter Klick nimmt das Format wieder weg, ⌘B und ⌘I gehen von der Tastatur. Der Text bleibt Markdown. Die Vorschau zeigt jetzt auch `~~durchgestrichen~~`, `==markiert==`, Zitate, Codeblöcke, Tabellen und Trennlinien.

**Aufgaben in Notizen.** Eine Markdown-Checkbox in einer Notiz ist eine Aufgabe: `- [ ] Angebot einholen @Anna #einkauf !2 +Hausbau ~Finanzen 📅 2026-12-18`. Das Zeichen im Kästchen ist der Status (leer offen, `/` in Arbeit, `!` blockiert, `x` erledigt, `-` abgebrochen), `@` eine verantwortliche Person, `#` ein Schlagwort, `!1`–`!9` die Priorität, `+` das Projekt, `~` das Thema, 🛫 der Beginn, 📅 die Fälligkeit, ✅ der Tag der Erledigung; ein Name mit Leerzeichen steht in Klammern (`+[Haus am See]`). Diese Aufgaben stehen im Kalender und in der Aufgabenliste neben den Aufgaben der Map; Verschieben, Bearbeiten und Abhaken dort schreibt die Zeile in der Notiz um. Im Notiz-Editor macht *Aufgabe erstellen* aus markierten Zeilen Checkboxen und aus markierten Wörtern eine eigene Aufgabe unter dem Satz.

**Projekt und Thema.** Jede Aufgabe, auf der Map oder in einer Notiz, kann ein Projekt und ein Thema nennen. Aufgabenliste, Kalender und die Filterleiste eines Boards filtern danach; in der Suche heißen sie `projekt:name` und `thema:name`. Aufgaben aus Notizen erscheinen nicht als Karten auf einem Kanban-Board, das ein Blatt der Map ist. Ein Name in einer Notiz (`@Anna`) ist die Person aus dem Personenverzeichnis, wenn er eindeutig sagt, welche. Die KI-Leiste bekommt die Aufgaben des Kalenders und kann sie ändern (Status, Termine, Priorität, Projekt, Thema); die Assistenten-Schnittstelle listet Notiz-Aufgaben (`list_tasks`) und ändert sie (`update_note_task`).

**Skizze → Struktur.** Kästen, Kreise und Rauten zeichnen, Linien dazwischen, *Struktur* drücken: daraus werden Themen und Verbindungen, auf BPMN-Blättern Ereignisse, Aufgaben und Gateways. Erkennung über die Umrissform, ohne KI.

<a href="docs/readme/video/sketch.mp4"><img src="docs/readme/video/sketch.gif" alt="Eine Skizze wird zu drei Themen mit Verbindungen" width="100%"></a>

**Notizen, Reiter und Verknüpfungen.** Notizen sind Markdown-Dateien in einem Ordner (auch für Obsidian). Die Liste links zeigt den Ordner als Baum mit Unterordnern, auch leeren, und den Notizen darin; *Liste* schaltet auf die flache Liste um. „+“ bietet Vorlagen für die neue Notiz: Leer, Besprechungsnotiz, Planungsnotiz, Prompt-Notiz, Skill-Notiz, Risiko-Notiz, Ideen-Notiz, Aufgaben-Notiz, jeweils mit Abschnitten und dem Tagesdatum. Ordner lassen sich dort anlegen, umbenennen (F2), verschieben (ziehen oder *Verschieben nach*) und nach Rückfrage löschen; Verweise folgen. Textdateien, PDF, Bilder, Videos und Tondateien im Ordner erscheinen im Baum und öffnen sich als Vorschau. Unter der Liste steht der Pfad des Notizordners mit *Ordner wechseln …*; die Wahl bleibt erhalten, auch neben einem offenen Projekt. `node_modules` und als Zwischenablage markierte Build-Ordner werden nicht durchsucht. Jedes Blatt und jede Notiz hat einen Reiter; `[[` schlägt Notizen, Themen und Blätter vor; Rückverweise aus Notizen und Maps; Formeln als `$…$` oder `$$…$$` werden gesetzt wie in Obsidian.

<a href="docs/readme/video/links.mp4"><img src="docs/readme/video/links.gif" alt="Reiter und Verknüpfungen zwischen Notiz und Map" width="100%"></a>

**Zeitmaschine.** Ein Regler über alle Schritte der Sitzung und die letzten 30 gespeicherten Stände: zurückblättern, abspielen, mit jetzt vergleichen (neu, geändert, verschoben, gelöscht), wiederherstellen.

<a href="docs/readme/video/timemachine.mp4"><img src="docs/readme/video/timemachine.gif" alt="Zeitmaschine: zurück, vergleichen, abspielen" width="100%"></a>

**BPMN und ArchiMate.** Echte Modellierung mit Typen, Regelhinweisen (sie erklären, sie sperren nicht) und Austausch über BPMN-XML und das ArchiMate Exchange Format. Elemente tragen benannte Eigenschaften (Reiter *Element* → *Eigenschaften*); der ArchiMate-Austausch liest und schreibt sie, übernimmt freie Textfelder und Container als Text und Rahmen und schreibt die Namen in der Sprache der Oberfläche.

<a href="docs/readme/video/diagram.mp4"><img src="docs/readme/video/diagram.gif" alt="Ein Bestellprozess in BPMN entsteht aus der Palette" width="100%"></a>

**Prozess-Template SIPOC-R / ETVX.** Jeder Prozessschritt prüft seinen Input am Entry-Gate und seinen Output am Exit-Gate: Kopfdaten, Entry-Gate, Verarbeitung (mit RACI und Risiken), Exit-Gate (mit Freigabenachweis und „Deckt Entry“) und Schnittstellen-Check. Reiterleiste **+ ETVX** öffnet ein Blatt mit leerem Template und ausgefülltem Beispiel (Auftragsabwicklung). Rechtsklick auf einen Schritt hängt den nächsten verkettet an. Die App zeigt als Hinweis: Schnittstellenlücken (**Exit A ≥ Entry B**), Kriterien ohne Prüfmethode oder Maßnahme und vage Begriffe.

<a href="docs/readme/video/etvx.mp4"><img src="docs/readme/video/etvx.gif" alt="Das ETVX-Blatt, ein verketteter Schritt und das Exit-Gate in der Nahansicht" width="100%"></a>

**Präsentation als PowerPoint.** ⌘K → *Als PowerPoint-Präsentation exportieren*: Titelfolie mit der Karte, eine Folie je Hauptast, Notizen als Sprechernotizen.

<img src="docs/readme/img/pptx.png" alt="Drei Folien aus dem Projektplan" width="70%">

## Bauen und prüfen

```sh
npm --prefix ui install
npm --prefix ui run tauri dev   # App starten
./scripts/check.sh              # alle Prüfungen
./scripts/package.sh            # Installationspaket für das eigene System
```

Unter Windows entsteht ein MSI. Ein `-setup.exe` gibt es nicht. Das Apostroph im Produktnamen bricht Tauris NSIS-Vorlage, deshalb ist das Format in `src-tauri/tauri.windows.conf.json` abgeschaltet.

Das Paket liegt danach unter `target/release/bundle/msi/` (etwa 11 MB, x64). Es installiert für alle Benutzer nach `C:\Program Files\D'arulee MindFlow` und braucht Administratorrechte. Unbeaufsichtigt geht es so:

```
msiexec /i "D'arulee MindFlow_0.1.0_x64_en-US.msi" /qn /norestart
```

Das Paket ist nicht signiert, SmartScreen warnt beim Doppelklick.

Oberfläche im Browser gegen den echten Kern (für Ansichtsprüfungen):

```sh
cargo run -p mindmap-mcp --features devserver --bin devserver   # Terminal 1
npm --prefix ui run dev                                              # Terminal 2
python3 scripts/ui_check.py /tmp/ui-check                            # Terminal 3: Prüfung + Bildschirmfotos
```

Auftrag und Architektur: [CLAUDE.md](CLAUDE.md) und [AGENTS.md](AGENTS.md) · Stand: [docs/PROGRESS.md](docs/PROGRESS.md) · Entscheidungen: [docs/DECISIONS.md](docs/DECISIONS.md) · Gedächtnis für Assistenten: [docs/CLAUDE_MEMORY.md](docs/CLAUDE_MEMORY.md)

## Bedienung

| Aktion | Taste / Geste |
|---|---|
| Unterthema / Thema darunter | Tab / Enter |
| Text bearbeiten | F2, Doppelklick oder einfach lostippen |
| Navigieren | Pfeiltasten |
| Löschen | ⌫ / Entf |
| Einklappen | / |
| Verbinden (zwei ausgewählt) | ⌘L |
| Rückgängig / Wiederholen | ⌘Z / ⇧⌘Z |
| Verschieben der Fläche | Mausrad, Leertaste+Ziehen, mittlere Maustaste, Hand in der Board-Leiste |
| Zoomen | ⌘+Mausrad, Zwei-Finger-Zoom, ⌘+ / ⌘− / ⌘0 |
| Alles einpassen | ⇧1 |
| Freies Thema | Doppelklick auf leere Fläche |
| Umhängen | Thema auf anderes Thema ziehen |
| Neu / Öffnen / Sichern | ⌘N / ⌘O / ⌘S (⇧⌘S Sichern unter) |
| Kopieren / Ausschneiden / Einfügen / Duplizieren | ⌘C / ⌘X / ⌘V / ⌘D |
| Schnellerfassung | ⇧⌘K |
| Präsentation / Übersichtskarte | ⇧⌘P / ⇧⌘M |
| Blatt wechseln | ⇧⌘] / ⇧⌘[ |
| Nächste Haftnotiz beim Schreiben | Tab |
| Strich begradigen | Stift am Strichende ruhen lassen |
| Alle Befehle / Hilfe mit allen Kürzeln | ⌘K / ? |

## Ablage: Datei, Projektordner, Projektdatei

- **Einzelne Datei** (`.mindmap`): eine Map mit allen Bildern, Aufnahmen und den letzten 30 gespeicherten Ständen.
- **Projektordner**: ein gewöhnlicher Ordner mit mehreren Maps und Markdown-Notizen; `.darulee/project.json` macht ihn zum Projekt.
- **Projektdatei** (`.mindproject`): der gepackte Projektordner zum Weitergeben.

## KI-Chat in der Seitenleiste

Der Reiter „KI“ rechts spricht mit einem Assistenten, der auf dem Rechner installiert ist: Claude Code, Codex, OpenCode oder Ollama. Die App startet das vorhandene Programm und bringt weder Modell noch Konto mit.

- **Kontext:** Was links zu sehen ist, geht mit: der gewählte Zweig oder das ganze Blatt, die offene Notiz oder eine Textdatei. Die Zeile über dem Eingabefeld zeigt es; ohne Haken geht nur die Frage hinaus. Darunter steht, ob die Frage auf dem Rechner bleibt (lokale Ollama-Modelle) oder an den Dienst hinter dem Assistenten geht.
- **Ask** (Standard): Die KI schlägt Änderungen vor, jede wird einzeln übernommen oder verworfen. **Auto**: Die KI schreibt sofort in Map und Notiz. Das Ersetzen einer ganzen Notiz fragt in beiden Fällen. Änderungen an der Map nimmt ⌘Z zurück.
- **Frag die KI** im Rechtsklick auf ein Thema, eine Notiz oder eine Datei und über ⌘K, mit fertigen Fragen oder einer eigenen.
- **Dateien und Internet lesen** (an, solange Du es nicht abschaltest): Der Assistent darf Dateien des Rechners lesen und Seiten aus Internet und Netzwerk abrufen. Schreiben und Befehle ausführen kann er weiterhin nicht, Änderungen laufen über die Vorschläge. Claude Code folgt dem Schalter. OpenCode liest immer (es läuft als sein Nur-Lese-Agent, sonst schreibt es von selbst Dateien und führt Befehle aus), Codex liest Dateien immer, Ollama-Modelle haben keine Werkzeuge. Text, den ein Assistent in einer Datei oder auf einer Seite liest, kann versuchen, ihn zu lenken; mit „Auto“ ändert eine solche Antwort die Map ohne Rückfrage.
- **Aufwand (Effort):** Standard, niedrig, mittel oder hoch, für Claude Code, Codex und Ollama.
- **Dateien anhängen** über die Büroklammer: Textdateien gehen mit ihrem Text mit, andere mit ihrem Pfad.
- **Verlauf:** Frühere Chats bleiben auf dem Rechner, benannt nach der ersten Frage; öffnen oder löschen.
- **Notizen:** Rechtsklick auf eine Notiz bietet Öffnen, Umbenennen, Duplizieren, Verschieben, Verweis kopieren, Text kopieren und Löschen.

## Assistenten (MCP)

In der App: ⌘K → „Assistenten verbinden (MCP)“ → einschalten. Der Dialog zeigt die fertige Konfiguration für Claude Desktop, OpenCode und Claude Code. Der Server lauscht nur auf `127.0.0.1:47431` und ist mit einem Schlüssel geschützt.

## Grenzen

Nicht mit echter Hardware geprüft: Stifte (Druck, Neigung, Drehung, Handballen), Touch-Bildschirme, Linux, iPad. Windows ist gebaut und automatisch geprüft, aber nicht im Dauereinsatz: Am 04.12.2026 lief die ganze Prüfsuite unter Windows 11 durch. An der gebauten App wurden Zoom-Geste (simuliert), Tastatur, Sichern, Öffnen, Export, Bilder und Datei-Dialoge geprüft. Nicht ausprobiert sind die Geste mit echten Fingern und eine echte Aufnahme. PowerPoint-Dateien wurden mit python-pptx und der macOS-Schnellansicht geprüft, nicht in PowerPoint selbst. Die Stifte sind Vektorstriche: nah an, aber nicht gleich einer Raster-Pinsel-Engine wie Procreate. Mehr in [docs/PROGRESS.md](docs/PROGRESS.md). Es gibt kein gleichzeitiges Bearbeiten durch mehrere Personen und keine Cloud-Synchronisation: Ein Board zeigt man der Gruppe von einem Bildschirm, Dateien gibt man als Dateien weiter.

## Lizenz / License

**Deutsch.** D'arulee MindFlow steht unter der [PolyForm Noncommercial License 1.0.0](LICENSE.md). Private Nutzung, Lernen, Forschung und die Nutzung durch gemeinnützige Organisationen, Bildungseinrichtungen und Behörden sind erlaubt. Jede geschäftliche oder sonst kommerzielle Nutzung ist ohne gesonderte Lizenz nicht gestattet. Eine kommerzielle Lizenz gibt es auf Anfrage beim Rechteinhaber (über ein Issue in diesem Repository). Der Quelltext ist einsehbar, die App ist aber keine Open-Source-Software im Sinne der OSI. Maßgeblich ist allein der englische Lizenztext.

**English.** D'arulee MindFlow is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Personal use, study, research and use by charities, educational institutions and government bodies are permitted. Any business or other commercial use requires a separate licence, available on request from the copyright holder (open an issue in this repository). The source is available, but this is not open-source software as defined by the OSI. Only the licence text itself is binding.

Fonts and libraries of others keep their own licences: [docs/THIRD-PARTY.md](docs/THIRD-PARTY.md).

The full licence texts of everything bundled with the app are in [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md). The installers ship that file together with `LICENSE.md`.

Pull Requests von außen werden derzeit nicht angenommen, siehe [CONTRIBUTING.md](CONTRIBUTING.md). / Pull requests are not accepted for now, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Marken / Trademarks

**Deutsch.** ArchiMate® und TOGAF® sind eingetragene Marken von The Open Group. BPMN™ und Business Process Model and Notation™ sind Marken der Object Management Group. Alle anderen Produkt- und Firmennamen in diesem Repository und in der App sind Marken ihrer Inhaber. Sie werden nur genannt, um zu sagen, mit welchen Formaten und Werkzeugen die App arbeitet. D'arulee MindFlow ist ein unabhängiges Projekt. Es ist mit The Open Group, der Object Management Group und den anderen Inhabern nicht verbunden und von ihnen weder unterstützt noch zertifiziert.

**English.** ArchiMate® and TOGAF® are registered trademarks of The Open Group. BPMN™ and Business Process Model and Notation™ are trademarks of the Object Management Group. All other product and company names in this repository and in the app are trademarks of their owners. They are named only to say which formats and tools the app works with. D'arulee MindFlow is an independent project. It is not affiliated with, endorsed by or certified by The Open Group, the Object Management Group or any of these owners.
