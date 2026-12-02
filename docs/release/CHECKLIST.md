# Freigabeprüfung: was geprüft wird und warum

Vor einer Veröffentlichung muss feststehen, dass das Repository nichts enthält, was nicht hinein gehört, dass die Lizenzlage stimmt, dass die App gebaut werden kann und läuft, und dass die Unterlagen für Fremde lesbar sind. `scripts/release_check.py` prüft davon alles, was sich automatisch prüfen lässt. Den Rest muss ein Mensch tun; diese Prüfungen stehen unten mit ihren Schritten.

## Ausführen

```sh
python3 scripts/release_check.py                 # vollständiger Lauf (ohne Paketbau)
python3 scripts/release_check.py --quick         # ohne cargo test, UI-Regression und Paketbau
python3 scripts/release_check.py --bundle        # zusätzlich das Installationspaket bauen (Minuten)
python3 scripts/release_check.py --only i18n.keys   # eine einzelne Prüfung, schreibt keinen Bericht
python3 scripts/release_check.py --list          # Namen aller Prüfungen
```

Der Bericht steht danach in `docs/release/REPORT.md` und `docs/release/report.json`. Der Exit-Code ist nur dann 0, wenn keine Prüfung fehlschlägt. Das Urteil schreibt der Agent `release-tester` nach `docs/release/VERDICT.md`.

Voraussetzungen: Python 3.9, git, cargo, npm, das Python-Paket `playwright` mit Chromium (WebKit, wenn vorhanden), für `deps.audit` zusätzlich `cargo-audit` und Netzzugang.

## Die vier Ergebnisse

| Ergebnis | Bedeutung |
|---|---|
| PASS | Geprüft und in Ordnung. |
| FAIL | Geprüft und nicht in Ordnung. Verhindert die Freigabe, bis es behoben oder als Fehlalarm nachgewiesen ist. |
| WARN | Das Skript kann nicht selbst entscheiden, oder die Prüfung konnte nicht laufen. Jemand muss den Beleg ansehen und bewerten. Ein WARN ist nie „bestanden“. |
| MANUAL | Lässt sich nicht automatisieren. Ein Mensch führt die Schritte aus und hält den Beleg fest. |

Eine Prüfung, die nicht laufen konnte (kein Netz, Werkzeug fehlt, mit `--quick` übersprungen), endet als WARN mit dem Grund. Zu jedem Ergebnis außer PASS steht der Beleg im Bericht: Befehl, Exit-Code, die maßgeblichen Zeilen, Zahlen.

## Automatische Prüfungen

### Repository

| Prüfung | Was | Warum |
|---|---|---|
| `repo.clean` | Der Arbeitsbaum ist sauber. Die eigenen Ausgaben des Prüfers (`docs/release/REPORT.md`, `report.json`, `VERDICT.md`) zählen nicht mit. | Veröffentlicht wird ein Commit. Was nur auf der Platte liegt, wurde geprüft, aber nicht veröffentlicht, oder umgekehrt. |
| `repo.pushed` | Der lokale Zweig steht auf demselben Commit wie `origin` (per `git ls-remote`; antwortet der Server nicht, gilt der zuletzt geholte Stand, und das Ergebnis ist WARN). | Der Tag soll auf einen Commit zeigen, den GitHub kennt. |
| `repo.large_files` | Keine verfolgte Datei über 5 MB außer den Schriften in `crates/export/fonts`. Große Dateien, die nur noch im Verlauf liegen, ergeben WARN. | Große Dateien bleiben für immer im Verlauf und in jedem Klon. |
| `repo.secrets` | Mustersuche in allen verfolgten Dateien und in jeder je hinzugefügten Zeile des Verlaufs: private Schlüssel, Zugangsschlüssel von AWS, GitHub, Slack, Google und npm, API-Schlüssel der Form `sk-…`, Kennwörter in Adressen. Treffer sind FAIL. Zeichenketten, die einem Namen wie `password`, `secret` oder `api_key` zugewiesen sind, ergeben WARN. | Ein veröffentlichtes Geheimnis ist verbrannt, auch wenn es später gelöscht wird. |
| `repo.emails` | Autor und Committer aller Commits verwenden eine noreply-Adresse von GitHub (sonst FAIL). E-Mail-Adressen in verfolgten Dateien ergeben WARN. | Adressen in Commits lassen sich nach der Veröffentlichung nicht mehr entfernen. |

Grenze: Die Suche findet nur, was einem der Muster entspricht. Ein Kennwort ohne erkennbare Form oder ein interner Hostname fällt nicht auf.

### Lizenz

| Prüfung | Was | Warum |
|---|---|---|
| `licence.text` | `LICENSE.md` existiert, und der Text nach der Zeile `---` hat genau die hinterlegte SHA-256-Prüfsumme. | Niemand soll den Lizenztext versehentlich ändern. |
| `licence.fields` | `Cargo.toml` (Arbeitsbereich), jedes eigene Crate und `ui/package.json` nennen `PolyForm-Noncommercial-1.0.0`. | Werkzeuge und Verzeichnisse lesen diese Felder, nicht die Lizenzdatei. |
| `licence.readme` | Das README nennt die Lizenz und verweist auf `LICENSE.md` und `docs/THIRD-PARTY.md`. | Wer das Repository öffnet, soll sofort sehen, was erlaubt ist. |
| `licence.notices` | `docs/THIRD-PARTY.md` nennt keine offene Arbeit mehr (zurzeit steht dort, dass die vollständige Liste der Fremdlizenzen mit Texten fehlt; das ergibt WARN). | MIT, Apache-2.0, BSD und OFL verlangen, dass ihr Text mit ausgeliefert wird. |
| `licence.rust_deps` | Jede Rust-Abhängigkeit aus `cargo metadata` erklärt eine Lizenz aus der Liste unten. | Eine GPL- oder AGPL-Abhängigkeit würde die ganze App erfassen und wäre mit PolyForm Noncommercial nicht vereinbar. |
| `licence.npm_deps` | Dasselbe für die Laufzeit-Abhängigkeiten aus `ui/package-lock.json` (ohne Entwicklungswerkzeuge). | Wie oben; diese Pakete stecken im ausgelieferten Programm. |
| `licence.fonts` | Zu jeder Schriftfamilie in `crates/export/fonts` liegt der Text der SIL Open Font License daneben. | Die OFL verlangt, dass ihr Text die Schrift begleitet. |

Zulässig sind: MIT, MIT-0, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, Zlib, Unlicense, Unicode-3.0, Unicode-DFS-2016, CC0-1.0, MPL-2.0, OFL-1.1, BSL-1.0, 0BSD. Bei `OR` genügt eine zulässige Alternative, bei `AND` müssen alle zulässig sein, `WITH` (Ausnahme) ändert nichts an der Grundlizenz. Alles andere schlägt fehl, mit dem Namen des Pakets: GPL, AGPL, nur LGPL, unbekannte oder fehlende Angabe.

Zwei Grenzen, die man kennen muss:

- **Die Prüfsumme hält den Text vom 02.12.2026 fest.** Sie zeigt, dass sich `LICENSE.md` seither nicht geändert hat. Sie beweist nicht, dass dieser Text dem Original auf polyformproject.org entspricht. Den Vergleich mit dem Original macht ein Mensch (siehe `manual.legal_review`). Wird der Text bewusst geändert, muss `LICENSE_BODY_SHA256` im Skript neu gesetzt werden.
- **Geprüft werden die Lizenzangaben der Pakete, nicht ihre Lizenztexte.** Ein Paket, das „MIT“ erklärt und etwas anderes enthält, fällt nicht auf.

### Versionen

| Prüfung | Was | Warum |
|---|---|---|
| `version.consistent` | Dieselbe Version in `Cargo.toml`, in allen eigenen Crates und in `src-tauri/tauri.conf.json` (sonst FAIL). Weicht `ui/package.json` ab, WARN. | Die Version im Paketnamen, im Info-Dialog und im Tag soll dieselbe sein. |
| `version.stable` | WARN, solange die Version mit `0.` beginnt. | 0.x sagt Nutzern „noch nicht stabil“. Das darf so sein, soll aber eine bewusste Entscheidung sein. |
| `version.tag` | Der Tag `v<Version>` existiert noch nicht (sonst WARN). | Ein vorhandener Tag heißt: Diese Version wurde schon einmal ausgelöst; eine neue Veröffentlichung braucht eine neue Nummer. |

### Qualität

| Prüfung | Was | Warum |
|---|---|---|
| `quality.check_sh` | `./scripts/check.sh` läuft durch: Formatierung, Clippy ohne Warnungen, alle Rust-Tests, Typprüfung, Linter, UI-Tests, Build. | Dasselbe läuft im Release-Workflow vor dem Paketbau. Schlägt es hier fehl, entsteht dort kein Paket. |
| `quality.fast_gates` | Nur mit `--quick`: dieselben Schritte ohne `cargo test` und Build. | Schnelle Rückmeldung; ersetzt den vollständigen Lauf nicht. |
| `quality.leftovers` | Kein `todo!()`, `unimplemented!()`, `dbg!(`, `console.log(` oder `debugger` im Produktcode (`crates/*/src`, `src-tauri/src`, `ui/src`; ohne Testdateien, ohne den Testteil am Ende einer Rust-Datei, ohne erzeugte Typen, ohne Kommentarzeilen). | `todo!()` und `unimplemented!()` bringen die App beim Nutzer zum Absturz; der Rest ist vergessenes Werkzeug. |
| `deps.audit` | `cargo audit` und `npm audit --omit=dev` melden keine bekannte Sicherheitslücke (sonst FAIL). Nicht mehr gepflegte oder zurückgezogene Crates ergeben WARN. Ergänzt gegenüber dem Auftrag. | Mit einer bekannten Lücke veröffentlicht man ein Problem, das andere schon ausnutzen können. |

### Übersetzungen

| Prüfung | Was | Warum |
|---|---|---|
| `i18n.keys` | `de.json` und `en.json` haben genau dieselben Schlüssel. | Ein fehlender Schlüssel zeigt in einer Sprache den Text der anderen. |
| `i18n.values` | Kein leerer Wert; Platzhalter wie `{count}` stimmen in beiden Sprachen überein. | Ein fehlender Platzhalter verschluckt eine Zahl oder einen Namen. |
| `i18n.umlauts` | Deutsche Texte enthalten keine Ersatzschreibweisen wie „fuer“, „ueber“, „koennen“, „loeschen“, „aendern“, „oeffnen“, „groesse“, „schliessen“ (Wortliste im Skript). | Solche Schreibweisen wirken auf deutsche Nutzer unfertig. Die Liste ist eine Heuristik und findet nur, was auf ihr steht. |

### Oberfläche

Alle Prüfungen der Oberfläche laufen gegen **eigene Instanzen**: Die Oberfläche wird mit `vite build` gebaut und als Dateien ausgeliefert, der Kern läuft als `devserver`. Verwendet werden die Ports 5193 und 5194 oder freie Ports. Die Ports 5173 und 5174 werden nie angefasst. Am Ende beendet das Skript genau die Prozesse, die es selbst gestartet hat, auch nach einem Fehler.

| Prüfung | Was | Warum |
|---|---|---|
| `ui.smoke_chromium` | In Chromium, auf Englisch und Deutsch, hell und dunkel, in 1440×900 und 800×600: Die App lädt; keine Fehler in der Konsole; kein Überlauf nach der Seite und kein seitlich abgeschnittenes Bedienelement; jeder sichtbare Knopf hat einen zugänglichen Namen; kein roher Textschlüssel wie `toolbar.save` auf dem Schirm; die Befehlspalette öffnet mit ⌘K, zeigt Befehle und spricht die erwartete Sprache. | Das ist das Mindeste, was ein neuer Nutzer in den ersten zehn Sekunden sieht. |
| `ui.smoke_webkit` | Dasselbe in WebKit. Startet WebKit nicht, WARN. | Die echte App läuft unter macOS in WKWebView; WebKit kommt ihr am nächsten. |
| `ui.regression` | `scripts/ui_check.py` läuft fehlerfrei gegen die eigenen Instanzen (als Kopie mit ersetzten Ports). | Die vorhandene Regressionsprüfung deckt Anlegen, Formatieren, Layout, Wissen, Medien, Export, MCP und Notationen ab. |
| `a11y.contrast` | Textkontrast auf dem Startbildschirm und mit ausgewähltem Thema, hell und dunkel. Unter 4,5:1 (3:1 für großen Text) bei sichtbaren, aktiven Elementen: WARN mit den fünf schlechtesten. | WCAG 2.x, Stufe AA. Text in der Map zählt nicht, er folgt der Formatierung des Nutzers. |
| `a11y.targets` | Knöpfe und Eingabefelder kleiner als 24×24 CSS-Pixel: WARN mit den fünf kleinsten. Kontrollkästchen, Auswahlknöpfe und Schieberegler des Systems sind ausgenommen. | WCAG 2.2, Mindestgröße für Ziele. |

Grenzen: Geprüft wird der Browser, nicht die echte App. Der Regressionslauf verwendet den gebauten Stand der Oberfläche, nicht den Entwicklungsmodus. Die Messungen erfassen zwei Zustände, keine Dialoge und keine Seitenleisten.

### Dokumentation

| Prüfung | Was | Warum |
|---|---|---|
| `docs.readme_english` | Das README ist auf Englisch geschrieben (Heuristik: Anteil deutscher Funktionswörter höchstens 25 %). | Auf GitHub lesen es Menschen aus aller Welt. |
| `docs.readme_content` | Das README sagt, wie man installiert und aus dem Quelltext baut, nennt die Lizenz und verweist auf die Tutorials. | Ohne diese vier Dinge kommt ein Fremder nicht ans Ziel. |
| `docs.tutorials` | `docs/tutorials/` enthält mindestens drei Markdown-Dateien, und jedes dort eingebundene Bild existiert. | Tutorials mit fehlenden Bildern sind schlechter als keine. |
| `docs.files` | `docs/FORMAT.md`, `DECISIONS.md`, `PROGRESS.md`, `USABILITY.md`, `THIRD-PARTY.md` existieren und sind nicht leer. | Auf sie verweisen README und Auftrag. |
| `docs.links` | Jeder relative Verweis im README und in den Tutorials führt zu einer vorhandenen Datei. | Tote Verweise fallen Fremden zuerst auf. |
| `docs.unverified` | Zählt, was `docs/PROGRESS.md` unter „Nicht geprüft“ führt (WARN), und schlägt fehl, wenn unter „Bekannte Fehler“ etwas steht. Ergänzt gegenüber dem Auftrag. | Die Entwickler haben selbst aufgeschrieben, was sie nicht prüfen konnten. Das gehört vor einer Freigabe auf den Tisch. |

Verweise ins Netz (http, https) prüft das Skript nicht.

### Paketierung

| Prüfung | Was | Warum |
|---|---|---|
| `pkg.tauri_conf` | `src-tauri/tauri.conf.json` hat `productName`, `identifier`, `version`; die Symbole existieren, darunter `.icns` und `.ico`; `bundle.active` ist gesetzt. | Ohne sie entsteht kein Paket oder eines ohne Namen und Symbol. |
| `pkg.csp` | Für das App-Fenster ist eine Content Security Policy gesetzt (sonst WARN). Ergänzt gegenüber dem Auftrag. | Notizen und importierte Dateien können Markup enthalten; ohne CSP begrenzt nichts, was eingeschleustes Skript laden darf. |
| `pkg.workflow` | `.github/workflows/release.yml` existiert und baut für macOS, Windows und Linux. Ist keine Signierung eingerichtet, WARN. | Die Pakete kommen aus diesem Workflow. |
| `pkg.bundle` | Nur mit `--bundle`: `npm --prefix ui run tauri build` läuft durch; die erzeugten Dateien stehen mit Größe im Bericht. Ohne `--bundle`: WARN „nicht gelaufen“. | Nur ein gebautes Paket zeigt, dass sich eines bauen lässt. |

## Manuelle Prüfungen

Jede dieser Prüfungen braucht einen Menschen. Sie gilt erst als bestanden, wenn ein Beleg vorliegt: wer, wann, welche Version oder welcher Commit, auf welchem Gerät, mit welchem Ergebnis je Schritt. Am besten als Datei unter `docs/release/manual/<prüfung>-<datum>.md`.

### `manual.macos_app`: die echte App unter macOS

Warum: Alle automatischen Prüfungen laufen im Browser. Dateidialoge, Ablegen aus dem Finder, Aufnahme und Trackpad-Gesten gibt es nur in der echten App; `docs/PROGRESS.md` führt sie als nicht geprüft.

1. Mit `./scripts/package.sh` bauen und die `.dmg` auf einem Mac installieren, auf dem die App nie lief. Aus „Programme“ starten.
2. Eine Map mit einigen Themen anlegen, mit ⌘S sichern (Sichern-Dialog), beenden, mit ⌘O wieder öffnen (Öffnen-Dialog) und einmal per Doppelklick im Finder.
3. Ein Thema auf ein anderes ziehen: Es wird umgehängt. Dann mehrere ausgewählte Themen gemeinsam ziehen.
4. Ein Bild und eine PDF-Datei aus dem Finder auf ein Thema ziehen: Beide erscheinen als Anhang, das Bild wird angezeigt.
5. Ton (Mikrofon), Video (Kamera) und Bildschirm aufnehmen. macOS fragt jeweils nach der Berechtigung. Jede Aufnahme am Thema abspielen.
6. Trackpad: Wischen mit zwei Fingern verschiebt, Spreizen zoomt um den Mauszeiger. Von etwa 2 % bis 4000 % zoomen.
7. PNG, SVG und PDF über den Sichern-Dialog exportieren und mit dem Bildschirm vergleichen.
8. Beleg: macOS-Version, App-Version, je Schritt ein Bildschirmfoto oder eine Notiz.

### `manual.windows_build`: Installationspaket für Windows

Warum: Das Paket wurde nie gebaut und nie gestartet; es gibt nur den Workflow.

1. Den Workflow `release` auslösen (von Hand oder per Tag) und `.msi` oder `.exe` aus dem Entwurf der Veröffentlichung laden.
2. Unter Windows 10 oder 11 installieren und starten. Eine Map anlegen, sichern, wieder öffnen, als PNG exportieren.
3. Aufnahme mit Mikrofon und Kamera prüfen (WebView2) und die Schriften im PNG-Export ansehen.
4. Beleg: Verweis auf den Workflow-Lauf, Windows-Version, Ergebnis je Schritt.

### `manual.linux_build`: Pakete für Linux

Warum: wie bei Windows; dazu unterstützt WebKitGTK weniger Aufnahmeformate.

1. `.deb`, `.rpm` und `.AppImage` aus dem Entwurf der Veröffentlichung laden.
2. Die `.deb` unter Ubuntu 22.04 oder neuer installieren, zusätzlich das AppImage starten. Eine Map anlegen, sichern, wieder öffnen, als PNG exportieren.
3. Aufnahme prüfen. Wird ein Format nicht unterstützt, muss die App das sagen, statt zu scheitern.
4. Beleg: Verweis auf den Workflow-Lauf, Distribution und Version, Ergebnis je Schritt.

### `manual.screen_reader`: Bedienung mit VoiceOver

Warum: Dass ein Knopf einen Namen hat, heißt nicht, dass ein Screenreader die App verständlich vorliest.

1. VoiceOver mit ⌘F5 einschalten und die App starten.
2. Mit F6 und Tab durch Werkzeugleiste, Map und Seitenleiste gehen: Jedes Bedienelement wird mit Namen und Rolle angesagt.
3. Ein Thema anlegen und umbenennen, die Befehlspalette (⌘K) öffnen und einen Befehl ausführen. VoiceOver sagt an, was geschehen ist.
4. Einen Dialog öffnen (Hilfe, Export): Der Fokus wandert hinein, Esc schließt ihn, der Fokus kehrt zurück.
5. Beleg: Liste der Bedienelemente, die stumm bleiben oder falsch angesagt werden.

### `manual.bpmn_interop`: BPMN in Camunda Modeler und bpmn.io

Warum: Der Auftrag verlangt, dass beide Werkzeuge die Dateien korrekt öffnen. Geprüft sind bisher nur Rundlauf und Struktur.

1. Ein BPMN-Blatt anlegen: Pool, zwei Lanes, Startereignis, Benutzeraufgabe, exklusives Gateway, Service-Aufgabe, Endereignis, ein Nachrichtenfluss.
2. Als BPMN 2.0 XML exportieren. Die Datei im Camunda Modeler öffnen und auf https://demo.bpmn.io hineinziehen.
3. Alle Elemente stehen an ihrem Platz, die Flüsse sind verbunden, es gibt keine Importwarnung.
4. Dort etwas ändern, sichern und in die App importieren: Die Änderung kommt an.
5. Beleg: Versionen der Werkzeuge, Bildschirmfotos aus beiden, jede Warnung im Wortlaut.

### `manual.archimate_interop`: ArchiMate in Archi

Warum: wie bei BPMN.

1. Ein ArchiMate-Blatt mit Elementen aus mindestens drei Schichten und mehreren Beziehungstypen anlegen.
2. Im Model Exchange File Format der Open Group exportieren und in Archi importieren (File > Import > Open Exchange Format).
3. Elemente, Beziehungen und die Sicht erscheinen; die Prüfung von Archi meldet keinen Fehler.
4. Aus Archi exportieren und in die App importieren: Das Modell kommt an.
5. Beleg: Archi-Version, Bildschirmfoto, jede Meldung im Wortlaut.

### `manual.signing`: Signierung und Notarisierung

Warum: Ein unsigniertes Paket wird unter macOS von Gatekeeper und unter Windows von SmartScreen aufgehalten. Der Workflow richtet zurzeit keine Signierung ein.

1. macOS: `codesign --verify --deep --strict --verbose=2 <App>.app` und `spctl --assess --type execute -v <App>.app` laufen ohne Fehler.
2. macOS: `xcrun stapler validate <App>.app` (oder die `.dmg`) läuft ohne Fehler; eine aus dem Netz geladene Kopie öffnet ohne Warnung.
3. Windows: Die Eigenschaften der `.msi` oder `.exe` zeigen eine gültige digitale Signatur; SmartScreen blockiert nicht.
4. Entscheidet der Eigentümer, unsigniert zu veröffentlichen: die Entscheidung schriftlich festhalten und Warnung samt Umweg im README beschreiben.
5. Beleg: Ausgabe der Befehle oder die schriftliche Entscheidung.

### `manual.app_icons`: endgültige App-Symbole

Warum: `docs/PROGRESS.md` nennt die Symbole Platzhalter. Ergänzt gegenüber dem Auftrag.

1. `src-tauri/icons/icon.png` und das Symbol in Dock, Finder und Installationspaket ansehen.
2. Bestätigen, dass das Bild endgültig ist und der Eigentümer die Rechte daran hat.
3. Beleg: Bestätigung des Eigentümers.

### `manual.usability_test`: Test mit fünf Personen

Warum: Eigene Begehungen und Gutachten finden nicht, woran Menschen scheitern, die die App nicht kennen.

1. Fünf Personen aus der Zielgruppe (Wissensarbeiter, Berater, Architekten), die die App nicht kennen.
2. Aufgaben ohne Hilfe: eine Map mit zehn Themen bauen, ein Thema umhängen, ein Bild anhängen, eine Aufgabe mit Fälligkeit anlegen, ein PDF exportieren, einen kleinen BPMN-Prozess modellieren.
3. Je Aufgabe festhalten: gelöst oder nicht, Zeit, wo die Person hängen blieb. Befunde mit Schweregrad in `docs/USABILITY.md` eintragen.
4. Für die Freigabe darf kein Befund mit Schweregrad 3 oder 4 offen sein.
5. Beleg: Datum, Teilnehmende (anonym), Ergebnistabelle.

### `manual.legal_review`: rechtliche Prüfung der Lizenzwahl

Warum: Ob PolyForm Noncommercial zur Absicht des Eigentümers passt und ob die mitgelieferten Teile dazu passen, ist eine Rechtsfrage. Ein Skript beantwortet sie nicht.

1. Eine rechtskundige Person bestätigt, dass PolyForm Noncommercial 1.0.0 zur Absicht passt: Quelltext einsehbar, keine kommerzielle Nutzung ohne gesonderte Lizenz.
2. Den Text in `LICENSE.md` Wort für Wort mit https://polyformproject.org/licenses/noncommercial/1.0.0 vergleichen. Die automatische Prüfung hält nur den Text vom 02.12.2026 fest.
3. Bestätigen, dass die mitgelieferten Schriften (OFL-1.1) und die MPL-2.0-Crates in einer App unter dieser Lizenz ausgeliefert werden dürfen und ihre Hinweise beiliegen.
4. Die Zeile „Required Notice“ in `LICENSE.md` prüfen: Name, Jahr, Adresse.
5. Beleg: wer geprüft hat, wann, mit welchem Ergebnis.

## Was die Freigabeprüfung nicht abdeckt

- Leistung mit 5.000 Themen. Dafür gibt es eigene Messungen (siehe `docs/PROGRESS.md`).
- Inhaltliche Richtigkeit der Tutorials und des README; geprüft werden nur Vorhandensein, Sprache, Bilder und Verweise.
- Verweise ins Netz.
- Die Lizenztexte der Abhängigkeiten selbst.
- Alles, was nur in der echten App geschieht (siehe manuelle Prüfungen).
