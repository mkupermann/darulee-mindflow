# Usability-Gutachten D'arulee MindMap

Grundlage: 54 Bildschirmfotos in `ux/out/shots/` (alle 27 großen, 12 kleine angesehen), `ux/out/summary.md`, `ux/out/report.json`, `docs/USABILITY.md`. Stand der Belege: 02.12.2026. Es wurde kein Code gelesen oder geändert.

## 1. Gesamturteil

Im großen Fenster (1440×900) ist die Mindmap selbst aufgeräumt und lesbar, und die Kernwege (Thema anlegen, Notiz, Export, Lernen) sind auffindbar. Die App ist aber nicht veröffentlichungsreif: Die Tastaturmessung erreicht mit 45 × Tab kein einziges Bedienelement, der Speicherstatus ist in 26 Zuständen abgeschnitten und zweideutig, und im kleinen Fenster (1000×700) verschwinden Titel und Speicherstatus, während die Map auf 40 % schrumpft. Die Nebenbereiche Notizen, BPMN und ArchiMate behalten Werkzeugleiste, Fußleistenhilfe und Seitenleiste der Mindmap und geben dadurch falsche Hinweise. Es gibt keinen Befund mit Grad 4, aber 2 mit Grad 3 und 23 mit Grad 2.

| Kriteriengruppe | Note | Begründung |
|---|---|---|
| Nielsen-Heuristiken | 3 | Rückgängig, Suche und Befehlspalette sind da, aber Systemzustand (Speicherstatus), Selbsterklärung der Symbole und Fehlermeldung sind schwach. |
| ISO 9241-110 | 3 | Für die Mindmap aufgabenangemessen; Notizen und Diagramme sind nicht erwartungskonform, weil Hilfe und Werkzeuge der Mindmap stehen bleiben. |
| WCAG 2.2 AA | 4 | Tab erreicht laut Messung kein Bedienelement, alle Primärknöpfe haben 3,68:1, und bis zu 35 Klickflächen je Bereich sind kleiner als 24 px. |
| Visuelle Gestaltung | 3 | Im großen Fenster ruhig und konsistent; im kleinen Fenster umbrochene Blattreiter, abgeschnittene Hilfe und unlesbar kleine Map. |
| Aufgabenfluss | 3 | Alle drei Nutzer kommen ans Ziel, aber jeder an mindestens zwei Stellen nur über Tooltip, Rechtsklick oder Vorwissen. |

## 2. Die fünf wichtigsten Befunde

1. **Tab erreicht kein Bedienelement (Nr. 1, Grad 3).** Die Messung meldet „Fokus verloren (auf der Seite selbst): 45 mal“ bei 45 Tab-Drücken und eine leere Stationsliste (`report.json` → `keyboard.first-start`). Wer nur die Tastatur nutzt, kommt ab Start weder in die Werkzeugleiste noch in die Seitenleiste. Vorschlag: Tab nur dann als „Unterthema“ abfangen, wenn ein Thema gewählt ist und die Zeichenfläche den Fokus hat; sonst normale Fokusreihenfolge, zusätzlich F6 zum Wechsel zwischen Werkzeugleiste, Fläche, Seitenleiste und Blattleiste. Die Ursache ist nicht belegt (siehe „Nicht beurteilt“); der Messwert sollte zuerst in der echten App nachgeprüft werden.
2. **BPMN-Palette zeigt die wichtigsten Elemente nicht (Nr. 2, Grad 3).** In `21-bpmn-empty-l` stehen 24 Ereignisvarianten untereinander, „Aktivitäten“ beginnt erst an der Unterkante, Gateways sind gar nicht zu sehen; in `22-bpmn-process-l` und `22-bpmn-process-s` ist nicht einmal die Überschrift „Aktivitäten“ sichtbar. Der Berater, der einen Prozess skizzieren will, findet „Aufgabe“ und „Gateway“ nur durch Scrollen oder Suchen. Vorschlag: oben eine Gruppe „Häufig“ (Start, Aufgabe, Gateway, Ende, Pool/Lane), die Varianten einklappbar darunter.
3. **Speicherstatus abgeschnitten und zweideutig (Nr. 3, Grad 2, 26 Bereiche).** In allen Bildern ab `02-editing-topic-l` steht orange „Nicht gespeichert – Sicher…“; gemessen als abgeschnitten in 26 Bereichen. Der Rest liest sich wie „Sicher“, also das Gegenteil der Warnung, und es fehlt der nächste Schritt. Vorschlag: kurzer Text, der ganz passt („Noch keine Datei · Sicherung aktiv“), als Knopf, der „Sichern“ öffnet.
4. **Im kleinen Fenster ist die Map unlesbar (Nr. 5, Grad 2, alle kleinen Bilder mit Map).** In `03-map-s`, `05-details-s`, `08-learn-s` steht die Map bei 40 %, in `22-bpmn-process-s` das Diagramm bei 38 %; die Beschriftungen sind wenige Pixel hoch. Die Seitenleiste belegt etwa 335 von 1000 px, bei BPMN kommt die Palette mit etwa 230 px dazu. Vorschlag: unter etwa 1100 px Breite die Seitenleiste eingeklappt starten oder über die Fläche legen; beim Einpassen eine Untergrenze von etwa 70 % einhalten und stattdessen verschieben.
5. **Primärknöpfe und Wikilinks unter 4,5:1 (Nr. 11, Grad 2).** Weiß auf Blau misst 3,68:1 bei 12 px für „Verstanden“, „Lernen starten“, „Exportieren …“, „Aufdecken“ (`01-first-start-l`, `08-learn-l`, `14-export-pdf-l`, `17-learn-question-l`); Wikilinks „Ziele“, „Mittelstand“ ebenfalls 3,68:1 (`20-notes-note-l`). Das sind die wichtigsten Handlungen jedes Bereichs, sie müssen gelesen werden. Vorschlag: das Blau abdunkeln, bis Weiß darauf mindestens 4,5:1 erreicht, dieselbe Farbe für Links.

## 3. Alle Befunde

| Nr. | Bereich | Kriterium | Grad | Befund | Beleg | Vorschlag |
|---|---|---|---|---|---|---|
| 1 | Gesamte App, Tastatur | WCAG 2.1.1, 2.4.3; ISO Steuerbarkeit | 3 | 45 × Tab ab Start: Fokus bleibt 45-mal auf der Seite selbst, keine einzige Station. Bedienelemente sind per Tab nicht erreichbar. | `report.json` → `keyboard.first-start` (`focus_lost: 45`, `order: []`) | Tab nur bei gewähltem Thema auf der Fläche abfangen; sonst normale Reihenfolge; F6 zwischen Bereichen. Messung in der echten App wiederholen. |
| 2 | BPMN-Palette | Nielsen 7, 8; ISO Aufgabenangemessenheit | 3 | 24 Ereignisvarianten stehen vor „Aktivitäten“; Aufgabe und Gateway sind ohne Scrollen nicht sichtbar. | `21-bpmn-empty-l`, `22-bpmn-process-l`, `22-bpmn-process-s` | Gruppe „Häufig“ oben, Varianten einklappen, Gruppen als einklappbare Abschnitte. |
| 3 | Werkzeugleiste, Speicherstatus | Nielsen 1; ISO Selbstbeschreibungsfähigkeit | 2 | „Nicht gespeichert – Sicher…“ ist abgeschnitten, dauerhaft orange und liest sich wie „Sicher“. Kein Hinweis, was zu tun ist. | `summary.md` „Abgeschnittener Text“ (26 Bereiche); `03-map-l`, `12-search-l` (dort „Siche…“) | Kürzerer Text, der immer passt; als Knopf, der „Sichern“ öffnet; Orange nur bei echtem Risiko. |
| 4 | Werkzeugleiste, kleines Fenster | Nielsen 1, 4 | 2 | Bei 1000 px fehlen Dokumenttitel, Speicherstatus und die Auswahl „Rest abblenden“ ganz. Der Nutzer sieht weder, welches Dokument offen ist, noch ob es gesichert ist. | `01-first-start-s`, `03-map-s`, `20-notes-note-s` gegen `03-map-l` | Status als Symbol mit Tooltip erhalten; Titel kürzen statt ausblenden; selten Gebrauchtes in ein Mehr-Menü. |
| 5 | Zeichenfläche, kleines Fenster | Visuelle Gestaltung; ISO Aufgabenangemessenheit | 2 | Map wird auf 40 % (BPMN 38 %) eingepasst, Text ist nicht lesbar, weil Seitenleiste (und Palette) fest offen bleiben. | `03-map-s`, `05-details-s`, `08-learn-s`, `22-bpmn-process-s` | Seitenleiste unter etwa 1100 px einklappen oder überlagern; Untergrenze beim Einpassen. |
| 6 | Blatt- und Fußleiste, kleines Fenster | Visuelle Gestaltung; Nielsen 6 | 2 | Blattreiter brechen zweizeilig um („Blatt / 1“, „+ / BPMN“) und werden unten angeschnitten; der Fußleistenhinweis endet mit „…“, wodurch der Einstieg „⌘K Befehle“ verschwindet. | `01-first-start-s`, `22-bpmn-process-s`, `23-archimate-s`, `25-error-message-s` | `white-space: nowrap` für Reiter; „⌘K Befehle“ als eigenen, immer sichtbaren Knopf rechts; Hinweistext davor kürzen. |
| 7 | Erststart, kleines Fenster | Nielsen 8, 10 | 2 | Die Willkommenskarte verdeckt das zentrale Thema („Zentrale…“), also genau das Objekt, auf das sich die Tipps beziehen. | `01-first-start-s` | Karte an eine Ecke heften, die das Thema nie überdeckt, oder die Map beim Erststart daneben zentrieren. |
| 8 | Erststart | Nielsen 6; ISO Erlernbarkeit | 2 | Beim Start ist nichts ausgewählt, die Knöpfe „Unterthema“/„Thema“ sind abgeblendet; die Karte nennt nur Tab, Enter, Rechtsklick und ⌘K, aber weder „Thema zuerst anklicken“ noch einen Mausweg. | `01-first-start-l` | Zentrales Thema beim Start auswählen; im ersten Tipp die Knöpfe der Werkzeugleiste zeigen; „+“-Griff am gewählten Thema. |
| 9 | Werkzeugleiste | Nielsen 6 (früher Nr. 9, offen) | 2 | 13 Symbole ohne Beschriftung; „Neu“ und „Notizen“ sind zwei fast gleiche Blatt-Symbole, „Exportieren“ ist ein Teilen-Symbol. | `01-first-start-l`, `19-notes-empty-l` | Ab 1200 px Text unter oder neben den Hauptaktionen (Neu, Öffnen, Sichern, Export, Notizen); eigenes Symbol für Notizen. |
| 10 | Werkzeugleiste | Nielsen 2; ISO Selbstbeschreibungsfähigkeit | 2 | Die Auswahl „Rest abblenden“ steht ohne Bezeichnung neben der Suche; ohne Kontext ist nicht erkennbar, was sie steuert. | `01-first-start-l`, `03-map-l` | Nur bei aktiver Suche zeigen oder beschriften („Treffer: Rest abblenden“). |
| 11 | Primärknöpfe, Wikilinks | WCAG 1.4.3 | 2 | Weiß auf Blau 3,68:1 bei 12 px; Wikilinks 3,68:1 bei 14,5 px. | `summary.md` „Schwächster Kontrast“; `01-first-start-l`, `08-learn-l`, `14-export-pdf-l`, `17-learn-question-l`, `20-notes-note-l` | Blau abdunkeln auf mindestens 4,5:1 gegen Weiß; Links in derselben Farbe. |
| 12 | Map, Symbole am Thema | WCAG 1.4.11; Nielsen 1 | 2 | Die Symbole in „Risiken“ (Schlagwort) und „Team“ (Person) sind hell auf Pastell und kaum zu erkennen, während das Notizsymbol in „Kunden“ dunkel ist. | `03-map-l`, `24-sidebar-collapsed-l`, `13-layout-tree_down-l` | Symbolfarbe aus der Textfarbe des Themas ableiten, nicht aus Weiß. |
| 13 | Notizen | Nielsen 4, 1; ISO Erwartungskonformität | 2 | In der Notizansicht bleiben Map-Werkzeuge aktiv (Unterthema, Löschen, Layout „Mindmap“, „Suchen … (⌘F)“ neben „Notizen durchsuchen …“), die Fußleiste nennt Map-Kürzel, und oben steht „Nicht gespeichert“ direkt über „Gespeichert“ der Notiz. Unklar, worauf Löschen und Suche wirken. | `19-notes-empty-l`, `20-notes-note-l`, `20-notes-note-s` | In der Notizansicht Map-Werkzeuge ausblenden oder abblenden; eine Suche; Fußleiste mit Notiz-Hinweisen; Status je Kontext. |
| 14 | Notizen, Editor | Nielsen 2 (früher Nr. 12, offen) | 2 | Links Rohtext in Markdown, rechts Vorschau; die halbe Breite geht für die Doppelung drauf. | `20-notes-note-l`, `20-notes-note-s` | Formatierung im Editor anzeigen oder Vorschau umschaltbar machen. |
| 15 | Notizen, Verknüpfen | Nielsen 10, 6 | 2 | Nirgends steht, dass `[[Name]]` eine Verknüpfung anlegt; der leere Zustand nennt nur Markdown und Obsidian. Wer Obsidian nicht kennt, findet das Verknüpfen nicht. | `19-notes-empty-l`, `20-notes-note-l` | Ein Satz im leeren Zustand und ein Knopf „Verknüpfen“ im Notizkopf, der `[[` einfügt und Notizen vorschlägt. |
| 16 | Notizanzeige | Nielsen 4 | 2 | Markierungssyntax erscheint als Rohtext: „==Mittelstand==“ in der Notiz des Themas, „==Umsatz==“ und „[[Strategie]]“ im Abschnitt „Verweise hierher“; in der Lernkarte ist dieselbe Stelle ohne Zeichen und ohne Hervorhebung. | `05-details-l`, `05-details-s`, `20-notes-note-l`, `18-learn-answer-l` | Überall gleich darstellen: `==…==` als Hervorhebung, Wikilinks als Link, auch in Auszügen. |
| 17 | Notizen, Kopfzeile | Nielsen 5 | 2 | „Löschen“ sieht aus wie „Umbenennen“ und „Zur Map“ und steht direkt neben „Zur Map“, dem häufigsten Knopf. Ob nachgefragt wird, ist nicht zu sehen. | `20-notes-note-l`, `20-notes-note-s` | Löschen in ein Mehr-Menü oder mit Abstand und Warnfarbe; Rückgängig-Hinweis wie bei Themen. |
| 18 | Suche, Trefferliste | Visuelle Gestaltung; WCAG 1.4.10 | 2 | Die Trefferliste überdeckt die Reiter der Seitenleiste; im kleinen Fenster ragt sie 108 px über die Leiste und wird am Fensterrand abgeschnitten. | `12-search-l`, `12-search-s`; `report.json` `12-search-s` `overflow.toolbar: 108` | Liste rechtsbündig am Suchfeld ausrichten und auf die Fensterbreite begrenzen. |
| 19 | Suche, Treffer | Nielsen 1, 6 | 2 | Suche „mittel“ liefert „Kunden“ ohne Angabe, warum (der Treffer liegt in der Notiz). Der Nutzer hält das für einen Fehler. | `12-search-l` | Je Treffer Fundort und Auszug zeigen („Notiz: … Mittelstand …“), Fundstelle hervorheben. |
| 20 | Export PDF | Nielsen 1, 5 | 2 | Die Vorschau zeigt nur Seite 1 von „3 Seiten“ und hat kein Blättern. Ob Notizen und Details richtig auf den Folgeseiten landen, sieht man erst in der fertigen Datei. | `14-export-pdf-l`, `14-export-pdf-s` | Vorschau scrollbar oder mit Seitenwahl „1 / 3“. |
| 21 | BPMN, ArchiMate | Nielsen 4, 10; ISO Selbstbeschreibungsfähigkeit | 2 | Hilfen der Mindmap stehen im Diagramm: leere Fläche sagt „Doppelklick irgendwo, um ein Thema anzulegen“, die Fußleiste „Tab Unterthema · Enter Thema“, die Seitenleiste „Wähle ein Thema auf der Map“. | `21-bpmn-empty-l`, `22-bpmn-process-l`, `23-archimate-l` | Texte je Blattart: „Element links wählen oder doppelklicken“; Fußleiste mit Diagramm-Hinweisen; Seitenleiste ohne Map-Begriffe. |
| 22 | BPMN, Hinweise | Nielsen 9 | 2 | Der Regelhinweis ist abgeschnitten: im großen Fenster halbe zweite Zeile, im kleinen endet er nach „… „Anfrage“ hat“. | `22-bpmn-process-l`, `22-bpmn-process-s` | Hinweisbereich mit Mindesthöhe für zwei bis drei Zeilen oder aufklappbar; ganzer Text am Warnsymbol des Elements. |
| 23 | BPMN, ArchiMate, Verbinden | Nielsen 6 (Vermutung) | 2 | Am gewählten Element ist nur ein Griff rechts unten zu sehen, kein Andockpunkt wie bei Themen der Mindmap; in ArchiMate ist keine Beziehung und keine Beziehungsart in der Palette zu sehen. Wie man verbindet, ist auf den Bildern nicht erkennbar. | `22-bpmn-process-l` gegen `03-map-l`; `23-archimate-l` | Andockpunkte bei Auswahl oder Überfahren zeigen; „Verbinden“ in Palette und Hinweistext nennen. |
| 24 | Klickflächen | WCAG 2.5.8 | 2 | Zu klein: „⋯“ am Blattreiter 23×18 px (einziger Mausweg zu Umbenennen/Löschen, 54 Bereiche), Palettenzeilen 21 px hoch (bis 35 je Bereich), Exportformate 22 px hoch, Auswahl „Umfang“ 19 px. | `summary.md` „Häufigste zu kleine Klickflächen“; `23-archimate-l` (35), `14-export-pdf-l` (16) | Mindesthöhe 24 px, „⋯“ auf 24×24. |
| 25 | Fehlermeldung | Nielsen 9 | 2 | „Die Datei konnte nicht geöffnet werden.“ nennt weder Datei noch Grund noch einen nächsten Schritt; „Details“ ist zugeklappt, ein Schließen-Knopf ist nicht zu sehen. | `25-error-message-l`, `25-error-message-s` | Dateiname und Grund in einem Satz, Knöpfe „Andere Datei wählen“ und „Schließen“. |
| 26 | Seitenleiste, Reiter | Visuelle Gestaltung | 1 | „Aufgaben“ und „Personen“ stehen ohne Abstand („AufgabenPersonen“), in beiden Fenstergrößen. | `01-first-start-l`, `06-tasks-l`, `01-first-start-s` | Gleichmäßiger Abstand; bei Platzmangel Symbole mit Text oder kleinere Seitenränder. |
| 27 | Werkzeugleiste, Titel | Nielsen 4 (früher Nr. 16, offen) | 1 | „Ohne Titel“ sieht aus wie eine Beschriftung, nicht wie ein Feld. | `01-first-start-l` | Rahmen oder Stiftsymbol beim Überfahren. |
| 28 | Map, Bearbeiten | Visuelle Gestaltung | 1 | Das Eingabefeld des neuen Unterthemas überlappt den rechten Rand von „Erstes Thema“. | `02-editing-topic-l` | Layout vor dem Einblenden des Feldes nachführen. |
| 29 | Aufgaben, Personen, Paletten | Visuelle Gestaltung | 1 | Schrift unter 11 px: Kürzel im Personenkreis 9,5 px, Priorität 10 px, „· Produkt“ 10,4 px, Gruppenüberschriften der Palette 10,5 px. | `summary.md` „Kleinste Schrift“; `06-tasks-l`, `07-people-l`, `21-bpmn-empty-l` | Untergrenze 11 px. |
| 30 | Lernkarte, Aufgaben | WCAG 1.4.3 | 1 | Tastenhinweise „␣“, „1“–„4“ haben 2,27:1, Priorität „2“ 3,04:1. Die Knöpfe sind auch ohne sie bedienbar, die Kürzel aber nirgends sonst zu sehen. | `summary.md`; `17-learn-question-l`, `18-learn-answer-l`, `06-tasks-l` | Dunklere Schrift in den Tastenfeldern. |
| 31 | Exportdialog | Nielsen 4 | 1 | Auswahlfelder im Dialog sehen anders aus (schmal, Systemstil) als in Werkzeug- und Seitenleiste; „Standard“ sagt nicht, dass es zurücksetzt. | `14-export-pdf-l` gegen `08-learn-l` | Gleiche Auswahlfelder; „Auf Standard zurücksetzen“. |
| 32 | Lernkarte | Visuelle Gestaltung | 1 | Die Karte verdeckt im kleinen Fenster die Zoom-Bedienung und im großen das zentrale Thema. | `17-learn-question-s`, `18-learn-answer-s`, `18-learn-answer-l` | Karte über der Zoom-Bedienung andocken oder diese verschieben. |
| 33 | Lernkarte, Bewertung | Nielsen 10 | 1 | „Nochmal / Schwer / Gut / Leicht“ sagen nicht, wann die Karte wiederkommt; „Erklärung aufnehmen“ sagt nicht, was aufgenommen wird. | `18-learn-answer-l`, `17-learn-question-l` | Nächsten Termin unter jedem Knopf („in 10 Min.“, „in 3 Tagen“); „Erklärung als Ton aufnehmen“. |
| 34 | Notiz, Kontrollkästchen | WCAG 4.1.2 | 1 | Je zwei Eingabefelder ohne Namen; laut Bild die Kästchen der Aufgabenliste in der Notiz. | `summary.md` „Bedienelemente ohne Namen“; `05-details-l`, `18-learn-answer-l` | Kästchen mit dem Zeilentext als Beschriftung verbinden. |
| 35 | Paletten | Nielsen 6 | 1 | Die Symbole unterscheiden die Varianten nicht: alle Start- und Zwischenereignisse sind derselbe Kreis, viele ArchiMate-Elemente dasselbe Rechteck. | `21-bpmn-empty-l`, `23-archimate-l` | Symbol mit Marker (Brief, Uhr) wie im Diagramm. |
| 36 | Kontextmenü | Nielsen 8 | 1 | 16 Einträge, die ersten neun ohne Gliederung; das Menü verdeckt das gewählte Thema teilweise. | `09-context-menu-l` | Aufnahmen als Untermenü, Gruppen mit Trennlinien, Menü neben dem Thema öffnen. |
| 37 | Dialog „Assistenten verbinden“ | Nielsen 2 | 1 | Fachbegriffe ohne Erklärung im Titel („MCP“) und sehr langer Fließtext in kleiner Schrift. | `16-assistants-l` | Titel „KI-Assistenten verbinden“, Text in drei kurzen Schritten. |
| 38 | Map, Ausschnitt | Visuelle Gestaltung (Vermutung) | 1 | Nach dem Wiederöffnen der Seitenleiste ist die Map links und rechts abgeschnitten („ackend“, „Fertigu“), ohne neu eingepasst zu werden. Kann am Ablauf der Aufnahme liegen. | `25-error-message-l` gegen `24-sidebar-collapsed-l` | Beim Auf- und Zuklappen der Leiste den Ausschnitt mitführen. |

Anzahl: Grad 4: 0 · Grad 3: 2 · Grad 2: 23 · Grad 1: 13 · gesamt 38.

## 4. Aufgabenflüsse

### Erstnutzerin: in zwei Minuten eine Mindmap mit zehn Themen

| Schritt | Urteil |
|---|---|
| App öffnen, Ausgangspunkt erkennen | ✓ großes Fenster (`01-first-start-l`); ✗ kleines Fenster, Karte verdeckt das Thema (Nr. 7) |
| Erstes Unterthema anlegen, ohne Kürzel zu kennen | ✗ Knöpfe abgeblendet und unbeschriftet, Auswahl fehlt (Nr. 8, 9); mit dem Tipp „Tab“ aus der Karte ✓ |
| Text eingeben | ✓ „Einfach lostippen ersetzt den Text“ (`01-first-start-l`), Feld sichtbar (`02-editing-topic-l`) |
| Weitere neun Themen | ✓ Fußleiste „Tab Unterthema · Enter Thema“ bleibt stehen (`03-map-l`) |
| Erkennen, ob die Arbeit gesichert ist | ✗ „Nicht gespeichert – Sicher…“ (Nr. 3); im kleinen Fenster gar kein Status (Nr. 4) |
| Sichern | ✗ nur Diskettensymbol ohne Text (Nr. 9) |

### Berater: Map mit Notizen als PDF, Prozess in BPMN

| Schritt | Urteil |
|---|---|
| Notiz zu einem Thema schreiben | ✓ Rechtsklick „Notiz bearbeiten“ (`09-context-menu-l`), Reiter „Thema“ mit „Bearbeiten“ (`05-details-l`) |
| Export finden | ✗ Teilen-Symbol ohne Text (Nr. 9); über „⌘K Befehle“ ✓ (`11-command-palette-filtered-l`), im kleinen Fenster ist dieser Einstieg abgeschnitten (Nr. 6) |
| PDF mit Notizen einstellen | ✓ Format, Seite, Inhalte mit „Notizen“ (`14-export-pdf-l`) |
| Ergebnis vor dem Export prüfen | ✗ nur Seite 1 von 3 (Nr. 20) |
| BPMN-Blatt anlegen | ✓ „+ BPMN“ in der Blattleiste (`01-first-start-l`) |
| Erstes Element setzen | ✗ Hinweis spricht von „Thema“ (Nr. 21); Aufgabe und Gateway nicht sichtbar (Nr. 2) |
| Elemente verbinden | ✗ kein Andockpunkt erkennbar (Nr. 23, Vermutung) |
| Fehler im Prozess erkennen | ✓ Warnsymbol am Element und Zähler (`22-bpmn-process-l`); ✗ Text abgeschnitten (Nr. 22) |

### Lernender: Zweig lernen, Notizen wie in Obsidian verknüpfen

| Schritt | Urteil |
|---|---|
| Lernfunktion finden | ✓ Reiter „Lernen“ (`08-learn-l`) |
| Zweig zum Lernen auswählen | ✓ „Dieses Thema samt Unterthemen lernen“ (`08-learn-l`) |
| Lernen starten | ✓ „Lernen starten (4 Karten)“; Kontrast zu schwach (Nr. 11) |
| Frage beantworten und bewerten | ✓ „Aufdecken“, vier Bewertungen (`17-learn-question-l`, `18-learn-answer-l`); Folgen der Bewertung nicht genannt (Nr. 33) |
| Notizordner öffnen | ✗ Blatt-Symbol ohne Text, „Neu“ zum Verwechseln ähnlich (Nr. 9); über ⌘K „Notizen öffnen“ ✓ (`10-command-palette-l`) |
| Neue Notiz anlegen | ✓ „+“ und Text im leeren Zustand (`19-notes-empty-l`) |
| Notizen verknüpfen | ✗ `[[…]]` nirgends erklärt (Nr. 15) |
| Rückverweise sehen | ✓ „Verweise hierher (1)“ (`20-notes-note-l`); Auszug mit Rohsyntax (Nr. 16) |
| Zurück zur Map | ✓ „Zur Map“ (`20-notes-note-l`) |

## 5. Gut gelöst

1. Kein seitlicher Überlauf der Seite in allen 54 Bereichen (`summary.md`, Spalte „Überlauf Seite“ durchgehend 0 px).
2. Suche blendet Nichttreffer ab und zeigt Zähler „1/2“; die Treffer bleiben im Zusammenhang der Map sichtbar (`12-search-l`).
3. Alle Layouts ordnen die Beispielmap ohne Überlappung von Themen an (`13-layout-fishbone-l`, `13-layout-tree_down-l`, `13-layout-radial-l`).
4. Exportdialog mit Vorschau, Seitenzahl und einzeln wählbaren Inhalten; bei Markdown ein Satz, was entsteht (`14-export-pdf-l`, `15-export-markdown-l`).
5. BPMN-Regelprüfung markiert das betroffene Element direkt im Diagramm und zählt die Hinweise (`22-bpmn-process-l`).

## 6. Nicht beurteilt

- **Ursache des Tastaturbefunds (Nr. 1):** Die Messung zeigt nur, dass der Fokus nie ein Element erreicht. Ob Tab abgefangen wird oder die Messung im Browser fehlschlägt, ist aus den Belegen nicht zu klären. Die Zeile „ohne sichtbaren Fokus: 0“ ist deshalb wertlos: Es wurde keine Station erreicht. Ein Fokusrahmen ist nur an zwei Stellen zu sehen (`14-export-pdf-l` Schließen, `24-sidebar-collapsed-l` „Blatt 1“).
- **Ziehen, Andocken, Verschieben, Animationen, Zoomen:** auf Standbildern nicht sichtbar.
- **Ob Tab beim Erststart ohne Auswahl ein Unterthema anlegt**, ob Löschen (Thema, Notiz, Blatt) nachfragt oder rückgängig zu machen ist, ob die Fehlermeldung von selbst verschwindet.
- **Antwortzeiten:** 88–208 ms stammen aus dem Entwicklungs-Build im Browser und gelten nur als Größenordnung; die echte Desktop-App wurde nicht gemessen.
- **Echte Tauri-App:** Fenstertitel, Menüleiste, Dateidialoge, Verhalten unter Windows/Linux.
- **Screenreader (VoiceOver):** nur „ohne Namen“ gemessen, keine Rollen, Zustände oder Vorlesereihenfolge.
- **Farbschemata außer „Klassisch“** (Nacht, Hoher Kontrast usw.): keine Bilder, keine Kontrastwerte.
- **Tooltips:** auf keinem Bild zu sehen; der Befund Nr. 9 gilt für den Zustand ohne Überfahren.
- **Inhalt der Auswahllisten** („Umfang“, „Rest abblenden“, „BPMN ▾“, „Typ“) und der Aufklapper „Details“ der Fehlermeldung: nicht geöffnet abgebildet.
- **Zwei Konsolenfehler „400 Bad Request“** (`summary.md`): Ursache nicht erkennbar, möglicherweise der absichtlich ausgelöste Fehlerfall.
- **Voreinstellung „Assistenten den Zugriff erlauben“** (`16-assistants-l` zeigt sie angehakt): ob das der Auslieferungszustand ist oder vom Prüfskript gesetzt wurde, ist nicht belegt.
- **Kleine Bilder 02, 04, 06, 07, 09–11, 13, 15, 16, 19, 21, 24:** nicht einzeln angesehen; für diese Zustände gelten nur die Messwerte.
- **Echte Nutzer:** Es ist eine Expertenprüfung an Standbildern, kein Test mit Personen.
