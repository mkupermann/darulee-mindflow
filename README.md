<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/wordmark-dark.svg">
  <img alt="D'arulee MindFlow" src="docs/brand/wordmark-light.svg" width="460">
</picture>

**Think in mind maps. Write by hand. Finish in diagrams.**

A desktop app for capturing ideas fast, sorting them into maps and boards, writing and sketching by hand,<br>
and turning the good parts into real BPMN processes, ArchiMate views and audit-ready process templates — in one document.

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

## Why D'arulee MindFlow?

Most tools stop where the real work starts. You collect ideas in one app, plan the tasks in a second, draw the process in a third, the architecture in a fourth, and keep the notes in a fifth. D'arulee MindFlow keeps that path in one document:

- **Capture** at the speed of typing — Tab, Enter, or paste a whole outline.
- **Enrich** each topic with notes, tasks, people, links, pictures, recordings and tables.
- **Manage your activities** — every task of the document in a list, on a Kanban board or in a calendar by day, week and month.
- **Work with AI** — chat in the sidebar with the assistant already installed on your machine, or let assistants read and edit the map via MCP.
- **Write and sketch by hand** with seven pressure-sensitive pens, nibs you can turn, pages and a zoom window — on topics, on pages or as handwritten notes.
- **Lay it out on a board** with sticky notes, shapes, text, connections and frames, as on a whiteboard.
- **Model or import** the parts that matter as proper BPMN 2.0 and ArchiMate 3 diagrams, with rule hints — or let a branch or a sketch turn itself into one.
- **Make processes auditable** with the SIPOC-R / ETVX template: every step checks its input and its output, and the app points out gaps at the handovers.
- **Go back in time** to any saved state or step, compare it with now, and restore it.
- **Hand over** as PDF, PNG, SVG, PowerPoint, Markdown, OPML, BPMN XML, ArchiMate exchange files and more — and what you export looks exactly like the screen.

## Who it is for

The requirements and many decisions about usability come from feedback by IT program and project managers, product owners, Scrum masters, developers, line managers, coaches and people working their way into a new subject. Thank you for it — more is welcome as an [issue](https://github.com/mkupermann/darulee-mindflow/issues). The table also names roles the app serves with its modelling and process tools. Find yours and jump to what matters to you.

| You are … | You want to … | What the app gives you | Start here |
|---|---|---|---|
| **IT program or project manager** | keep plan, tasks, owners and dates in one picture, and report on it | Project plan template; tasks with status, priority, progress and dates; people responsible for whole branches; the calendar by day, week and month; export as PowerPoint or PDF; the time machine to compare with an earlier state | [Tasks and people](#tasks-and-people) · [Task calendar](#task-calendar) · [Present as PowerPoint](#present-as-powerpoint) |
| **Product owner** | turn loose ideas into an ordered backlog | Quick capture of a whole outline; any topic becomes a task; a Kanban board whose columns set the status; tags, priorities and filters | [Capture fast](#capture-fast) · [Kanban board](#kanban-board) |
| **Scrum master** | see who works on what, and collect a team's points on one screen | The board filtered by person, tag or project; subtasks with a count of what is done; sticky notes, frames and connections on a board you show and fill in for the group | [Kanban board](#kanban-board) · [A board like a whiteboard](#a-board-like-a-whiteboard) |
| **Developer** | think next to the code without leaving plain files | Notes as Markdown files with links and formulas; the AI chat with Claude Code, Codex, OpenCode or a local Ollama model; MCP for your own assistants; a documented file format (ZIP with JSON) and a Rust core you can read | [AI chat and assistants](#ai-chat-and-assistants) · [Notes, tabs and links](#notes-tabs-and-links) · [How it is built](#how-it-is-built) |
| **Line manager** | know who is responsible for what, and keep meetings and follow-ups together | A people directory per document; tasks by person in list, board and calendar; a meeting note template; check boxes in a note that are real tasks (`@Anna`, due day) | [Tasks and people](#tasks-and-people) · [Notes, tabs and links](#notes-tabs-and-links) |
| **Coach, trainer or facilitator** | show and build up a picture in front of a group, by hand where that is faster | A whiteboard with sticky notes in eight colours; seven pens, pages and handwritten notes; presentation mode that reveals a map branch by branch | [A board like a whiteboard](#a-board-like-a-whiteboard) · [Write by hand](#write-by-hand-pages-and-the-zoom-window) |
| **Consultant or business analyst** | get from workshop notes to a process the client can read | A branch becomes a BPMN process with one right-click; a hand-drawn sketch becomes topics and connections; BPMN 2.0 XML, PDF and PowerPoint to hand over | [From mind map to model](#from-mind-map-to-model) · [Sketch to structure](#sketch-to-structure) |
| **Enterprise architect** | model a landscape properly, not just draw boxes | ArchiMate 3 with all layers and relationship types, hints where the standard rules a relationship out, the Open Group exchange format, and a branch turned into a layered view | [BPMN and ArchiMate](#bpmn-and-archimate) |
| **Process or quality manager** | make every handover between process steps checkable | The SIPOC-R / ETVX template with entry and exit gates per step, and hints for gaps at the interfaces, criteria without a check method and vague wording | [Process template SIPOC-R / ETVX](#process-template-sipoc-r--etvx) |
| **Anyone working into a new subject** | read, connect and remember | Linked notes with backlinks; pictures, recordings and files on every topic; learning cards with spaced repetition and export for Anki; handwriting where typing gets in the way | [Notes, tabs and links](#notes-tabs-and-links) · [Handwritten notes](#handwritten-notes) · [All features](#all-features) |

**Licence in one line:** free for personal use, study, research, charities, educational institutions and public bodies. Use in a business needs a commercial licence, on request — see [Licence](#licence).

> [!NOTE]
> **Windows preview:** download the [MSI installer for Windows (x64)](https://github.com/mkupermann/darulee-mindflow/releases/tag/windows-0.1.0-preview). It is unsigned and barely tested. There is no release for macOS or Linux yet. You can [build the app from source](#build-from-source) on macOS and Windows. The Linux build is prepared but untested. See [Status and limitations](#status-and-limitations) before relying on it.

---

## Contents

- [Who it is for](#who-it-is-for)
- [A tour in pictures](#a-tour-in-pictures)
  - [From mind map to model](#from-mind-map-to-model) · [Capture fast](#capture-fast) · [Seven layouts, no overlaps](#seven-layouts-no-overlaps) · [A board like a whiteboard](#a-board-like-a-whiteboard) · [Draw with real pens](#draw-with-real-pens) · [Write by hand: pages and the zoom window](#write-by-hand-pages-and-the-zoom-window) · [Handwritten notes](#handwritten-notes) · [Sketch to structure](#sketch-to-structure) · [Notes, tabs and links](#notes-tabs-and-links) · [Tasks and people](#tasks-and-people) · [Kanban board](#kanban-board) · [Task calendar](#task-calendar) · [AI chat and assistants](#ai-chat-and-assistants) · [Time machine](#time-machine) · [BPMN and ArchiMate](#bpmn-and-archimate) · [Process template SIPOC-R / ETVX](#process-template-sipoc-r--etvx) · [Present as PowerPoint](#present-as-powerpoint)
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

### A board like a whiteboard

A bar on the left edge holds the board tools: select, hand, **sticky note**, text, shape, pen, connection and frame. Click to place a sticky note and type — **Tab** makes the next one right beside it, and long text shrinks until it fits. Draw a shape out at the size you want, start a connection on one object and drag to another, draw a frame around a group. After each object the selection tool is back, so you never get stuck in a mode.

<a href="docs/readme/video/board.mp4"><img src="docs/readme/video/board.gif" alt="Three yellow sticky notes typed one after the other with Tab, an ellipse drawn out and labelled, a connection from the first note to it, and a frame drawn around everything" width="100%"></a>

### Draw with real pens

Pencil, crayon, fountain pen, fineliner, brush, an alcohol marker and an airbrush — each with its own colour, width and opacity. With a pen, pressure shapes the stroke and the pen's tilt shades with pencil and crayon; with a mouse or finger, speed stands in for it. The **fountain pen and the marker have a nib**: set its angle and roundness in the drawing bar (or let it turn with the pen), and lines get broad across the nib and fine along it, like a broad-edge pen or a chisel marker. The brush leaves bristle streaks; pencil and crayon have grain and darken where they overlap.

<a href="docs/readme/video/pens.mp4"><img src="docs/readme/video/pens.gif" alt="The same wave drawn with pencil, crayon, fountain pen, brush and marker, then the fountain pen's nib turned to 125 degrees and a large wave drawn with it" width="100%"></a>

The eraser cuts away only what it touches (or whole strokes, if you prefer). The lasso picks strokes to move, recolour or delete — and **selected strokes get handles**: drag a corner to make a freehand shape larger or smaller, drag the knob above to turn it.

<a href="docs/readme/video/draw.mp4"><img src="docs/readme/video/draw.gif" alt="Highlighting a topic with the marker, drawing with the fountain pen and the brush, erasing part of two strokes, then selecting them with the lasso and moving them" width="100%"></a>

Strokes live on **layers**, as in a drawing program: show, hide, lock, fade, rename and stack them, below or above the topics. Strokes are vector objects, so they stay sharp at any zoom and export exactly as drawn.

<img src="docs/readme/img/drawing.png" alt="The drawing bar with seven tools above a mind map with a highlighted topic, a hand-drawn arrow and circle, and the layer panel open" width="100%">

### Write by hand: pages and the zoom window

Writing that starts on a topic **belongs to that topic** and moves with it; the topic grows around it. For longer notes, put a **page** on the canvas — ruled, squared, dotted or blank. Everything written on it moves with the page; a grip on the top edge and a corner move and resize it even with the pen in hand.

The **zoom window** at the bottom shows a piece of the page enlarged. Write large and comfortably, and the writing lands small and tidy on the page; when it reaches the dashed line, the window moves on, and at the end of the line it starts the next one. **Rest the pen** at the end of a stroke and it straightens into a line, a circle, a box or a diamond.

<a href="docs/readme/video/writing.mp4"><img src="docs/readme/video/writing.gif" alt="A ruled page is put on the canvas and written on with the fountain pen, then the zoom window opens at the bottom: large writing in the strip appears small on the page, and New line moves to the next line" width="100%"></a>

The ink is calmed by a 1€ filter (three levels) that smooths a trembling hand without blurring quick letters, and the line keeps up with the tip by looking one step ahead. All of it comes from standard pointer events, so it behaves the same with Apple Pencil, Windows Ink and macOS tablets.

### Handwritten notes

Right-click a topic and choose **Handwritten note** — in one of three places:

- **On the topic:** a ruled pad in the details, next to the typed note; it grows downward as you write.
- **On a sheet of its own:** pages one below the other, with the zoom window and PDF export; the topic links to the sheet.
- **As a file in the notes folder:** `Name.md` embeds `Name.ink.svg`. Any viewer (and Obsidian) shows the picture; the app writes on it right inside the note, with typed Markdown before and after.

<a href="docs/readme/video/handnote.mp4"><img src="docs/readme/video/handnote.gif" alt="Right-clicking the topic Budget, choosing Handwritten note on the topic, and writing three lines and a red line on the ruled pad in the details" width="100%"></a>

### Sketch to structure

Draw boxes, circles and diamonds with lines or arrows between them, press **Structure** in the drawing bar — and they become topics and connections where you drew them. On a BPMN sheet a circle becomes a start or end event, a box a task, a diamond a gateway and lines sequence flows. Shapes are recognised by fitting the outline, not by AI; writing inside a box becomes the topic's handwriting and moves with it.

<a href="docs/readme/video/sketch.mp4"><img src="docs/readme/video/sketch.gif" alt="Two hand-drawn boxes and a circle with arrows between them become three topics with two connections, which are then named Idea, Plan and Launch" width="100%"></a>

### Notes, tabs and links

Your notes are plain **Markdown files** in a folder of your choice — the same folder works in Obsidian. Every open note and every sheet gets a **tab** under the toolbar; ⌃Tab moves through them.

The list on the left shows the folder as a **tree** of folders, notes and other files; text, PDF, pictures, video and sound open in place. **“+”** offers templates for a new note (meeting, planning, risk, idea, task and more), both sides of a note carry a **format bar**, and folders are made, renamed, moved and deleted right in the tree — links follow when a folder moves.

Right-click a topic or branch and choose **Add new Markdown note**: the note is created in your project or notes folder (or in a folder next to the map), starts with the topic's title and its branch as an outline, and is linked to the topic at once.

Links go both ways. In a note, type `[[` and the app suggests other notes **and the topics and sheets of your map**; a click on such a link jumps right to the topic. On a topic, link to a note or **to one section of a note** (`Budget review › Open questions`). Each note lists everything that points to it, from notes and from maps. Formulas written as `$…$` or `$$…$$` are typeset, as in Obsidian.

<a href="docs/readme/video/links.mp4"><img src="docs/readme/video/links.gif" alt="Moving through tabs for two sheets and a note, typing [[Budg in the note, choosing the topic Budget, and following the new link back to the map" width="100%"></a>

<img src="docs/readme/img/notes.png" alt="The notes view with tabs for a sheet and two notes; the list on the left shows folders, subfolders, notes and files as a tree; the note Budget review lists a note and a topic that link to it" width="100%">

All of it in detail: [docs/guide/notes.md](docs/guide/notes.md).

### Tasks and people

Any topic can be a task with status, priority, progress, start and due date. Mark it done and its parent tasks follow. A people directory per document assigns tasks and makes people responsible for whole branches; their avatars show on the map. The task list filters by person, due date or text (`@anna due:week #q1`).

A Markdown check box in a note is a task too (`- [ ] Get the offer @Anna #purchasing 📅 2026-12-18`). Tasks have **subtasks**, every task can name a **project** and a **subject**, and every task says where it lies — on which board or in which note.

<img src="docs/readme/img/tasks.png" alt="A project plan with task symbols on the milestones and the details of the task Delivery in the sidebar" width="100%">

### Kanban board

The template *Kanban board* (New, or **+ Kanban** for a sheet in the open document) lays tasks out in columns: Backlog, In progress, Blocked, Done. A column sets the status: drop a card on it and the task takes that status, change the status and the card moves to its column. The filter bar above the board narrows the cards by person, tag, project and subject.

<img src="docs/readme/img/kanban.png" alt="The Kanban board template with the columns Backlog, In progress, Blocked and Done; the filter bar above it has the chip Anna switched on, her two cards stand out and the rest is dimmed" width="100%">

### Task calendar

*Calendar* in the toolbar (or ⌘K) shows the tasks of the whole document on the days they are due, as a day, a week or a month. Drag a task onto another day and its due date changes; tasks without a due date wait in a column beside the calendar. A double click on a day makes a new task due that day, and chips filter by responsible person, status, priority and tag.

<img src="docs/readme/img/calendar.png" alt="The task calendar in the month view for December 2026: three tasks stand on the days they are due, with priority and the person responsible; chips above filter by person, status and priority" width="100%">

Boards, calendar, subtasks and tasks in notes in detail: [docs/guide/tasks.md](docs/guide/tasks.md).

### AI chat and assistants

The **AI** tab of the sidebar chats with an assistant that is already installed on your machine: Claude Code, Codex, OpenCode or Ollama. The app brings no model and no account of its own. What you see goes along as context — the selected branch or the whole sheet, the open note — and the panel says whether the question stays on the machine (local Ollama models) or goes to the service behind the assistant. In **Ask** mode the assistant proposes changes and you apply or discard each one; in **Auto** they are made at once. Changes to the map are commands like any other, so ⌘Z takes them back.

The other way round works as well: assistants that speak the Model Context Protocol (Claude Desktop, Claude Code, OpenCode, …) can read and edit the open map through 41 tools. That is off by default, listens only on `127.0.0.1` and is protected by a key.

### Time machine

Every step of the session and the last 30 saved states lie on one slider. Slide back to look at an earlier state — the sheet is read-only while you look — play the history like a film, or **compare** any point with now: new, changed and moved topics are marked, removed ones appear as struck-out ghosts where they were. **Restore** makes that state current in one step, and ⌘Z takes it back.

<a href="docs/readme/video/timemachine.mp4"><img src="docs/readme/video/timemachine.gif" alt="Two topics are added to the project plan, then the time machine slides back four steps, compares with now, and plays the history back to the present" width="100%"></a>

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

**Properties.** A diagram element can carry named values (tab *Element* → *Properties*). The ArchiMate exchange reads and writes them with their definitions, takes free labels along as text boxes and containers as frames, and writes names in the language of the interface. Tables and tags have no counterpart in that format and stay out of the file.

### Process template SIPOC-R / ETVX

For process and quality work there is a template that combines **SIPOC-R** (supplier, input, process, output, customer + requirements) with **ETVX** (entry, task, validation, exit). Each process step is a frame with five tables: header data, **entry gate** (input, supplier, entry criteria, check method, responsible, measure if not met), **task** (main steps, tools, RACI roles, risks), **exit gate** (output, customer, exit criteria, validation, release evidence, measure if deviating, *covers entry*) and a **handover checklist**.

Click **+ ETVX** in the tab bar for a sheet with an empty step and a filled example (order handling, step P-02 hands over to P-03). Right-click a step for the **next step, chained exit → entry**: the outputs become the new step's inputs. The app checks the method as hints, never as a block — **every entry criterion of B must be covered by an exit criterion of A (Exit A ≥ Entry B)**, every criterion needs a check method and a measure, and vague words such as "good quality" or "timely" are pointed out.

<a href="docs/readme/video/etvx.mp4"><img src="docs/readme/video/etvx.gif" alt="The ETVX template sheet with an empty step and two example steps; a chained step P-04 is added after P-03, then a close-up of the exit gate with its column covers entry and the handover checklist" width="100%"></a>

### Present as PowerPoint

⌘K → **Export as PowerPoint** makes a presentation from the map: a title slide per sheet with the map as a picture, then one slide per main branch with its subtopics as bullets and a bar in the branch colour; notes become speaker notes. It opens in PowerPoint, Keynote and Google Slides. And for presenting inside the app, presentation mode (⇧⌘P) reveals the branches one by one.

<img src="docs/readme/img/pptx.png" alt="Three slides made by the app from the project plan: a title slide with the map as a picture, and slides for the branches with their subtopics as bullets" width="70%">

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
- Search (⌘F) over titles, notes, tags and table cells, with filters such as `#tag`, `@name`, `owner:name`, `is:open`, `due:week`. Commas give alternatives (`#a,b`, `@anna,ben`). Topics that do not match are dimmed or hidden.
- **Kanban board** template: columns that set the task status and show how many cards they hold, cards that follow their status, and a filter bar with chips for people and tags.
- **Task calendar**: day, week and month view of all tasks by due date, filters for person, status, priority and tag, drag and drop to change the due date.
- Outline view (⇧⌘O) as a second view of the same data, editable in both directions.
- Tabs for every sheet and every open note; ⌃Tab and ⌃⇧Tab move through them.
- Connections between any two topics, frames around groups, several sheets per document.
- On mind maps, topics never overlap: floating topics and moved branches step aside to the nearest free place.
- Time machine (History button or ⌘K): a slider over the last 30 saved states and every step of this session. Play it back, compare any point with now (new, changed and moved topics are marked, removed ones shown as struck-out ghosts) and restore it — restoring is one step that ⌘Z takes back.
</details>

<details>
<summary><b>Draw and write</b></summary>

- Seven tools: pencil, crayon, fountain pen, fineliner, brush (bristle streaks), marker (translucent, overlaps darken), airbrush. Each keeps its own colour, width and opacity.
- Nib with angle and roundness for fountain pen, fineliner, brush and marker; optionally it turns with the pen. Turning a stroke turns its nib.
- Pressure and tilt from a pen; without a pressure signal, speed stands in for it. Smoothing in three levels (1€ filter), look-ahead so the line keeps up with the tip.
- Eraser in four sizes that cuts away what it touches, or removes whole strokes; it also works on handwriting on topics and pages.
- Freehand lasso to select strokes, then move, scale (corner handles), turn (knob, ⇧ for 15° steps), recolour, change width or opacity, delete.
- Layers with visibility, lock, opacity, name and order (below or above the topics), plus duplicate, merge down and delete. Hidden layers are left out of exports.
- Writing on a topic belongs to it and moves with it. Pages (ruled, squared, dotted, blank) with a grip and a resize corner that work while writing.
- Zoom window for writing large and placing small, moving on by itself.
- Hold to straighten: a resting pen turns a stroke into a line, circle, box or diamond.
- Handwritten notes on the topic, on a sheet of its own, or as `.ink.svg` file in the notes folder.
- Sketch to structure: drawn boxes, circles and diamonds become topics (on BPMN sheets events, tasks, gateways), lines and arrows connections.
</details>

<details>
<summary><b>Board</b></summary>

- Tools on the left: select, hand, sticky note, text, shape, pen, connection, frame.
- Sticky notes in eight colours; Tab while typing makes the next one; the text shrinks to fit the note.
- Shapes placed by a click or drawn out at the size you want; free text fields; frames drawn around objects; connections dragged from object to object.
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
- **SIPOC-R / ETVX process template:** steps with entry gate, task, exit gate and handover check as tables; chained steps (exit → entry); hints for interface gaps (Exit A ≥ Entry B), criteria without check method or measure, and vague words. Long table cells wrap.
- Elements of both notations also inside mind maps (toolbar: "Elements").
- Import and export of BPMN 2.0 XML with diagram interchange and of the ArchiMate Model Exchange File Format.
</details>

<details>
<summary><b>Knowledge: notes, tasks, people, tables, learning</b></summary>

- A notes folder of Markdown files linked with `[[Name]]` and `[[Name#Section]]`, with backlinks from notes and maps. The notes are shown as a tree of folders and subfolders, or as a flat list; folders are made, renamed, moved and deleted in the tree, and text, PDF, picture, video and sound files in the folder get a preview.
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
<summary><b>AI chat in the sidebar</b></summary>

- The tab **AI** of the sidebar chats with an assistant installed on your machine: Claude Code, Codex, OpenCode or Ollama. The app starts the program you already have and set up; it brings no model and no account of its own.
- What you see on the left goes along as context: the selected branch or the whole sheet, the open note, or a text file of the notes folder. The line above the input says what is sent; untick it and only the question goes out. The panel also says whether the question stays on the machine (local Ollama models) or goes to the service behind the assistant.
- **Ask** (default): the assistant proposes changes (new topics, a new wording, a topic's note, text for a note) and you apply or discard each. **Auto**: changes are made at once. Replacing a whole note asks in both modes. Changes to the map are commands like any other, so ⌘Z takes them back.
- **Ask the AI** in the right-click menu of a topic, a note or a file, and in ⌘K, with ready questions (summarise, suggest subtopics, find gaps and risks, derive tasks) or your own.
- **Read files and the internet** (on unless you switch it off): the assistant may read files on your machine and fetch pages from the internet and the network. It still cannot write files or run commands; changes go through the proposals above. Claude Code follows the switch. OpenCode always reads (it runs as its read-only agent, which is the only way found to keep it from writing files and running commands), Codex always reads files, Ollama models have no tools. Text an assistant reads in a file or on a page can try to steer it; with *Auto* on, such an answer changes the map without asking.
- **Effort**: default, low, medium or high, for Claude Code, Codex and Ollama (where it is how long the model thinks).
- **Attach files** with the paper clip: text files go along with their text, other files by their place for the assistant to read.
- **History**: earlier chats are kept on your machine, named after their first question; open one again or delete it.

</details>

<details>
<summary><b>Assistants via MCP</b></summary>

- AI assistants that speak the Model Context Protocol (Claude Desktop, Claude Code, OpenCode, …) can read and edit the open map through 41 tools: topics, tasks, people, tables, BPMN and ArchiMate diagrams, formats, sheets, exports as text.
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

<sub>Drawn in D'arulee MindFlow as an ArchiMate layered view.</sub>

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

**Windows.** The build produces an MSI. There is no `-setup.exe`: the apostrophe in the product name breaks Tauri's NSIS template, so that format is switched off in `src-tauri/tauri.windows.conf.json`.

The result is `target/release/bundle/msi/D'arulee MindFlow_0.1.0_x64_en-US.msi` (about 11 MB, x64). It installs for all users of a machine into `C:\Program Files\D'arulee MindFlow` and needs administrator rights. For an unattended rollout:

```
msiexec /i "D'arulee MindFlow_0.1.0_x64_en-US.msi" /qn /norestart
```

The installer is not signed, so SmartScreen warns on a double click. The app needs the WebView2 runtime, which Windows 11 ships.

**Checks.** `./scripts/check.sh` runs `cargo fmt --check`, `cargo clippy`, `cargo test`, and type check, linter, tests and build of the interface. `scripts/ui_check.py` drives the whole interface in a browser against the real core (436 checks).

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
| Straighten a stroke | rest the pen at its end |
| Next sticky note while typing | Tab |

</details>

---

## Status and limitations

The app is in active development. These are the gaps known today, taken from [docs/PROGRESS.md](docs/PROGRESS.md) (section "Nicht geprüft", not verified):

- **Tested mostly in browser engines.** The whole interface is checked automatically in Chromium against the real Rust core, the main workflows also in WebKit, the engine of the macOS app. In the packaged macOS app, file dialogs, export through the save dialog, media playback, drag and drop from Finder and recording have only partly been tried by hand.
- **Pens and touch screens** have not been tested with real hardware. Pressure, tilt, pen rotation and palm rejection are verified by calculation and with simulated input; whether the macOS web view reports a graphics tablet's pressure is unknown. The pens are vector strokes: close to, but not the same as, a raster brush engine such as Procreate's.
- **PowerPoint files** were checked with python-pptx and macOS Quick Look, not opened in PowerPoint, Keynote or Google Slides. Whether Obsidian shows the `.ink.svg` of a handwritten note was not tried.
- **Windows is built and checked by automation, not by long use.** On 4 December 2026 the full check suite passed on Windows 11 and the built app was driven through its debugging port: pinch zoom (simulated gesture), keyboard, save and open with umlauts in the path, export, images, notes folder and the file dialogs. Not tried: the pinch with real fingers, a real audio or video recording, pen and touch, and the release workflow. The MSI is not signed, there is no `-setup.exe` and no ARM build, and `.mindmap` files are not associated with the app.
- **Linux has not been built.** The release workflow exists but has never run. The macOS package is neither signed nor notarised.
- **Interchange files were not opened in the reference tools.** BPMN and ArchiMate exports pass round-trip and structure tests, but were not opened in Camunda Modeler, bpmn.io or Archi. The importers for other mind map apps were checked against sample files from other projects, not files from installed apps.
- **Large maps.** Panning and zooming were measured with 5,000 topics; editing a map of that size has a noticeable delay per change.
- **One person, one machine.** There is no editing by several people at the same time and no cloud synchronisation. A board is shown to a group from one screen; files are shared as files.
- **Accessibility.** Keyboard operation was not tested with a screen reader.

---

## Documentation

- **Tutorials**, step by step with screenshots: [docs/tutorials](docs/tutorials/README.md) — your first map, notes, tasks and people, format and present, BPMN and ArchiMate, tables, projects and the notes folder, quick capture and the clipboard.
- **In detail:** [notes](docs/guide/notes.md) — folder tree, templates, format bar, other files; [tasks, boards and the calendar](docs/guide/tasks.md) — Kanban, calendar, subtasks, tasks in notes, project and subject.
- **File format:** [docs/FORMAT.md](docs/FORMAT.md) (German)
- **Design decisions** and their reasons: [docs/DECISIONS.md](docs/DECISIONS.md) (German)
- **Usability findings** and how they were addressed: [docs/USABILITY.md](docs/USABILITY.md) (German)

---

## Licence

D'arulee MindFlow is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Personal use, study, research and use by charities, educational institutions and public bodies are permitted. Any business or other commercial use needs a separate licence, available on request from the copyright holder — open an issue in this repository.

The source is available, but this is not open-source software as defined by the OSI. Only the licence text itself is binding. Fonts and libraries of others keep their own licences: [docs/THIRD-PARTY.md](docs/THIRD-PARTY.md).

The full licence texts of everything bundled with the app are in [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md). The installers ship that file together with `LICENSE.md`.

Pull requests are not accepted for now. The reason and what is welcome instead are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Trademarks

ArchiMate® and TOGAF® are registered trademarks of The Open Group. BPMN™ and Business Process Model and Notation™ are trademarks of the Object Management Group. All other product and company names in this repository and in the app, such as XMind, MindManager, SimpleMind, iThoughts, Freeplane, FreeMind, Obsidian, Anki, Procreate, Camunda, PowerPoint, Windows, Keynote, macOS, Apple Pencil and Google Slides, are trademarks of their owners. They are named only to say which formats and tools the app works with.

D'arulee MindFlow is an independent project. It is not affiliated with, endorsed by or certified by The Open Group, the Object Management Group or any of these owners.
