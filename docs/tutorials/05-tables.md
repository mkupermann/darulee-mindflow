# 5 · Tables

Some things are a table, not a branch: a comparison of venues, a price list, a schedule. A table is a topic of its own and can be placed on any sheet, in a mind map as well as in a BPMN or ArchiMate diagram.

Shortcuts are written with the macOS symbols the app shows. On Windows and Linux, Ctrl replaces ⌘.

## 1. Insert a table

1. In a new document, name the central topic `Team offsite` and keep it selected.
2. Click "Table" in the toolbar. A new subtopic with a table of three columns and three rows appears. ("Add a table" in the context menu of a topic and "Insert a table" in the command palette, ⌘K, lead to tables too.)
3. Press F2, type `Venues` and press Enter to give the table a title.

The "Topic" tab in the sidebar now has a "Table" section with the same cells.

![A new table as a subtopic, and its cells in the Topic tab](img/05-insert.png)

## 2. Edit cells on the sheet

1. Double-click the cell "Column 1". It opens for editing.
2. Type `Venue` and press Tab. Tab confirms the cell and moves to the cell on the right. Type `Seats`, press Tab, type `Price per day`.
3. Press Enter. Enter confirms the cell and moves to the cell below.
4. Press Esc to stop editing. Esc discards what you typed in the cell that is open, so confirm with Enter or Tab first.
5. Double-click the first cell of the second row, type `Lake hotel`, press Enter, type `Old mill`, press Enter.

![Editing a cell directly on the sheet](img/05-edit-cell.png)

The first row is shown as the heading. To change that, untick "First row is the heading" in the "Topic" tab.

## 3. Add and remove rows and columns

Rows and columns are managed in the "Table" section of the "Topic" tab.

1. Select the table topic by clicking its title "Venues".
2. In the sidebar, click into a cell of the last row. The line above the buttons says where you are, for example "Insert and delete at Row 3, Column 1".
3. Click "Row below". A fourth row is added.
4. Click into the cell "Price per day" and click "Column right". Type `Distance` into the new heading cell.

"Row above", "Column left", "Delete row" and "Delete column" work the same way, at the cell the cursor is in. "Remove table" removes the table from the topic.

![The Table section with the buttons for rows and columns](img/05-rows-columns.png)

A table can have at most 100 rows and 20 columns, and a cell up to 2000 characters.

## 4. Paste a range from a spreadsheet

1. In your spreadsheet program, select a range of cells and copy it. For this example:

   | Lake hotel | 40 | 1,200 | 12 km |
   |---|---|---|---|
   | Old mill | 25 | 800 | 30 km |
   | City loft | 60 | 1,900 | 2 km |

2. In the "Table" section of the "Topic" tab, click into the cell where the range should start: here the first cell of the second row.
3. Press ⌘V.

The range fills the table from that cell on, to the right and downwards, and overwrites what was there.

![The table after pasting three rows from a spreadsheet](img/05-pasted.png)

## 5. Good to know

- The table moves with the map's layout like any other topic.
- Search (⌘F) also finds text in cells.
- The Markdown export writes the table as a Markdown table. In the HTML, OPML, FreeMind and plain-text exports and in the outline view the table is not shown yet.
- Column widths follow the content; they cannot be set by hand.

## What next

- Enter many topics at once: [tutorial 7](07-quick-capture-and-clipboard.md).
