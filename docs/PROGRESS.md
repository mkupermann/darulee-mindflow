# Fortschritt

## Stand

**Aktueller Meilenstein:** 1 – Kern (noch nicht begonnen)

### Meilenstein 0 – Gerüst: fertig (2026-12-02)
- Cargo-Workspace (Edition 2024) mit `crates/core`, `crates/layout`, `crates/notation`, `crates/io` (Pakete `mindmap-*`) und `src-tauri` (Paket `mindmap-app`).
- Tauri 2 eingerichtet; Kommando `app_info` liefert die Kernversion an die Oberfläche (beweist die IPC-Strecke).
- `ui/`: React 19, TypeScript, Vite, oxlint, Vitest. Sprachdateien `ui/src/i18n/{de,en}.json` mit Test auf gleiche Schlüssel.
- `scripts/check.sh` führt alle Prüfungen aus: fmt, clippy (`-D warnings`), cargo test, tsc, oxlint, vitest, Vite-Build. Alles grün.
- `npm --prefix ui run tauri dev` (aus dem Projektwurzelverzeichnis) startet die App; Fenster „Mindmap“ öffnet sich (über macOS System Events bestätigt).

## Als Nächstes (Meilenstein 1)
1. Dokumentmodell in `crates/core`: Dokument, Blätter (Typ Mindmap/BPMN/ArchiMate), Knoten, Kanten, Rahmen, stabile IDs.
2. Befehlssystem mit Umkehrung, Undo/Redo-Stapel, Zusammenfassen von Schritten.
3. Property-Tests (z. B. `proptest`): zufällige Befehlsfolgen, Undo ergibt Ausgangsdokument.
4. Speichern/Laden (ZIP, `document.json` mit Version, atomisches Schreiben) in `crates/io`; `docs/FORMAT.md` anlegen.
5. TypeScript-Typen aus Rust erzeugen (`ts-rs` oder `tauri-specta`) – Entscheidung in DECISIONS.md festhalten.

## Bekannte Fehler
- keine

## Nicht geprüft
- Aussehen des Fensters: Bildschirmfoto scheiterte („could not create image from display“, keine Bildschirmaufnahme-Berechtigung). Nur der Fenstertitel wurde bestätigt.
- Windows und Linux: nicht gebaut.
- Installationspaket (`tauri build`): nicht ausgeführt.
- Die Standard-Icons stammen aus `tauri init` und sind Platzhalter.
