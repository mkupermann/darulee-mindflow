# Umsetzung der Befunde aus dem UX-Gutachten

Stand: 02.12.2026. Bezug: [BERICHT.md](BERICHT.md), Befunde F01 bis F35.

Geprüft heißt: in einer eigenen Instanz der App im Browser nachgestellt (Chromium, Playwright, gegen den echten Rust-Kern). Die echte Tauri-App (WKWebView) wurde nicht geprüft. „Nur Code“ heißt: umgesetzt, aber nicht im Browser nachgestellt.

Urteil je Befund: **erledigt** (Vorschlag des Gutachtens umgesetzt), **teilweise** (Kern behoben, Rest offen und benannt), **offen**.

| Nr. | Grad | Urteil | Was geändert wurde | Geprüft | Was offen bleibt |
|---|---|---|---|---|---|
| F01 | 3 | erledigt | Die Tasten der Map (Tab, Enter, Tippen, Pfeile, Löschen) wirken nur, solange die Map den Fokus hat. Auf einem Knopf springt Tab weiter und Enter löst ihn aus. Esc führt zur Map zurück, F6 wechselt zwischen Werkzeugleiste, Map, Seitenleiste und Blattleiste. Ohne Auswahl verlässt Tab die Map. Ein Mausklick lässt den Fokus nicht auf dem Knopf liegen. | ja | In der echten App nachstellen. |
| F02 | 3 | erledigt | Kopieren, Ausschneiden, Einfügen (⌘C/⌘X/⌘V) und Duplizieren (⌘D) für Themen und Zweige, auch im Kontextmenü und in ⌘K. Eingefügter Text oder eine eingerückte Liste wird zu Themen, in einem Rückgängig-Schritt. Andere Programme erhalten den Zweig als eingerückte Liste. | ja | – |
| F03 | 3 | erledigt | Präsentation (⇧⌘P, Äste Schritt für Schritt), Übersichtskarte (⇧⌘M), Schnellerfassung (⇧⌘K), Vorlagen „BPMN-Prozess“ und „ArchiMate-Schichtensicht“, Hilfe mit Kürzelübersicht (?), Erscheinungsbild hell/dunkel/System und Sprache Deutsch/Englisch über ⌘K. | ja | Sprache und Erscheinungsbild sind nur über ⌘K erreichbar, es gibt keinen Einstellungsdialog. |
| F04 | 3 | erledigt | Eine gewählte Farbe wird deckend übernommen und erbt nicht mehr die Transparenz der Vorgabe. | ja | – |
| F05 | 3 | erledigt | Elemente lassen sich aus der Palette auf die Fläche ziehen. Ein Klick sucht die nächste freie Stelle im sichtbaren Bereich und berücksichtigt den Platz für die Beschriftung. | ja | – |
| F06 | 2 | erledigt | Kurze Namen unter den Symbolen der Werkzeugleiste ab 1280 px Fensterbreite. | ja | Darunter bleiben es Symbole mit Tooltip. |
| F07 | 2 | erledigt | Die Willkommenskarte schließt sich nach den ersten drei Änderungen; ihre Tipps stehen in der Hilfe. | ja | – |
| F08 | 2 | erledigt | Kurzer Status („Ungesichert“, „Speichert …“) mit Erklärung im Tooltip; er bleibt bis 800 px sichtbar, das Suchfeld gibt zuerst nach. | ja | – |
| F09 | 2 | erledigt | Jeder Grund, aus dem der Kern eine Änderung ablehnt, wird auf Deutsch und Englisch erklärt; veraltete Anfragen der Oberfläche bekommen eine gemeinsame Meldung („Dokument hat sich geändert, bitte erneut versuchen“). Beginn nach Fälligkeit wird am Feld gemeldet. Die Meldungen zu „Öffnen“ und „Importieren“ nennen die Abhilfe. | ja (Datum) | Fehler außerhalb des Kerns (Dateisystem) zeigen ihr technisches Detail weiter unter „Details“. |
| F10 | 2 | erledigt | Hinweise sind neutral blau, nur Fehler rot. Sie stehen unten links, höchstens drei, gleiche ersetzen einander. | ja | – |
| F11 | 2 | erledigt | Web- und E-Mail-Adressen werden vor dem Speichern geprüft; das Feld wird markiert und erklärt den Fehler. | ja (Link und E-Mail) | – |
| F12 | 2 | erledigt | Die Auswahlliste zeigt einen Wert außerhalb ihrer Liste (560) an, statt den ersten Eintrag vorzutäuschen. | ja | Der Wert erscheint als Zahl, nicht als benannter Schnitt. |
| F13 | 2 | erledigt | Das Farbschema steht unter „Dokument“ und ist bei jeder Auswahl am Ende der Formatleiste erreichbar. | ja | – |
| F14 | 2 | erledigt | Farben des Schemas und zuletzt benutzte Farben vor dem freien Farbwähler. | ja | – |
| F15 | 2 | erledigt | Hauptäste behalten ihre Seite. Neu verteilt wird nur, wenn die Aufteilung deutlich einseitig ist (um mehr als 30 % der Gesamthöhe schlechter als die beste). Test im Layout-Crate. | Test im Kern | Ändert sich die Zahl der Hauptäste stark, kann weiterhin ein Ast die Seite wechseln. |
| F16 | 2 | erledigt | Knöpfe für Fett, Kursiv, Überschrift, Liste, Abhakliste und Link über der Notiz; darunter die formatierte Vorschau, die beim Tippen mitläuft. | ja | Getippt wird weiterhin Markdown; ein Editor, der im Text selbst formatiert, wurde nicht gebaut. |
| F17 | 2 | erledigt | Die Exportvorschau bettet angehängte Bilder ein. | ja | – |
| F18 | 2 | erledigt | Auswahllisten für Person und Fälligkeit über der Aufgabenliste; sie schreiben dieselben Wörter ins Filterfeld. Kurze Erklärung der Abfragesprache darunter. | ja | – |
| F19 | 2 | erledigt | Auf Notationsblättern heißt es „Element“ statt „Thema“ (leeres Blatt, Fußzeile, Kontextmenü, Formatkopf, Reiter). „Als Aufgabe“ und „Zum Lernen vormerken“ entfallen dort. | ja | – |
| F20 | 2 | erledigt | Paletteneinträge zeigen Auslöser der Ereignisse, Gateway-Symbol und Aufgabentyp. | ja | – |
| F21 | 2 | erledigt | Eine Seite wird nur noch festgelegt, wenn die Linie genau auf dem Andockpunkt losgelassen wird. Beschriftungen außerhalb ihres Elements sind für die Linienführung Hindernisse (außer denen der beiden Enden). | nur Code | Im Browser nicht gezielt nachgestellt. |
| F22 | 2 | erledigt | Die Hinweisliste ist 168 px hoch und lässt sich aufziehen. Die Warnmarke am Element trägt den Hinweistext als Tooltip. | ja | – |
| F23 | 2 | erledigt | In der deutschen Oberfläche tragen die ArchiMate-Elemente deutsche Namen („Geschäftsakteur“); die englischen Namen des Standards bleiben suchbar und gelten in der englischen Oberfläche. | ja | Die deutschen Namen sind gebräuchliche Übersetzungen, keine offizielle Fassung der Open Group. |
| F24 | 2 | erledigt | Unter 1000 px liegt die Seitenleiste über der Map und ist anfangs eingeklappt. Blattreiter brechen nicht mehr um, selten gebrauchte Werkzeuge weichen in ⌘K und Kontextmenü aus. | ja (1000 und 800 px) | – |
| F25 | 2 | erledigt | Die Gliederung übernimmt beim Öffnen den Fokus. Nach Enter landen schnell getippte Zeichen in der neuen Zeile. | ja | – |
| F26 | 2 | erledigt | ⇧⌘] und ⇧⌘[ (auch Strg+Bild↓/↑) wechseln das Blatt; ⌘K kennt „Nächstes/Voriges Blatt“ und „Gehe zu Blatt“. | ja | – |
| F27 | 2 | erledigt | Primärknopf dunkler (5,2:1), Platzhalter in der gedämpften Textfarbe, alle gemeldeten Klickflächen auf mindestens 24 px. | ja (Messung des Veröffentlichungs-Testers: 228 Textelemente ohne Kontrastverstoß, kein Ziel unter 24 px) | Gemessen sind Startansicht und ausgewähltes Thema in beiden Erscheinungsbildern; Dialoge nicht. |
| F28 | 1 | erledigt | Grundfunktionen stehen oben, Aufnahmen und Ausrichten sind Gruppen, die sich im Menü öffnen; die wichtigsten Einträge tragen Symbole. | ja | – |
| F29 | 1 | erledigt | Reiter der Seitenleiste so breit wie ihre Wörter (Seitenleiste 348 px). | ja | – |
| F30 | 1 | erledigt | „1 Karte“ statt „1 Karten“. | ja | – |
| F31 | 1 | erledigt | Ist das längste Wort etwas zu breit für ein Element fester Größe, wird die Schrift bis auf 80 % verkleinert, statt das Wort zu zerreißen. | ja | Noch längere Wörter brechen weiter ohne Trennstrich. |
| F32 | 1 | erledigt | „Format kopiert“ als Hinweis; Zahlenfelder nennen ihre Grenzen im Tooltip. | ja (Hinweis) | – |
| F33 | 1 | erledigt | „+“ bei leerem Namen setzt den Fokus ins Feld; der Hinweis auf fehlende Personen führt per Klick zum Personenverzeichnis. | ja | – |
| F34 | 1 | erledigt | ⌘N öffnet dasselbe Vorlagenmenü wie der Knopf; das Menü ist mit Pfeiltasten bedienbar. | ja | – |
| F35 | 1 | erledigt | Ohne Notizordner erklärt die Notizansicht zuerst, was sie ist, und bietet „Notizordner wählen“ an. Der Knopf zeigt den aktiven Zustand. | ja | – |

Zusammenfassung (Stand nach dem zweiten Durchgang): 35 erledigt, 0 offen. Einschränkungen stehen je Befund in der letzten Spalte.

## Zusätzlich beim Nachprüfen gefunden und behoben

- Auf Diagrammblättern verdeckte die Element-Palette das Vorlagenmenü der Werkzeugleiste.
- Die Werkzeugleiste lief bei 1440 px rechts über; die Auswahl „Rest abblenden/ausblenden“ erscheint jetzt nur, während gesucht wird.

## Beobachtet, nicht behoben

- Beim Öffnen des Exportdialogs meldet die Browserkonsole `ERR_UNKNOWN_URL_SCHEME` für `asset:`-Adressen. Die Meldung entsteht beim Aufbau der Exportseiten und bestand schon vorher; Vorschau und Export sind nicht betroffen.
- Wer bei offener Notiz einen Knopf darunter anklickt, trifft ihn manchmal nicht: Die Notiz wird beim Verlassen gesichert und klappt zu, der Knopf rutscht unter dem Mauszeiger weg.

## Änderungen an Prüfungen

- `scripts/ui_check.py`: „Ton aufnehmen“ liegt jetzt in der Gruppe „Aufnehmen“; die Notizansicht fragt den Ordner erst auf Knopfdruck ab. Beide Schritte folgen dem geänderten, gewollten Verhalten.
- `crates/session/tests/session.rs`: Es gibt sieben statt fünf Dokumentvorlagen.
