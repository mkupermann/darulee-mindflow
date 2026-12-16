# Usability-Prüfung

## Vorgehen

Bis Meilenstein 5 wurde geprüft, ob Funktionen **funktionieren** (Ende-zu-Ende-Skript, Zustand im Kern, Bildschirmfotos). Nicht geprüft wurde, ob man sie **findet und versteht**. Das hat der Auftraggeber zu Recht angemerkt: Die einklappbare Seitenleiste und die Notizen gab es, aber ohne erkennbaren Weg dorthin.

Seit dem 02.12.2026 gehört zu jedem Meilenstein eine heuristische Prüfung:

1. **Aufgabenbasierter Durchgang** mit Bildschirmfotos (`scripts/ui_check.py`): typische Aufgaben aus Nutzersicht, beginnend auf der Map, ohne Vorwissen über Tastenkürzel. Frage je Schritt: Woran erkennt man, dass und wie es geht?
2. **Bewertung nach den 10 Heuristiken von Nielsen**, Schweregrad 1 (kosmetisch) bis 4 (verhindert die Aufgabe).
3. **Befunde ab Schweregrad 2 werden im selben Meilenstein behoben**, kleinere in die Liste unten aufgenommen.

Grenzen: Es haben keine echten Nutzer getestet. Die Prüfung ersetzt keinen Test mit 5 Personen aus der Zielgruppe; der ist vor einer Veröffentlichung nötig (siehe „Offen“).

## Aufgaben im Durchgang

| Aufgabe | Weg vorher | Weg jetzt |
|---|---|---|
| Notiz zu einem Thema schreiben | nur Seitenleiste → Reiter „Thema“ | zusätzlich Rechtsklick → „Notiz hinzufügen“ (Editor hat sofort den Fokus), ⌘K „Notiz“, Klick auf Notizsymbol am Thema |
| Bild/Datei an ein Thema hängen | nicht möglich | Rechtsklick → „Datei oder Bild anhängen …“, Datei auf das Thema ziehen, ⌘V, Knopf im Reiter „Thema“, Rechtsklick auf freie Fläche → neues Thema mit Datei |
| Bild sehen | – | erstes Bild direkt im Thema; Großansicht per Klick; „Im Thema zeigen“ wählt das Bild |
| Ton/Video abspielen, Datei weitergeben | – | Spieler im Reiter „Thema“; „Sichern unter …“ |
| Seitenleiste ein-/ausklappen | Pinselsymbol (missverständlich) oder ⇧⌘F | »/« an der Leiste, Symbol „Seitenleiste“ in der Werkzeugleiste, ⌘\; eingeklappt bleibt eine Symbolleiste mit den vier Reitern; Zustand wird gemerkt |
| Einen Befehl finden, dessen Ort man nicht kennt | – | ⌘K Befehlspalette (auch über die Fußleiste erreichbar) |
| Gezielt suchen | Platzhalter abgeschnitten, Abfragesprache unentdeckbar | Hilfe mit anklickbaren Beispielen beim Fokussieren des leeren Suchfelds |
| Versehentliches Löschen rückgängig machen | nur ⌘Z, ohne Rückmeldung | Hinweis „… gelöscht“ mit Knopf „Rückgängig“ |

## Befunde

| # | Heuristik | Befund | Grad | Status |
|---|---|---|---|---|
| 1 | Erkennen statt Erinnern | Seitenleiste nur über Pinselsymbol/⇧⌘F ein- und ausklappbar | 3 | behoben |
| 2 | Erkennen statt Erinnern | Notizen, Links, Aufgaben nur über den Reiter „Thema“ erreichbar; auf der Map kein Hinweis | 3 | behoben (Kontextmenü, klickbare Symbole, Notizvorschau als Tooltip) |
| 3 | Flexibilität und Effizienz | Befehlspalette (⌘K) fehlte, obwohl im Auftrag gefordert | 3 | behoben |
| 4 | Übereinstimmung mit der Realität | Anhänge konnten nicht hinzugefügt werden | 4 | behoben (Meilenstein 6 teilweise vorgezogen) |
| 5 | Hilfe und Dokumentation | Abfragesprache der Suche nirgends erklärt; Platzhalter abgeschnitten | 2 | behoben |
| 6 | Fehler erkennen und beheben | Löschen ohne Rückmeldung | 2 | behoben (Hinweis mit „Rückgängig“) |
| 7 | Barrierefreiheit | Kontextmenü nur mit der Maus | 2 | behoben (Kontextmenütaste, ⇧F10; Pfeiltasten im Menü) |
| 8 | Konsistenz | Format-Reiter sagt „Themen“ auch bei einem Thema | 1 | behoben |
| 9 | Erkennen statt Erinnern | Werkzeugleiste nur mit Symbolen; Bedeutung erst im Tooltip | 2 | behoben (kurze Namen unter den Symbolen ab 1280 px) |
| 10 | Sichtbarkeit des Systemzustands | Kein automatisches Speichern; nur „•“ im Fenstertitel | 3 | behoben (automatisches Speichern, Sicherung, Statusanzeige) |
| 11 | Erkennen statt Erinnern | Blätter umbenennen/löschen nur per Doppel-/Rechtsklick | 2 | behoben („⋯“ am aktiven Reiter, auch per Tastatur) |
| 12 | Übereinstimmung mit Erwartungen | Notiz wird als Markdown-Text bearbeitet, Formatierung erst in der Vorschau | 2 | behoben (Formatierknöpfe und Vorschau beim Tippen); ein Editor, der im Text selbst formatiert, bewusst nicht gebaut |
| 13 | Ästhetik | Fußleisten-Hinweis wird bei schmalen Fenstern abgeschnitten | 1 | behoben (unter 1000 px nur „⌘K Befehle“ und „?“) |
| 14 | Hilfe | Kein Einstieg für Erstnutzer (leere Map, keine Tour) | 2 | behoben (Willkommenskarte mit drei Tipps) |
| 15 | Flexibilität | Rahmen lassen sich nicht direkt verschieben | 1 | offen |
| 16 | Konsistenz | Titelfeld „Ohne Titel“ wirkt wie eine Beschriftung, nicht wie ein Eingabefeld | 1 | behoben (leeres Feld mit Rahmen) |
| 17 | Kontrolle und Freiheit | Themen/Zweige ließen sich in automatischen Layouts nicht frei verschieben (sprangen zurück) | 4 | behoben (Anheften, „Automatisch anordnen“) |
| 18 | Übereinstimmung mit Erwartungen | Baum nach unten, Organigramm, Radial bei realistischen Maps zu breit bzw. riesig, Text unlesbar | 4 | behoben (Listen-Organigramm, kompaktes Radial, Kompaktheitstest) |
| 19 | Fehler vermeiden | Ein Andockgriff in der Mitte eines Themas hätte das Verschieben blockiert | 3 | behoben vor Auslieferung (Mitte nur als Ziel) |
| 20 | Flexibilität | Linien enden nur automatisch | 2 | behoben (Andockpunkte 12/3/6/9 Uhr und Mitte, Enden umhängen) |
| 21 | Konsistenz | Ausrichten beim Verschieben nur mit Raster möglich | 2 | behoben (Einrasten mit Hilfslinien, ⌥ aus) |
| 22 | Übereinstimmung mit Erwartungen | Fischgräte: Gräten ohne Ursachen waren Stummel; bei breiten Hauptthemen hingen Ursachen bis zu 140 px neben ihrer Gräte | 4 | behoben (Mindestlänge, Gräte wandert statt Thema, Test) |

## Unabhängiges Gutachten vom 02.12.2026

Ein Gutachter-Agent hat die App selbst bedient und 35 weitere Befunde gemeldet (F01 bis F35): `docs/ux-gutachten/BERICHT.md`. Stand je Befund mit dem, was offen bleibt: `docs/ux-gutachten/UMSETZUNG.md` (35 erledigt). Der Gutachter lässt sich als Agent `ux-gutachter` erneut starten; daneben gibt es die Variante mit Messskript unter `ux/`.

## Durchgang 03.12.2026: Zeichnen, Bilder auf der Fläche

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Bild im Thema: Klick öffnet Details, Ziehen am Bild unmöglich (Meldung des Auftraggebers) | 3 Kontrolle und Freiheit | 3 | behoben |
| Bild oder Datei auf der Fläche lässt sich nicht in der Größe ändern | 7 Flexibilität | 3 | behoben: Eckgriff, „Größe automatisch“ im Kontextmenü |
| Auswahlrahmen verdeckt den Größengriff | 1 Sichtbarkeit | 3 | behoben |
| Eingefügtes Bild landet am ausgewählten Thema oder in der Fenstermitte statt an der Maus (Meldung des Auftraggebers) | 2 Übereinstimmung mit der Welt | 3 | behoben: Einfügen an der Mausposition |
| Echte App: Bild im Thema weiter weder verschiebbar noch vergrößerbar (zweite Meldung) | 3 Kontrolle und Freiheit | 4 | Systemziehen unterbunden, Griff größer; Bestätigung durch den Auftraggeber steht aus |
| Zeichnen: Striche lassen sich nach dem Zeichnen nicht auswählen, verschieben oder umfärben | 3 Kontrolle und Freiheit | 2 | behoben: Auswahlwerkzeug |
| Ebenen sind nur über die Zeichenleiste und ⌘K erreichbar, nicht über einen eigenen Knopf in der Werkzeugleiste | 6 Wiedererkennen | 2 | offen; die Werkzeugleiste ist bei 1440 px voll |
| Regler verloren bei schneller Bedienung Schritte; ⌘Z wirkte nicht, solange ein Regler den Fokus hatte | 1 Sichtbarkeit, 3 Kontrolle | 3 | behoben |
| Zeichnen auf ausgeblendeter oder gesperrter Ebene: wird verweigert, Meldung nennt den Grund und den Ausweg | 9 Fehler erkennen und beheben | – | umgesetzt |
| Zeichnen: der Radierer löscht ganze Striche, Teilstücke nicht | 2 Übereinstimmung mit der Welt | 1 | behoben: Teilradieren als Standard, ganze Striche wählbar, Kreis zeigt die Größe |
| Themen landen auf anderen Themen, wenn ein Zweig verschoben, ein frei stehendes Thema angelegt wird oder der Baum hineinwächst (Meldung des Auftraggebers) | 8 Ästhetik, 5 Fehlervermeidung | 3 | behoben: Ausweichen an die nächste freie Stelle |
| Werkzeugleiste bei 1440 px mit offener Seitenleiste: Suchfeld zeigt den Platzhalter gekürzt, seit „Zeichnen“ dazukam | 8 Ästhetik | 1 | offen |
| Zeichenwerkzeuge zeigen als Symbol einen Probestrich in der eigenen Farbe; Name darunter, Erklärung im Tooltip | 6 Wiedererkennen | – | umgesetzt |

## Beim Aufnehmen der README-Clips gefunden (03.12.2026)

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Äste blenden bei jeder Änderung kurz aus (Strich, Format), nicht nur beim Umordnen | 8 Ästhetik, 1 Sichtbarkeit | 2 | behoben |
| ⌘L verbindet BPMN-Elemente ohne Sequenzfluss | 4 Konsistenz | 3 | behoben |
| Palettensuche „End event“ zeigt zuerst Zwischenereignisse | 2 Übereinstimmung mit der Welt | 2 | behoben |
| Aufgabenliste: Titel, Status und Datum ohne Abstand | 8 Ästhetik | 2 | behoben |

## Notizansicht (03.12.2026)

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Vorschau der Notiz nicht bearbeitbar (Meldung des Auftraggebers) | 7 Flexibilität, 3 Kontrolle | 3 | behoben: blockweise Bearbeitung, Kästchen abhakbar |
| Breite von Liste, Text und Vorschau fest (Meldung des Auftraggebers) | 7 Flexibilität | 2 | behoben: verschiebbare Linien, Ansicht Text/Beides/Vorschau |

## Zeitmaschine (03.12.2026)

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Beim Zurückblättern könnte man versehentlich bearbeiten und den Stand verwechseln | 1 Sichtbarkeit, 5 Fehlervermeidung | 3 | behoben: Fläche nur lesbar, Tasten blockiert mit Hinweis, Beschriftung „Gesichert …“/„Schritt n / m“/„Jetzt“ |
| Wiederherstellen ist folgenreich | 3 Kontrolle | 2 | behoben: ein Rückgängig-Schritt, ⌘Z holt den neueren Stand zurück |
| Gelöschte Themen sind im Vergleich unsichtbar | 1 Sichtbarkeit | 2 | behoben: als gestrichelte, durchgestrichene Geister an alter Stelle |
| Schritte vor dem Öffnen der Datei gibt es nicht als Punkte (nur gespeicherte Stände) | 6 Wiedererkennen | 1 | offen, bewusst: Schritte leben nur in der Sitzung |

## Skizze → Struktur (03.12.2026)

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Nicht erkannte Skizze ohne Erklärung wäre ratlos machend | 9 Fehler erkennen | 2 | behoben: Meldung sagt, was gezeichnet werden muss |
| Unklar, welche Striche umgewandelt werden | 1 Sichtbarkeit | 2 | behoben: Hinweis am Knopf (Auswahl, sonst alle auf offenen Ebenen); Meldung nennt die Anzahl |
| Handschrift in Kästen wird nicht gelesen | 2 Übereinstimmung mit der Wirklichkeit | 2 | bewusst offen: ehrlich im Hinweis genannt; die Schrift bleibt als Zeichnung stehen, das Thema bekommt dann keinen Platzhalter |
| Schrift bewegt sich beim Verschieben des Themas nicht mit | 1 Sichtbarkeit | 2 | offen |

## PowerPoint-Export (03.12.2026)

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Format im Exportdialog nicht zu finden, wenn man „PowerPoint“ sucht | 6 Wiedererkennen | 2 | behoben: eigener ⌘K-Eintrag, öffnet den Dialog mit PowerPoint gewählt |
| Hauptast ohne Unterthemen ergibt eine fast leere Folie | 8 Ästhetik | 1 | offen, bewusst: die Folie trägt den Titel und die Sprechernotiz |

## Schreiben mit dem Stift (03.12.2026)

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Schrift in einem Kasten blieb beim Verschieben zurück (Befund aus Skizze → Struktur) | 1 Sichtbarkeit, 2 Übereinstimmung | 2 | behoben: Schrift gehört zum Thema |
| Zoom-Rahmen lag nach dem Öffnen unter der Zeichenleiste | 1 Sichtbarkeit | 2 | behoben: Ansicht folgt dem Rahmen zwischen Leiste und Fenster |
| Begradigen beim Halten kann bei einer langen Pause mitten im Strich ungewollt greifen | 5 Fehlervermeidung, 3 Kontrolle | 2 | entschärft: abschaltbar („Halten begradigt“), ⌘Z nimmt den Strich zurück; nur ab 24 px Strichlänge |
| Markieren mit dem Textmarker auf einem Thema soll nicht ins Thema wandern | 2 Übereinstimmung | 2 | behoben: Marker und Airbrush bleiben auf dem Blatt, außer auf Seiten |
| Schrift am Thema lässt sich nicht mit dem Lasso auswählen | 7 Flexibilität | 1 | offen |
| Seite ließ sich im Zeichenmodus nicht verschieben oder verkleinern (Meldung des Auftraggebers): jeder Druck schrieb | 3 Kontrolle, 7 Flexibilität | 3 | behoben: Griff an der Oberkante und Ecke unten rechts, immer sichtbar und mit jedem Werkzeug nutzbar |

## Handschriftliche Notizen (03.12.2026)

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Eingebettete Handschrift erschien als „noch nicht angelegte Notiz“ (Klick hätte eine falsche Notiz angelegt) | 5 Fehlervermeidung | 3 | behoben: eingebettete Dateien zählen nicht als Notizverweise |
| Drei Ablageorte sind erklärungsbedürftig | 6 Wiedererkennen | 2 | entschärft: Untermenü nennt den Ort („am Thema“, „eigenes Blatt“, „Datei im Notizordner“), ⌘K ebenso |
| Stifte im schmalen Detailbereich wirkten sehr dünn | 8 Ästhetik | 1 | behoben: kräftigere Breiten im Schreibblock |
| Der Schreibblock hat kein Zoom-Fenster | 7 Flexibilität | 1 | offen: dafür gibt es die Notiz auf eigenem Blatt |

## Board (03.12.2026)

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Freihand-Formen ließen sich nur verschieben, nicht vergrößern (Meldung des Auftraggebers) | 7 Flexibilität | 3 | behoben: Ecken skalieren, Knauf dreht |
| Neue Objekte (Haftnotiz, Form, Text) brauchten Umwege über Menüs | 7 Flexibilität, 6 Wiedererkennen | 2 | behoben: Leiste links, ein Klick oder Aufziehen |
| Einzelbuchstaben als Werkzeugkürzel würden mit „direktes Tippen bearbeitet“ kollidieren | 5 Fehlervermeidung | 2 | bewusst: keine Einzelbuchstaben, dafür ⌘K-Einträge |
| Themen und Formen lassen sich nicht drehen | 7 Flexibilität | 2 | offen |

## Prozess-Template SIPOC-R / ETVX (04.12.2026)

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Lange Zellen wurden mit „…“ abgeschnitten – für Prüfkriterien unbrauchbar | 1 Sichtbarkeit | 3 | behoben: Zellen brechen um |
| Tabellen eines Schritts standen versetzt, Pfeile als gestrichelte Schleifen | 8 Ästhetik | 2 | behoben: gemeinsame Mittelachse, gerade Pfeile, Übergabe rechtwinklig |
| Die Regel Exit A ≥ Entry B ist abstrakt | 2 Übereinstimmung, 10 Hilfe | 2 | entschärft: Spalte „Deckt Entry“, Hinweis nennt die fehlenden Kriterien, Beispiel zeigt den vollständigen Fall |
| Tabellenhöhen werden im Kern geschätzt; große Abstände möglich | 8 Ästhetik | 1 | offen |

## Kanban-Board und Filterleiste (15.12.2026)

Eigene Durchsicht nach den Heuristiken von Nielsen an Bildschirmfotos (Chromium, hell); der UX-Experte (`scripts/ux_audit.py`) lief dafür nicht.

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Die Filterleiste lag über dem Knopf „Elemente“ oben links | 8 Ästhetik, 3 Kontrolle | 3 | behoben: die Leiste beginnt rechts daneben |
| Eine neue Karte in einer Spalte sah aus wie ein gewöhnliches Unterthema, nicht wie die anderen Karten | 4 Konsistenz | 2 | behoben: sie übernimmt die Formatierung einer Karte des Boards |
| Die Vorlage war beim ersten Öffnen mit geschätzten Kartenbreiten angeordnet, eine breite Karte ragte über ihre Linie | 8 Ästhetik | 2 | behoben: ein neues Board wird sofort mit gemessenen Größen angeordnet |
| Dass ein Thema Spalte werden kann, stand nur in den Details („Board-Spalte für Status“) | 6 Erkennen statt Erinnern | 2 | behoben: auch über ⌘K und im Kontextmenü des Themas, mit Haken am geltenden Status |
| Spalten zeigten nicht, wie viele Karten sie enthalten | 1 Sichtbarkeit des Zustands | 1 | behoben: Ring mit der Kartenzahl am Spaltenkopf, auch im Export. Ein Limit je Spalte gibt es weiter nicht |
| Hilfe und Tutorials nannten das Board nicht | 10 Hilfe | 2 | behoben: Hinweis im Hilfe-Dialog, Abschnitt 8 in Tutorial 2 |
| Karten haben die Astfarbe des Farbschemas, die Spaltenköpfe feste Statusfarben; im Schema „Klassisch“ passt das bei „Backlog“ nicht zusammen | 4 Konsistenz | 1 | offen |

## Notizordner: Baum, Ordner verwalten, Dateivorschau (15.12.2026)

Durchgesehen im Browser gegen den echten Kern, nicht im App-Fenster.

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Aktionen am Ordner waren nur über den Rechtsklick zu finden | 6 Erkennen statt Erinnern | 2 | behoben: Schaltfläche „⋯“ am Ordner beim Überfahren und bei Tastaturfokus, F2 benennt um |
| Verschieben ging nur durch Ziehen, also nicht mit der Tastatur | 7 Flexibilität, Zugänglichkeit | 2 | behoben: „Verschieben nach“ im Menü listet die möglichen Zielordner |
| Löschen eines Ordners ist endgültig, nicht in den Papierkorb | 5 Fehlervermeidung, 3 Kontrolle | 2 | entschärft: Die Rückfrage nennt die Zahl der Notizen und der weiteren Dateien und sagt, dass es sich nicht rückgängig machen lässt. Papierkorb offen |
| Die Dateivorschau hat keinen Reiter; der Reiter der zuletzt gezeigten Notiz bleibt hervorgehoben | 1 Sichtbarkeit des Zustands | 1 | offen; „Vorschau schließen“ führt zurück |
| Ein kleines Video erscheint in Originalgröße mitten in der Fläche | 8 Ästhetik | 1 | offen |
| Der Baum lässt sich mit Tab und Enter bedienen, nicht mit den Pfeiltasten | 7 Flexibilität | 1 | offen |
| Eine neue Notiz sofort zu benennen, benannte die zuvor gezeigte Notiz um | 5 Fehlervermeidung | 3 | behoben: das Namensfeld gilt der Notiz, für die es geöffnet wurde |
| Der Notizordner ließ sich nach der ersten Wahl nur über ⌘K wechseln; neben einem Projekt hielt die Wahl nicht über den Neustart | 3 Kontrolle, 6 Erkennen statt Erinnern | 3 | behoben: „Ordner wechseln …“ am Fuß der Liste, die Wahl bleibt |
| Ein Kontextmenü, dessen aufgeklappte Gruppe es verlängert, ragte unten aus dem Fenster; die letzten Einträge waren nicht erreichbar | 3 Kontrolle | 3 | behoben: das Menü rückt nach und lässt sich rollen |
| KI-Chat: Ob die Frage den Rechner verlässt und was mitgeschickt wird, muss vor dem Senden sichtbar sein | 1 Sichtbarkeit des Systemstatus | 3 | umgesetzt: Zeile „Kontext: …“ mit Haken und „Bleibt auf diesem Rechner“ bzw. „Geht an den Dienst hinter …“ |
| KI-Chat: OpenCode liefert die Antwort am Stück, bis dahin steht nur „Die KI antwortet …“ | 1 Sichtbarkeit des Systemstatus | 1 | offen |
| KI-Chat: Hilfe und Tutorials nennen die Leiste nicht | 10 Hilfe | 1 | offen |
| KI-Chat: Was der Assistent lesen darf, war nicht einstellbar und für OpenCode falsch beschrieben | 1 Sichtbarkeit des Systemstatus, 5 Fehlervermeidung | 4 | behoben: Schalter mit Erklärung je Assistent, OpenCode nur lesend |
| KI-Chat: kein Weg, Dateien anzuhängen, den Aufwand zu wählen oder frühere Chats zu sehen | 7 Flexibilität | 2 | behoben: Büroklammer, Auswahl „Aufwand“, „Verlauf“ |
| Notizen im Baum hatten im Rechtsklick nur „Verschieben nach“ | 7 Flexibilität, 4 Konsistenz | 2 | behoben: Öffnen, Umbenennen, Duplizieren, Kopieren, Löschen |
| Aufgaben-Kalender: Der schwebende Knopf „Elemente“ der Map lag über der Überschrift | 8 Ästhetik, 4 Konsistenz | 2 | behoben: auf dem Kalender ausgeblendet, eigene Prüfung |
| Aufgaben-Kalender: Verschieben nur mit Maus (Ziehen oder Rechtsklick) | 7 Flexibilität, Zugänglichkeit | 2 | behoben: ⌥←/⌥→ verschieben um einen Tag, ⇧F10 öffnet das Menü; steht im Hinweis der Spalte „Ohne Termin“ |
| ArchiMate: Eigenschaften eines Elements waren nicht zu sehen und gingen beim Austausch verloren (Vorgang 1) | 1 Sichtbarkeit des Systemstatus, 5 Fehlervermeidung | 3 | behoben: Abschnitt „Eigenschaften“ im Reiter „Element“, Import und Export |
| Aufgaben-Kalender: Neue Aufgabe ließ sich nur auf der Map anlegen | 7 Flexibilität | 2 | behoben: Doppelklick auf den Tag oder Plus am Tag |
| Notizen ließen sich nur formatieren, wenn man die Markdown-Zeichen kannte | 6 Wiedererkennen statt Erinnern | 3 | behoben: Formatierungsleiste auf beiden Seiten der Notiz |
| Die Knöpfe der Formatierungsleiste zeigen nicht, welches Format an der Schreibmarke gilt | 1 Sichtbarkeit des Systemstatus | 1 | offen |
| Checkboxen in Notizen waren keine Aufgaben: nicht im Kalender, nicht in der Aufgabenliste | 2 Übereinstimmung mit der realen Welt, 4 Konsistenz | 3 | behoben: Checkbox-Zeile ist Aufgabe, „Aufgabe erstellen“ im Notiz-Editor |
| Aufgaben ließen sich keinem Projekt und Thema zuordnen | 7 Flexibilität | 2 | behoben: zwei Felder, Filter in Liste, Kalender, Board und Suche |
| Die Schreibweise einer Aufgabenzeile (`+Projekt`, `~Thema`, 📅) steht nur im README | 10 Hilfe und Dokumentation | 2 | behoben: Hinweis im Hilfe-Dialog, Tabelle in Tutorial 2 Abschnitt 10 |
| `@anna` in einer Notiz und „Anna“ im Verzeichnis standen als zwei Personen im Filter | 4 Konsistenz | 2 | behoben: Namen werden dem Verzeichnis zugeordnet |
| Hilfe und Tutorials nannten Kalender und Notiz-Aufgaben nicht | 10 Hilfe und Dokumentation | 2 | behoben |
| Notiz-Aufgaben fehlen auf dem Kanban-Board | 4 Konsistenz | 2 | offen, bewusst: siehe DECISIONS |
| Aufgaben-Kalender: Die Hinweiszeile unten zeigt die Tasten der Map | 1 Sichtbarkeit des Systemstatus | 1 | offen |
| Aufgaben-Kalender: Filter und gezeigter Zeitraum gehen beim Verlassen der Ansicht verloren | 7 Flexibilität | 1 | offen |

## Blattwechsel (2026-12-16)

- Behoben (Schwere 3, Kontrolle und Freiheit): Beim Zurückkommen auf ein Blatt gingen Zoom und Position verloren; jedes Blatt zeigt sich jetzt, wie es verlassen wurde.
- Offen (Schwere 1): Nach dem erneuten Öffnen eines Dokuments beginnt jedes Blatt eingepasst.

## Wohin eine Aufgabe gehört (2026-12-15)

Befund des Auftraggebers: Es ist nicht zu erkennen, wohin Aufgaben gehören und wohin man sie verschieben kann.
- Behoben (Schwere 3, Erkennen statt Erinnern): Herkunft stand nirgends; jede Aufgabe trägt jetzt eine Pfadzeile, Listen lassen sich gruppieren.
- Behoben (Schwere 3, Sichtbarkeit des Zustands): Neue Kalender-Aufgaben landeten still auf dem gezeigten Blatt; das Feld nennt jetzt den Ort und lässt ihn wählen.
- Behoben (Schwere 3, Rückmeldung und Fehlervermeidung): Beim Ziehen war das Ergebnis erst nach dem Loslassen zu sehen; ein Schild sagt es vorher, eine Meldung mit „Rückgängig“ danach.
- Behoben (Schwere 2): Die Pfadzeile erledigter Aufgaben war durchgestrichen; die Gruppierung brach die Zählzeile der Aufgabenliste um.
- Offen (Schwere 2, Konsistenz): Ablegen bedeutet je Sicht noch Verschiedenes (Stufe 3).
- Offen (Schwere 1): In schmalen Wochenspalten ist die Pfadzeile abgeschnitten.

## Unteraufgaben (2026-12-15)

- Behoben (Schwere 3, Sichtbarkeit des Systemzustands): Im Kalender stand eine Unteraufgabe zugleich unter ihrer Aufgabe und daneben; sie steht in derselben Spalte nur noch darunter.
- Behoben (Schwere 2): Die Griffe waren mit 11 px kaum zu sehen; jetzt 14 px.
- Offen (Schwere 1): „+“ in der Aufgabenliste erscheint erst beim Überfahren der Zeile; mit der Tastatur ist es erreichbar.
- Offen (Schwere 1): Eingeklapptes in der Notiz-Vorschau gilt nur, solange die Notiz offen ist.

## Meldungen des Auftraggebers vom 16.12.2026

| Befund | Heuristik | Schwere | Stand |
|---|---|---|---|
| Lange Beschriftung in Notationselementen lief über den Rand, linksbündig, das Typsymbol lag im Text bzw. außerhalb des Sechsecks | 8 Ästhetik, 4 Konsistenz | 3 | behoben: Element wächst in der Höhe, Text mittig, Symbol innerhalb der Form und frei vom Text |
| Suchergebnisse rechts zur Hälfte abgeschnitten | 1 Sichtbarkeit | 3 | behoben: Liste hängt an der rechten Kante des Suchfelds und öffnet nach links |
| Rahmen ließ sich nicht löschen, ohne den Inhalt zu löschen; Entfernen nur über den Detailbereich auffindbar | 3 Kontrolle, 6 Wiedererkennen | 3 | behoben: Rechtsklick auf Rahmen (Titel oder freie Fläche) bietet „Rahmen entfernen (Inhalt bleibt)“, „umbenennen“, „mit Inhalt löschen (n Themen)“; ein durch Löschen geleerter Rahmen geht mit |
| „Präsentation starten“ zeigte eine leere Fläche, sobald Reiter sichtbar waren | 1 Sichtbarkeit, 9 Fehler | 4 | behoben: Reiter werden beim Präsentieren ausgeblendet, die Fläche nimmt die ganze Höhe |

## Offen vor einer Veröffentlichung

- Test mit mindestens 5 Personen aus der Zielgruppe (Wissensarbeiter, Berater, Architekten) mit festen Aufgaben, Beobachtung, Zeit und Fehlern je Aufgabe.
- Prüfung mit VoiceOver und reiner Tastaturbedienung über alle Bereiche.
- Kontraste aller Farbschemata messen (WCAG AA).

- 16.12.2026 · Filter bar · Two tag chips widened the result instead of narrowing it (heuristic 4, user expectation; severity 3) · fixed: tags combine, tags of one kind are alternatives. Open (severity 1): the bar does not say which chips combine.
- 16.12.2026 · Canvas · Moving the sheet needed Space or the middle button, which a mouse user does not find (heuristic 7; severity 2) · fixed: the right button drags the view, the hint line says so. Open (severity 1): the hand tool in the toolbar is still the only way with a one-button trackpad click.
- 16.12.2026 · Filter bar · With many tags (a ticket sheet has status, priority and importance values) the chips filled several rows above the map (heuristic 8; severity 3) · fixed: one pick list per kind of filter.
- 16.12.2026 · Links · A web link on a topic did nothing but show "Not allowed to open url" in the built app (heuristic 9; severity 4) · fixed in the app's permissions. Open: other schemes (file:, msteams:) are still refused.
- 16.12.2026 · Outline · A long topic text was cut off after its first line, with no sign that there was more (heuristic 1; severity 3) · fixed: the row grows with its lines. Open (severity 1): tight line spacing of a wrapped root row.
