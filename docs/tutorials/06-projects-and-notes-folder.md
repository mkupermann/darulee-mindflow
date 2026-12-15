# 6 · Projects and the notes folder

There are three ways to keep your work:

- **A single file** (`.mindmap`): one map with all its pictures and recordings. This is what "Save" (⌘S) writes.
- **A project folder**: an ordinary folder with several maps and the Markdown notes that belong together.
- **A project file** (`.mindproject`): the whole project folder packed into one file, for handing over and archiving.

Shortcuts are written with the macOS symbols the app shows. On Windows and Linux, Ctrl replaces ⌘.

Where this tutorial says "choose a folder" or "choose a file", the desktop app opens the dialog of your system. These dialogs have not been tested in the packaged app yet; the pictures were taken in a browser.

## 1. Open or create a project folder

1. Build a small map, for example "Team offsite" with the topics "Venue", "Agenda" and "Budget".
2. Click "Project" at the lower left of the window (or ⌘K → "Open or create a project folder …"). The dialog explains the three ways.

   ![The Project dialog before a project is open](img/06-three-ways.png)

3. Click "Open or create a project folder …" and choose a folder. An empty or new folder becomes a project; the app writes the file `.darulee/project.json` into it.

The button at the lower left now shows the name of the project.

## 2. Save the map into the project

In the Project dialog, click "Save the current map in this project …", and give the file a name, here `Offsite plan`. The map appears under "Maps".

![The project with its first map](img/06-saved-in-project.png)

## 3. Notes in the project

The project folder is also the notes folder: every Markdown file in it is a note.

1. In the Project dialog, click "Show the project's notes" (or "Notes" in the toolbar, ⇧⌘N).
2. Click "+" next to "Search notes …" and choose "Blank". A note named "New note" is created. The other entries start the note from a template: meeting, planning, prompt, skill, risk, idea or task note, each with its sections and today's date.
3. Write Markdown on the left; the preview is on the right. Type `[[` to link to another note: `[[Lake hotel]]`. A link to a note that does not exist yet is shown dashed; clicking it creates the note.
4. Click "Rename" and give the note a name. Links to it are updated.

The list on the left shows the folder as a tree. Click a folder to close or open it; the number beside it counts what lies below. "List" above the tree shows all notes in one flat list, "Folders" brings the tree back.

To arrange the notes:

1. Click the folder button beside "+", type "Trips" and press Enter. The folder is made.
2. Drag a note onto the folder, or right-click the note and choose "Move to" → "Trips". Links to the note stay right.
3. Right-click a folder for "New note here", "New subfolder", "Rename" (also F2), "Move to" and "Delete". Deleting asks first and says how many notes and other files the folder holds; they are removed from disk.

Text files, PDFs, pictures, videos and sound files that lie in the folder are listed after the notes, each marked with its kind. Click one to see it in place of the editor; "Close preview" brings the note back.

![A note with two links, and its preview](img/06-notes.png)

"Linked from" below the preview lists the notes and topics that link to this one. The notes are ordinary `.md` files; the same folder can be opened in Obsidian or any Markdown program.

Click "Notes" in the toolbar again to return to the map.

## 4. A second map

1. Click "New" and choose "Project plan".
2. Click the project button at the lower left; the project stays open when you create or open another map.
3. Click "Save the current map in this project …" and name the file `Budget`.

"Maps" now lists both files; the one you are working on is marked "open". Click a map in the list to open it.

![The project with two maps and one note](img/06-project-folder.png)

## 5. Link a topic to another map of the project

1. Select a topic, here "Budget", and open the "Topic" tab.
2. Under "Links", choose a map from "+ Link a map of the project".

The link appears in the list with the name of the map, and the topic gets a link symbol. Save the map with ⌘S.

![A link to the map "Offsite plan"](img/06-link-map.png)

## 6. Pack the project into one file

1. Open the Project dialog and click "Pack as a project file …".
2. Choose where to save the `.mindproject` file.

A message confirms "Project file written" with the number of files. Save your maps first: the project file is made from the files in the folder.

![The message after packing the project](img/06-packed.png)

## 7. Open a project file

1. In the Project dialog, click "Open a project file …" and choose the `.mindproject` file.
2. Choose an empty folder to unpack the project into.

The app unpacks the file and opens that folder as the project.

![The unpacked project in its new folder](img/06-unpacked.png)

"Leave project" closes the project; the folder and its files stay where they are.
