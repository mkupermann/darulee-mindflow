# Entscheidungen

Jede Entscheidung: Datum, Entscheidung, Begründung.

## 2026-12-02 – Architektur laut AGENTS.md Abschnitt 3
Tauri 2, Rust-Kern in getrennten Crates, React/TypeScript/Vite-Oberfläche. Vorgabe aus dem Auftrag.

## 2026-12-02 – Paketnamen mit Präfix `mindmap-`
Das Crate in `crates/core` heißt `mindmap-core`, weil `core` mit der Rust-Standardbibliothek kollidiert. Die anderen Crates folgen demselben Schema.

## 2026-12-02 – Rust-Edition 2024
`tauri init` erzeugt Edition 2024; der Toolchain (1.99) unterstützt sie. Einheitlich im ganzen Workspace, über `[workspace.package]` vererbt.

## 2026-12-02 – Paketmanager npm, Linter oxlint
npm ist vorhanden, pnpm nicht. oxlint kommt mit der aktuellen Vite-Vorlage und ist schnell. Die Tauri-CLI liegt als Dev-Abhängigkeit in `ui/` statt global, damit sie mit dem Projekt versioniert ist.

## 2026-12-02 – Ein Prüfskript
`scripts/check.sh` bündelt alle Prüfungen aus AGENTS.md Abschnitt 4, damit keine vergessen wird.

## 2026-12-02 – Einfache eigene i18n-Lösung
Zwei JSON-Kataloge und eine typisierte `translate`-Funktion genügen vorerst. Wechsel zu einer Bibliothek (z. B. für Pluralformen) bei Bedarf.
