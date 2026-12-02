# D'arulee MindMap

*[English](README.md) · Deutsch*

Desktop-App für Mindmaps, Wissensorganisation, BPMN und ArchiMate. Rust-Kern, Tauri 2, React-Oberfläche.

Auftrag und Architektur: [AGENTS.md](AGENTS.md) · Stand: [docs/PROGRESS.md](docs/PROGRESS.md)

```sh
npm --prefix ui install
npm --prefix ui run tauri dev   # App starten
./scripts/check.sh              # alle Prüfungen
```

Oberfläche im Browser gegen den echten Kern (für Ansichtsprüfungen):

```sh
cargo run -p mindmap-mcp --features devserver --bin devserver   # Terminal 1
npm --prefix ui run dev                                              # Terminal 2
python3 scripts/ui_check.py /tmp/ui-check                            # Terminal 3: Prüfung + Bildschirmfotos
```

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
| Verschieben der Fläche | Mausrad, Leertaste+Ziehen, mittlere Maustaste |
| Zoomen | ⌘+Mausrad, Zwei-Finger-Zoom, ⌘+ / ⌘− / ⌘0 |
| Alles einpassen | ⇧1 |
| Freies Thema | Doppelklick auf leere Fläche |
| Umhängen | Thema auf anderes Thema ziehen |
| Neu / Öffnen / Sichern | ⌘N / ⌘O / ⌘S (⇧⌘S Sichern unter) |
| Kopieren / Ausschneiden / Einfügen / Duplizieren | ⌘C / ⌘X / ⌘V / ⌘D (eingefügte Listen werden zu Themen) |
| Schnellerfassung | ⇧⌘K |
| Präsentation / Übersichtskarte | ⇧⌘P / ⇧⌘M |
| Blatt wechseln | ⇧⌘] / ⇧⌘[ |
| Bereich wechseln (Leiste, Map, Seitenleiste) | F6, Esc zurück zur Map |
| Alle Befehle / Hilfe mit allen Kürzeln | ⌘K / ? |
| Sprache, Erscheinungsbild | ⌘K → „Sprache“ bzw. „Erscheinungsbild“ |
| Tabelle einfügen | Knopf „Tabelle“, Rechtsklick oder ⌘K; Doppelklick auf die Tabelle öffnet ihre Zellen |
| BPMN-/ArchiMate-Element in die Mindmap | „Elemente“ links oben auf der Fläche |

## Ablage: Datei, Projektordner, Projektdatei

- **Einzelne Datei** (`.mindmap`): eine Map mit allen Bildern und Aufnahmen.
- **Projektordner**: ein gewöhnlicher Ordner mit mehreren Maps und Markdown-Notizen; `.darulee/project.json` macht ihn zum Projekt. Öffnen über den Knopf „Projekt“ links unten oder ⌘K → „Projektordner öffnen“.
- **Projektdatei** (`.mindproject`): der gepackte Projektordner zum Weitergeben. Beim Öffnen wird sie in einen leeren Ordner entpackt.

## Assistenten (MCP)

In der App: ⌘K → „Assistenten verbinden (MCP)“ → einschalten. Der Dialog zeigt die fertige Konfiguration für Claude Desktop (stdio-Brücke: App-Programm mit `--mcp-stdio`), OpenCode und Claude Code (HTTP mit Schlüssel). Der Server lauscht nur auf `127.0.0.1:47431`.

## UX-Prüfung

```sh
python3 scripts/ux_audit.py        # Belege: ux/out/shots, report.json, summary.md (Dev-Server und Vite müssen laufen)
```

Danach einen Agenten mit dem Auftrag aus `ux/EXPERT.md` starten; er schreibt das Gutachten nach `ux/out/REVIEW.md`.

## Lizenz / License

**Deutsch.** D'arulee MindMap steht unter der [PolyForm Noncommercial License 1.0.0](LICENSE.md). Private Nutzung, Lernen, Forschung und die Nutzung durch gemeinnützige Organisationen, Bildungseinrichtungen und Behörden sind erlaubt. Jede geschäftliche oder sonst kommerzielle Nutzung ist ohne gesonderte Lizenz nicht gestattet. Eine kommerzielle Lizenz gibt es auf Anfrage beim Rechteinhaber (über ein Issue in diesem Repository). Der Quelltext ist einsehbar, die App ist aber keine Open-Source-Software im Sinne der OSI. Maßgeblich ist allein der englische Lizenztext.

**English.** D'arulee MindMap is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Personal use, study, research and use by charities, educational institutions and government bodies are permitted. Any business or other commercial use requires a separate licence, available on request from the copyright holder (open an issue in this repository). The source is available, but this is not open-source software as defined by the OSI. Only the licence text itself is binding.

Fonts and libraries of others keep their own licences: [docs/THIRD-PARTY.md](docs/THIRD-PARTY.md).

