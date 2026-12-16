# Tasks, boards and the calendar in detail

The short version is in the [README](../../README.md#tasks-and-people). This page keeps the details. Step by step with pictures: [tutorial 2, notes, tasks and people](../tutorials/02-notes-tasks-people.md).

## Kanban board

The template *Kanban board* (New, or **+ Kanban** for a sheet in the open document) lays tasks out in columns: Backlog, In progress, Blocked, Done. A column sets the status: drop a card on it and the task takes that status, change the status and the card moves to its column. Both are one undo step. Each column shows how many cards it holds. Any topic can be made a column from its context menu or its details (*Board column for status*), so a board can have other columns or sit inside a larger map.

The filter bar above a board has one pick list per kind of filter: people, tags, project, subject, and one for each kind of tag written `Kind: value` (*Status*, *Prio* …). Open *People* and tick *Anna* to see her cards, tick *Ben* as well to see the cards of either, pick a tag to narrow them down. Tags combine: *Bug* and *Blocker* show the cards that carry both. Only tags of one kind, written `Kind: value` (`Status: Open`, `Status: Closed`), are alternatives. The rest is dimmed or hidden. The chips only write into the search (`@anna,ben #purchasing`), so the search field, the bar and the task list always show the same filter.

<img src="../readme/img/kanban.png" alt="The Kanban board template with the columns Backlog, In progress, Blocked and Done; the filter bar above it has the chip Anna switched on, her two cards stand out and the rest is dimmed" width="100%">

## Task calendar

*Calendar* in the toolbar (or ⌘K) shows the tasks of the whole document on the days they are due, as a day, a week or a month. Chips filter by responsible person, status, priority and tag: several of one kind mean any of them, different kinds narrow further. Drag a task onto another day and its due date changes (a start date moves along); tasks without a due date wait in a column beside the calendar, and dropping a task there takes its date away. A double click on a day, or the plus that appears there, makes a new task due that day. The same moves are in the right-click menu of a task. A click opens the task's details beside the calendar, a double click shows its topic on the map. Every move is one undo step.

## Where a task belongs

Every task carries a line that says where it lies: “Kanban-Board › Backlog” for a topic, “Note Plan › Move” for a line in a note. The task list and the calendar's list of tasks without a day group by place, project, person or status. A new task in the calendar goes to the inbox (the board's column for open tasks, else the note “Inbox”); the field names the place before anything is typed, and a click on it offers the columns, the notes and, by name, a task to put it below. `+project @person !2 #tag` in the field sets these at once. While a task is dragged, every day shows that it takes one and a sign at the pointer says what the drop does (“Due on Thu 17/12”, on a board “Status: In progress”); afterwards a message says what happened and offers “Undo”.

## Subtasks

A task has subtasks: on a map a task below a task, in a note an indented check box below a check box. The task list, the calendar and the note preview show them under their task with a handle that folds them away and a count of how many are done; on a board the subtask is a card below its card. “+” in the task list and “Add a subtask” in the calendar's menu add one, to a topic or to the note. A subtask that alone passes a filter shows on its own.

## Tasks in notes

A Markdown check box in a note is a task: `- [ ] Get the offer @Anna #purchasing !2 +Housebuilding ~Finance 📅 2026-12-18`. The mark in the box is the status (` ` open, `/` in progress, `!` blocked, `x` done, `-` cancelled), `@` a responsible person, `#` a tag, `!1`–`!9` the priority, `+` the project, `~` the subject, 🛫 the start, 📅 the due day, ✅ the day it was done; a name with spaces stands in brackets (`+[House by the lake]`). Such tasks show on the calendar and in the task list beside the tasks of the map, and moving, editing or ticking them off there rewrites the line in the note. In the note editor, *Make a task* turns marked lines into check boxes, and marked words into a task of their own below the sentence.

## Project and subject

Every task, on the map or in a note, can name a project and a subject. Task list, calendar and the filter bar of a board filter by them; in the search they are `project:name` and `subject:name`. Tasks from notes do not appear as cards on a Kanban board, which is a sheet of the map. A name in a note (`@Anna`) is the person of the people directory when it says which one. The AI chat is given the tasks shown on the calendar and can change them (status, dates, priority, project, subject), and the assistant tools list tasks from notes (`list_tasks`) and change them (`update_note_task`).
