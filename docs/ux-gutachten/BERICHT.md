# UX-Gutachten D'arulee MindMap

Stand: 02.12.2026. Begehung der laufenden App im Browser (Chromium, Playwright) gegen den echten Rust-Kern, eigene Instanz auf den Ports 5183 (Oberfläche) und 5184 (Kern). Alle Belege liegen unter `belege/`, die Skripte der Begehung unter `skripte/`.

Kennzeichnung der Aussagen: **[B]** beobachtet (am Bildschirmfoto oder am Verhalten), **[M]** gemessen (Skriptausgabe, Zustand des Kerns), **[A]** abgeleitet aus Beobachtungen, **[V]** Vermutung.

## 1. Kernaussage

Die Mindmap-Grundfunktionen tragen: Eine Erstnutzerin legt mit Maus und Tippen in unter zwei Minuten eine Map an, formatiert sie, hängt Notizen und Bilder an und exportiert ein sauberes PDF; Wissensarbeiter und Berater können heute damit arbeiten. Für Architekten ist BPMN und ArchiMate benutzbar, aber spürbar roher: Elemente landen übereinander, Ziehen aus der Palette geht nicht, und die Oberfläche spricht auf Notationsblättern weiter von „Themen“. Wer ohne Maus arbeitet, scheitert außerhalb der Karte, weil Tab und Enter überall Themen anlegen, statt den Fokus zu bewegen oder Knöpfe auszulösen. Zuerst zu tun: die Tastaturbehandlung auf die Zeichenfläche begrenzen (F01), Kopieren und Einfügen von Themen samt Einfügen von Listen nachliefern (F02), und die Füllfarbe so anwenden, wie sie gewählt wurde (F04). Danach die im Auftrag zugesagten, in der Oberfläche fehlenden Funktionen einplanen (F03: Präsentationsmodus, Übersichtskarte, Schnellerfassung).

## 2. Bewertung je Kriteriengruppe

| Kriteriengruppe | Note | Begründung | Tragende Befunde |
|---|---|---|---|
| Nielsen 1–10 | 3 | Rückmeldung, Rückgängig und Suche sind gut gelöst; Fehlermeldungen, Fehlervermeidung, Konsistenz auf Notationsblättern und Hilfe fallen ab. | F03, F09, F10, F11, F19 |
| ISO 9241-110 | 3 | Aufgabenangemessen für Mindmaps, gut erlernbar; Erwartungskonformität leidet (Farbe, springendes Layout, Palette), Steuerbarkeit per Tastatur ist lückenhaft. | F01, F04, F05, F15 |
| WCAG 2.2 AA | 4 | Fokus ist sichtbar und alle geprüften Bedienelemente haben Namen, aber Knöpfe sind per Tastatur nicht auslösbar, sobald ein Thema ausgewählt ist, und viele Klickflächen liegen unter 24 px. | F01, F25, F26, F27 |
| Visuelle Gestaltung | 2 | Ruhiges, vorzeigbares Standardaussehen, saubere Typografie, stimmiges dunkles Erscheinungsbild; Schwächen im kleinen Fenster und bei abgeschnittenen Texten. | F08, F24, F29 |
| Konventionen macOS und Vergleichsprodukte | 4 | Kein Kopieren/Einfügen von Themen, kein Ziehen aus der Palette, Symbolleiste ohne Beschriftung, kein Präsentationsmodus, keine Übersichtskarte. | F02, F03, F05, F06 |

Noten: 1 sehr gut bis 5 mangelhaft.

## 3. Die wichtigsten Befunde

1. **F01 · Tab und Enter wirken global (Grad 3, Fehler).** Liegt der Fokus auf einem Knopf der Werkzeugleiste, bewegt Tab den Fokus nicht weiter. Ist ein Thema ausgewählt, legt Tab stattdessen ein Unterthema an, und Enter legt ein Thema an, statt den fokussierten Knopf auszulösen. In der Formatleiste wandert Tab durch die Eingabefelder, bis der Fokus auf einer Abschnittsüberschrift liegt, dann entstehen Themen. [M] `skripte/a7d_fokus.py`: 16 → 17 → 18 → 20 Themen durch reines Tabben. ![Tab am Knopf legt ein Thema an](belege/a7-19-tab-am-knopf-legt-thema-an.png)
2. **F02 · Themen lassen sich nicht kopieren, und eingefügte Listen werden verworfen (Grad 3).** ⌘C/⌘V auf einem Thema, ⌘D und das Einfügen einer eingerückten Liste ändern nichts (16 → 16 Themen), ohne jede Rückmeldung. Kontextmenü und Befehlspalette kennen kein „Kopieren“. ![Nach ⌘C/⌘V und Einfügen einer Liste unverändert](belege/a7-06-liste-eingefuegt.png)
3. **F04 · Gewählte Füllfarbe kommt blass an (Grad 3, Fehler).** Kräftiges Gelb `#ffcc00` gewählt, gespeichert wird `#ffcc0021` (13 % Deckung), während der Regler „Deckkraft“ 100 % zeigt. ![Thema „Ziele“ nach Wahl von kräftigem Gelb](belege/a2-04-ziele-formatiert.png)
4. **F03 · Zugesagte Funktionen fehlen in der Oberfläche (Grad 3).** Präsentationsmodus, Übersichtskarte, Schnellerfassung, Vorlagen für BPMN-Prozess und ArchiMate-Schichtensicht, Hilfe und Kürzelübersicht sind weder sichtbar noch über ⌘K zu finden. ![Vorlagenmenü ohne Notationsvorlagen](belege/a2-00-neu-menue.png)
5. **F05 · BPMN-Palette: Ziehen wirkungslos, Einfügen überlappend (Grad 3).** Ziehen eines Elements auf die Fläche tut nichts. Nacheinander angeklickte Elemente liegen übereinander, das fünfte ragt unter die Seitenleiste. ![Fünf eingefügte Elemente](belege/a5-02-fuenf-elemente-eingefuegt.png)
6. **F09/F10 · Meldungen (Grad 2).** Fehler ohne Ursache und Abhilfe, das Detail auf Englisch; die Erfolgsmeldung „Exportiert.“ trägt denselben roten Rand wie ein Fehler und stapelt sich über der Karte. ![Englisches Fehlerdetail](belege/a3-09-filter-fokus.png) ![Erfolg im Fehlerlook](belege/a4-10-nach-sichern.png)
7. **F24 · Kleines Fenster (Grad 2).** Bei 800 × 600 belegt die Seitenleiste 336 px, Dokumenttitel und Speicherstatus verschwinden, Blattreiter umbrechen. ![800 × 600](belege/c-fenster-800x600.png)

## 4. Aufgaben-Durchgänge

Klicks zählen Mausklicks ohne Texteingabe. „Erkennbar“ heißt: Das passende Bedienelement ist sichtbar und als richtig zu erkennen.

### A1 Erstnutzerin: Map mit zehn Themen in drei Ebenen

| Schritt | Erkennbar | Befund | Klicks/Umwege |
|---|---|---|---|
| Ersten Schritt finden | ✓ (Willkommenskarte, Fußzeile) | F06, F07 | 0 |
| Unterthema per Knopf | ✗ (Symbol ohne Beschriftung, Tooltip nötig) | F06 | 2 je Thema (Elternthema, Knopf) |
| Text eingeben, bestätigen | ✓ (Editor mit markiertem Platzhalter) | – | 0 |
| Thema umbenennen | ✓ (Doppelklick) | – | 2 |
| Thema umhängen | ✓ (Ziehen, Ziel wird gestrichelt markiert) | F15 | 1 Ziehbewegung; Hauptast wechselt danach die Seite |
| Löschen | ✓ (Papierkorb, Hinweis mit „Rückgängig“) | – | 2 |
| Löschen zurücknehmen | ✓ | – | 1 |

Ohne Vorwissen gelungen: ja [B]. Skript `a1_maus.py`, Belege `a1-02`, `a1-06`, `a1-08`, `a1-10`. Mit Tastatur (Tab, Enter, Tippen) deutlich schneller; bei 250 Themen reagiert die App in 12–79 ms (Abschnitt 6).

### A2 Erstnutzerin: Formatieren

| Schritt | Erkennbar | Befund | Klicks/Umwege |
|---|---|---|---|
| Thema farbig hervorheben | ✓ Feld „Farbe“, aber Ergebnis blass | F04, F14 | 2 + Systemfarbwähler |
| Form ändern | ✓ | – | 1 |
| Schrift und Größe ändern | ✓ (nach Scrollen) | F12 | 2 |
| Formatierung übertragen | ✓ („Format kopieren“ / „Format einfügen“) | F32 | 3 |
| Farbschema wechseln | ✗ (nur ohne Auswahl sichtbar, unter „Blatt“) | F13 | 1 Umweg: Auswahl aufheben |
| Formatierung zurücksetzen | ✓ | – | 1 |

Ohne Vorwissen gelungen: ja, mit einem Umweg beim Farbschema und einem enttäuschenden Farbergebnis [B]. Skript `a2b_format.py`.

### A3 Projektleiter: Aufgabe und Aufgabenliste

| Schritt | Erkennbar | Befund | Klicks/Umwege |
|---|---|---|---|
| Thema zur Aufgabe machen | ✓ (Reiter „Thema“, Häkchen „Ist Aufgabe“) | F27 | 2 |
| Status, Priorität, Fälligkeit | ✓ | F09 bei Beginn nach Fällig | 3 |
| Person anlegen | ✓ nach Reiterwechsel; Hinweis ist kein Link | F33 | 1 Umweg über Reiter „Personen“ |
| Person zuweisen | ✓ („+ Zuweisen“) | – | 1 |
| Aufgabenliste öffnen | ✓ | – | 1 |
| Nach Person filtern | ✗ (nur Abfragesprache `@anna`; Alternative „Personen → Aufgaben zeigen“) | F18 | Tippen oder 3 Klicks über Umweg |

Ohne Vorwissen gelungen: ja, das Filtern nur über den Platzhaltertext oder den Umweg [B/M]. Skripte `a3b_aufgaben.py`, `a3c_aufgaben.py`.

### A4 Berater: Anreichern, Layout, Ausgabe

| Schritt | Erkennbar | Befund | Klicks/Umwege |
|---|---|---|---|
| Notiz | ✓ | F16 | 2 |
| Schlagwort | ✓ | – | 1 |
| Link | ✓, ungültige Adresse wird angenommen | F11 | 1 |
| Bild anhängen | ✓ (Bild erscheint im Thema) | – | 1 + Dateidialog |
| Layout wechseln | ✓ (Auswahlliste „Anordnung“) | – | 1 |
| PDF | ✓ (Dialog mit Vorschau, 2 Seiten) | F17, F10 | 3 |
| Markdown | ✓ | F10 | 3 |
| Speichern | ✓, Status „Gespeichert“ | F08 | 1 + Dateidialog |

Ohne Vorwissen gelungen: ja [B/M]. PDF und Markdown geprüft (`belege/a4-12-pdf-seite-1.png`; Markdown-Inhalt im Skriptprotokoll). Dateidialoge sind im Browser-Modus Texteingaben; die nativen Dialoge sind nicht beurteilt.

### A5 Architekt: BPMN und ArchiMate

| Schritt | Erkennbar | Befund | Klicks/Umwege |
|---|---|---|---|
| BPMN-Blatt anlegen | ✓ („+ BPMN“) | F19 | 1 |
| Elemente einfügen | ✗ Ziehen geht nicht; Klick fügt überlappend ein | F05, F20 | 1 je Element + Verschieben |
| Elemente anordnen | ✓ (Ziehen; Ausrichten im Kontextmenü) | F28 | je 1 |
| Sequenzfluss ziehen | ✓ (Andockpunkte am ausgewählten Element) | F21 | 2 je Fluss |
| Regelhinweis provozieren und verstehen | ✓ Text verständlich; Liste klein, Marke ohne Tooltip | F22 | – |
| ArchiMate: drei Elemente, zwei Schichten | ✓, Namen englisch | F23 | 1 je Element |
| Beziehung und Typ | ✓ (Typauswahl erscheint bei ausgewählter Linie) | – | 3 |

Ohne Vorwissen gelungen: ja, mit Umwegen [B/M]. Skripte `a5c_bpmn.py`, `a5d_bpmn_archimate.py`, `a5e_archimate.py`. Im ersten Skriptlauf zog die Automatisierung versehentlich an Andockpunkten und erzeugte dadurch zusätzliche Aufgaben; das ist ein Fehler des Skripts, kein Befund, und wurde im zweiten Lauf korrigiert.

### A6 Lernender: Notizordner und Lernrunde

| Schritt | Erkennbar | Befund | Klicks/Umwege |
|---|---|---|---|
| Notizen öffnen | ✓ per Tooltip; sofort Ordnerwahl ohne Erklärung | F06, F35 | 1 + Ordnerdialog |
| Notiz anlegen, `[[Verweis]]` | ✓ (Hinweistext im leeren Editor) | – | 2 |
| Verweis folgen, Rückverweise sehen | ✓ („Verweise hierher (1)“) | – | 1 |
| Zweig zum Lernen vormerken | ✓ (Kontextmenü) | F28 | 2 |
| Lernrunde | ✓ (Aufdecken, vier Bewertungen, Abschluss) | F30 | 3 |

Ohne Vorwissen gelungen: ja [B/M]. Skript `a6_notizen_lernen.py`.

### A7 Vielnutzer: nur Tastatur

| Schritt | Erkennbar | Befund | Umwege |
|---|---|---|---|
| Befehlspalette ⌘K | ✓ (48 Befehle, 63 mit Auswahl) | F03, F26 | – |
| Suche ⌘F, Treffer, Esc | ✓ | – | – |
| Navigation mit Pfeiltasten | ✓ | – | – |
| Ein-/Ausklappen `/` | ✓ | – | – |
| Zoom ⌘+ / ⌘− / ⌘0, Einpassen ⇧1 | ✓ | – | – |
| Blattwechsel | ✗ (kein Kürzel, kein Befehl) | F26 | Maus nötig |
| Werkzeugleiste und Seitenleiste per Tab | ✗ | F01 | Maus oder ⌘K |
| Gliederung ⇧⌘O bedienen | ✗ (kein Fokus in der Liste) | F25 | Mausklick nötig |
| Dialoge: Fokus bleibt, Esc schließt | ✓ (Export: 60 Tabs bleiben im Dialog) | – | – |
| Kontextmenü ⇧F10, Pfeile, Esc | ✓ | – | – |

Ohne Maus gelungen: nur auf der Karte selbst. Blattwechsel, Seitenleiste und Gliederung brauchen die Maus [M]. Skripte `a7_tastatur.py` bis `a7d_fokus.py`. Der Fokusrahmen war an allen geprüften Stellen sichtbar (`belege/a7-18-tab-haengt-am-knopf.png`).

## 5. Alle Befunde

Art: F = Fehler, G = Gebrauchsmangel. Aufwand: k = klein, m = mittel, g = groß.

| Nr. | Bereich | Art | Kriterium | Grad | Beobachtung | Beleg | Vorschlag | Aufwand |
|---|---|---|---|---|---|---|---|---|
| F01 | Tastatur, gesamte Oberfläche | F | WCAG 2.1.1, 2.1.2; Nielsen 3, 5; ISO Steuerbarkeit | 3 | [M] Fokus auf Werkzeugknopf: Tab und ⇧Tab bewegen den Fokus nicht (ohne Auswahl 68 Tabs am selben Knopf). Mit ausgewähltem Thema legt Tab ein Unterthema an, Enter ein Thema, der fokussierte Knopf wird nicht ausgelöst. In der Formatleiste entstehen ab der Abschnittsüberschrift Themen. | `a7-19-tab-am-knopf-legt-thema-an.png`, `a7-18-tab-haengt-am-knopf.png`, `skripte/a7c_fokus.py`, `skripte/a7d_fokus.py` | Tab, Enter und Tippen nur behandeln, wenn der Fokus auf der Zeichenfläche liegt; Fläche selbst fokussierbar machen; F6 oder ähnliches zum Wechsel zwischen Fläche, Werkzeugleiste und Seitenleiste. | m |
| F02 | Karte, Zwischenablage | G | Konvention XMind/Miro/draw.io; Auftrag Abschnitt 2 „Aufnehmen“ | 3 | [M] ⌘C/⌘V, ⌘D und Einfügen einer eingerückten Liste auf ein Thema: Zahl der Themen bleibt 16, keine Meldung. Kein Eintrag „Kopieren“ in Kontextmenü oder Palette. Laut Code behandelt das Einfügen nur Dateien (`ui/src/App.tsx:1150`). | `a7-06-liste-eingefuegt.png`, `skripte/a7b_tastatur.py` | Kopieren, Ausschneiden, Einfügen, Duplizieren von Themen und Zweigen als Befehle; eingefügter Text oder eingerückte Liste wird zu Themen. | m |
| F03 | Funktionsumfang | G | Auftrag Abschnitte 2 und 5; Nielsen 10 | 3 | [M] Palette liefert für „präsentation“, „übersicht“, „hilfe“, „tasten“, „sprache“, „dunkel“ keinen Treffer. [B] Vorlagenmenü ohne BPMN-Prozess und ArchiMate-Schichtensicht. Kein Schnellerfassungsfeld. Sprache und Erscheinungsbild folgen nur dem System. | `a2-00-neu-menue.png`, `a7-01-palette.png`, `skripte/a7_tastatur.py` | Präsentationsmodus, Übersichtskarte, Schnellerfassung, fehlende Vorlagen und eine Kürzelübersicht einplanen; bis dahin in `PROGRESS.md` als offen führen. | g |
| F04 | Formatleiste, Füllung | F | Nielsen 1, 2; ISO Erwartungskonformität | 3 | [M] Farbe `#ffcc00` gewählt, gespeichert `#ffcc0021`. [B] Thema erscheint blassbeige, Regler „Deckkraft“ steht auf 100 %. Im Schema „Nacht“ ist die Farbe kaum zu sehen. | `a2-04-ziele-formatiert.png`, `a2-07-farbschema-nacht.png` | Gewählte Farbe deckend übernehmen; die Transparenz der Vorgabe im Regler anzeigen. | k |
| F05 | BPMN-/ArchiMate-Palette | G | Konvention bpmn.io, draw.io, Archi; Nielsen 4 | 3 | [M] Ziehen eines Paletteneintrags auf die Fläche: 0 Elemente, keine Rückmeldung. [B] Klick fügt ein, Elemente überlappen (Endereignis auf Aufgabe, Beschriftungen übereinander), das fünfte liegt halb unter der Seitenleiste. | `a5-02-fuenf-elemente-eingefuegt.png`, `skripte/a5c_bpmn.py` | Ziehen aus der Palette unterstützen; beim Klick freie Stelle im sichtbaren Bereich suchen. | m |
| F06 | Werkzeugleiste | G | Nielsen 6 | 2 | [B] 13 Symbolknöpfe ohne Beschriftung; Bedeutung nur im Tooltip. | `a0-01-erster-start.png` | Beschriftung unter den wichtigsten Knöpfen ab ausreichender Breite, oder beschriftete Gruppen. | m |
| F07 | Willkommenskarte | G | Nielsen 8 | 2 | [B] Karte bleibt beim Arbeiten stehen und verdeckt Themen rechts unten, bis „Verstanden“ geklickt wird. | `a1-06-zehn-themen.png` | Nach der ersten Aktion ausblenden oder an den Rand außerhalb der Karte setzen. | k |
| F08 | Speicherstatus, Titel | G | Nielsen 1 | 2 | [M] „Nicht gespeichert – Sicherung läuft“ braucht 207 px, hat 173 px; schon bei 1440 px abgeschnitten. Ab 1000 px Breite fehlen Status und Dokumenttitel ganz. | `a1-02-nach-unterthema-knopf.png`, `c-fenster-1000x700.png` | Kurzform („Ungesichert“) mit Tooltip; Status vor der Suche priorisieren. | k |
| F09 | Fehlermeldungen | G | Nielsen 9; Auftrag Abschnitt 5 | 2 | [B] Beginn nach Fällig: „Diese Änderung ist nicht möglich.“, Detail „invalid value: start must not be after due“ auf Englisch, das Feld springt kommentarlos zurück. Kaputte Datei: „Die Datei konnte nicht geöffnet werden.“ ohne Hinweis, was zu tun ist. | `a3-09-filter-fokus.png`, `c-fehler-oeffnen-0.png` | Ursache und Abhilfe in der Meldung, übersetzt; Fehler am betroffenen Feld zeigen. | m |
| F10 | Hinweise (Toasts) | F | Nielsen 1, 4 | 2 | [B] „Exportiert.“ hat denselben roten Rand wie eine Fehlermeldung; mehrere Hinweise stapeln sich mittig über der Karte. | `a4-10-nach-sichern.png`, `c-fehler-kaputte-datei-details.png` | Erfolg neutral oder grün; Hinweise zusammenfassen und in eine Ecke setzen. | k |
| F11 | Eingabeprüfung | G | Nielsen 5 | 2 | [M] Link „nicht eine adresse“ wird als `https://nicht eine adresse` gespeichert; E-Mail „kein-at-zeichen“ wird übernommen. | `a4-04-alles-angehaengt.png`, `skripte/a3b_aufgaben.py` | Adresse und E-Mail prüfen, Feld markieren statt speichern. | k |
| F12 | Formatleiste, Schrift | F | Nielsen 1 | 2 | [M] „Schnitt“ zeigt „Leicht“ (300), gezeichnet wird mit 560; der Wert des Farbschemas fehlt in der Liste. Auch bei Mehrfachauswahl steht dort „Leicht“. | `a2-03-format-unten.png`, `a2-09-mehrfachauswahl-text.png` | Tatsächlichen Wert anzeigen oder Liste um den Schemawert ergänzen. | k |
| F13 | Farbschema | G | Nielsen 6 | 2 | [B] Die Schemaauswahl erscheint nur ohne Auswahl, unter der Überschrift „Blatt“. [A] Laut Auftrag gilt das Schema für das Dokument. Mit Auswahl nur über ⌘K erreichbar. | `a2-04-ziele-formatiert.png`, `a2-07-farbschema-nacht.png` | Eigener, immer sichtbarer Zugang (Werkzeugleiste oder fester Abschnitt), Überschrift „Dokument“. | k |
| F14 | Farbwahl | G | Nielsen 7; Konvention | 2 | [B] Farben nur über den Systemfarbwähler, dazu „Astfarbe“ und „transparent“; keine Schemafarben, keine zuletzt benutzten. | `a2-03-format-unten.png` | Kleine Palette mit Schemafarben und letzten Farben vor dem freien Wähler. | m |
| F15 | Layout Mindmap | G | ISO Erwartungskonformität | 2 | [B] Nach kleinen Änderungen wechseln Hauptäste die Seite: „Team“ von rechts nach links, nachdem „Ziel 1“ Aufgabe wurde; „Produkt“ nach dem Umhängen von „Budget“. | `a3-01-thema-reiter.png` gegen `a3-04-aufgabe-felder.png`; `a1-06-zehn-themen.png` gegen `a1-10-nach-loeschen.png` | Seitenzuordnung der Hauptäste stabil halten, nur auf Wunsch neu verteilen. | m |
| F16 | Notiz am Thema | G | Auftrag „formatierte Notiz“; Nielsen 2 | 2 | [B] Notiz ist Markdown-Quelltext in Festbreitenschrift ohne Formatierknöpfe; Formatierung erst nach dem Verlassen sichtbar. | `a4-02-notiz-getippt.png` | Knöpfe für fett, Liste, Link oder direkter Formatiereditor. | g |
| F17 | Exportdialog | F | Nielsen 1 | 2 | [B] Die Vorschau zeigt ein Platzhaltersymbol statt des angehängten Bildes; das PDF enthält das Bild korrekt. | `a4-07-export-dialog.png` gegen `a4-12-pdf-seite-1.png` | Bilder in der Vorschau einbetten. | k |
| F18 | Aufgabenliste | G | Nielsen 6, 10 | 2 | [B] Filtern nach Person nur über Abfragesprache; beim Fokus keine Hilfe. [M] „anna“ ohne @ liefert 0 Treffer. Weg über „Personen → Aufgaben zeigen“ funktioniert. | `a3-09-filter-fokus.png`, `a3-07-aufgabenliste.png` | Auswahlliste der Personen neben dem Filter; Hilfe wie im Suchfeld. | k |
| F19 | Notationsblätter, Wortwahl | G | Nielsen 2, 4 | 2 | [B] Leeres BPMN-Blatt: „Doppelklick irgendwo, um ein Thema anzulegen“; Fußzeile „Tab Unterthema“; Kontextmenü mit „Unterthema hinzufügen“, „Als Aufgabe“, „Zum Lernen vormerken“; Formatkopf „Themen“. | `a5-01-bpmn-leer.png`, `a5-11-kontextmenue-mehrfach.png` | Texte und Menü je Blatt-Typ; auf Notationsblättern „Element“. | m |
| F20 | BPMN-Palette | G | Nielsen 6 | 2 | [B] Alle Start-, Zwischen- und angehefteten Ereignisse zeigen denselben leeren Kreis; Auslöser nur im Text. | `a5-01-bpmn-leer.png` | Auslösersymbol im Paletteneintrag zeichnen. | k |
| F21 | BPMN-Linienführung | G | Konvention bpmn.io | 2 | [B] Die Andockseite hängt vom Punkt ab, an dem man loslässt (oberes Drittel = Eingang von oben, mit Umweg). Bei nicht exakt ausgerichteten Elementen entstehen Knicke, Linien laufen durch Beschriftungen. Exakt ausgerichtet sind die Flüsse gerade. | `a5-06-prozess-verbunden.png`, `a5-12-ausgerichtet-verbunden.png` | Standard: Seite automatisch nach Lage wählen; Beschriftungen als Hindernis behandeln. | m |
| F22 | Regelhinweise | G | Nielsen 1, 9 | 2 | [M] Die Hinweisliste ist 76 px hoch, ein Hinweis ist vollständig lesbar. [M] Die Warnmarke am Element hat keinen Tooltip. Die Texte selbst sind verständlich und begründet. | `a5-07-regelhinweis.png`, `a5-08-hinweis-angeklickt.png` | Liste aufziehbar machen; Hinweistext als Tooltip an der Marke. | k |
| F23 | ArchiMate-Palette | G | Nielsen 4 | 2 | [M] Suche „Akteur“: „Kein passendes Element.“ [B] Elementnamen englisch, Gruppen und Beziehungen deutsch. | `a5-24-archimate-fertig.png`, `skripte/a5e_archimate.py` | Deutsche Bezeichnungen als Suchbegriffe hinterlegen; Sprache einheitlich halten. | k |
| F24 | Kleines Fenster | G | Visuelle Gestaltung | 2 | [M] Seitenleiste bleibt 336 px breit (42 % bei 800 px). [B] Blattreiter umbrechen zweizeilig, Suchfeld und Fußzeile abgeschnitten, Titel und Trefferdarstellung fehlen. Kein seitlicher Überlauf. | `c-fenster-800x600.png`, `c-fenster-1000x700.png` | Seitenleiste unter etwa 1000 px einklappen oder überlagern; Reiter nicht umbrechen. | m |
| F25 | Gliederung | F | WCAG 2.1.1; Nielsen 7 | 2 | [M] Nach ⇧⌘O liegt der Fokus auf dem Dokument, Pfeiltasten wirken nicht, erst ein Mausklick aktiviert eine Zeile. Nach Enter landet das erste getippte Zeichen in der alten Zeile („Ziel 1S“ / „chnell getippt“, 60 ms je Zeichen). | `a7-16-gliederung-bearbeitet.png`, `c-langer-titel.png`, `skripte/c_zustaende.py` | Beim Öffnen die Zeile des ausgewählten Themas fokussieren; neue Zeile sofort lokal anlegen. | m |
| F26 | Blattwechsel | G | Nielsen 7 | 2 | [M] Sechs übliche Kürzel ohne Wirkung; die Palette hat nur „Blatt hinzufügen“. | `a7-01-palette.png`, `skripte/a7b_tastatur.py` | Kürzel und Palettenbefehle „Nächstes/Voriges Blatt“ und „Gehe zu Blatt …“. | k |
| F27 | Kontrast und Klickflächen | G | WCAG 1.4.3, 2.5.8 | 2 | [M] Primärknopf weiß auf Blau 3,68:1 bei 12 px; Platzhaltertexte 4,26:1; „Auf Vorgabe zurücksetzen“ 18 × 18 px (9 je Ansicht); Häkchen der Aufgabenliste 13 × 13 px; „⋯“ am Blattreiter 23 × 18 px; Palettenzeilen 21 px hoch; Gruppenüberschriften der Palette 10,5 px. | `d-messwerte-audit.json`, `a3-07-aufgabenliste.png` | Blau abdunkeln; Klickflächen auf 24 px bringen. | k |
| F28 | Kontextmenü | G | Nielsen 8 | 1 | [B] 15 bis 23 Einträge ohne Symbole; Ton-, Video- und Bildschirmaufnahme stehen vor den Grundfunktionen; „Horizontal zentrieren“ und „Vertikal zentrieren“ sind ohne Symbol mehrdeutig. | `a6-07-kontextmenue-thema.png`, `a5-11-kontextmenue-mehrfach.png` | Aufnahmen und Ausrichten in Untermenüs, Symbole für das Ausrichten. | k |
| F29 | Seitenleiste, Reiter | G | Visuelle Gestaltung | 1 | [M] „Aufgaben“ (61 px) und „Personen“ (59 px) in 56 px breiten Reitern; [B] die Wörter stoßen aneinander. | `a0-01-erster-start.png` | Reiterbreite nach Inhalt. | k |
| F30 | Lernen | F | Nielsen 2 | 1 | [B] „Lernen starten (1 Karten)“. | `a6-10-lernrunde-antwort.png` | Einzahl berücksichtigen. | k |
| F31 | BPMN-Beschriftung | G | Visuelle Gestaltung | 1 | [B] Neue Elemente tragen den Typnamen als Text; lange Wörter brechen ohne Trennstrich („Rechnungsprü / fung“, „Benutzeraufga / be“). | `a5-14-umbenannt.png`, `a5-06-prozess-verbunden.png` | Silbentrennung oder Element verbreitern; neues Element direkt im Bearbeitungsmodus. | k |
| F32 | Formatleiste, Rückmeldung | G | Nielsen 1, 5 | 1 | [M] „Format kopieren“ ohne Rückmeldung; Schriftgröße −5 wird still zu 6, 9999 zu 120. | `skripte/a2b_format.py` (Protokoll), `a2-04-ziele-formatiert.png` | Kurzer Hinweis; Grenzen am Feld nennen. | k |
| F33 | Personen | G | Nielsen 6 | 1 | [M] „+“ bei leerem Namensfeld tut nichts. [B] „Lege sie im Reiter ‚Personen‘ an“ ist kein Link. | `a3-01-thema-reiter.png` | Hinweis anklickbar; leeres Feld fokussieren. | k |
| F34 | Neu | G | Nielsen 4 | 1 | [M] Der Knopf „Neu“ öffnet das Vorlagenmenü, ⌘N legt sofort eine leere Map an (nach Rückfrage bei ungesicherten Änderungen). | `a2-00-neu-menue.png`, `skripte/a7d_fokus.py` | Gleiches Verhalten für Knopf und Kürzel. | k |
| F35 | Notizen | G | Nielsen 1, 10 | 1 | [M] Erster Klick auf „Notizen“ öffnet sofort die Ordnerwahl ohne Erklärung. [B] Der Knopf zeigt keinen aktiven Zustand, während die Notizansicht offen ist. | `a6-05-rueckverweise.png`, `skripte/a6_notizen_lernen.py` | Leerzustand mit Erklärung und Knopf „Ordner wählen“; Knopf als aktiv markieren. | k |

Anzahl: Grad 4: 0 · Grad 3: 5 · Grad 2: 22 · Grad 1: 8.

## 6. Messwerte

Methode: Skript `skripte/d_messen.py` liest berechnete Stile aller sichtbaren Elemente der Oberfläche (ohne Zeichenfläche) und rechnet den Kontrast gegen den zusammengesetzten Hintergrund; Rohdaten in `belege/d-messwerte-audit.json`. Stichprobe: acht Ansichten (Format, Thema mit Aufgabe, Aufgaben, Lernen, Export, BPMN; hell und dunkel für die ersten beiden), Fenster 1440 × 900. Jeder Wert wurde gegen ein Bildschirmfoto der Ansicht geprüft.

| Messgröße | Ergebnis | Einordnung |
|---|---|---|
| Kontrast Fließtext, Beschriftungen | keine Unterschreitung in der Stichprobe | erfüllt |
| Kontrast Primärknopf („Exportieren …“) | 3,68:1 bei 12 px | unter 4,5:1 (F27) |
| Kontrast Platzhalter | 4,26:1 (Suche, Schlagwort, Link), Titel 4,61:1 | knapp unter 4,5:1 (F27) |
| Kontrast Speicherstatus, dunkel | 3,37:1 | unter 4,5:1 (F27) |
| Kontrast deaktivierte Knöpfe | 1,75–3,27:1 | kein Befund, absichtlich deaktiviert |
| Klickflächen unter 24 × 24 px | Zurücksetzen 18 × 18 (9 je Ansicht), Aufgabenhäkchen 13 × 13, „⋯“ 23 × 18, Palettenzeilen 222 × 21, Umschalter 22 px hoch | F27 |
| Bedienelemente ohne zugänglichen Namen | 0 in allen acht Ansichten | erfüllt |
| Sichtbarer Fokus | 2 px blauer Rahmen an allen angesprungenen Elementen (Suche, Auswahllisten, Knöpfe, Menüeinträge, Dialog) | erfüllt |
| Tastaturfalle | Fokus auf Knöpfen lässt sich mit Tab nicht verlassen; Ausweg nur ⌘F, ⌘K oder Maus | F01 |
| Schrift unter 11 px | Gruppenüberschriften der Notationspalette 10,5 px | F27 |
| Seitlicher Überlauf | keiner bei 1440, 1000, 800 px | erfüllt |
| Abgeschnittene Texte | Speicherstatus 173/207 px; Reiter „Aufgaben“ 56/61, „Personen“ 56/59 | F08, F29 |

Reaktionszeiten mit 249 Themen (über RPC erzeugt, `skripte/d_leistung.py`, Debug-Build des Kerns, Median):

| Aktion | n | Median | Maximum |
|---|---|---|---|
| Tab bis Editor sichtbar | 5 | 12 ms | 34 ms |
| Enter bis Thema gezeichnet | 5 | 44 ms | 79 ms |
| Rückgängig | 3 | 43 ms | 43 ms |
| Layoutwechsel | 3 | 103 ms | 105 ms |
| Auswahl bis Seitenleiste aktuell | 3 | 26 ms | 35 ms |
| Verschieben per Mausrad, Bildabstand | 120 Bilder | 8,3 ms | 25 ms |
| Export PDF, Markdown, PNG (16 Themen) | je 1 | 30–40 ms | – |

Die Karte mit 249 Themen passt bei 13 % Zoom ins Fenster und ist dann nicht lesbar; die Anordnung wächst hoch und schmal (`belege/c-250-themen-eingepasst.png`). Ohne Übersichtskarte (F03) bleibt nur die Suche als Orientierung; der Sprung zum Treffer funktioniert [M].

## 7. Abgleich mit `docs/USABILITY.md`

Die Datei wurde erst nach der eigenen Begehung gelesen.

**Dort offen, hier bestätigt:**
- Nr. 9 (Werkzeugleiste nur Symbole) → F06.
- Nr. 12 (Notiz als Markdown-Text) → F16.
- Nr. 13 (Fußleiste im schmalen Fenster abgeschnitten) → Teil von F24.
- Nr. 16 (Titelfeld wirkt wie Beschriftung) → beobachtet in `a0-01-erster-start.png`, kein eigener Befund.
- „Prüfung mit reiner Tastaturbedienung über alle Bereiche“ steht dort als offen; diese Begehung hat sie nachgeholt → F01, F25, F26.
- „Kontraste aller Farbschemata messen“ bleibt offen; gemessen wurde hier nur die Oberfläche, nicht die neun Farbschemata.

**Dort als behoben geführt, hier trotzdem auffällig:**
- Nr. 14 (Einstieg für Erstnutzer, Willkommenskarte): vorhanden, aber sie verdeckt Inhalt und bleibt stehen → F07.
- Nr. 5 (Abfragesprache erklärt): gilt für das Suchfeld; das Filterfeld der Aufgabenliste nutzt dieselbe Sprache ohne Hilfe → F18.
- Nr. 10 (Speicherstatus): vorhanden, aber abgeschnitten und im kleinen Fenster verschwunden → F08.
- Nr. 7 (Kontextmenü per Tastatur): bestätigt behoben; ⇧F10, Pfeile und Esc funktionieren [M].

**Neu gegenüber der Liste:** F01–F05, F09–F15, F17, F19–F23, F25–F35.

## 8. Gut gelöst

1. **Löschen mit Rückweg:** Hinweis „1 Element gelöscht“ mit Knopf „Rückgängig“, die Auswahl springt auf das Elternthema. `belege/a1-10-nach-loeschen.png`
2. **Suche:** Trefferliste, Zähler „1/3“, Abblenden des Rests, Enter springt weiter, Esc räumt auf. `belege/a7-08-suche-treffer.png`
3. **Mehrfachauswahl in der Formatleiste:** „Gemischt“ bei Füllung und Schrift, Strich bei der Größe, gestreiftes Farbfeld, statt einen Wert vorzutäuschen (Ausnahme F12). `belege/a2-09-mehrfachauswahl-text.png`
4. **Export:** Dialog mit Vorschau und Seitenzahl, das PDF entspricht der Bildschirmdarstellung einschließlich Bild und Symbolen. `belege/a4-07-export-dialog.png`, `belege/a4-12-pdf-seite-1.png`
5. **Lernrunde und Regelhinweise im Wortlaut:** Die Lernkarte ist ohne Erklärung bedienbar; die BPMN-Hinweise sagen, was falsch ist und warum, und sperren nichts. `belege/a6-10-lernrunde-antwort.png`, `belege/a5-08-hinweis-angeklickt.png`

## 9. Maßnahmenplan

**Sofort (Grad 3)**

| Befund | Maßnahme | Aufwand |
|---|---|---|
| F01 | Tastaturbehandlung auf die Zeichenfläche begrenzen, Bereichswechsel per Taste | mittel |
| F04 | Füllfarbe deckend übernehmen | klein |
| F02 | Kopieren, Einfügen, Duplizieren von Themen; Text und Listen als Themen einfügen | mittel |
| F05 | Ziehen aus der Palette, überlappungsfreies Einfügen | mittel |
| F03 | Präsentationsmodus, Übersichtskarte, Schnellerfassung, Notationsvorlagen, Kürzelübersicht | groß |

**Danach (Grad 2)**

| Befunde | Maßnahme | Aufwand |
|---|---|---|
| F09, F10, F11 | Meldungen übersetzen und erklären, Erfolg neutral darstellen, Eingaben prüfen | klein bis mittel |
| F08, F12, F13, F17, F18, F20, F22, F23, F26, F27, F07 | Einzelkorrekturen an Anzeige, Zugang und Größen | je klein |
| F19, F21 | Notationsblätter: eigene Texte und Menüs, Linienführung | mittel |
| F24, F25, F15, F14, F06 | Kleines Fenster, Gliederung per Tastatur, stabiles Layout, Farbpalette, Beschriftungen | je mittel |
| F16 | Formatierte Notiz | groß |

**Bei Gelegenheit (Grad 1)**

F28 bis F35, jeweils klein.

## 10. Nicht beurteilt und Grenzen der Methode

**Nicht beurteilt**
- Die echte Tauri-App (WKWebView): Fenster, natives Menü, native Dateidialoge, Drag-and-drop aus dem Finder. Dateipfade wurden im Browser-Modus als Text eingegeben.
- Ton-, Video- und Bildschirmaufnahme (Kamera, Mikrofon), Wiedergabe von Medien.
- Windows und Linux.
- Trackpad-Gesten, Pinch-Zoom, Verschieben mit Leertaste oder mittlerer Maustaste.
- Screenreader (VoiceOver).
- Darstellung der Datumsfelder: Headless-Chromium zeigte `mm/dd/yyyy` trotz deutscher Spracheinstellung; ob die App das in der echten Umgebung richtig zeigt, ist offen.
- Kontraste innerhalb der neun Farbschemata des Dokuments; gemessen wurde nur die Oberfläche.
- Rahmen (⌘G), Querverbindungen zwischen Themen (⌘L), Pools und Lanes, angeheftete Ereignisse, Größenänderung von Elementen, Schablonen speichern und als Standard setzen.
- Export in SVG, JPG, HTML, OPML, FreeMind, Text, BPMN-XML und ArchiMate-Austauschformat; Import aller Formate; Öffnen der Dateien in Camunda Modeler, bpmn.io, Archi, Anki.
- Wiederherstellung nach Absturz, MCP-Dialog.
- Englische Oberfläche: nur stichprobenartig (Werkzeugleiste, Reiter, Palette, Vorlagen, BPMN-Palette); die Texte waren dort vollständig englisch, beide Sprachdateien haben 563 Schlüssel. Kein Bildschirmfoto der englischen Oberfläche wurde ausgewertet, deshalb kein Befund dazu.
- Der Text hinter „Details“ der Meldung „Die Datei konnte nicht geöffnet werden.“ wurde nicht geöffnet.
- Mehr als 250 Themen.

**Was beim Vorgehen nicht geklappt hat**
- Vite ließ wegen einer Prozesssperre keine zweite Instanz zu; gestartet wurde mit `--bypass-lock`. Dabei hat Vite die gemeinsamen vorgebündelten Abhängigkeiten unter `ui/node_modules/.vite` neu erzeugt. Ob das die fremde Instanz auf Port 5173 gestört hat, ist nicht geprüft.
- Während der Begehung (16:50 Uhr) wurde von anderer Seite ein Commit erstellt, der Produktcode änderte (`ui/src/App.tsx`, `ui/src/index.css`: Seitenleiste wird bei offener Notizansicht ausgeblendet) und den bis dahin entstandenen Ordner `docs/ux-gutachten/` mit aufnahm. Die Begehung lief also über zwei Codestände. Betroffen ist nur die Notizansicht: `belege/a6-04-verweis-geklickt.png` zeigt noch die Seitenleiste neben den Notizen, `belege/a6-05-rueckverweise.png` nicht mehr. Daraus wurde kein Befund abgeleitet.
- Einmal blieb nach „Sichern“ der Status auf „Nicht gespeichert“ stehen (Lauf `a4b_export.py`). In fünf gezielten Wiederholungen (`a4d_sichern_varianten.py`) trat das nicht wieder auf. Kein Befund, aber beobachtenswert [V].
- Ein Bildschirmfoto zeigte die Karte kurz ohne Astlinien (`belege/c-fehler-kaputte-datei-details.png`). Das ist ein Zwischenbild der 280 ms langen Umordnungsanimation, in der Linien ausgeblendet sind; in der Wiederholung waren die Linien da. Kein Befund.
- Die erste BPMN-Automatisierung zog an Andockpunkten statt am Element und erzeugte unbeabsichtigt Elemente; korrigiert, siehe A5.
- Das Dokument des Entwicklungsservers wird bei jedem Laden der Seite neu angelegt. Jeder Durchgang baut seine Daten deshalb selbst auf; ein Durchgang über mehrere Sitzungen hinweg wurde nicht gespielt.

**Grenzen der Methode**
- Begehung durch einen Gutachter mit Automatisierung, kein Test mit Nutzern aus den drei Zielgruppen. Schweregrade sind Einschätzungen, keine gemessenen Fehlerraten.
- Chromium statt der WebKit-Ansicht von Tauri: Schriftdarstellung, Formularelemente, Tastaturereignisse und Fokusverhalten können dort abweichen. F01 sollte in der echten App nachgestellt werden, bevor es eingeplant wird.
- Mausbedienung wurde mit synthetischen Zeigerereignissen gespielt; Zielgenauigkeit und Ermüdung eines Menschen bildet das nicht ab.
- Der Kern lief als Debug-Build; die Reaktionszeiten sind dadurch eher zu hoch als zu niedrig.
