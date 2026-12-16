# Notes in detail

The short version is in the [README](../../README.md#notes-tabs-and-links). This page keeps the details. Step by step with pictures: [tutorial 6, projects and the notes folder](../tutorials/06-projects-and-notes-folder.md).

## The folder as a tree

The list on the left shows the folder as a **tree**: folders with their subfolders and what is in them, empty folders included, each with the number of entries below it. Click a folder to close or open it; *List* shows all notes in one flat list instead. Searching always lists the matches flat, whatever folder they are in.

The path of the notes folder stands below the list, with **Change folder …** beside it to pick another one; the choice is kept, also while a project is open.

## Templates for a new note

**"+" offers templates** for the new note: blank, meeting note, planning note, prompt note, skill note, risk note, idea note and task note. Each starts with its sections and the date of the day, in the language of the interface; the note is made at once and its name is ready to be typed.

## Managing folders

**Folders** are managed right there. The folder button beside "+" makes a new one; a right-click on a folder (or the "⋯" beside it) offers *New note here*, *New subfolder*, *Rename* (also F2), *Move to* and *Delete*. Notes and folders can also be dragged onto a folder. When a folder moves, links that name a note with its folder follow, in other notes and on the topics of the open map. Deleting a folder asks first and says how many notes and other files go with it; it removes them from disk for good, not into the trash.

## Other files in the folder

**Other files** in the folder are shown too: text (`.txt`, `.log`, `.csv`), PDF, pictures, video and sound appear in the tree after the notes, marked with their kind. A click shows the file in place of the editor: text as text, a picture, a player for video and sound, the PDF in the viewer of the system's web view. Which video and sound formats play depends on that web view (on macOS: MP4, MOV, MP3, M4A, WAV and more). Files of other kinds and hidden files are left out, and so are `node_modules` and folders a build tool marked as its cache (`CACHEDIR.TAG`, as in cargo's `target`), so a notes folder that holds a code project stays fast.

## The format bar

Both sides of a note carry a format bar: bold, italic, struck through, highlighted, inline code, headings 1–3, plain text, list, numbered list, check box, quote, code block, link, link to a note, table, rule and formula. It formats what is marked, also while writing in the preview on the right; a format given twice is taken away again, and ⌘B and ⌘I work from the keyboard. The text stays Markdown. The preview now also shows `~~struck~~`, `==highlighted==`, quotes, fenced code, tables and rules.
