# Third-party software and fonts

D'arulee MindFlow itself is licensed under the PolyForm Noncommercial License 1.0.0 (see `LICENSE.md`). The parts listed here belong to others and keep their own licences.

## Fonts shipped with the app

| Font | Licence | Text |
|---|---|---|
| Inter | SIL Open Font License 1.1 | `crates/export/fonts/OFL-Inter.txt` |
| Source Serif 4 | SIL Open Font License 1.1 | `crates/export/fonts/OFL-SourceSerif4.txt` |
| JetBrains Mono | SIL Open Font License 1.1 | `crates/export/fonts/OFL-JetBrainsMono.txt` |
| Caveat | SIL Open Font License 1.1 | `crates/export/fonts/OFL-Caveat.txt` |

## Libraries

Checked on 2 December 2026 from the licence fields the packages declare (`cargo metadata`, `ui/package-lock.json`). The licence texts themselves were not read one by one.

- Rust: 561 crates. Almost all are MIT, Apache-2.0, BSD-3-Clause, Zlib, Unlicense or Unicode-3.0, alone or as a choice.
- Five crates are MPL-2.0 (`cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`, `selectors`). They are used unchanged; MPL-2.0 asks that changes to those files stay under MPL-2.0.
- `r-efi` offers LGPL-2.1-or-later as one of three choices; it is used under MIT or Apache-2.0.
- No crate declares GPL, AGPL or another licence that would reach the whole app.
- JavaScript at run time: React and the Tauri bindings (MIT, or MIT/Apache-2.0), `perfect-freehand` 1.2.3 (MIT; the outline of freehand strokes, added 3 December 2026) and the font packages (OFL-1.1).
- No code from GIMP, Krita or MyPaint is used (GPL); only ideas such as pressure dynamics and tool presets, written anew.

Before a public release, generate the full list with licence texts (for example with `cargo about` and `license-checker`) and ship it with the installers. That has not been done yet.
