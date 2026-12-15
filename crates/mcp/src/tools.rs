//! The tools offered to assistants. Each returns text for the model; errors
//! are explained so the model can correct its call.

use std::fmt::Write;

use mindmap_core::uuid::Uuid;
use mindmap_core::{
    Command, Document, Edge, EdgeId, LayoutKind, Node, NodeId, Person, PersonId, Point, Sheet,
    SheetId, SheetKind, Task, TaskStatus,
};
use mindmap_session::Session;
use serde_json::{Value, json};

pub const INSTRUCTIONS: &str = "D'arulee MindFlow: the document open in the app, with sheets of topics in a tree \
(mind maps). Call get_map first to see topics and their ids; get_selection tells what the user has selected. \
Every change is one undo step the user can take back with Cmd+Z, and appears in the app immediately. \
Prefer add_topics with nested children to build several levels in one call. \
Besides mind maps a document can hold BPMN 2.0 and ArchiMate sheets (add_sheet with kind, list_element_types, \
add_elements, check_diagram), and their elements can also be used inside a mind map. Topics can carry tables \
(add_table, set_table), tasks (set_task_status keeps the tasks above in step) and people who are responsible \
for a topic and its branch (set_owners).";

pub struct Tool {
    pub name: &'static str,
    pub read_only: bool,
    pub description: &'static str,
    pub schema: fn() -> Value,
    pub run: fn(&mut Session, &Value) -> Result<String, String>,
}

pub fn list(read_only: bool) -> Vec<Value> {
    TOOLS
        .iter()
        .chain(crate::more::MORE_TOOLS)
        .filter(|t| t.read_only || !read_only)
        .map(|t| {
            json!({
                "name": t.name,
                "description": t.description,
                "inputSchema": (t.schema)(),
                "annotations": { "readOnlyHint": t.read_only, "destructiveHint": t.name == "delete_topics" || t.name == "delete_sheet" },
            })
        })
        .collect()
}

pub fn find(name: &str) -> Option<&'static Tool> {
    TOOLS
        .iter()
        .chain(crate::more::MORE_TOOLS)
        .find(|t| t.name == name)
}

static TOOLS: &[Tool] = &[
    Tool {
        name: "get_map",
        read_only: true,
        description: "Outline of one sheet (or all sheets) with topic ids, notes, tasks, tags, people, links and connections.",
        schema: || {
            obj(
                json!({
                    "sheet": { "type": "string", "description": "Sheet id or name; all sheets when omitted." },
                    "details": { "type": "boolean", "description": "Include notes, tasks, tags, people, links (default true)." }
                }),
                &[],
            )
        },
        run: get_map,
    },
    Tool {
        name: "get_selection",
        read_only: true,
        description: "The sheet the user is looking at and the topics they have selected.",
        schema: || obj(json!({}), &[]),
        run: get_selection,
    },
    Tool {
        name: "search",
        read_only: true,
        description: "Find topics whose text, note or tags contain the query (case-insensitive). Returns ids and paths.",
        schema: || obj(json!({ "query": { "type": "string" } }), &["query"]),
        run: search,
    },
    Tool {
        name: "list_tasks",
        read_only: true,
        description: "All topics that are tasks, with status, dates, priority, project, subject and assignees; then the tasks written as check boxes in the notes of the note folder, with their note and line.",
        schema: || {
            obj(
                json!({ "status": { "type": "string", "enum": STATUSES, "description": "Only tasks with this status." } }),
                &[],
            )
        },
        run: list_tasks,
    },
    Tool {
        name: "export_markdown",
        read_only: true,
        description: "The map as a Markdown outline (headings and lists) with notes and details.",
        schema: || {
            obj(
                json!({
                    "sheet": { "type": "string", "description": "Sheet id or name; all sheets when omitted." },
                    "branch": { "type": "string", "description": "Only this topic and its subtree." }
                }),
                &[],
            )
        },
        run: export_markdown,
    },
    Tool {
        name: "update_note_task",
        read_only: false,
        description: "Change a task written as a check-box line in a note (see list_tasks for note and line). Only the given fields change; the line is rewritten in the note. Not undoable with Cmd+Z.",
        schema: || {
            obj(
                json!({
                    "note": { "type": "string", "description": "Note name as list_tasks gives it." },
                    "line": { "type": "integer", "minimum": 1, "description": "Line of the task in the note, counted from 1." },
                    "text": { "type": "string" },
                    "status": { "type": "string", "enum": STATUSES },
                    "start": { "type": ["string", "null"], "description": "YYYY-MM-DD" },
                    "due": { "type": ["string", "null"], "description": "YYYY-MM-DD" },
                    "priority": { "type": ["integer", "null"], "minimum": 1, "maximum": 9 },
                    "project": { "type": "string", "description": "Empty for none." },
                    "subject": { "type": "string", "description": "Empty for none." },
                    "assignees": { "type": "array", "items": { "type": "string" }, "description": "Names; replaces them." },
                    "tags": { "type": "array", "items": { "type": "string" }, "description": "Replaces the tags." },
                    "today": { "type": "string", "description": "YYYY-MM-DD; with status done it is written as the day of completion." }
                }),
                &["note", "line"],
            )
        },
        run: update_note_task,
    },
    Tool {
        name: "list_notes",
        read_only: true,
        description: "Notes in the user's note folder (Markdown files linked with [[Name]]). With a query: notes whose name or text contains all its words.",
        schema: || obj(json!({ "query": { "type": "string" } }), &[]),
        run: list_notes,
    },
    Tool {
        name: "read_note",
        read_only: true,
        description: "Text of a note from the note folder, the notes it links to and the notes linking to it.",
        schema: || {
            obj(
                json!({ "name": { "type": "string", "description": "Note name as in [[Name]] or with folder (Folder/Name)." } }),
                &["name"],
            )
        },
        run: read_note,
    },
    Tool {
        name: "write_note",
        read_only: false,
        description: "Create a note in the note folder or replace its text (Markdown; link other notes with [[Name]]). Not undoable with Cmd+Z; set overwrite to replace an existing note.",
        schema: || {
            obj(
                json!({ "name": { "type": "string" }, "content": { "type": "string" }, "overwrite": { "type": "boolean" } }),
                &["name", "content"],
            )
        },
        run: write_note,
    },
    Tool {
        name: "list_study_cards",
        read_only: true,
        description: "Learning cards of the topics the user marked as learning material: question, answer, state (new/due/later). Derived from notes, subtopics, ==marked== gaps and written cards.",
        schema: || {
            obj(
                json!({ "today": { "type": "string", "description": "YYYY-MM-DD" }, "branch": { "type": "string", "description": "Only this topic and its subtree." } }),
                &["today"],
            )
        },
        run: list_study_cards,
    },
    Tool {
        name: "propose_cards",
        read_only: false,
        description: "Suggest learning cards for a topic: questions with answers, gap texts (mark the gap with ==double equals== and leave back empty), mnemonics, examples. The user accepts or discards each suggestion in the app.",
        schema: || {
            obj(
                json!({
                    "topic": { "type": "string", "description": "Topic id." },
                    "cards": { "type": "array", "items": { "type": "object", "properties": { "front": { "type": "string" }, "back": { "type": "string" } }, "required": ["front"] } }
                }),
                &["topic", "cards"],
            )
        },
        run: propose_cards,
    },
    Tool {
        name: "set_study",
        read_only: false,
        description: "Mark a topic with its subtree as learning material (or remove the mark).",
        schema: || {
            obj(
                json!({ "topic": { "type": "string" }, "study": { "type": "boolean" } }),
                &["topic", "study"],
            )
        },
        run: set_study,
    },
    Tool {
        name: "add_topics",
        read_only: false,
        description: "Add topics (with nested children) under a parent topic, in one undo step. Returns the new ids.",
        schema: || {
            obj(json!({
                "parent": { "type": "string", "description": "Id of the parent topic." },
                "topics": { "type": "array", "items": { "$ref": "#/$defs/topic" } },
                "index": { "type": "integer", "minimum": 0, "description": "Position among the siblings; at the end when omitted." }
            }), &["parent", "topics"])
            .as_object()
            .cloned()
            .map(|mut o| {
                o.insert("$defs".into(), json!({ "topic": {
                    "type": "object",
                    "properties": {
                        "text": { "type": "string" },
                        "note": { "type": "string", "description": "Markdown." },
                        "tags": { "type": "array", "items": { "type": "string" } },
                        "children": { "type": "array", "items": { "$ref": "#/$defs/topic" } }
                    },
                    "required": ["text"]
                }}));
                Value::Object(o)
            })
            .unwrap_or_default()
        },
        run: add_topics,
    },
    Tool {
        name: "update_topic",
        read_only: false,
        description: "Change a topic's text, note, tags, people or task. Only the given fields change. task: null removes the task.",
        schema: || {
            obj(
                json!({
                    "id": { "type": "string" },
                    "text": { "type": "string" },
                    "note": { "type": "string", "description": "Markdown; replaces the note." },
                    "tags": { "type": "array", "items": { "type": "string" }, "description": "Replaces the tags." },
                    "people": { "type": "array", "items": { "type": "string" }, "description": "Names; unknown people are created." },
                    "task": {
                        "type": ["object", "null"],
                        "properties": {
                            "status": { "type": "string", "enum": STATUSES },
                            "start": { "type": ["string", "null"], "description": "YYYY-MM-DD" },
                            "due": { "type": ["string", "null"], "description": "YYYY-MM-DD" },
                            "priority": { "type": ["integer", "null"], "minimum": 1, "maximum": 9 },
                            "project": { "type": "string", "description": "Free name; empty for none." },
                            "subject": { "type": "string", "description": "Free name; empty for none." },
                            "progress": { "type": ["integer", "null"], "minimum": 0, "maximum": 100 },
                            "assignees": { "type": "array", "items": { "type": "string" }, "description": "Names." }
                        }
                    }
                }),
                &["id"],
            )
        },
        run: update_topic,
    },
    Tool {
        name: "move_topic",
        read_only: false,
        description: "Move a topic (with its subtree) under another parent.",
        schema: || {
            obj(
                json!({
                    "id": { "type": "string" },
                    "parent": { "type": "string", "description": "New parent topic id (same sheet)." },
                    "index": { "type": "integer", "minimum": 0 }
                }),
                &["id", "parent"],
            )
        },
        run: move_topic,
    },
    Tool {
        name: "delete_topics",
        read_only: false,
        description: "Delete topics with their subtrees (one undo step).",
        schema: || {
            obj(
                json!({ "ids": { "type": "array", "items": { "type": "string" } } }),
                &["ids"],
            )
        },
        run: delete_topics,
    },
    Tool {
        name: "connect_topics",
        read_only: false,
        description: "Draw a connection line between two topics or elements on the same sheet. Between BPMN or ArchiMate elements give the relationship 'type' (see list_element_types); without it a sequence flow or an association is used.",
        schema: || {
            obj(
                json!({ "from": { "type": "string" }, "to": { "type": "string" }, "label": { "type": "string" }, "type": { "type": "string" } }),
                &["from", "to"],
            )
        },
        run: connect_topics,
    },
    Tool {
        name: "set_layout",
        read_only: false,
        description: "Arrangement of a sheet.",
        schema: || {
            obj(
                json!({
                    "sheet": { "type": "string", "description": "Sheet id or name; the sheet the user looks at when omitted." },
                    "layout": { "type": "string", "enum": ["mindmap", "radial", "tree_right", "tree_down", "org_chart", "fishbone", "timeline", "free"] }
                }),
                &["layout"],
            )
        },
        run: set_layout,
    },
    Tool {
        name: "add_sheet",
        read_only: false,
        description: "A new sheet: a mind map with a central topic, or an empty BPMN or ArchiMate sheet (kind). Returns the ids.",
        schema: || {
            obj(
                json!({ "name": { "type": "string" }, "central_topic": { "type": "string", "description": "Mind maps only; the sheet name when omitted." }, "kind": { "type": "string", "enum": ["mindmap", "bpmn", "archimate"] } }),
                &["name"],
            )
        },
        run: add_sheet,
    },
    Tool {
        name: "undo",
        read_only: false,
        description: "Take back the last change (by anyone, like Cmd+Z in the app).",
        schema: || obj(json!({}), &[]),
        run: undo,
    },
];

const STATUSES: [&str; 5] = ["open", "in_progress", "blocked", "done", "cancelled"];

pub(crate) fn obj(properties: Value, required: &[&str]) -> Value {
    json!({ "type": "object", "properties": properties, "required": required, "additionalProperties": false })
}

// ---------- helpers ----------

pub(crate) fn arg_str<'a>(args: &'a Value, key: &str) -> Option<&'a str> {
    args.get(key).and_then(Value::as_str)
}

pub(crate) fn need_str<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    arg_str(args, key).ok_or_else(|| format!("missing argument '{key}'"))
}

fn parse_uuid(s: &str) -> Option<Uuid> {
    Uuid::parse_str(s.trim()).ok()
}

/// Sheet and node for a topic id, on any sheet.
pub(crate) fn locate(doc: &Document, id: &str) -> Result<(SheetId, NodeId), String> {
    let uuid = parse_uuid(id)
        .ok_or_else(|| format!("'{id}' is not a topic id (use the ids from get_map)"))?;
    let node = NodeId(uuid);
    doc.sheets
        .iter()
        .find(|s| s.nodes.contains_key(&node))
        .map(|s| (s.id, node))
        .ok_or_else(|| format!("no topic with id {id}"))
}

pub(crate) fn sheet_by<'a>(doc: &'a Document, key: &str) -> Result<&'a Sheet, String> {
    let k = key.trim();
    doc.sheets
        .iter()
        .find(|s| parse_uuid(k).is_some_and(|u| s.id.0 == u) || s.name.eq_ignore_ascii_case(k))
        .ok_or_else(|| {
            format!(
                "no sheet '{key}'; sheets: {}",
                doc.sheets
                    .iter()
                    .map(|s| format!("\"{}\"", s.name))
                    .collect::<Vec<_>>()
                    .join(", ")
            )
        })
}

/// The named sheet, else the one the user looks at, else the first.
pub(crate) fn sheet_or_current<'a>(
    session: &'a Session,
    args: &Value,
) -> Result<&'a Sheet, String> {
    let doc = session.document();
    match arg_str(args, "sheet") {
        Some(k) => sheet_by(doc, k),
        None => Ok(session
            .ui_context()
            .sheet
            .and_then(|id| doc.sheets.iter().find(|s| s.id == id))
            .unwrap_or(&doc.sheets[0])),
    }
}

pub(crate) fn run(session: &mut Session, command: Command) -> Result<(), String> {
    session.execute(command, None).map_err(|e| e.message)
}

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn names(doc: &Document, ids: &[PersonId]) -> String {
    ids.iter()
        .filter_map(|id| doc.people.get(id))
        .map(|p| p.name.as_str())
        .collect::<Vec<_>>()
        .join(", ")
}

pub(crate) fn status_name(s: TaskStatus) -> &'static str {
    STATUSES[s as usize]
}

fn task_line(doc: &Document, t: &Task) -> String {
    let mut parts = vec![status_name(t.status).to_string()];
    if let Some(d) = &t.start {
        parts.push(format!("start {d}"));
    }
    if let Some(d) = &t.due {
        parts.push(format!("due {d}"));
    }
    if let Some(p) = t.priority {
        parts.push(format!("priority {p}"));
    }
    if !t.project.is_empty() {
        parts.push(format!("project {}", t.project));
    }
    if !t.subject.is_empty() {
        parts.push(format!("subject {}", t.subject));
    }
    if let Some(p) = t.progress {
        parts.push(format!("{p}% done"));
    }
    if let Some(d) = &t.completed {
        parts.push(format!("completed {d}"));
    }
    if !t.assignees.is_empty() {
        parts.push(format!("assignees {}", names(doc, &t.assignees)));
    }
    parts.join(", ")
}

/// "Root › Main › Topic"
fn path(sheet: &Sheet, id: NodeId) -> String {
    let mut parts = Vec::new();
    let mut cur = Some(id);
    while let Some(c) = cur {
        let Some(n) = sheet.nodes.get(&c) else { break };
        parts.push(one_line(&n.text));
        cur = n.parent;
    }
    parts.reverse();
    parts.join(" › ")
}

fn layout_name(l: LayoutKind) -> String {
    serde_json::to_value(l)
        .ok()
        .and_then(|v| v.as_str().map(str::to_owned))
        .unwrap_or_default()
}

// ---------- reading ----------

fn write_topic(
    out: &mut String,
    doc: &Document,
    sheet: &Sheet,
    id: NodeId,
    depth: usize,
    details: bool,
) {
    let Some(n) = sheet.nodes.get(&id) else {
        return;
    };
    let pad = "  ".repeat(depth);
    let _ = writeln!(
        out,
        "{pad}- {} [id: {}{}]{}",
        one_line(&n.text),
        n.id.0,
        // BPMN and ArchiMate elements say what they are.
        n.kind
            .as_deref()
            .map(|k| format!(", type: {k}"))
            .unwrap_or_default(),
        if n.collapsed { " (collapsed)" } else { "" }
    );
    if details {
        let pad = format!("{pad}    ");
        if let Some(t) = &n.task {
            let _ = writeln!(out, "{pad}task: {}", task_line(doc, t));
        }
        if !n.tags.is_empty() {
            let _ = writeln!(out, "{pad}tags: {}", n.tags.join(", "));
        }
        if !n.owners.is_empty() {
            let _ = writeln!(out, "{pad}responsible: {}", names(doc, &n.owners));
        }
        if let Some(t) = &n.table {
            let _ = writeln!(out, "{pad}table ({} x {}):", t.rows.len(), t.columns());
            for row in &t.rows {
                let _ = writeln!(out, "{pad}  | {} |", row.join(" | "));
            }
        }
        if !n.people.is_empty() {
            let _ = writeln!(out, "{pad}people: {}", names(doc, &n.people));
        }
        for l in &n.links {
            let target = match &l.target {
                mindmap_core::LinkTarget::Url { url } => url.clone(),
                mindmap_core::LinkTarget::Node { node, .. } => format!("topic {}", node.0),
                mindmap_core::LinkTarget::Sheet { sheet } => format!("sheet {}", sheet.0),
            };
            let _ = writeln!(
                out,
                "{pad}link: {}{target}",
                if l.title.is_empty() {
                    String::new()
                } else {
                    format!("{} → ", l.title)
                }
            );
        }
        if !n.attachments.is_empty() {
            let files: Vec<&str> = n.attachments.iter().map(|a| a.file_name.as_str()).collect();
            let _ = writeln!(out, "{pad}attachments: {}", files.join(", "));
        }
        if let Some(r) = &n.note_ref {
            let _ = writeln!(out, "{pad}note file: [[{r}]] (read_note)");
        }
        let note = n.note.trim();
        if !note.is_empty() {
            let short: String = note.chars().take(600).collect();
            let more = if note.chars().count() > 600 {
                " …"
            } else {
                ""
            };
            let _ = writeln!(
                out,
                "{pad}note: {}{more}",
                short.replace('\n', &format!("\n{pad}      "))
            );
        }
    }
    for &c in &n.children {
        write_topic(out, doc, sheet, c, depth + 1, details);
    }
}

fn write_sheet(out: &mut String, doc: &Document, sheet: &Sheet, details: bool) {
    let kind = match sheet.kind {
        SheetKind::Mindmap => "mind map",
        SheetKind::Bpmn => "BPMN",
        SheetKind::Archimate => "ArchiMate",
    };
    let _ = writeln!(
        out,
        "## Sheet \"{}\" [id: {}, kind: {kind}, layout: {}]",
        sheet.name,
        sheet.id.0,
        layout_name(sheet.layout)
    );
    for &r in &sheet.roots {
        write_topic(out, doc, sheet, r, 0, details);
    }
    if !sheet.edges.is_empty() {
        let _ = writeln!(out, "Connections:");
        for e in sheet.edges.values() {
            let name = |id: NodeId| {
                sheet
                    .nodes
                    .get(&id)
                    .map(|n| one_line(&n.text))
                    .unwrap_or_default()
            };
            let label = if e.label.is_empty() {
                String::new()
            } else {
                format!(" ({})", e.label)
            };
            let kind = e
                .kind
                .as_deref()
                .map(|k| format!(" [{k}]"))
                .unwrap_or_default();
            let _ = writeln!(
                out,
                "- {} → {}{label}{kind}",
                name(e.source),
                name(e.target)
            );
        }
    }
    out.push('\n');
}

fn get_map(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let details = args.get("details").and_then(Value::as_bool).unwrap_or(true);
    let mut out = String::new();
    let title = if doc.title.trim().is_empty() {
        "(untitled)"
    } else {
        doc.title.trim()
    };
    let _ = writeln!(out, "# Document \"{title}\"\n");
    match arg_str(args, "sheet") {
        Some(k) => write_sheet(&mut out, doc, sheet_by(doc, k)?, details),
        None => doc
            .sheets
            .iter()
            .for_each(|s| write_sheet(&mut out, doc, s, details)),
    }
    Ok(out)
}

fn get_selection(session: &mut Session, _: &Value) -> Result<String, String> {
    let doc = session.document();
    let ctx = session.ui_context();
    let Some(sheet) = ctx
        .sheet
        .and_then(|id| doc.sheets.iter().find(|s| s.id == id))
    else {
        return Ok("The app has not reported a current sheet yet.".into());
    };
    let mut out = format!("Current sheet: \"{}\" [id: {}]\n", sheet.name, sheet.id.0);
    let selected: Vec<NodeId> = ctx
        .selection
        .iter()
        .copied()
        .filter(|id| sheet.nodes.contains_key(id))
        .collect();
    if selected.is_empty() {
        out.push_str("Nothing is selected.\n");
    } else {
        out.push_str("Selected topics:\n");
        for id in selected {
            let _ = writeln!(out, "- {} [id: {}]", path(sheet, id), id.0);
        }
    }
    Ok(out)
}

fn search(session: &mut Session, args: &Value) -> Result<String, String> {
    let q = need_str(args, "query")?.to_lowercase();
    if q.trim().is_empty() {
        return Err("empty query".into());
    }
    let doc = session.document();
    let mut out = String::new();
    let mut count = 0;
    for sheet in &doc.sheets {
        for n in sheet.nodes.values() {
            let hit = n.text.to_lowercase().contains(&q)
                || n.note.to_lowercase().contains(&q)
                || n.tags.iter().any(|t| t.to_lowercase().contains(&q));
            if hit {
                count += 1;
                let _ = writeln!(
                    out,
                    "- {} [id: {}] (sheet \"{}\")",
                    path(sheet, n.id),
                    n.id.0,
                    sheet.name
                );
            }
        }
    }
    Ok(if count == 0 {
        format!("No topic contains \"{q}\".")
    } else {
        format!("{count} topic(s):\n{out}")
    })
}

fn list_tasks(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let only = arg_str(args, "status");
    let mut out = String::new();
    for sheet in &doc.sheets {
        for n in sheet.nodes.values() {
            let Some(t) = &n.task else { continue };
            if only.is_some_and(|s| s != status_name(t.status)) {
                continue;
            }
            let _ = writeln!(
                out,
                "- {} [id: {}]: {}",
                path(sheet, n.id),
                n.id.0,
                task_line(doc, t)
            );
        }
    }
    // Check boxes in the notes are tasks as well; without a note folder there are none.
    let in_notes: Vec<_> = session
        .vault()
        .map(|v| v.tasks())
        .unwrap_or_default()
        .into_iter()
        .filter(|t| only.is_none_or(|s| s == status_name(t.fields.status)))
        .collect();
    if !in_notes.is_empty() {
        out.push_str("Tasks in notes (change them with update_note_task):\n");
        for t in in_notes {
            let f = &t.fields;
            let mut parts = vec![status_name(f.status).to_string()];
            let mut add = |label: &str, value: Option<String>| {
                if let Some(v) = value.filter(|v| !v.is_empty()) {
                    parts.push(format!("{label} {v}"));
                }
            };
            add("start", f.start.clone());
            add("due", f.due.clone());
            add("priority", f.priority.map(|p| p.to_string()));
            add("project", Some(f.project.clone()));
            add("subject", Some(f.subject.clone()));
            add("completed", f.completed.clone());
            add("assignees", Some(f.people.join(", ")));
            add("tags", Some(f.tags.join(", ")));
            add("subtask of line", t.parent.map(|p| (p + 1).to_string()));
            let _ = writeln!(
                out,
                "- {} [note: {}, line: {}]: {}",
                f.text,
                t.note,
                t.line + 1,
                parts.join(", ")
            );
        }
    }
    Ok(if out.is_empty() {
        "No tasks.".into()
    } else {
        out
    })
}

fn update_note_task(session: &mut Session, args: &Value) -> Result<String, String> {
    let v = the_vault(session)?;
    let name = need_str(args, "note")?;
    let line = args
        .get("line")
        .and_then(Value::as_u64)
        .filter(|l| *l >= 1)
        .ok_or("'line' must be a line number from 1")? as usize
        - 1;
    let task = v
        .tasks()
        .into_iter()
        .find(|t| t.line == line && t.note.eq_ignore_ascii_case(name.trim().trim_end_matches(".md")))
        .ok_or_else(|| format!("There is no task in line {} of the note \"{name}\"; list_tasks shows where the tasks are.", line + 1))?;
    let mut f = task.fields.clone();
    if let Some(t) = arg_str(args, "text") {
        f.text = t.split_whitespace().collect::<Vec<_>>().join(" ");
    }
    let date = |k: &str, cur: &Option<String>| -> Result<Option<String>, String> {
        match args.get(k) {
            None => Ok(cur.clone()),
            Some(Value::Null) => Ok(None),
            Some(Value::String(d)) if is_date(d) => Ok(Some(d.clone())),
            Some(_) => Err(format!("'{k}' must be a date YYYY-MM-DD")),
        }
    };
    f.start = date("start", &f.start)?;
    f.due = date("due", &f.due)?;
    if let Some(p) = args.get("priority") {
        f.priority = p.as_u64().map(|n| n.clamp(1, 9) as u8);
    }
    for (key, field) in [("project", &mut f.project), ("subject", &mut f.subject)] {
        if let Some(s) = arg_str(args, key) {
            *field = s.split_whitespace().collect::<Vec<_>>().join(" ");
        }
    }
    if let Some(a) = args.get("assignees") {
        f.people = strings(a).into_iter().map(str::to_string).collect();
    }
    if let Some(t) = args.get("tags") {
        f.tags = strings(t).into_iter().map(str::to_string).collect();
    }
    if let Some(s) = args.get("status") {
        f.status = serde_json::from_value(s.clone())
            .map_err(|_| format!("status must be one of {}", STATUSES.join(", ")))?;
        // Done carries the day it was done; any other status carries none.
        f.completed = if f.status == TaskStatus::Done {
            f.completed.or(date("today", &None)?)
        } else {
            None
        };
    }
    let written = v
        .set_task(&task.note, task.line, &task.raw, &f)
        .map_err(|e| e.to_string())?;
    Ok(format!(
        "Line {} of \"{}\" now reads: {}",
        line + 1,
        written.note,
        written.raw
    ))
}

fn export_markdown(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let (sheets, branch) = match (arg_str(args, "branch"), arg_str(args, "sheet")) {
        (Some(b), _) => {
            let (s, n) = locate(doc, b)?;
            (vec![s], Some(n))
        }
        (None, Some(k)) => (vec![sheet_by(doc, k)?.id], None),
        (None, None) => (doc.sheets.iter().map(|s| s.id).collect(), None),
    };
    let content = mindmap_export::ExportContent::default();
    let (md, _) = mindmap_export::markdown(
        doc,
        &mindmap_export::MarkdownOptions {
            sheets: &sheets,
            branch,
            content: &content,
            asset_dir: "assets",
            locale: "en",
        },
    );
    Ok(md)
}

fn the_vault(session: &Session) -> Result<&mindmap_session::vault::Vault, String> {
    session.vault().ok_or_else(|| {
        "No note folder is open in the app (the user opens one with \"Notizen\").".to_string()
    })
}

fn list_notes(session: &mut Session, args: &Value) -> Result<String, String> {
    let v = the_vault(session)?;
    let mut out = String::new();
    match arg_str(args, "query").filter(|q| !q.trim().is_empty()) {
        Some(q) => {
            for h in v.search(q) {
                let _ = writeln!(out, "- {}: {}", h.note, h.snippet);
            }
        }
        None => {
            for n in v.list() {
                let _ = writeln!(out, "- {}", n.name);
            }
        }
    }
    Ok(if out.is_empty() {
        "No notes.".into()
    } else {
        out
    })
}

fn read_note(session: &mut Session, args: &Value) -> Result<String, String> {
    let v = the_vault(session)?;
    let asked = need_str(args, "name")?;
    let name = v
        .resolve(asked)
        .ok_or_else(|| format!("no note named '{asked}'; use list_notes"))?;
    let text = v.read(&name).map_err(|e| e.to_string())?;
    let back: Vec<String> = v.backlinks(&name).into_iter().map(|b| b.note).collect();
    let mut out = format!("# {name}\n\n{text}\n");
    if !back.is_empty() {
        let mut names = back;
        names.dedup();
        let _ = writeln!(out, "\nLinked from: {}", names.join(", "));
    }
    Ok(out)
}

fn write_note(session: &mut Session, args: &Value) -> Result<String, String> {
    let v = the_vault(session)?;
    let name = need_str(args, "name")?;
    let content = need_str(args, "content")?;
    let overwrite = args
        .get("overwrite")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    if overwrite {
        v.write(name, content).map_err(|e| e.to_string())?;
        Ok(format!("Wrote note {name}."))
    } else {
        v.create(name, content)
            .map_err(|e| format!("{e}; set overwrite to replace it"))?;
        Ok(format!("Created note {name}."))
    }
}

fn list_study_cards(session: &mut Session, args: &Value) -> Result<String, String> {
    let today = need_str(args, "today")?;
    if mindmap_core::learn::day_number(today).is_none() {
        return Err("'today' must be a date YYYY-MM-DD".into());
    }
    let doc = session.document();
    let branch = match arg_str(args, "branch") {
        Some(b) => Some(locate(doc, b)?.1),
        None => None,
    };
    let st = mindmap_session::study::study(doc, session.vault(), today, "en", None, branch);
    if st.cards.is_empty() {
        return Ok("No learning cards. Topics become learning material with set_study (or \"Zum Lernen vormerken\" in the app).".into());
    }
    let mut out = String::new();
    for c in &st.cards {
        let _ = writeln!(
            out,
            "- [{}] {} (topic id: {}, {})\n  Q: {}\n  A: {}",
            c.status,
            c.path,
            c.node.0,
            c.kind,
            one_line(&c.front),
            one_line(&c.back)
        );
    }
    if !st.proposed.is_empty() {
        let _ = writeln!(
            out,
            "\n{} suggested card(s) wait for the user's decision.",
            st.proposed.len()
        );
    }
    Ok(out)
}

fn propose_cards(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let (sid, node) = locate(doc, need_str(args, "topic")?)?;
    let n = &doc
        .sheets
        .iter()
        .find(|s| s.id == sid)
        .expect("located")
        .nodes[&node];
    let list = args
        .get("cards")
        .and_then(Value::as_array)
        .filter(|a| !a.is_empty())
        .ok_or("missing argument 'cards'")?;
    let mut cards = n.cards.clone();
    for c in list {
        let front = c
            .get("front")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|f| !f.is_empty())
            .ok_or("every card needs 'front'")?;
        let back = c
            .get("back")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .trim();
        if back.is_empty() && mindmap_session::study::gaps(front).is_empty() {
            return Err(format!(
                "card '{front}' has no answer: give 'back', or mark a gap with ==double equals=="
            ));
        }
        cards.push(mindmap_core::Card {
            id: Uuid::new_v4().simple().to_string(),
            front: front.to_string(),
            back: back.to_string(),
            proposed: true,
        });
    }
    let count = list.len();
    run(
        session,
        Command::SetCards {
            sheet: sid,
            node,
            cards,
        },
    )?;
    Ok(format!(
        "Suggested {count} card(s). The user decides in the app (tab \"Lernen\") which to keep."
    ))
}

fn set_study(session: &mut Session, args: &Value) -> Result<String, String> {
    let (sid, node) = locate(session.document(), need_str(args, "topic")?)?;
    let study = args
        .get("study")
        .and_then(Value::as_bool)
        .ok_or("missing argument 'study'")?;
    run(
        session,
        Command::SetStudy {
            sheet: sid,
            node,
            study,
        },
    )?;
    Ok(if study {
        "Marked as learning material.".into()
    } else {
        "No longer learning material.".into()
    })
}

// ---------- changing ----------

/// Where a new child goes on the canvas: beside its parent, below its last
/// sibling. Automatic layouts re-arrange it anyway; this matters for free sheets.
pub(crate) fn place(
    sheet: &Sheet,
    parent: NodeId,
    extra: &[(NodeId, Point)],
    index_hint: usize,
) -> Point {
    let p = &sheet.nodes[&parent];
    let side = match p.parent.and_then(|g| sheet.nodes.get(&g)) {
        Some(g) if p.position.x < g.position.x => -1.0,
        _ => 1.0,
    };
    let lowest = p
        .children
        .iter()
        .filter_map(|c| sheet.nodes.get(c).map(|n| n.position.y))
        .chain(extra.iter().map(|(_, pt)| pt.y))
        .fold(f64::NEG_INFINITY, f64::max);
    let y = if lowest.is_finite() {
        lowest + 44.0
    } else {
        p.position.y + 44.0 * index_hint as f64
    };
    Point::new(p.position.x + side * 220.0, y)
}

fn add_topics(session: &mut Session, args: &Value) -> Result<String, String> {
    let parent_id = need_str(args, "parent")?;
    let topics = args
        .get("topics")
        .and_then(Value::as_array)
        .ok_or("missing argument 'topics' (array)")?;
    if topics.is_empty() {
        return Err("'topics' is empty".into());
    }
    let doc = session.document();
    let (sid, parent) = locate(doc, parent_id)?;
    let sheet = doc.sheets.iter().find(|s| s.id == sid).expect("located");
    let start = match args.get("index").and_then(Value::as_u64) {
        Some(i) => (i as usize).min(sheet.nodes[&parent].children.len()),
        None => sheet.nodes[&parent].children.len(),
    };
    let mut commands = Vec::new();
    let mut report = String::new();
    // Positions of nodes added in this call, by parent (for free placement).
    let mut placed: Vec<(NodeId, NodeId, Point)> = Vec::new();

    #[allow(clippy::too_many_arguments)]
    fn add(
        sheet: &Sheet,
        sid: SheetId,
        parent: NodeId,
        index: usize,
        t: &Value,
        depth: usize,
        commands: &mut Vec<Command>,
        report: &mut String,
        placed: &mut Vec<(NodeId, NodeId, Point)>,
    ) -> Result<(), String> {
        let text = t
            .get("text")
            .and_then(Value::as_str)
            .ok_or("every topic needs 'text'")?;
        let node = NodeId::new();
        let position = match sheet.nodes.get(&parent) {
            Some(_) => {
                let mine: Vec<(NodeId, Point)> = placed
                    .iter()
                    .filter(|(p, _, _)| *p == parent)
                    .map(|(_, n, pt)| (*n, *pt))
                    .collect();
                place(sheet, parent, &mine, index)
            }
            None => {
                // Parent added in this call.
                let pp = placed
                    .iter()
                    .find(|(_, n, _)| *n == parent)
                    .map(|(_, _, p)| *p)
                    .unwrap_or_default();
                let siblings = placed.iter().filter(|(p, _, _)| *p == parent).count();
                Point::new(pp.x + 200.0, pp.y + 40.0 * siblings as f64)
            }
        };
        placed.push((parent, node, position));
        commands.push(Command::AddNode {
            sheet: sid,
            node,
            parent: Some(parent),
            index,
            text: text.to_string(),
            position,
        });
        if let Some(note) = t
            .get("note")
            .and_then(Value::as_str)
            .filter(|n| !n.trim().is_empty())
        {
            commands.push(Command::SetNote {
                sheet: sid,
                node,
                note: note.to_string(),
            });
        }
        if let Some(tags) = t.get("tags").and_then(Value::as_array) {
            let mut list: Vec<String> = Vec::new();
            for tag in tags
                .iter()
                .filter_map(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                if !list.iter().any(|x| x == tag) {
                    list.push(tag.to_string());
                }
            }
            if !list.is_empty() {
                commands.push(Command::SetTags {
                    sheet: sid,
                    node,
                    tags: list,
                });
            }
        }
        let _ = writeln!(
            report,
            "{}- {} [id: {}]",
            "  ".repeat(depth),
            one_line(text),
            node.0
        );
        if let Some(children) = t.get("children").and_then(Value::as_array) {
            for (i, c) in children.iter().enumerate() {
                add(sheet, sid, node, i, c, depth + 1, commands, report, placed)?;
            }
        }
        Ok(())
    }

    for (i, t) in topics.iter().enumerate() {
        add(
            sheet,
            sid,
            parent,
            start + i,
            t,
            0,
            &mut commands,
            &mut report,
            &mut placed,
        )?;
    }
    let n = commands
        .iter()
        .filter(|c| matches!(c, Command::AddNode { .. }))
        .count();
    run(session, Command::Batch { commands })?;
    Ok(format!("Added {n} topic(s):\n{report}"))
}

/// Ids for the given names; people that do not exist yet are created (commands added).
pub(crate) fn people_ids(
    doc: &Document,
    names: &[&str],
    commands: &mut Vec<Command>,
    created: &mut Vec<Person>,
) -> Vec<PersonId> {
    names
        .iter()
        .map(|n| n.trim())
        .filter(|n| !n.is_empty())
        .map(|name| {
            if let Some(p) = doc
                .people
                .values()
                .chain(created.iter())
                .find(|p| p.name.eq_ignore_ascii_case(name))
            {
                return p.id;
            }
            let p = Person {
                id: PersonId::new(),
                name: name.to_string(),
                email: String::new(),
                role: String::new(),
                color: String::new(),
            };
            commands.push(Command::AddPerson { person: p.clone() });
            let id = p.id;
            created.push(p);
            id
        })
        .fold(Vec::new(), |mut acc, id| {
            if !acc.contains(&id) {
                acc.push(id);
            }
            acc
        })
}

pub(crate) fn strings(v: &Value) -> Vec<&str> {
    v.as_array()
        .map(|a| a.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default()
}

fn update_topic(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let (sid, node) = locate(doc, need_str(args, "id")?)?;
    let n: &Node = &doc
        .sheets
        .iter()
        .find(|s| s.id == sid)
        .expect("located")
        .nodes[&node];
    let mut commands = Vec::new();
    let mut changed = Vec::new();
    let mut created: Vec<Person> = Vec::new();
    if let Some(text) = arg_str(args, "text") {
        commands.push(Command::SetNodeText {
            sheet: sid,
            node,
            text: text.to_string(),
        });
        changed.push("text");
    }
    if let Some(note) = arg_str(args, "note") {
        commands.push(Command::SetNote {
            sheet: sid,
            node,
            note: note.to_string(),
        });
        changed.push("note");
    }
    if let Some(tags) = args.get("tags") {
        let mut list: Vec<String> = Vec::new();
        for t in strings(tags)
            .into_iter()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            if !list.iter().any(|x| x == t) {
                list.push(t.to_string());
            }
        }
        commands.push(Command::SetTags {
            sheet: sid,
            node,
            tags: list,
        });
        changed.push("tags");
    }
    if let Some(people) = args.get("people") {
        let ids = people_ids(doc, &strings(people), &mut commands, &mut created);
        commands.push(Command::SetNodePeople {
            sheet: sid,
            node,
            people: ids,
        });
        changed.push("people");
    }
    match args.get("task") {
        Some(Value::Null) => {
            commands.push(Command::SetTask {
                sheet: sid,
                node,
                task: None,
            });
            changed.push("task removed");
        }
        Some(t @ Value::Object(_)) => {
            let mut task = n.task.clone().unwrap_or_default();
            if let Some(s) = t.get("status") {
                task.status = serde_json::from_value(s.clone())
                    .map_err(|_| format!("status must be one of {}", STATUSES.join(", ")))?;
            }
            let date = |k: &str, cur: &Option<String>| -> Result<Option<String>, String> {
                match t.get(k) {
                    None => Ok(cur.clone()),
                    Some(Value::Null) => Ok(None),
                    Some(Value::String(d)) if is_date(d) => Ok(Some(d.clone())),
                    Some(_) => Err(format!("'{k}' must be a date YYYY-MM-DD")),
                }
            };
            task.start = date("start", &task.start)?;
            task.due = date("due", &task.due)?;
            if let Some(p) = t.get("priority") {
                task.priority = p.as_u64().map(|v| v.clamp(1, 9) as u8);
            }
            if let Some(p) = t.get("progress") {
                task.progress = p.as_u64().map(|v| v.min(100) as u8);
            }
            for (key, field) in [
                ("project", &mut task.project),
                ("subject", &mut task.subject),
            ] {
                if let Some(v) = t.get(key).and_then(Value::as_str) {
                    *field = v.split_whitespace().collect::<Vec<_>>().join(" ");
                }
            }
            if let Some(a) = t.get("assignees") {
                task.assignees = people_ids(doc, &strings(a), &mut commands, &mut created);
            }
            // A changed status follows the completion rules (day of completion, tasks above).
            commands.extend(crate::more::status_change(doc, sid, node, task));
            changed.push("task");
        }
        _ => {}
    }
    if commands.is_empty() {
        return Err("nothing to change: give text, note, tags, people or task".into());
    }
    run(session, Command::Batch { commands })?;
    Ok(format!("Updated {}.", changed.join(", ")))
}

fn is_date(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10
        && b[4] == b'-'
        && b[7] == b'-'
        && s.chars()
            .enumerate()
            .all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
}

fn move_topic(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let (sid, node) = locate(doc, need_str(args, "id")?)?;
    let (psid, parent) = locate(doc, need_str(args, "parent")?)?;
    if sid != psid {
        return Err("both topics must be on the same sheet".into());
    }
    let sheet = doc.sheets.iter().find(|s| s.id == sid).expect("located");
    // Not into its own subtree.
    let mut cur = Some(parent);
    while let Some(c) = cur {
        if c == node {
            return Err("a topic cannot move into its own subtree".into());
        }
        cur = sheet.nodes.get(&c).and_then(|n| n.parent);
    }
    let len = sheet.nodes[&parent]
        .children
        .iter()
        .filter(|c| **c != node)
        .count();
    let index = args
        .get("index")
        .and_then(Value::as_u64)
        .map(|i| (i as usize).min(len))
        .unwrap_or(len);
    let position = place(sheet, parent, &[], index);
    let mut commands = vec![
        Command::ReparentNode {
            sheet: sid,
            node,
            parent: Some(parent),
            index,
        },
        Command::MoveNodes {
            sheet: sid,
            moves: vec![mindmap_core::NodeMove { node, position }],
        },
    ];
    // Into a column of a task board: the card takes the column's status.
    let status = crate::more::column_status_command(sheet, node, parent, &crate::more::today());
    let followed = status.is_some();
    commands.extend(status);
    run(session, Command::Batch { commands })?;
    Ok(if followed {
        "Moved; the column set the task status.".into()
    } else {
        "Moved.".into()
    })
}

fn delete_topics(session: &mut Session, args: &Value) -> Result<String, String> {
    let ids = strings(args.get("ids").unwrap_or(&Value::Null));
    if ids.is_empty() {
        return Err("missing argument 'ids'".into());
    }
    let doc = session.document();
    let mut targets = Vec::new();
    for id in ids {
        targets.push(locate(doc, id)?);
    }
    // Leave out topics inside another deleted subtree; never the last central topic.
    let mut commands = Vec::new();
    for &(sid, node) in &targets {
        let sheet = doc.sheets.iter().find(|s| s.id == sid).expect("located");
        let mut ancestor = sheet.nodes[&node].parent;
        let mut covered = false;
        while let Some(a) = ancestor {
            covered |= targets.iter().any(|(_, t)| *t == a);
            ancestor = sheet.nodes.get(&a).and_then(|n| n.parent);
        }
        if !covered {
            commands.push(Command::RemoveNode { sheet: sid, node });
        }
    }
    let n = commands.len();
    run(session, Command::Batch { commands })?;
    Ok(format!("Deleted {n} topic(s) with their subtrees."))
}

fn connect_topics(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let (sid, from) = locate(doc, need_str(args, "from")?)?;
    let (tsid, to) = locate(doc, need_str(args, "to")?)?;
    if sid != tsid {
        return Err("both topics must be on the same sheet".into());
    }
    if from == to {
        return Err("a topic cannot be connected to itself".into());
    }
    let mut edge = Edge::new(
        EdgeId::new(),
        from,
        to,
        arg_str(args, "label").unwrap_or_default(),
    );
    // Between two elements of one notation the line is a relationship of that notation.
    let nodes = &doc
        .sheets
        .iter()
        .find(|s| s.id == sid)
        .expect("located")
        .nodes;
    edge.kind = match arg_str(args, "type") {
        Some(kind) => {
            crate::more::check_relation(kind)?;
            Some(kind.to_string())
        }
        None => crate::more::relation_for(nodes[&from].kind.as_deref(), nodes[&to].kind.as_deref()),
    };
    let kind = edge.kind.clone();
    run(session, Command::AddEdge { sheet: sid, edge })?;
    Ok(match kind {
        Some(k) => format!("Connected ({k})."),
        None => "Connected.".into(),
    })
}

fn set_layout(session: &mut Session, args: &Value) -> Result<String, String> {
    let layout: LayoutKind = serde_json::from_value(json!(need_str(args, "layout")?))
        .map_err(|_| "unknown layout".to_string())?;
    let sid = sheet_or_current(session, args)?.id;
    run(session, Command::SetLayout { sheet: sid, layout })?;
    Ok(format!("Layout set to {}.", layout_name(layout)))
}

fn add_sheet(session: &mut Session, args: &Value) -> Result<String, String> {
    let name = need_str(args, "name")?;
    let kind = match arg_str(args, "kind").unwrap_or("mindmap") {
        "mindmap" => SheetKind::Mindmap,
        "bpmn" => SheetKind::Bpmn,
        "archimate" => SheetKind::Archimate,
        _ => return Err("kind must be mindmap, bpmn or archimate".into()),
    };
    let sid = SheetId::new();
    let mut sheet = Sheet::new(sid, name, kind);
    let index = session.document().sheets.len();
    if kind != SheetKind::Mindmap {
        // Diagram sheets are plain white with a dot grid and are arranged by hand.
        sheet.style = mindmap_core::Style {
            fill: Some(mindmap_core::Fill::Solid {
                color: mindmap_core::Color::hex("#ffffffff"),
            }),
            grid: Some(mindmap_core::GridKind::Dots),
            grid_spacing: Some(10.0),
            snap_to_grid: Some(true),
            ..mindmap_core::Style::default()
        };
        run(session, Command::AddSheet { sheet, index })?;
        return Ok(format!(
            "Added the empty {} sheet \"{name}\" [id: {}]. Fill it with add_elements.",
            arg_str(args, "kind").unwrap_or_default(),
            sid.0
        ));
    }
    let central = arg_str(args, "central_topic").unwrap_or(name);
    sheet.layout = LayoutKind::Mindmap;
    let root = NodeId::new();
    sheet.roots.push(root);
    sheet
        .nodes
        .insert(root, Node::new(root, None, central, Point::default()));
    run(session, Command::AddSheet { sheet, index })?;
    Ok(format!(
        "Added sheet \"{name}\" [id: {}] with central topic [id: {}].",
        sid.0, root.0
    ))
}

fn undo(session: &mut Session, _: &Value) -> Result<String, String> {
    session.undo().map_err(|e| e.message)?;
    Ok("Undone.".into())
}
