# Release check report

- Date: 2026-12-02T18:53:11+01:00
- Commit: `fcef701` on `main`, version 0.1.0
- Mode: full
- System: darwin, Python 3.9.6

**Publishing is NOT possible: 5 check(s) fail.**

| PASS | FAIL | WARN | MANUAL |
|---|---|---|---|
| 21 | 5 | 10 | 10 |

Written by `scripts/release_check.py`. What each check means: [CHECKLIST.md](CHECKLIST.md).

## All checks

| Check | Result | Summary | Time |
|---|---|---|---|
| `repo.clean` | FAIL | 30 changed or untracked file(s) in the working tree | 0 s |
| `repo.pushed` | FAIL | main differs from origin | 1 s |
| `repo.large_files` | PASS | no tracked file over 5 MB outside crates/export/fonts, none in the history | 0 s |
| `repo.secrets` | PASS | no secret pattern in 459 tracked files and 55528 added lines of history | 1 s |
| `repo.emails` | WARN | commits use only noreply addresses, but 1 e-mail address(es) appear in tracked files | 0 s |
| `licence.text` | PASS | LICENSE.md body matches the pinned PolyForm Noncommercial 1.0.0 text (pinned 2026-12-02; equality with upstream is a manual check) | 0 s |
| `licence.fields` | PASS | Cargo.toml, every workspace crate and ui/package.json declare PolyForm-Noncommercial-1.0.0 | 0 s |
| `licence.readme` | PASS | README names the licence and links LICENSE.md and docs/THIRD-PARTY.md | 0 s |
| `licence.notices` | WARN | docs/THIRD-PARTY.md itself says the full list of third-party licence texts is not done | 0 s |
| `licence.rust_deps` | PASS | all 561 Rust dependencies declare an allowed licence | 0 s |
| `licence.npm_deps` | PASS | all 10 runtime npm dependencies declare an allowed licence | 0 s |
| `licence.fonts` | PASS | 7 font files, 4 families, each with its OFL text next to it | 0 s |
| `version.consistent` | WARN | ui/package.json carries a different version than the app | 0 s |
| `version.stable` | WARN | the version is still 0.1.0 (0.x signals 'not stable yet') | 0 s |
| `version.tag` | PASS | tag v0.1.0 does not exist yet | 0 s |
| `quality.check_sh` | PASS | scripts/check.sh passed (183 Rust tests reported ok) | 29 s |
| `quality.leftovers` | PASS | no todo!, unimplemented!, dbg!, console.log or debugger in 104 product source files | 0 s |
| `deps.audit` | WARN | no known vulnerability, but cargo audit prints 7 warning(s) (unmaintained, unsound or yanked crates) | 3 s |
| `i18n.keys` | PASS | de.json and en.json have the same 797 keys | 0 s |
| `i18n.values` | PASS | no empty values; placeholders match in both languages | 0 s |
| `i18n.umlauts` | PASS | no ASCII umlaut substitute found in 797 German texts (word-list heuristic) | 0 s |
| `ui.smoke_chromium` | PASS | 8 smoke runs with chromium (en/de, light/dark, 1440x900 and 800x600): app loads, no errors, no overflow, all buttons named, no raw keys, palette lists 66–66 commands | 6 s |
| `ui.smoke_webkit` | PASS | 8 smoke runs with webkit (en/de, light/dark, 1440x900 and 800x600): app loads, no errors, no overflow, all buttons named, no raw keys, palette lists 66–66 commands | 6 s |
| `a11y.contrast` | PASS | no text below 4.5:1 (3:1 large); 228 text elements measured in 4 states (light, start; light, topic selected; dark, start; dark, topic selected) | 2 s |
| `a11y.targets` | WARN | 4 click target(s) smaller than 24x24 CSS px | 0 s |
| `ui.regression` | PASS | scripts/ui_check.py passed against own instances (UI 5193, core 5194, production build of the UI) | 81 s |
| `docs.readme_english` | FAIL | README.md is not written in English (heuristic) | 0 s |
| `docs.readme_content` | FAIL | README.md lacks required content | 0 s |
| `docs.tutorials` | FAIL | docs/tutorials/ holds 0 Markdown file(s); at least three are required | 0 s |
| `docs.files` | PASS | FORMAT, DECISIONS, PROGRESS, USABILITY and THIRD-PARTY exist in docs/ | 0 s |
| `docs.links` | PASS | all relative links in README.md resolve (5 links; there are no tutorials to check yet) | 0 s |
| `docs.unverified` | WARN | docs/PROGRESS.md lists 31 point(s) as not verified; each needs a decision before release | 0 s |
| `pkg.tauri_conf` | PASS | productName “D'arulee MindMap”, identifier com.darulee.mindmap, version 0.1.0, 5 icons exist | 0 s |
| `pkg.csp` | WARN | no Content Security Policy is set for the app window | 0 s |
| `pkg.workflow` | WARN | release.yml builds macOS, Windows and Linux, but without code signing | 0 s |
| `pkg.bundle` | WARN | not run: the installer is only built with --bundle | 0 s |
| `manual.macos_app` | MANUAL | The real Tauri app on macOS works | 0 s |
| `manual.windows_build` | MANUAL | The Windows installer installs and the app works | 0 s |
| `manual.linux_build` | MANUAL | The Linux packages install and the app works | 0 s |
| `manual.screen_reader` | MANUAL | The app can be used with a screen reader (VoiceOver) | 0 s |
| `manual.bpmn_interop` | MANUAL | Exported BPMN opens in Camunda Modeler and bpmn.io | 0 s |
| `manual.archimate_interop` | MANUAL | Exported ArchiMate opens in Archi | 0 s |
| `manual.signing` | MANUAL | Installers are signed; the macOS app is notarised | 0 s |
| `manual.app_icons` | MANUAL | The app icons are final artwork, not placeholders | 0 s |
| `manual.usability_test` | MANUAL | A usability test with five people has taken place | 0 s |
| `manual.legal_review` | MANUAL | The licence choice has been reviewed legally | 0 s |

## Failed

### `repo.clean`: 30 changed or untracked file(s) in the working tree

```text
$ git status --porcelain --untracked-files=all (without the tester's own output files)
 M docs/DECISIONS.md
 M docs/PROGRESS.md
 M docs/USABILITY.md
 M docs/ux-gutachten/UMSETZUNG.md
 M ui/src/index.css
?? .claude/agents/release-tester.md
?? docs/release/CHECKLIST.md
?? docs/tutorials/img/01-drag.png
?? docs/tutorials/img/01-dragged.png
?? docs/tutorials/img/01-fit.png
?? docs/tutorials/img/01-layout-org.png
?? docs/tutorials/img/01-layout-tree.png
?? docs/tutorials/img/01-rename.png
?? docs/tutorials/img/01-topics.png
?? docs/tutorials/img/01-undo.png
?? docs/tutorials/img/01-welcome.png
?? docs/tutorials/img/02-map-badges.png
?? docs/tutorials/img/02-note.png
?? docs/tutorials/img/02-people.png
?? docs/tutorials/img/02-search-owner.png
```

### `repo.pushed`: main differs from origin

```text
local  fcef7013b747006d42d2f69d8a81e1bf94df33e3
origin ab0547068bf4b50301279b6837d17fdebf7e1825
$ git ls-remote origin
```

### `docs.readme_english`: README.md is not written in English (heuristic)

```text
434 words; German function words 68, English function words 25, words with umlauts 35
German share of function words: 73% (limit 25 %)
```

### `docs.readme_content`: README.md lacks required content

```text
no instructions to build from source
no link into docs/tutorials/
```

### `docs.tutorials`: docs/tutorials/ holds 0 Markdown file(s); at least three are required



## Warnings

### `repo.emails`: commits use only noreply addresses, but 1 e-mail address(es) appear in tracked files

```text
ui/src/knowledge/address.test.ts: a@b.de
```

### `licence.notices`: docs/THIRD-PARTY.md itself says the full list of third-party licence texts is not done

```text
Checked on 2 December 2026 from the licence fields the packages declare (`cargo metadata`, `ui/package-lock.json`). The licence texts themselves were not read one by one.
Before a public release, generate the full list with licence texts (for example with `cargo about` and `license-checker`) and ship it with the installers. That has not been done yet.
```

### `version.consistent`: ui/package.json carries a different version than the app

```text
Cargo.toml: 0.1.0
src-tauri/tauri.conf.json: 0.1.0
ui/package.json: 0.0.0
```

### `version.stable`: the version is still 0.1.0 (0.x signals 'not stable yet')

```text
Cargo.toml [workspace.package] version = 0.1.0
```

### `deps.audit`: no known vulnerability, but cargo audit prints 7 warning(s) (unmaintained, unsound or yanked crates)

```text
$ cargo audit --json
cargo unmaintained: chrono 0.4.45: RUSTSEC-2026-0543 chrono is unmaintained
cargo unmaintained: rustybuzz 0.20.1: RUSTSEC-2026-0206 `rustybuzz` is unmaintained
cargo unmaintained: ttf-parser 0.25.1: RUSTSEC-2026-0192 `ttf-parser` is unmaintained
cargo unmaintained: zbus_names 4.3.5: RUSTSEC-2026-0371 `zbus_names` is unmaintained
cargo unmaintained: zvariant 5.15.1: RUSTSEC-2026-0370 `zvariant` is unmaintained
cargo unmaintained: zvariant_derive 5.15.1: RUSTSEC-2026-0372 `zvariant_derive` is unmaintained
cargo yanked: pin-project-lite 0.2.18
```

### `a11y.targets`: 4 click target(s) smaller than 24x24 CSS px

```text
250 buttons and inputs measured in 4 states (native check boxes, radio buttons and sliders excluded)
629.3x16 px  button.hint “Tab subtopic · Enter topic · F2 edit · S”  [light, start]
64.3x22 px  button “None”  [light, start]
64.3x22 px  button.on “Dots”  [light, start]
64.3x22 px  button “Lines”  [light, start]
```

### `docs.unverified`: docs/PROGRESS.md lists 31 point(s) as not verified; each needs a decision before release

```text
Anki-Import nicht in Anki selbst ausprobiert (nicht installiert); die Datei folgt dem dokumentierten Textimport. PDF-Faltkarten nicht ausgedruckt.
Lernplan nur mit simulierten Tagen in Tests geprüft, nicht über echte Wochen.
Notizordner mit einem echten Obsidian-Vault nicht ausprobiert (nur mit selbst angelegten Dateien); Ordnerauswahl der echten App nicht durchgeklickt. Änderungen an Dateien von außen (Obsidian, Cloud-Ab
Installationspakete für Windows und Linux nicht gebaut (nur Workflow geschrieben, nicht ausgeführt). Das macOS-Paket ist nicht signiert und nicht notarisiert; Gatekeeper warnt beim ersten Öffnen.
Bearbeiten in der Oberfläche mit 5.000 Themen nicht als Ganzes gemessen (nur Kernaufrufe und Bildrate); spürbare Verzögerung je Änderung ist zu erwarten.
Tastaturbedienung nicht mit einem Screenreader geprüft.
BPMN-/ArchiMate-Dateien nicht in Camunda Modeler, bpmn.io oder Archi geöffnet (nicht installiert); nur Rundlauf und Strukturprüfung.
Symbole der ArchiMate-Elemente sind vereinfachte eigene Zeichnungen, nicht die Normsymbole im Detail.
… and 23 more
```

### `pkg.csp`: no Content Security Policy is set for the app window

```text
src-tauri/tauri.conf.json: app.security.csp = null
Notes and imported files can carry markup; without a CSP nothing limits what injected script may load.
```

### `pkg.workflow`: release.yml builds macOS, Windows and Linux, but without code signing

```text
the workflow configures no code signing; installers will be unsigned (see manual.signing)
```

### `pkg.bundle`: not run: the installer is only built with --bundle

```text
Run `scripts/release_check.py --bundle` (or `--only pkg.bundle --bundle`) before a release.
```


## Manual checks (a human must confirm)

### `manual.macos_app`: The real Tauri app on macOS works

1. Build with `./scripts/package.sh`, install the .dmg on a Mac that never ran the app, start it from Applications.
2. Create a map with a few topics, save it (⌘S, save dialog), quit, reopen via ⌘O (open dialog) and via double click in Finder.
3. Drag a topic onto another topic: it is re-parented. Drag several selected topics at once.
4. Drop an image and a PDF from Finder onto a topic: both appear as attachments, the image is shown.
5. Record audio (microphone), video (camera) and the screen; macOS asks for permission each time; play each recording at the topic.
6. Trackpad: two-finger swipe pans, pinch zooms around the pointer; zoom from about 2 % to 4000 %.
7. Export PNG, SVG and PDF through the save dialog and compare them with the screen.
8. Evidence: macOS version, app version, a screenshot or note per step.

### `manual.windows_build`: The Windows installer installs and the app works

1. Run the workflow `release` (workflow_dispatch or tag) and download the .msi/.exe from the draft release.
2. Install on Windows 10 or 11, start the app, create, save and reopen a map, export a PNG.
3. Check recording with microphone and camera (WebView2) and the fonts in the PNG export.
4. Evidence: link to the workflow run, Windows version, result per step.

### `manual.linux_build`: The Linux packages install and the app works

1. Download .deb, .rpm and .AppImage from the draft release of the workflow `release`.
2. Install the .deb on Ubuntu 22.04 or newer (and start the AppImage), create, save and reopen a map, export a PNG.
3. Check recording (WebKitGTK supports fewer formats) and that the app reports an unsupported format instead of failing.
4. Evidence: link to the workflow run, distribution and version, result per step.

### `manual.screen_reader`: The app can be used with a screen reader (VoiceOver)

1. macOS: turn VoiceOver on with ⌘F5 and start the app.
2. Walk through toolbar, map and sidebar with F6 and Tab: every control is announced with a name and a role.
3. Create a topic, rename it, open the command palette (⌘K) and run a command; VoiceOver announces what happened.
4. Open a dialog (Help, Export): focus moves into it, Esc closes it and focus returns.
5. Evidence: list of controls that are silent or announced wrongly.

### `manual.bpmn_interop`: Exported BPMN opens in Camunda Modeler and bpmn.io

1. Create a BPMN sheet with pool, two lanes, start event, user task, exclusive gateway, service task, end event and a message flow.
2. Export as BPMN 2.0 XML. Open the file in Camunda Modeler and at https://demo.bpmn.io (drag the file in).
3. All elements appear at their positions, flows are connected, there is no import warning.
4. Change something there, save, import the file into the app: the change arrives.
5. Evidence: tool versions, screenshots of both tools, any warning verbatim.

### `manual.archimate_interop`: Exported ArchiMate opens in Archi

1. Create an ArchiMate sheet with elements of at least three layers and several relationship types.
2. Export in the Open Group Model Exchange File Format and import it in Archi (File > Import > Open Exchange Format).
3. Elements, relationships and the view appear; Archi's validator reports no error.
4. Export from Archi and import into the app: the model arrives.
5. Evidence: Archi version, screenshot, any validator message verbatim.

### `manual.signing`: Installers are signed; the macOS app is notarised

1. macOS: `codesign --verify --deep --strict --verbose=2 <App>.app` and `spctl --assess --type execute -v <App>.app` both succeed.
2. macOS: `xcrun stapler validate <App>.app` (or the .dmg) succeeds; a downloaded copy opens without a Gatekeeper warning.
3. Windows: the properties of the .msi/.exe show a valid digital signature; SmartScreen does not block.
4. If the owner decides to publish unsigned: record that decision and describe the warning and the workaround in the README.
5. Evidence: output of the commands, or the written decision.

### `manual.app_icons`: The app icons are final artwork, not placeholders

1. docs/PROGRESS.md notes that the app icons are placeholders. Look at src-tauri/icons/icon.png and at the icon in Dock, Finder and the installer.
2. Confirm that the artwork is final and that the owner holds the rights to it.
3. Evidence: the owner's confirmation.

### `manual.usability_test`: A usability test with five people has taken place

1. Five people from the target group (knowledge workers, consultants, architects) who do not know the app.
2. Tasks without help: build a map with ten topics, re-parent one, attach an image, add a task with due date, export a PDF, model a small BPMN process.
3. Record per task: solved or not, time, where the person got stuck. Enter findings with severity in docs/USABILITY.md.
4. No finding of severity 3 or 4 may stay open for the release.
5. Evidence: date, participants (anonymous), table of results.

### `manual.legal_review`: The licence choice has been reviewed legally

1. Have someone with legal knowledge confirm that PolyForm Noncommercial 1.0.0 fits the owner's intent (source visible, no commercial use without a separate licence).
2. Compare the body of LICENSE.md word for word with https://polyformproject.org/licenses/noncommercial/1.0.0 (the automated check only pins the text of 2026-12-02).
3. Confirm that the bundled fonts (OFL-1.1) and the MPL-2.0 crates may ship in a noncommercial-licensed app and that their notices are included.
4. Confirm the 'Required Notice' line in LICENSE.md (name, year, URL).
5. Evidence: who reviewed, when, with which result.
