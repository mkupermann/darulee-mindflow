# Auftrag: Mindmap- und Modellierungs-App „auf Rust-Basis" eigenständig entwickeln

## 1. Worum es geht

Du entwickelst „D'arulee MindFlow“, eine Desktop-Anwendung, mit der Menschen Gedanken und Wissen aufnehmen, ordnen, darstellen und exportieren. Sie soll sich mit den besten Werkzeugen am Markt messen können (XMind, MindManager, Miro, draw.io) und zusätzlich echte BPMN- und ArchiMate-Modellierung beherrschen. Zielgruppe sind Wissensarbeiter, Berater und Architekten, die eine Idee in einer Mindmap skizzieren, sie mit Notizen, Bildern, Ton- und Videoaufnahmen anreichern und später daraus saubere Prozess- oder Architekturdiagramme ableiten.

Du arbeitest eigenständig über viele Sitzungen hinweg. Es gibt niemanden, der zwischendurch Fragen beantwortet. Triff deshalb bei Unklarheiten selbst eine begründete Entscheidung, halte sie in `docs/DECISIONS.md` fest und arbeite weiter. Halte nur an, wenn eine Entscheidung etwas zerstören würde oder außerhalb des Projektordners wirkt.

Der Maßstab ist ein Produkt, das ein anspruchsvoller Nutzer gern täglich verwendet: flüssige Bedienung, durchdachte Tastatursteuerung, sorgfältige Typografie und ein Export, der genauso aussieht wie die Darstellung am Bildschirm. Ein funktionierender, aber grober Prototyp erfüllt den Auftrag nicht.

## 2. Was die App können muss

### Aufnehmen
- Knoten per Tastatur in hohem Tempo anlegen: Tab erzeugt einen Kindknoten, Enter einen Geschwisterknoten, F2 oder direktes Tippen bearbeitet den Text.
- Schnellerfassung: ein Eingabefeld, in das der Nutzer Gedanken tippt oder eine eingerückte Liste bzw. Markdown einfügt, woraus Knoten entstehen.
- Jeder Knoten kann Anhänge tragen: formatierte Notiz, Bilder, beliebige Dateien, Weblinks, Tonaufnahmen und Videoaufnahmen.
- Ton und Video werden direkt in der App aufgenommen (Mikrofon, Kamera, Bildschirm) und am Knoten abgespielt. Bilder und Dateien lassen sich per Drag-and-drop und aus der Zwischenablage einfügen.
- **Jeder Knoten und jeder Zweig** kann zusätzlich tragen:
  - **Aufgabe:** Status (offen, in Arbeit, blockiert, erledigt, abgebrochen), Priorität 1–9, Fortschritt in Prozent, Start- und Fälligkeitsdatum, verantwortliche Personen. Aufgaben eines Zweigs lassen sich als Liste sehen und filtern (z. B. „alles Fällige von Anna“).
  - **Personen:** Ein Personenverzeichnis je Dokument (Name, E-Mail, Rolle, Farbe). Personen werden Knoten als Beteiligte und Aufgaben als Verantwortliche zugeordnet und am Knoten als Avatar angezeigt.
  - **Links:** beliebig viele je Knoten, auf Webadressen, E-Mail, lokale Dateien, andere Knoten (auch auf anderen Blättern) oder ganze Blätter.
  - **Anhänge:** beliebig viele Bilder, Ton- und Videoaufnahmen und Dateien je Knoten.
  Alles davon ist im Modell (`crates/core/src/model.rs`) und in den Befehlen bereits vorhanden; die Oberfläche muss es vollständig bedienbar machen.

### Sortieren und Ordnen
- Knoten per Drag-and-drop umhängen, mehrere Knoten gleichzeitig verschieben, Teilbäume ein- und ausklappen.
- Schlagworte, Prioritäten, Fortschrittsmarker und Symbole pro Knoten.
- Volltextsuche über Titel, Notizen und Schlagworte, dazu Filter, die nicht passende Knoten ausblenden oder abblenden.
- Gliederungsansicht als zweite Sicht auf dieselben Daten; Änderungen wirken in beiden Richtungen.
- Querverbindungen zwischen beliebigen Knoten, Rahmen zum Gruppieren, Verweise zwischen Blättern.
- Ein Dokument enthält mehrere Blätter. Jedes Blatt hat einen Typ: Mindmap/Freiform, BPMN oder ArchiMate. Der Typ bestimmt Palette und Regeln.

### Darstellen
- Automatische Layouts für Mindmaps: radial, Baum nach rechts, Baum nach unten, Organigramm, Fischgräte, Zeitleiste. Dazu freie Positionierung.
- Kantenführung: gerade, gebogen, rechtwinklig mit Hindernisumgehung (Pflicht für BPMN und ArchiMate).
- **Unendliche Fläche wie bei Miro:** Die Zeichenfläche hat keine Ränder. Man kann in jede Richtung beliebig weit verschieben und Inhalte überall ablegen. Zoom stufenlos von etwa 2 % bis 4000 %, zentriert auf den Mauszeiger bzw. die Mitte der Pinch-Geste. Verschieben mit Leertaste+Ziehen, mittlerer Maustaste, Zwei-Finger-Wischen auf dem Trackpad. Das Hintergrundraster wird zur Laufzeit berechnet und passt seine Dichte dem Zoom an, statt als festes Bild gezeichnet zu werden. Das Modell kennt deshalb keine Blattgröße; Koordinaten sind beliebige endliche Zahlen. Damit die Genauigkeit auch weit vom Ursprung erhalten bleibt, rechnet die Oberfläche intern relativ zum sichtbaren Ausschnitt.
- Stufenloser Zoom, Verschieben, Übersichtskarte, Einpassen in das Fenster, „zum Inhalt zurück“, wenn man sich verirrt hat, Präsentationsmodus, der Äste schrittweise zeigt.
- Helles und dunkles Erscheinungsbild der Oberfläche, unabhängig vom Farbschema des Dokuments.

### Formatieren
Jedes sichtbare Objekt ist einzeln formatierbar, getrennt nach innen und außen:

| Objekt | Innen | Außen |
|---|---|---|
| Knoten/Form | Füllung (Farbe, Verlauf, Muster, Bild), Deckkraft, Innenabstand, Symbol, Textformat | Formtyp, Rahmen (Farbe, Stärke, Strichmuster, Eckenradius, Doppellinie), Schatten, Leuchten, Außenabstand, Position einer äußeren Beschriftung |
| Text | Schriftart, Größe, Schnitt, Farbe, Ausrichtung, Zeilenabstand; auch für Teile eines Textes (einzelne Wörter fett, farbig usw.) | Texthintergrund, Kontur |
| Kante/Pfeil | Linienfarbe, Stärke, Strichmuster, Verlaufsform, sich verjüngende Äste | Pfeilspitzen an Anfang und Ende (Form, Größe, gefüllt/hohl), Beschriftung mit eigenem Format, Linienbrücken an Kreuzungen |
| Rahmen/Gruppe | Füllung, Deckkraft, Innenabstand | Rahmenlinie, Titelleiste, Schatten |
| Hintergrund des Blatts | Farbe, Verlauf, Bild | Raster (Punkte oder Linien, Abstand), Fang am Raster |

Formatierung folgt einer Kaskade mit drei Stufen: Farbschema des Dokuments, dann benannte Schablone, dann Überschreibung am einzelnen Objekt. Jede Eigenschaft ist auf jeder Stufe optional; beim Zeichnen gilt der Wert der speziellsten Stufe, die ihn setzt. Dadurch ändert ein Wechsel des Farbschemas das ganze Dokument, ohne bewusste Einzelformatierungen zu zerstören. „Formatierung zurücksetzen" entfernt nur die Überschreibungen.

### Schablonen
- Eine Formenbibliothek mit mindestens: Rechteck, abgerundetes Rechteck, Ellipse, Raute, Sechseck, Parallelogramm, Zylinder, Dokument, Wolke, Sprechblase, Stern, Pfeilform, Notizzettel.
- Zu jeder Form gibt es mehrere mitgelieferte Standardschablonen, also fertige Kombinationen aus Füllung, Rahmen, Text und Schatten.
- Der Nutzer kann die Formatierung eines Objekts als eigene Schablone speichern, sie als Standard für diese Form festlegen und Formatierung zwischen Objekten kopieren.
- Mitgelieferte Farbschemata (mindestens acht, darunter ein kontrastreiches und ein druckfreundliches) und Dokumentvorlagen (Brainstorming, Projektplan, Besprechungsnotiz, SWOT, BPMN-Prozess, ArchiMate-Schichtensicht).

### BPMN und ArchiMate
Hier geht es um echte Modellierung. Ein Element hat einen fachlichen Typ, der getrennt von seinem Aussehen gespeichert wird. Das Aussehen kommt aus einer Standardschablone, die der Notation entspricht und die der Nutzer trotzdem überschreiben darf.

- **BPMN 2.0:** Start-, Zwischen- und Endereignisse mit ihren Auslösern (Nachricht, Timer, Fehler, Signal, Bedingung, Eskalation, Terminierung), Aufgaben mit ihren Typen (Benutzer, Service, Skript, Senden, Empfangen, manuell, Geschäftsregel), Teilprozesse auf- und zugeklappt, Gateways (exklusiv, parallel, inklusiv, ereignisbasiert), Pools und Lanes, Sequenzfluss, Nachrichtenfluss, Assoziation, Datenobjekte, Datenspeicher, Anmerkungen, angeheftete Ereignisse.
- **ArchiMate 3.x:** die Elemente aller Schichten (Strategie, Geschäft, Anwendung, Technologie, Physisch, Implementierung und Migration, Motivation) mit den üblichen Schichtfarben, sowie alle Beziehungstypen mit korrekter Liniendarstellung.
- Regelprüfung als Hinweis, nicht als Sperre: Ein Sequenzfluss über Poolgrenzen oder eine laut Spezifikation unzulässige ArchiMate-Beziehung wird markiert und in einer Problemliste erklärt, aber nicht verhindert. Wo du eine Regel nicht sicher aus der Spezifikation belegen kannst, prüfe sie nicht, statt eine erfundene Regel durchzusetzen.
- Austausch: BPMN 2.0 XML einschließlich Diagramminformationen (BPMN DI) lesen und schreiben, sodass Camunda Modeler und bpmn.io die Dateien korrekt öffnen. ArchiMate im Model Exchange File Format der Open Group lesen und schreiben, sodass Archi die Dateien öffnet.

### Exportieren und Importieren
- Bild: PNG (wählbare Auflösung, transparenter Hintergrund möglich), SVG, PDF (ein Blatt, alle Blätter, oder gekachelt für Großformatdruck).
- Text: Markdown-Gliederung, OPML, reiner Text, HTML-Seite mit eingebetteten Medien.
- Austausch: FreeMind (`.mm`), BPMN XML, ArchiMate Exchange, das eigene Format.
- Import: Markdown, OPML, FreeMind, BPMN XML, ArchiMate Exchange.
- Export eines Ausschnitts: nur die Auswahl oder nur ein Teilbaum.

## 3. Architektur

Diese Entscheidungen sind getroffen. Weiche nur ab, wenn sich eine als undurchführbar erweist, und begründe das in `docs/DECISIONS.md`.

**Tauri 2 mit Rust-Kern und Web-Oberfläche.** Die gesamte Fachlogik liegt in Rust: Dokumentmodell, Befehle, Rückgängig/Wiederholen, Stilauflösung, Layout, Kantenführung, Regelprüfung, Dateiformat, Import und Export. Die Oberfläche (React, TypeScript, Vite) zeichnet und nimmt Eingaben entgegen. Der Grund für diese Aufteilung: Formatierter Text, frei gestaltbare Formen und Medienaufnahme sind in einer Webansicht ausgereift, während die Logik in Rust testbar, schnell und unabhängig von der Oberfläche bleibt.

```
crates/
  core/      Dokumentmodell, Befehle, Undo/Redo, Stilkaskade      (keine Tauri-Abhängigkeit)
  layout/    Layoutalgorithmen, Kantenführung
  notation/  BPMN- und ArchiMate-Kataloge, Regelprüfung
  io/        Dateiformat, Import, Export
src-tauri/   dünne Schicht: Tauri-Kommandos, Dateidialoge, Fenster
ui/          React-Oberfläche
docs/        DECISIONS.md, PROGRESS.md, FORMAT.md
```

**Jede Änderung ist ein Befehl.** Die Oberfläche verändert das Dokument nie direkt. Sie schickt einen Befehl an den Kern (zum Beispiel „Knoten verschieben", „Stil setzen"), der Kern wendet ihn an, legt die Umkehrung auf den Rückgängig-Stapel und liefert die geänderten Objekte zurück. So funktionieren Rückgängig, automatisches Speichern und Tests an einer einzigen Stelle. Zusammengehörige Schritte (eine Ziehbewegung, eine Texteingabe) werden zu einem Rückgängig-Schritt zusammengefasst.

**Flüssige Interaktion trotz Prozessgrenze.** Ein Aufruf in den Rust-Kern pro Mausbewegung wäre zu träge. Während einer Ziehbewegung zeigt die Oberfläche deshalb eine lokale Vorschau; erst beim Loslassen geht ein Befehl an den Kern. Das Ergebnis des Kerns ersetzt die Vorschau.

**Ein einziger Zeichenweg für Bildschirm und Export.** Die Oberfläche zeichnet das Blatt als SVG. Der SVG-Export verwendet denselben Code. PNG und PDF entstehen in Rust aus diesem SVG (zum Beispiel mit `resvg` und `svg2pdf`). Dadurch kann der Export nicht von der Bildschirmdarstellung abweichen, was bei getrennten Zeichenwegen der häufigste Qualitätsmangel solcher Programme ist. Achte dabei auf Schriften: Was am Bildschirm verwendet wird, muss dem Rust-Renderer ebenfalls vorliegen, sonst verschiebt sich Text. Liefere deshalb einen festen Satz frei lizenzierter Schriften mit und lade sie auf beiden Seiten.

**Leistung.** Zeichne nur, was im sichtbaren Ausschnitt liegt. Ein Blatt mit 5.000 Knoten muss sich ohne spürbares Ruckeln verschieben und zoomen lassen. Miss das mit einem generierten Testdokument, statt es anzunehmen.

**Dateiformat.** JSON für das eigene Format, XML nur dort, wo ein Austauschstandard es vorschreibt (BPMN, ArchiMate, FreeMind, OPML). Begründung in `docs/DECISIONS.md`. Ein Dokument ist ein ZIP-Archiv mit eigener Endung: `document.json` mit Versionsnummer, ein Ordner `assets/` für Medien (über Inhalts-Hash benannt, damit doppelte Dateien nur einmal vorkommen) und ein Vorschaubild. Beschreibe das Format in `docs/FORMAT.md`. Ältere Formatversionen werden beim Öffnen migriert. Schreibe beim Speichern erst in eine temporäre Datei und benenne sie dann um, damit ein Absturz keine Datei zerstört. Speichere automatisch und biete nach einem Absturz die Wiederherstellung an.

**Medien.** Aufnahme über die Medienschnittstellen der Webansicht (`getUserMedia`, `getDisplayMedia`, `MediaRecorder`). Die Aufnahme wird in Abschnitten an Rust übergeben und auf die Platte geschrieben, damit lange Aufnahmen nicht im Arbeitsspeicher liegen. Trage die nötigen Berechtigungen für Mikrofon, Kamera und Bildschirmaufnahme je Betriebssystem ein. Das Verhalten der Webansicht unterscheidet sich zwischen macOS, Windows und Linux, auch bei den unterstützten Containerformaten. Prüfe zur Laufzeit, welche Formate verfügbar sind, statt eines vorauszusetzen.

**Typen.** Die TypeScript-Typen für Befehle und Dokumentobjekte werden aus den Rust-Typen erzeugt (zum Beispiel mit `ts-rs` oder `tauri-specta`), nicht von Hand gepflegt.

**Abhängigkeiten.** Füge Bibliotheken mit `cargo add` bzw. dem Paketmanager hinzu und lies deren aktuelle Dokumentation, statt Versionsnummern und Schnittstellen aus dem Gedächtnis zu schreiben. Tauri 2 unterscheidet sich deutlich von Tauri 1; verwende ausschließlich die Schnittstellen der Version 2.

**Sprache.** Die Oberfläche ist zweisprachig (Deutsch, Englisch). Alle sichtbaren Texte liegen in Sprachdateien. Code, Bezeichner und Kommentare sind englisch.

## 4. Arbeitsweise

Das Projekt ist zu groß für eine Sitzung, und du beginnst jede Sitzung ohne Erinnerung an die vorige. `docs/PROGRESS.md` ist deshalb dein Gedächtnis. Lies die Datei zu Beginn jeder Sitzung zusammen mit `docs/DECISIONS.md` und dem Git-Verlauf. Aktualisiere sie am Ende jedes Arbeitsschritts: was fertig ist, was als Nächstes kommt, was bekannt fehlerhaft ist, und was du nicht prüfen konntest.

Arbeite die Meilensteine der Reihe nach ab. Am Ende jedes Meilensteins startet die App, die bisherigen Funktionen laufen, und alle Prüfungen sind grün. Beginne den nächsten Meilenstein erst dann. Committe nach jedem abgeschlossenen Teilschritt mit einer aussagekräftigen Nachricht.

| Nr. | Meilenstein | Fertig, wenn |
|---|---|---|
| 0 | Gerüst | Arbeitsbereich steht, leeres Fenster öffnet sich, Prüfbefehle laufen |
| 1 | Kern | Dokumentmodell, Befehle, Undo/Redo, Speichern und Laden sind durch Tests abgedeckt, noch ohne Oberfläche |
| 2 | Zeichenfläche | Unendliche Fläche mit Zoom und Verschieben; Knoten und Kanten anlegen, bearbeiten, verschieben, auswählen; Tastaturbedienung der Mindmap |
| 3 | Formatierung | Stilkaskade, Formatierungsleiste für alle Objektarten, Farbschemata, Formenbibliothek, Schablonen |
| 4 | Layout | Alle automatischen Layouts, rechtwinklige Kantenführung mit Hindernisumgehung |
| 5 | Wissen | Notizen, Schlagworte, Aufgaben, Personenverzeichnis, Links, Suche, Filter, Aufgabenliste, Gliederungsansicht, mehrere Blätter, Querverweise |
| 6 | Medien | Bilder, Dateien, Ton- und Videoaufnahme, Wiedergabe am Knoten (Anhängen, Bilder im Thema und Wiedergabe sind bereits umgesetzt; offen ist die Aufnahme) |
| 7 | Notationen | BPMN und ArchiMate mit Palette, Regelhinweisen, Import und Export |
| 8 | Austausch | Alle übrigen Export- und Importformate |
| 9 | Feinschliff | Leistung mit 5.000 Knoten, Tastaturzugänglichkeit, Wiederherstellung nach Absturz, Installationspakete |

Prüfe nach jeder Änderung mit `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` sowie Typprüfung, Linter und Tests der Oberfläche (alles zusammen: `./scripts/check.sh`). Schreibe Tests, die Verhalten prüfen:

- Für jeden Befehl: Anwenden und anschließendes Rückgängigmachen ergibt wieder exakt das Ausgangsdokument. Prüfe das zusätzlich mit zufällig erzeugten Befehlsfolgen.
- Für jedes Dateiformat: Schreiben und erneutes Lesen ergibt dasselbe Dokument. Für BPMN und ArchiMate zusätzlich mit Beispieldateien aus den Referenzwerkzeugen.
- Für Layouts: Knoten überlappen sich nicht, Kanten laufen nicht durch fremde Knoten.
- Für die Stilkaskade: Jede Stufe überschreibt nur, was sie setzt.

Wenn ein Test fehlschlägt, behebe die Ursache im Code. Einen Test abzuschwächen oder zu entfernen, damit er durchläuft, ist keine Lösung; wenn ein Test selbst falsch ist, begründe die Änderung im Commit.

Sieh dir die Oberfläche an, wenn dir ein Browser- oder Bildschirmfoto-Werkzeug zur Verfügung steht, und beurteile Abstände, Ausrichtung und Lesbarkeit kritisch.

**Usability gehört zu jedem Meilenstein.** Dass eine Funktion funktioniert, heißt nicht, dass man sie findet. Prüfe jede neue Funktion aus Sicht eines Nutzers, der keine Tastenkürzel kennt: Gibt es auf der Map oder in der Werkzeugleiste einen sichtbaren Weg dorthin? Ist sie über ⌘K und über das Kontextmenü erreichbar, wo das passt? Bewerte nach den 10 Heuristiken von Nielsen, behebe Befunde ab Schweregrad 2 sofort und führe alle Befunde in `docs/USABILITY.md`. Beurteile Darstellungen immer mit realistischen Daten (z. B. `scripts/layout_gallery.py`), nicht nur mit kleinen Beispielen: Ein Test, der nur „keine Überschneidung“ prüft, sagt nichts über Lesbarkeit. Für eine unabhängige Bewertung gibt es den UX-Experten: `python3 scripts/ux_audit.py` sammelt Bildschirmfotos und Messwerte nach `ux/out/`, ein Unteragent mit dem Auftrag aus `ux/EXPERT.md` schreibt daraus `ux/out/REVIEW.md`. Lass ihn nach größeren Änderungen an der Oberfläche laufen und übernimm seine Befunde in `docs/USABILITY.md`. Wenn du etwas nicht ausführen oder ansehen konntest (zum Beispiel die Kameraaufnahme oder ein anderes Betriebssystem), schreibe das ausdrücklich in `docs/PROGRESS.md`. Eine ehrliche Angabe „umgesetzt, aber nicht geprüft" ist wertvoller als eine Erfolgsmeldung, die sich später als falsch herausstellt.

Wenn du Teilaufgaben an Unteragenten abgibst, gib ihnen den nötigen Zusammenhang vollständig mit: das Ziel, die betroffenen Dateien, die geltenden Architekturregeln aus Abschnitt 3 und woran du das Ergebnis misst. Prüfe ihr Ergebnis selbst, bevor du es übernimmst.

## 5. Qualitätsanspruch an die Bedienung

- Jede häufige Aktion hat ein Tastaturkürzel, und es gibt eine Befehlspalette (Strg/Cmd+K), über die alle Aktionen per Texteingabe erreichbar sind.
- Rückgängig funktioniert für alles, auch für Formatierung, Layoutwechsel und das Löschen von Medien.
- Die Formatierungsleiste zeigt immer die Eigenschaften der aktuellen Auswahl. Bei Mehrfachauswahl mit unterschiedlichen Werten zeigt sie das an, statt einen der Werte vorzutäuschen.
- Hilfslinien und Einrasten beim Verschieben, gleichmäßiges Verteilen und Ausrichten mehrerer Objekte.
- Animationen sind kurz und dienen der Orientierung (etwa beim Umlayouten); sie lassen sich abschalten.
- Fehlermeldungen sagen, was passiert ist und was der Nutzer tun kann. Eine nicht lesbare Datei darf die App nicht zum Absturz bringen.
- Das Standardaussehen eines neuen Dokuments ist ohne jede Nacharbeit vorzeigbar.

## 6. Abgrenzung

Nicht Teil dieses Auftrags sind: gleichzeitiges Bearbeiten durch mehrere Personen, Cloud-Synchronisation, mobile Apps, die Ausführung von BPMN-Prozessen und automatische Transkription von Aufnahmen. Lege die Architektur so an, dass diese Dinge später möglich bleiben, aber baue nichts davon.

## 7. Lizenz und Rechte

Diese Datei ist eine Arbeitsanweisung des Rechteinhabers an seine Entwicklungswerkzeuge. Sie räumt niemandem Rechte ein und ändert nichts an der Lizenz. Maßgeblich ist allein `LICENSE.md`.

- **Rechteinhaber und Lizenz.** Das Projekt gehört Michael Kupermann und steht unter der PolyForm Noncommercial License 1.0.0. Kommerzielle Lizenzen vergibt nur er. Er legt die Anforderungen fest, trifft die Entscheidungen (in `docs/DECISIONS.md` als Vorgabe des Auftraggebers vermerkt), nimmt die Ergebnisse ab und veröffentlicht. Du arbeitest in seinem Auftrag.
- **Lizenz nicht ändern.** Ändere weder `LICENSE.md` noch die Lizenzangaben in `Cargo.toml` und `ui/package.json` noch den Hinweis „Required Notice“. Schlage Änderungen vor, statt sie vorzunehmen.
- **Kein fremder Code ohne Prüfung.** Übernimm keinen Code aus anderen Projekten, auch nicht in Auszügen, wenn dessen Lizenz die kommerzielle Lizenzierung des Projekts verhindert (GPL, AGPL, LGPL, Lizenzen mit Verbot kommerzieller Nutzung, Code ohne Lizenz). Ideen und bekannte Verfahren sind erlaubt und werden neu geschrieben. Nenne die Quelle eines Verfahrens in `docs/DECISIONS.md`.
- **Abhängigkeiten.** Eine neue Bibliothek oder Schrift braucht eine Lizenz aus der Liste in `about.toml` bzw. `scripts/release_check.py`. Alles andere ist eine Entscheidung des Auftraggebers. Nach jeder Änderung an den Abhängigkeiten `python3 scripts/third_party_licenses.py` ausführen und `THIRD-PARTY-LICENSES.md` mit committen. Die Datei und `LICENSE.md` gehören in jedes Installationspaket.
- **Keine Beiträge Dritter.** Übernimm keine Pull Requests, Patches oder Codebeiträge von anderen Personen in das Projekt, solange der Auftraggeber das nicht ausdrücklich für diesen Beitrag freigibt. Der Grund steht in `CONTRIBUTING.md`.
- **Marken.** ArchiMate, TOGAF und BPMN sind Marken ihrer Inhaber. Verwende die Namen nur, um Notation und Dateiformat zu bezeichnen. Übernimm keine Logos, keine Texte und keine Abbildungen aus den Spezifikationen. Behaupte keine Zertifizierung oder Konformität, die nicht geprüft wurde.
- **Mitgelieferte Inhalte.** Beispiele, Vorlagen, Symbole und Bilder im Projekt sind selbst erstellt oder haben eine Lizenz, die in `docs/THIRD-PARTY.md` steht.

Zu Beginn jeder Sitzung: `docs/PROGRESS.md`, `docs/DECISIONS.md`, `docs/CLAUDE_MEMORY.md` und `git log --oneline -20` lesen, dann beim nächsten offenen Punkt weitermachen.
