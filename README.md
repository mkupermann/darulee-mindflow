# D'arulee MindMap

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

## Assistenten (MCP)

In der App: ⌘K → „Assistenten verbinden (MCP)“ → einschalten. Der Dialog zeigt die fertige Konfiguration für Claude Desktop (stdio-Brücke: App-Programm mit `--mcp-stdio`), OpenCode und Claude Code (HTTP mit Schlüssel). Der Server lauscht nur auf `127.0.0.1:47431`.

## UX-Prüfung

```sh
python3 scripts/ux_audit.py        # Belege: ux/out/shots, report.json, summary.md (Dev-Server und Vite müssen laufen)
```

Danach einen Agenten mit dem Auftrag aus `ux/EXPERT.md` starten; er schreibt das Gutachten nach `ux/out/REVIEW.md`.
