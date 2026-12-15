# Tutorials

Seven short walk-throughs of D'arulee MindFlow. Each takes a few minutes and starts from a new document, so you can read them in any order; the first one is the best place to begin.

| | Tutorial | What you do |
|---|---|---|
| 1 | [Your first mind map](01-first-map.md) | Add topics with Tab and Enter, rename, move a topic by dragging, undo, change the layout, fit the map to the window |
| 2 | [Notes, tasks and people](02-notes-tasks-people.md) | Write a note, add tags, links and files, turn topics into tasks, make a person responsible and find their topics, work with a Kanban board and its filter bar, plan on the task calendar, keep tasks in notes and give them a project and a subject |
| 3 | [Format and present](03-format-and-present.md) | Colour schemes, shapes, templates, copy format, presentation mode, overview map, export |
| 4 | [BPMN and ArchiMate](04-bpmn-and-archimate.md) | A BPMN process and an ArchiMate view from templates, rule hints, and elements inside a mind map |
| 5 | [Tables](05-tables.md) | Insert a table, edit cells, add rows and columns, paste from a spreadsheet |
| 6 | [Projects and the notes folder](06-projects-and-notes-folder.md) | Single file, project folder and project file; notes with `[[links]]` |
| 7 | [Quick capture and the clipboard](07-quick-capture-and-clipboard.md) | Quick capture, pasting lists, copy and duplicate, command palette, help, language and appearance |

## Conventions

- Names of buttons, tabs and menu entries are written as the English interface shows them, in quotation marks.
- Keyboard shortcuts use the macOS symbols the app shows: ⌘ Command, ⇧ Shift, ⌥ Option, ⌫ Backspace. On Windows and Linux, Ctrl replaces ⌘.
- The app is not released yet; see [Build from source](../../README.md#build-from-source) for how to start it.

## About the screenshots

All pictures are taken by [`scripts/tutorial_shots.py`](../../scripts/tutorial_shots.py). The script performs the steps of the tutorials in a headless Chromium against the real Rust core and writes the pictures to [`img/`](img/). They show the interface in a browser, not the packaged desktop app: the window frame is missing, and where the desktop app opens a file or folder dialog, the browser asks for a path instead. Run the script again after a change to the interface to renew the pictures.
