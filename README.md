<div align="center">

# D'arulee MindFlow

**Think in mind maps. Finish in diagrams.**

A desktop app for capturing ideas fast, sorting them into maps, sketching over them by hand,<br>
and turning the good parts into real BPMN processes and ArchiMate views — in one document.

[![Licence: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/licence-PolyForm%20Noncommercial-6f42c1)](LICENSE.md)
![Core: Rust](https://img.shields.io/badge/core-Rust-b7410e)
![Shell: Tauri 2](https://img.shields.io/badge/shell-Tauri%202-24c8db)
![UI: React + TypeScript](https://img.shields.io/badge/UI-React%20%2B%20TypeScript-3178c6)
![Status: in development](https://img.shields.io/badge/status-in%20development-orange)

*English · [Deutsch](README.de.md)*

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/img/hero-dark.png">
  <img alt="The app window: a project plan as a mind map with tasks and people, the task list in the sidebar, tabs for a second sheet" src="docs/readme/img/hero.png">
</picture>

---

## Why another mind map app?

Most mind map tools stop where the real work starts. You collect ideas in one app, draw the process in a second, the architecture in a third, and keep the notes in a fourth. D'arulee MindMap keeps that path in one place:

- **Capture** at the speed of typing — Tab, Enter, or paste a whole outline.
- **Enrich** each topic with notes, tasks, people, links, pictures, recordings and tables.
- **Sketch** over everything with seven pressure-sensitive drawing tools on layers.
- **Model** the parts that matter as proper BPMN 2.0 and ArchiMate 3 diagrams, with rule hints — or let a branch turn itself into one.
- **Hand over** as PDF, PNG, SVG, PowerPoint, Markdown, OPML, BPMN XML, ArchiMate exchange files and more — and what you export looks exactly like the screen.

It is written for people who think on paper first and formalise later: knowledge workers, consultants, business analysts and enterprise architects.

> [!NOTE]
> There is no release yet. You can [build the app from source](#build-from-source) on macOS today; Windows and Linux builds are prepared but untested. See [Status and limitations](#status-and-limitations) before relying on it.

---

## Contents

- [A tour in pictures](#a-tour-in-pictures)
  - [From mind map to model](#from-mind-map-to-model) · [Capture fast](#capture-fast) · [Seven layouts, no overlaps](#seven-layouts-no-overlaps) · [Draw and highlight](#draw-and-highlight) · [Notes, tabs and links](#notes-tabs-and-links) · [Tasks and people](#tasks-and-people) · [BPMN and ArchiMate](#bpmn-and-archimate)
- [All features](#all-features)
- [How it is built](#how-it-is-built)
- [Build from source](#build-from-source)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Status and limitations](#status-and-limitations)
- [Documentation](#documentation)
- [Licence](#licence)

---

## A tour in pictures

All pictures and clips below are made by the app itself: a script drives the real interface against the real Rust core ([`scripts/readme_media.py`](scripts/readme_media.py)). Each clip links to a full-quality MP4.

### From mind map to model

Write the process the way you think it — steps as subtopics, a question with answers as a decision, people as owners. Then right-click the branch and choose **As a model → BPMN process**: the branch becomes a real BPMN 2.0 process on a new sheet, with start and end events, an exclusive gateway with labelled paths, lanes for the people responsible, and task types from tags like `#user`, `#service` or `#send`. The rule check runs on the result straight away.

<a href="docs/readme/video/convert.mp4"><img src="docs/readme/video/convert.gif" alt="A branch 'Order handling' with the steps Check order, In stock? (yes: Ship goods, no: Send refusal) and Write invoice is turned into a BPMN process with one right click" width="100%"></a>

The same works for architecture: **As a model → ArchiMate view** turns subtopics named after layers (Business, Application, Technology, …) into groupings, reads element types from tags (`#actor`, `#process`, `#data`, `#server`, …) and picks the relationship between a topic and its subtopic from their types — assignment, composition, access. Labelled connections such as “uses” or “realizes” become serving and realization. The branch links to the new sheet, and one ⌘Z takes it all back.

<details>
<summary>The rules in detail</summary>

| In the mind map | Becomes in BPMN |
|---|---|
| Subtopics in order | Tasks connected by sequence flows, between a start and an end event |
| A step ending in `?` with two or more subtopics | Exclusive gateway; each subtopic is a path, joined again afterwards |
| `yes: Ship goods` | A path labelled “yes” whose first step is “Ship goods”; a bare `yes` / `no` only labels the path |
| A step with subtopics (no question) | Collapsed subprocess |
| Responsible person or task assignee | A lane in one pool; steps without a person stay in the lane before |
| `#user`, `#service`, `#script`, `#send`, `#receive`, `#manual`, `#rule` | User, service, script, send, receive, manual or business rule task |
| A topic that already is a BPMN element | Keeps its type (for example a message start event) |

| In the mind map | Becomes in ArchiMate |
|---|---|
| Subtopic named after a layer | Grouping for that layer; layers stacked top to bottom |
| `#actor`, `#role`, `#process`, `#function`, `#service`, `#interface`, `#data`, `#object`, `#component`, `#node`, `#device`, `#software`, `#goal`, `#requirement`, … (also in German) | The element type; process, service and the like take the layer (business, application, technology) |
| No tag | The usual element of the layer: business process, application component, node, goal, capability, work package |
| Topic → subtopic | Assignment (actor → behaviour), access (behaviour → data), composition (same kind), otherwise association |
| Connection labelled “uses”, “serves”, “realizes”, “reads”, “triggers”, “flows” | Serving, realization, access, triggering, flow |

</details>

### Capture fast

Type one thought per line into **Quick capture** (⇧⌘K), indent for subtopics, press ⌘↵ — the lines become a branch. On the map, **Tab** adds a subtopic and **Enter** the next topic, so you never reach for the mouse.

<a href="docs/readme/video/capture.mp4"><img src="docs/readme/video/capture.gif" alt="Quick capture: an indented list typed into a dialog becomes a branch of the map, then two more topics are added with Tab and Enter" width="100%"></a>

Pasting works the same way: an indented list or Markdown from anywhere becomes topics, a picture lands where the mouse pointer is, and maps from **XMind, MindManager, FreeMind, Freeplane, SimpleMind and iThoughts** open directly.

### Seven layouts, no overlaps

Mind map, radial, tree, org chart, fishbone, timeline — or free placement. Switching is one click and the topics glide to their new places. Branches you drag elsewhere stay where you put them, and **no topic ever lands on top of another**: a floating topic or a moved branch steps aside to the nearest free spot when the tree grows into it. Lines may cross; boxes may not.

<a href="docs/readme/video/layout-switch.mp4"><img src="docs/readme/video/layout-switch.gif" alt="The same project plan switching through the radial, org chart, fishbone, timeline and mind map layouts" width="100%"></a>

<img src="docs/readme/img/layouts.png" alt="Six layouts of the same project plan: mind map, radial, org chart, tree, fishbone and timeline" width="100%">

### Draw and highlight

Pencil, crayon, fountain pen, fineliner, brush, an alcohol marker and an airbrush — each with its own colour, width and opacity. With a pen, pressure shapes the stroke; with a mouse or finger, speed stands in for it. The eraser cuts away only what it touches (or whole strokes, if you prefer), and the lasso picks strokes to move, recolour or delete.

<a href="docs/readme/video/draw.mp4"><img src="docs/readme/video/draw.gif" alt="Highlighting a topic with the marker, drawing with the fountain pen and the brush, erasing part of two strokes, then selecting them with the lasso and moving them" width="100%"></a>

Strokes live on **layers**, as in a drawing program: show, hide, lock, fade, rename and stack them, below or above the topics. Strokes are vector objects, so they stay sharp at any zoom and export exactly as drawn.

<img src="docs/readme/img/drawing.png" alt="The drawing bar with seven tools above a mind map with a highlighted topic, a hand-drawn arrow and circle, and the layer panel open" width="100%">

### Notes, tabs and links

Your notes are plain **Markdown files** in a folder of your choice — the same folder works in Obsidian. Every open note and every sheet gets a **tab** under the toolbar; ⌃Tab moves through them.

Right-click a topic or branch and choose **Add new Markdown note**: the note is created in your project or notes folder (or in a folder next to the map), starts with the topic's title and its branch as an outline, and is linked to the topic at once.

Links go both ways. In a note, type `[[` and the app suggests other notes **and the topics and sheets of your map**; a click on such a link jumps right to the topic. On a topic, link to a note or **to one section of a note** (`Budget review › Open questions`). Each note lists everything that points to it, from notes and from maps.

<a href="docs/readme/video/links.mp4"><img src="docs/readme/video/links.gif" alt="Moving through tabs for two sheets and a note, typing [[Budg in the note, choosing the topic Budget, and following the new link back to the map" width="100%"></a>

<img src="docs/readme/img/notes.png" alt="The notes view with tabs for a sheet and two notes; the note Budget review lists a note and a topic that link to it" width="100%">

### Tasks and people

Any topic can be a task with status, priority, progress, start and due date. Mark it done and its parent tasks follow. A people directory per document assigns tasks and makes people responsible for whole branches; their avatars show on the map. The task list filters by person, due date or text (`@anna due:week #q1`).

<img src="docs/readme/img/tasks.png" alt="A project plan with task symbols on the milestones and the details of the task Delivery in the sidebar" width="100%">

### BPMN and ArchiMate

Real modelling, not just shapes. Every element has a type from **BPMN 2.0** (events with their triggers, task types, gateways, pools and lanes, data objects) or **ArchiMate 3** (all layers, all relationship types with their correct line styles). Lines between elements get the right relationship automatically and are routed around other elements. Rule hints mark a sequence flow that crosses a pool or an ArchiMate relationship the standard does not allow — they explain, they do not block.

<a href="docs/readme/video/diagram.mp4"><img src="docs/readme/video/diagram.gif" alt="Building an order process in BPMN: dragging a start event, tasks, a gateway and an end event from the palette, then connecting them with sequence flows" width="100%"></a>

<table>
  <tr>
    <td width="50%"><img src="docs/readme/img/bpmn.png" alt="The BPMN process template with pools, lanes, tasks, a gateway and message flows"></td>
    <td width="50%"><img src="docs/readme/img/archimate.png" alt="The ArchiMate layered view template with business, application and technology layers"></td>
  </tr>
  <tr>
    <td align="center"><sub>BPMN 2.0 — reads and writes BPMN XML with diagram information</sub></td>
    <td align="center"><sub>ArchiMate 3 — reads and writes the Open Group exchange format</sub></td>
  </tr>
</table>

BPMN and ArchiMate elements can also sit inside an ordinary mind map, next to your notes.

---

## All features

<details open>
<summary><b>Capture</b></summary>

- Tab adds a subtopic, Enter a topic below, typing replaces the text.
- Quick capture (⇧⌘K): one thought per line, indent for subtopics, or paste an indented list or Markdown.
- Per topic: a Markdown note, tags, web and e-mail links, links to topics, sheets, notes and note sections, any number of pictures and files, a table.
- Audio, video and screen recordings made in the app and attached to the topic.
- Pictures pasted with ⌘V land where the mouse is; topics with a picture are moved by the picture and resized by the corner handle.
</details>

<details>
<summary><b>Organise</b></summary>

- Drag a topic onto another to move it there; copy, cut, paste and duplicate whole branches.
- Search (⌘F) over titles, notes, tags and table cells, with filters such as `#tag`, `@name`, `owner:name`, `is:open`, `due:week`. Topics that do not match are dimmed or hidden.
- Outline view (⇧⌘O) as a second view of the same data, editable in both directions.
- Tabs for every sheet and every open note; ⌃Tab and ⌃⇧Tab move through them.
- Connections between any two topics, frames around groups, several sheets per document.
- On mind maps, topics never overlap: floating topics and moved branches step aside to the nearest free place.
- Time machine (clock button or ⌘K): a slider over the last 30 saved states and every step of this session. Play it back, compare any point with now (new, changed and moved topics are marked, removed ones shown as struck-out ghosts) and restore it — restoring is one step that ⌘Z takes back.
</details>

<details>
<summary><b>Draw and highlight</b></summary>

- Seven tools: pencil, crayon, fountain pen, fineliner, brush, marker (translucent, overlaps darken), airbrush. Each keeps its own colour, width and opacity.
- Pressure from a pen shapes the stroke; without a pressure signal, speed stands in for it.
- Eraser in four sizes that cuts away what it touches, or removes whole strokes; cut ends are blunt.
- Freehand lasso to select strokes, then move, recolour, change width or opacity, delete.
- Layers with visibility, lock, opacity, name and order (below or above the topics), plus duplicate, merge down and delete. Hidden layers are left out of exports.
- **Write with a pen like in a notebook.** Writing that starts on a topic belongs to it and moves with it; the topic grows around it. **Pages** (ruled, squared, dotted, blank) sit on the canvas like sheets of paper, and everything written on them moves with the page.
- **Zoom window:** a strip at the bottom shows a piece of the page enlarged. Write large, and it lands small and tidy on the page; when the writing reaches the dashed line the window moves on, at the end of the line it starts the next one.
- **Process template SIPOC-R / ETVX:** a sheet template (tab bar “+ ETVX” or ⌘K) with an empty step and a filled example, and a step you can insert anywhere: header data, entry gate (supplier, input, entry criteria, check method, measure if not met), task (steps, tools, RACI, risks), exit gate (output, customer, exit criteria, validation, release evidence, measure, “covers entry”) and a handover checklist. Right-click a step for the next step, chained exit → entry, with the outputs taken over as inputs. The app checks the method as hints: every entry criterion of B must be covered by an exit criterion of A (Exit A ≥ Entry B), every criterion needs a check method and a measure, vague words are pointed out. Long table cells now wrap.
- **Board tools like on a whiteboard:** a bar on the left with select, hand, sticky note, text, shape, pen, connection and frame. A click places a sticky note (eight colours; Tab while typing makes the next one to the right, long text shrinks to fit), a text field or a shape; drag to draw a shape at the size you want, or a frame around objects; start a connection on one object and drag to another.
- **Freehand shapes can be scaled and turned:** select strokes, drag a corner to make them larger or smaller (the tip grows with them), drag the knob above to turn them (Shift: 15° steps).
- **Handwritten notes, three ways:** right-click a topic → *Handwritten note*: on the topic (a ruled pad in the details, next to the typed note), on a sheet of its own (pages one below the other, zoom window, PDF export; the topic links to it), or as a file in the note folder (`Name.md` with `![[Name.ink.svg]]` — Obsidian shows the picture, the app writes on it).
- **Hold to straighten:** rest the pen at the end of a stroke and it becomes a straight line, a circle, a box or a diamond.
- **Pen tips:** the fountain pen and the marker have a nib with an angle and a roundness you set in the drawing bar (or let it turn with the pen where the device reports it). Lines get broad across the nib and fine along it, like a broad-edge pen or a chisel marker. The brush leaves bristle streaks, and pencil and crayon have a finer grain and darken where they overlap.
- **Pen feel:** smoothing that calms the hand without blurring quick letters (1€ filter, three levels), the pen's tilt shades with pencil and crayon, and the line keeps up with the tip by looking one step ahead. All from standard pointer events, so it works the same with Apple Pencil, Windows Ink and macOS tablets.
- Sketch to structure: draw boxes, circles and diamonds with lines or arrows between them, press **Structure** in the drawing bar, and they become topics and connections where you drew them. On a BPMN sheet a circle becomes a start or end event, a box a task, a diamond a gateway, and lines sequence flows. Shapes are recognised by fitting the outline, not by AI; handwriting inside a box becomes the topic's handwriting and moves with it; it is not read as text.
</details>

<details>
<summary><b>Present</b></summary>

- Layouts: mind map, radial, tree to the right, tree downwards, org chart, fishbone, timeline, free.
- An unbounded canvas: pan and zoom from 2 % to 4,000 %, fit to window, overview map, "back to content".
- Presentation mode (⇧⌘P) reveals the branches step by step.
- Light and dark appearance of the window, independent of the document's colour scheme.
</details>

<details>
<summary><b>Format</b></summary>

- Nine colour schemes, among them "High contrast" and "Print friendly".
- Fifteen shapes with filled, outline and soft templates; fill, border, text, shadow and glow per topic; line style and arrowheads per connection; bold or coloured words inside a topic.
- Save a format as your own template, make it the default for a shape, copy and paste formats (⌥⌘C, ⌥⌘V).
- A cascade of colour scheme → template → individual topic. "Reset formatting" removes only the individual changes.
</details>

<details>
<summary><b>BPMN and ArchiMate</b></summary>

- **Mind map → model:** turn a branch into a BPMN process (gateways from questions, lanes from people, task types from tags) or an ArchiMate view (groupings from layers, types from tags, relationships from types), on a new sheet, in one undoable step.
- BPMN and ArchiMate sheets with an element palette, typed relationships and document templates.
- Rule hints for things the specification rules out; they mark the problem without blocking it.
- Elements of both notations also inside mind maps (toolbar: "Elements").
- Import and export of BPMN 2.0 XML with diagram interchange and of the ArchiMate Model Exchange File Format.
</details>

<details>
<summary><b>Knowledge: notes, tasks, people, tables, learning</b></summary>

- A notes folder of Markdown files linked with `[[Name]]` and `[[Name#Section]]`, with backlinks from notes and maps.
- "Add new Markdown note" on any topic or branch: a new file in the project or notes folder (or next to the map), filled with the title and the branch, linked to the topic.
- Tasks with status, priority, progress, dates and assignees; a task list per document, sheet or branch.
- A people directory per document; people involved in a topic, assigned to a task, or responsible for a whole branch.
- Tables as topics of their own, edited on the sheet or in the sidebar; a range pasted from a spreadsheet becomes a table.
- Learning cards from notes, subtopics and `==marked==` passages, with spaced repetition and export for Anki or as a PDF to fold.
</details>

<details>
<summary><b>Files and exchange</b></summary>

- Three ways to keep work: a single `.mindmap` file, a project folder with several maps and their notes, or a packed `.mindproject` file.
- Automatic backup of unsaved work and recovery after a crash; saving writes to a temporary file first, so a crash never destroys a file.
- Export: PDF (one sheet, all sheets, or tiled for large prints), PNG (any resolution, transparent background), JPG, SVG, Markdown, HTML with embedded media, OPML, FreeMind, plain text, BPMN 2.0 XML, ArchiMate exchange file — for the sheet, all sheets or just the selected branch.
- PowerPoint (⌘K → “Export as PowerPoint”): a title slide per sheet with the map as a picture, then one slide per main branch with its subtopics as bullets in the branch colour, notes as speaker notes. Opens in PowerPoint, Keynote and Google Slides.
- Import: XMind, MindManager, FreeMind and Freeplane, SimpleMind, iThoughts, Markdown, OPML, plain text, BPMN 2.0 XML, ArchiMate exchange file.
</details>

<details>
<summary><b>Assistants via MCP</b></summary>

- AI assistants that speak the Model Context Protocol (Claude Desktop, Claude Code, OpenCode, …) can read and edit the open map through 40 tools: topics, tasks, people, tables, BPMN and ArchiMate diagrams, formats, sheets, exports as text.
- Off by default; listens only on `127.0.0.1`, protected by a key, can be set to read-only. Every change by an assistant can be undone with ⌘Z.
- Turn it on with ⌘K → "Connect assistants (MCP) …"; the dialog shows the configuration to copy.
</details>

<details>
<summary><b>Everyday comfort</b></summary>

- A command palette (⌘K) that reaches every action, a native menu bar, context menus everywhere.
- Undo for everything, including formatting, layout changes, drawing and deleting media.
- English and German interface, switchable at any time.
- Animations are short, explain what moved, and can be turned off.
</details>

---

## How it is built

<img src="docs/readme/img/architecture.png" alt="ArchiMate layered view of the app: a knowledge worker and an AI assistant use the desktop window; the interface talks to the Rust session, which is composed of the document core, layout and routing, the notation rules, and import and export; all runs on Tauri 2 with the system web view and the file system" width="100%">

<sub>Drawn in D'arulee MindMap as an ArchiMate layered view.</sub>

A few decisions shape everything else:

- **All domain logic is Rust.** Document model, commands and undo, the formatting cascade, layouts and line routing, BPMN and ArchiMate rules, file formats, import and export live in a Rust workspace (`crates/`) that knows nothing about the window. It is fast and tested on its own: property tests replay random command sequences and check that undo restores every state exactly.
- **Every change is a command.** The interface never edits the document directly; it sends a command, the core applies it and keeps the inverse. That is why undo, autosave and the assistant interface all work the same way.
- **One drawing path.** The interface draws each sheet as SVG; the SVG export uses the same code, and PNG and PDF are rendered from that SVG in Rust with the same bundled fonts. Export cannot drift from the screen.
- **Plain files.** A `.mindmap` file is a ZIP with a versioned `document.json` and content-addressed assets; notes are Markdown files. The format is described in [docs/FORMAT.md](docs/FORMAT.md).

```
crates/
  core/       document model, commands, undo/redo, style cascade
  layout/     automatic layouts, overlap separation, orthogonal routing
  notation/   BPMN and ArchiMate catalogues, rule checks, XML exchange
  io/         file format, migration, safe saving
  export/     PNG, PDF, PowerPoint, Markdown, OPML, FreeMind, HTML; importers for other apps
  session/    the API the window and the assistants talk to
  mcp/        Model Context Protocol server and development server
src-tauri/    thin Tauri 2 shell: window, dialogs, menus
ui/           React + TypeScript interface (Vite)
docs/         format, decisions, progress, usability, tutorials
```

---

## Build from source

You need [Rust](https://www.rust-lang.org/tools/install) (stable), [Node.js](https://nodejs.org/) with npm, and the [system packages Tauri 2 needs](https://tauri.app/start/prerequisites/) on your platform.

```sh
npm --prefix ui install
npm --prefix ui run tauri dev   # run the app
./scripts/package.sh            # build an installer for the system you are on
```

Installers end up in `target/release/bundle/`.

**Checks.** `./scripts/check.sh` runs `cargo fmt --check`, `cargo clippy`, `cargo test`, and type check, linter, tests and build of the interface. `scripts/ui_check.py` drives the whole interface in a browser against the real core (157 checks).

**The interface in a browser.** For working on the interface without the Tauri shell, run the core as a small development server:

```sh
cargo run -p mindmap-mcp --features devserver --bin devserver   # terminal 1
npm --prefix ui run dev                                         # terminal 2
```

---

## Keyboard shortcuts

On macOS as shown; on Windows and Linux, Ctrl replaces ⌘. Press **?** in the app for the full list.

<details>
<summary>Show shortcuts</summary>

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
| Next / previous tab | ⌃Tab / ⌃⇧Tab |
| Next / previous sheet | ⇧⌘] / ⇧⌘[ |
| Outline / map | ⇧⌘O |
| Presentation | ⇧⌘P |
| Overview map | ⇧⌘M |
| Sidebar | ⌘\ |
| Move between toolbar, map and sidebar | F6 |
| Back to the map, clear selection | Esc |
| All commands | ⌘K |
| Search and filter | ⌘F |
| Quick capture | ⇧⌘K |
| New / open or import / save | ⌘N / ⌘O / ⌘S |
| Export | ⌘E |
| Notes | ⇧⌘N |
| Help with all shortcuts | ? |

</details>

---

## Status and limitations

The app is in active development. These are the gaps known today, taken from [docs/PROGRESS.md](docs/PROGRESS.md) (section "Nicht geprüft", not verified):

- **Tested mostly in browser engines.** The whole interface is checked automatically in Chromium against the real Rust core, the main workflows also in WebKit, the engine of the macOS app. In the packaged macOS app, file dialogs, export through the save dialog, media playback, drag and drop from Finder and recording have only partly been tried by hand.
- **Pens and touch screens** have not been tested with real hardware. Pressure handling is verified by calculation and with simulated input; whether the macOS web view reports a graphics tablet's pressure is unknown.
- **Windows and Linux have not been built.** The release workflow exists but has never run. The macOS package is neither signed nor notarised.
- **Interchange files were not opened in the reference tools.** BPMN and ArchiMate exports pass round-trip and structure tests, but were not opened in Camunda Modeler, bpmn.io or Archi. The importers for other mind map apps were checked against sample files from other projects, not files from installed apps.
- **Large maps.** Panning and zooming were measured with 5,000 topics; editing a map of that size has a noticeable delay per change.
- **Accessibility.** Keyboard operation was not tested with a screen reader.
- The full list of third-party licence texts has not been generated yet.

---

## Documentation

- **Tutorials**, step by step with screenshots: [docs/tutorials](docs/tutorials/README.md) — your first map, notes, tasks and people, format and present, BPMN and ArchiMate, tables, projects and the notes folder, quick capture and the clipboard.
- **File format:** [docs/FORMAT.md](docs/FORMAT.md) (German)
- **Design decisions** and their reasons: [docs/DECISIONS.md](docs/DECISIONS.md) (German)
- **Usability findings** and how they were addressed: [docs/USABILITY.md](docs/USABILITY.md) (German)

---

## Licence

D'arulee MindMap is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Personal use, study, research and use by charities, educational institutions and public bodies are permitted. Any business or other commercial use needs a separate licence, available on request from the copyright holder — open an issue in this repository.

The source is available, but this is not open-source software as defined by the OSI. Only the licence text itself is binding. Fonts and libraries of others keep their own licences: [docs/THIRD-PARTY.md](docs/THIRD-PARTY.md).
