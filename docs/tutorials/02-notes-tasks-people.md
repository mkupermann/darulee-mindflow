# 2 · Notes, tasks and people

A topic is more than its title. In this tutorial you add people to a document, write a note, attach a tag, a link and a picture, turn topics into tasks and find everything one person is responsible for.

Shortcuts are written with the macOS symbols the app shows. On Windows and Linux, Ctrl replaces ⌘.

## 1. Start from a template

Click "New" in the toolbar and choose "Project plan". You get a map with the branches Goals, Milestones, Team, Risks and Budget. The three topics under "Milestones" are already tasks.

## 2. Add people

1. Open the "People" tab in the sidebar on the right.
2. Type `Anna Keller` into "New person: name + Enter" and press Enter. Add `Ben Okafor` the same way.
3. Click a person to open their entry and fill in "E-mail" and "Role". "Colour" sets the colour of the person's badge.

![The people directory with one entry opened](img/02-people.png)

## 3. Write a note

1. Click the topic "Milestones" and open the "Topic" tab.
2. Click "Add note". A text field opens with a row of buttons above it.
3. Write the note in Markdown. The buttons insert the marks for you; their tooltips read "Bold", "Italic", "Heading", "List", "Checklist" and "Link". To make words bold, select them and click the first button.
4. The "Preview" below the field shows the formatted note while you type.
5. Press ⌘↵ or click outside the field to save. Esc discards the changes.

![The note editor with the formatting buttons and the preview](img/02-note.png)

## 4. Tag, responsible person, link, picture

Stay on "Milestones" in the "Topic" tab.

1. **Tag:** type `q1` into "Tag + Enter" and press Enter.
2. **Responsible:** choose "Anna Keller" from "+ Responsible person". The hint below says that this applies to the whole branch unless a subtopic names someone else.
3. **Link:** type `example.org/plan` into "Web address or e-mail" and press Enter.
4. **Attachment:** select the topic "Team", click "Attach file …" and pick an image. You can also drop files on a topic or paste them with ⌘V.

![The Topic tab with note, tag, responsible person and link](img/02-topic-details.png)

On the map, small symbols on "Milestones" show that it has people, a link, a note and a tag. The first image attached to a topic is shown on the topic itself.

![The map with the picture on "Team" and the symbols on "Milestones"](img/02-map-badges.png)

## 5. Tasks

1. Click "Concept". Because it is a task, the "Task" section shows its fields.
2. Set "Status" to "In progress", "Priority" to 1 and pick a "Due" date.
3. Choose "Anna Keller" from "+ Assign". Assign "Delivery" to Ben Okafor.
4. To turn any other topic into a task, select it and tick "Is a task". Try it with "Risk 1".

Below "Responsible", "Concept" shows "Inherited from topic Milestones: Anna Keller". Responsibility is passed down the branch; the assignment of a task is separate from it.

![The task fields of "Concept"](img/02-task.png)

## 6. Find what a person is responsible for

1. Open the "People" tab and click "Anna Keller".
2. Click "Show topics they are responsible for".

The search field now contains `owner:anna`. The matching topics, "Milestones" and its branch, stay clear, and the list next to the search field is set to "Dim others", so the rest of the map fades. You can type `owner:name` into the search field (⌘F) yourself; `@anna` finds every topic where Anna is involved, responsible or assigned.

![The map with everything dimmed that Anna is not responsible for](img/02-search-owner.png)

Clear the search field to see the whole map again.

## 7. The task list

Open the "Tasks" tab. It lists the tasks of the "Document", the current "Sheet" or the selected "Branch".

- Choose a name under "Person" to see one person's tasks; the filter field then shows `@anna`.
- "Due" narrows the list to "Overdue", "Due today" or "Within the next 7 days".
- The filter field also takes `@name`, `due:week`, `#tag` and any text, and they can be combined, for example `@anna due:week`.

![The task list filtered by person](img/02-task-list.png)

## 8. Tasks as a Kanban board

A board shows the same tasks in columns, one per status.

1. Click "New" and choose "Kanban board". To add a board to the document you have open, click "+ Kanban" in the bar at the bottom instead.
2. Drag the card "Get quotes" onto the column "In progress". The card moves there and its status is now "In progress". ⌘Z takes both back in one step.
3. Select a card, open the "Topic" tab and change "Status" to "Done". The card moves to the column "Done".
4. Select a column, press Tab and type a title. The new card is a task with the status of its column.

The ring on each column shows how many cards it holds.

The bar above the board lists the people and tags found on it. Click "Anna" to see her cards; the rest fades. Click "Ben" as well to see the cards of either, and a tag to narrow them down. "Hide others" removes the rest instead of fading it, "Clear filter" shows the whole board again. The bar only writes into the search field (`@anna,ben #purchasing`), so you can type the same there.

![The Kanban board with "Get quotes" in the column "In progress" and the filter set to Anna](img/02-kanban.png)

A board is an ordinary sheet in the layout "Tree downwards". Any topic can become a column: right-click it and choose "Board column for status", or set the same field in the "Topic" tab. A status without a column, such as "Cancelled" in the template, leaves the card where it is.

## What next

- Change how topics look: [tutorial 3](03-format-and-present.md).
- Keep longer notes as Markdown files in a folder: [tutorial 6](06-projects-and-notes-folder.md).
