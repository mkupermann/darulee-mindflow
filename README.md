# D'arulee MindMap

*English · [Deutsch](README.de.md)*

D'arulee MindMap is a desktop app for mind maps. A topic can carry a note, a task, people, links, files, recordings and a table, and the same document can hold BPMN 2.0 and ArchiMate diagrams next to the maps. It is written for people who collect and sort ideas first and later turn parts of them into process or architecture diagrams: knowledge workers, consultants, architects.

The core is written in Rust, the window is a Tauri 2 shell, the interface is React and TypeScript.

![The app window: a project plan as a mind map, with the details of the selected topic in the sidebar](docs/tutorials/img/readme-overview.png)

There are no releases yet. To use the app, [build it from source](#build-from-source).

## What it does

**Capture**
- Tab adds a subtopic, Enter a topic below, typing replaces the text.
- Quick capture (⇧⌘K): type one thought per line or paste an indented list or Markdown; the lines become topics.
- Each topic can have a Markdown note, tags, web and e-mail links, links to other topics, and any number of attached images and files.
- Audio, video and screen recordings are made in the app and attached to the topic.
- Drawing and highlighting on every sheet with pen, finger or mouse: pencil, crayon, fountain pen, fineliner, brush, marker and airbrush, each with its own colour and width, plus an eraser. A pen's pressure shapes the stroke; without a pressure signal the speed stands in for it. Strokes are vector objects and export exactly as shown. The eraser removes the parts it touches (or whole strokes, if you prefer) in four sizes. The selection tool picks strokes by click or freehand lasso to move, recolour, resize in width or delete them.
- Layers as in drawing programs: the content of the sheet and any number of drawing layers, each to show or hide, lock, fade, rename and stack in any order (drawing below or above the topics), plus duplicate, merge down and delete. Hidden layers are left out of exports.
- Topics with a picture or a file can be moved by the picture and sized by the handle at their corner; the picture grows with the topic.

**Organise**
- Drag a topic onto another one to move it there. Copy, cut, paste and duplicate whole branches.
- Search (⌘F) over titles, notes, tags and table cells, with filters such as `#tag`, `@name`, `owner:name`, `is:open`, `due:week`. Topics that do not match can be dimmed or hidden.
- Outline view (⇧⌘O) as a second view of the same data.
- Tabs under the toolbar for every sheet and every open note; ⌃Tab moves through them.
- Links between maps and notes in both directions: a note links to a topic or sheet (type `[[` or paste a copied link), a topic links to a note or one of its sections; backlinks show both.
- Connections between any two topics, frames around groups, several sheets per document.

**Present**
- Layouts: mind map, radial, tree to the right, tree downwards, org chart, fishbone, timeline, or free placement.
- Topics never lie on top of each other on a mind map: a floating topic or a branch dragged elsewhere moves to the nearest free place when the tree grows into it or it is dropped onto other topics. Lines may cross.
- A sheet without edges: pan and zoom freely, fit to window, overview map.
- Presentation mode (⇧⌘P) shows the branches step by step.
- Light and dark appearance of the interface, independent of the document's colour scheme.

**Format**
- Nine colour schemes, among them "High contrast" and "Print friendly".
- Fifteen shapes, each with filled, outline and soft templates; fill, border, text, shadow and glow per topic; line style and arrowheads per connection.
- Save a format as your own template, make it the default for a shape, copy a format from one topic to another (⌥⌘C, ⌥⌘V).
- Formatting cascades: colour scheme, then template, then the individual topic. "Reset formatting" removes only the individual changes.

**BPMN and ArchiMate**
- BPMN and ArchiMate sheets with an element palette, relationship types, and document templates "BPMN process" and "ArchiMate layered view".
- Rule hints, for example for a sequence flow that leaves an end event or crosses a pool boundary. Hints mark the problem; they do not block it.
- BPMN and ArchiMate elements can also be used inside a mind map (toolbar button "Elements").
- Import and export of BPMN 2.0 XML with diagram information and of the ArchiMate Model Exchange File Format.

**Tables**
- A table on any sheet, as a topic of its own. Cells are edited on the sheet or in the sidebar; a range copied from a spreadsheet can be pasted in.

**People and responsibility**
- A people directory per document (name, e-mail, role, colour).
- People can be involved in a topic, assigned to a task, or responsible for a topic and its whole branch.
- A task list for the document, a sheet or a branch, with filters by person and due date.

**Notes folder**
- Notes as plain Markdown files in a folder of your choice, linked with `[[Name]]`, with a list of the notes that link back. The same folder can be opened in Obsidian.

**Learning cards**
- Mark topics for learning; cards come from notes, subtopics and `==marked==` passages, or you write your own. Repetitions are scheduled; cards can be exported for Anki (text import) or as a PDF to fold.

**Projects**
- A project folder keeps several maps and their notes together; a project file (`.mindproject`) packs the folder into one file.

**Import and export**
- Export: PDF, PNG, JPG, SVG, Markdown, HTML, OPML, FreeMind (`.mm`), plain text, BPMN 2.0 XML, ArchiMate exchange file. The current sheet, all sheets (PDF, Markdown) or the selected branch.
- Import: maps of other applications (XMind `.xmind`, MindManager `.mmap`, FreeMind and Freeplane `.mm`, SimpleMind `.smmx`, iThoughts `.itmz`), Markdown, OPML, plain text, BPMN 2.0 XML, ArchiMate exchange file, through "Open or import …" (⌘O). From other mind map applications come the topics with their order, notes, web links, tags, folded branches and task details (done, progress, priority, dates) where the format has them; colours, images, attachments and cross connections are not taken over.

**Assistants via MCP**
- AI assistants that speak the Model Context Protocol can read and edit the open map. In the app: ⌘K → "Connect assistants (MCP) …" → "Allow assistants to connect". The dialog shows the configuration to copy for Claude Desktop, OpenCode and Claude Code. The server is off by default, listens only on `127.0.0.1:47431`, is protected by a key and can be set to "Read only". Every change by an assistant can be undone with ⌘Z.

## Status and limitations

The app is under development. What follows is taken from [docs/PROGRESS.md](docs/PROGRESS.md), section "Nicht geprüft" (not verified), and from making the tutorials.

- **Tested mostly in a browser engine.** The interface is checked automatically in Chromium against the real Rust core. In the packaged macOS app only keyboard input and the window title were checked. File and folder dialogs, export through the save dialog, opening web links, media playback, drag-and-drop from the file manager, recording, and trackpad gestures have not been tried in the packaged app.
- **Windows and Linux have not been built.** The release workflow for them exists but has never run. The macOS package is neither signed nor notarised.
- **Interchange files were not opened in the reference tools.** BPMN and ArchiMate export passes round-trip and structure tests, but the files were not opened in Camunda Modeler, bpmn.io or Archi. The Anki export was not tried in Anki. The ArchiMate element icons are simplified drawings.
- **Assistants.** The MCP server was tested by hand over HTTP and the stdio bridge, not with a real Claude Desktop or OpenCode.
- **Projects.** Files changed outside the app are noticed only when the list is read again; there is no conflict detection.
- **Notes** are Markdown with formatting buttons and a preview, not a what-you-see-is-what-you-get editor.
- **Large maps.** Panning and zooming were measured with 5,000 topics; editing a map of that size has a noticeable delay per change.
- **Accessibility.** Keyboard operation was not tested with a screen reader.
- The full list of third-party licence texts has not been generated yet.

## Build from source

You need [Rust](https://www.rust-lang.org/tools/install) (stable) and [Node.js](https://nodejs.org/) with npm, plus the [system packages Tauri 2 needs](https://tauri.app/start/prerequisites/) on your platform.

```sh
npm --prefix ui install
npm --prefix ui run tauri dev   # start the app
./scripts/package.sh            # build the installer for the system you are on
```

Installers end up in `target/release/bundle/`.

### Checks

```sh
./scripts/check.sh
```

This runs `cargo fmt --check`, `cargo clippy`, `cargo test`, and type check, linter, tests and build of the interface.

### The interface in a browser

For looking at the interface without the Tauri shell, the core can run as a small development server:

```sh
cargo run -p mindmap-mcp --features devserver --bin devserver   # terminal 1
npm --prefix ui run dev                                         # terminal 2
```

The screenshots in this README and in the tutorials are made by [scripts/tutorial_shots.py](scripts/tutorial_shots.py) (Python, Playwright); its header says how to run it.

### Layout of the repository

```
crates/      Rust: document model, commands, undo, layout, notations, file formats, export
src-tauri/   the Tauri 2 shell: commands, dialogs, window
ui/          the React interface
docs/        format description, decisions, progress, tutorials
```

The file format is described in [docs/FORMAT.md](docs/FORMAT.md) (German).

## Three ways of storing work

- **A single file** (`.mindmap`): one map with all its pictures and recordings. Save with ⌘S.
- **A project folder**: an ordinary folder with several maps and the Markdown notes that belong to them. The file `.darulee/project.json` makes it a project. Open it with the "Project" button at the lower left or ⌘K → "Open or create a project folder …".
- **A project file** (`.mindproject`): the packed project folder, for handing over and archiving. Opening it unpacks it into an empty folder.

Unsaved work is backed up automatically, and the app offers to recover it after a crash.

## Keyboard shortcuts

The symbols are shown as in the app on macOS. On Windows and Linux, Ctrl replaces ⌘.

| Action | Keys |
|---|---|
| Add subtopic / add topic below | Tab / Enter |
| Edit text | F2, double-click, or just type |
| Delete | ⌫ |
| Collapse or expand branch | / |
| Go to neighbouring topic | ← ↑ → ↓ |
| Connect two selected topics | ⌘L |
| Frame around selection | ⌘G |
| Copy / cut / paste / duplicate | ⌘C / ⌘X / ⌘V / ⌘D |
| Copy format / paste format | ⌥⌘C / ⌥⌘V |
| Undo / redo | ⌘Z / ⇧⌘Z |
| Pan the sheet | Space+drag, mouse wheel, middle mouse button |
| Zoom in / out / 100 % | ⌘+ / ⌘− / ⌘0, ⌘+wheel, pinch |
| Fit everything | ⇧1 |
| Outline / map | ⇧⌘O |
| Presentation | ⇧⌘P |
| Overview map | ⇧⌘M |
| Sidebar | ⌘\ |
| Next / previous sheet | ⇧⌘] / ⇧⌘[ |
| Move between toolbar, map and sidebar | F6 |
| Back to the map, clear selection | Esc |
| All commands | ⌘K |
| Search and filter | ⌘F |
| Quick capture | ⇧⌘K |
| New document / open or import / save | ⌘N / ⌘O / ⌘S |
| Export | ⌘E |
| Notes | ⇧⌘N |
| Help with all shortcuts | ? |

Language and appearance are set through ⌘K → "Language" and "Appearance".

## Tutorials

Step by step, with screenshots: [docs/tutorials](docs/tutorials/README.md)

1. [Your first mind map](docs/tutorials/01-first-map.md)
2. [Notes, tasks and people](docs/tutorials/02-notes-tasks-people.md)
3. [Format and present](docs/tutorials/03-format-and-present.md)
4. [BPMN and ArchiMate](docs/tutorials/04-bpmn-and-archimate.md)
5. [Tables](docs/tutorials/05-tables.md)
6. [Projects and the notes folder](docs/tutorials/06-projects-and-notes-folder.md)
7. [Quick capture and the clipboard](docs/tutorials/07-quick-capture-and-clipboard.md)

## Licence

D'arulee MindMap is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Personal use, study, research and use by charities, educational institutions and government bodies are permitted. Any business or other commercial use requires a separate licence, available on request from the copyright holder (open an issue in this repository).

The source is available, but this is not open-source software as defined by the OSI. Only the licence text itself is binding.

Fonts and libraries of others keep their own licences: [docs/THIRD-PARTY.md](docs/THIRD-PARTY.md).
