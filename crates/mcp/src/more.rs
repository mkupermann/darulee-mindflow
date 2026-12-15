//! Tools beyond the mind map basics: task completion, people and
//! responsibility, tables, BPMN and ArchiMate elements with rule hints,
//! sheets, frames, links, formatting and the exchange formats.

use std::collections::HashMap;
use std::fmt::Write;

use mindmap_core::{
    Command, Document, Edge, EdgeId, Frame, FrameId, Link, LinkId, LinkTarget, Node, NodeId,
    NodeMove, Person, PersonId, Point, Sheet, SheetId, SheetKind, Style, StyleTarget, Table, Task,
    TaskStatus,
};
use mindmap_export::ExportContent;
use mindmap_export::interchange::{freemind, html, opml, text};
use mindmap_session::Session;
use serde_json::{Value, json};

use crate::tools::{
    Tool, arg_str, locate, need_str, obj, people_ids, place, run, sheet_by, sheet_or_current,
    status_name, strings,
};

// ---------- task completion ----------

fn closed(s: TaskStatus) -> bool {
    matches!(s, TaskStatus::Done | TaskStatus::Cancelled)
}

/// The task with a new status: completing fills the progress and notes the
/// day; taking it back clears the day and a progress of 100 %.
pub fn with_status(task: &Task, status: TaskStatus, today: &str) -> Task {
    let mut t = task.clone();
    if status == task.status {
        return t;
    }
    t.status = status;
    if status == TaskStatus::Done {
        t.progress = Some(100);
        t.completed = task.completed.clone().or_else(|| Some(today.to_string()));
    } else {
        t.completed = None;
        if task.status == TaskStatus::Done && task.progress == Some(100) {
            t.progress = None;
        }
    }
    t
}

/// Commands that give a task a new status and keep the tasks above in step
/// (the same rules as in the interface, `ui/src/knowledge/tasks.ts`): when all
/// subtasks are closed and at least one is done, the task above is done too;
/// opening a subtask of a done task puts the task above back to "in progress".
pub fn status_commands(sheet: &Sheet, id: NodeId, status: TaskStatus, today: &str) -> Vec<Command> {
    let Some(task) = sheet.nodes.get(&id).and_then(|n| n.task.as_ref()) else {
        return Vec::new();
    };
    if task.status == status {
        return Vec::new();
    }
    let mut next: HashMap<NodeId, TaskStatus> = HashMap::from([(id, status)]);
    let mut commands = vec![Command::SetTask {
        sheet: sheet.id,
        node: id,
        task: Some(with_status(task, status, today)),
    }];
    let mut child = id;
    while let Some(parent) = sheet.nodes.get(&child).and_then(|n| n.parent) {
        let Some(above) = sheet.nodes.get(&parent).and_then(|n| n.task.as_ref()) else {
            break;
        };
        let kids: Vec<TaskStatus> = sheet.nodes[&parent]
            .children
            .iter()
            .filter_map(|c| {
                next.get(c)
                    .copied()
                    .or_else(|| sheet.nodes.get(c)?.task.as_ref().map(|t| t.status))
            })
            .collect();
        let all_closed = kids.iter().all(|&s| closed(s));
        let any_done = kids.contains(&TaskStatus::Done);
        let to = if all_closed && any_done && !closed(above.status) {
            TaskStatus::Done
        } else if !all_closed && above.status == TaskStatus::Done {
            TaskStatus::InProgress
        } else {
            break;
        };
        next.insert(parent, to);
        commands.push(Command::SetTask {
            sheet: sheet.id,
            node: parent,
            task: Some(with_status(above, to, today)),
        });
        child = parent;
    }
    commands
}

/// On a task board a card follows its status: the move to the column that
/// stands for `status`, if the topic is a card and there is such a column.
pub fn column_move(sheet: &Sheet, node: NodeId, status: TaskStatus) -> Option<Command> {
    let column = mindmap_core::kanban::column_for(sheet, node, status)?;
    Some(Command::ReparentNode {
        sheet: sheet.id,
        node,
        parent: Some(column),
        index: sheet.nodes[&column].children.len(),
    })
}

/// Placed in a board column, a topic becomes a task with the column's status.
pub fn column_status_command(
    sheet: &Sheet,
    node: NodeId,
    parent: NodeId,
    today: &str,
) -> Option<Command> {
    let status = mindmap_core::kanban::status_in(sheet, Some(parent))?;
    let task = sheet.nodes.get(&node)?.task.clone();
    if task.as_ref().is_some_and(|t| t.status == status) {
        return None;
    }
    Some(Command::SetTask {
        sheet: sheet.id,
        node,
        task: Some(with_status(&task.unwrap_or_default(), status, today)),
    })
}

/// Today's date (UTC) as `YYYY-MM-DD`, from the system clock.
pub fn today() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs() as i64);
    // Days since 1970-01-01 to a calendar date (proleptic Gregorian).
    let z = secs.div_euclid(86_400) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}")
}

fn sheet_of(doc: &Document, sid: SheetId) -> &Sheet {
    doc.sheets
        .iter()
        .find(|s| s.id == sid)
        .expect("sheet was located")
}

fn set_task_status(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let (sid, node) = locate(doc, need_str(args, "id")?)?;
    let status: TaskStatus =
        serde_json::from_value(json!(need_str(args, "status")?)).map_err(|_| {
            "status must be one of open, in_progress, blocked, done, cancelled".to_string()
        })?;
    let sheet = sheet_of(doc, sid);
    let mut commands = Vec::new();
    let mut working = sheet.clone();
    if working.nodes[&node].task.is_none() {
        // Not a task yet: it becomes one first.
        working.nodes.get_mut(&node).expect("located").task = Some(Task::default());
        commands.push(Command::SetTask {
            sheet: sid,
            node,
            task: Some(Task::default()),
        });
    }
    let rule = status_commands(&working, node, status, &today());
    let also = rule.len().saturating_sub(1);
    commands.extend(rule);
    commands.extend(column_move(sheet, node, status));
    if commands.is_empty() {
        return Ok(format!("The task already is {}.", status_name(status)));
    }
    run(session, Command::Batch { commands })?;
    Ok(if also > 0 {
        format!(
            "Status set to {}; {also} task(s) above followed (all subtasks closed, or one reopened).",
            status_name(status)
        )
    } else {
        format!("Status set to {}.", status_name(status))
    })
}

// ---------- people and responsibility ----------

fn list_people(session: &mut Session, _: &Value) -> Result<String, String> {
    let doc = session.document();
    if doc.people.is_empty() {
        return Ok("The document has no people yet. set_owners, update_topic (people, task.assignees) and upsert_person create them.".into());
    }
    let mut out = String::new();
    for p in doc.people.values() {
        let count = |f: &dyn Fn(&Node) -> bool| -> usize {
            doc.sheets
                .iter()
                .flat_map(|s| s.nodes.values())
                .filter(|n| f(n))
                .count()
        };
        let responsible = count(&|n| n.owners.contains(&p.id));
        let involved = count(&|n| n.people.contains(&p.id));
        let assigned = count(&|n| n.task.as_ref().is_some_and(|t| t.assignees.contains(&p.id)));
        let _ = writeln!(
            out,
            "- {}{}{} — responsible for {responsible} topic(s), involved in {involved}, assigned to {assigned} task(s)",
            p.name,
            if p.role.is_empty() {
                String::new()
            } else {
                format!(" ({})", p.role)
            },
            if p.email.is_empty() {
                String::new()
            } else {
                format!(" <{}>", p.email)
            },
        );
    }
    Ok(out)
}

fn upsert_person(session: &mut Session, args: &Value) -> Result<String, String> {
    let name = need_str(args, "name")?.trim();
    if name.is_empty() {
        return Err("the name must not be empty".into());
    }
    let doc = session.document();
    let existing = doc
        .people
        .values()
        .find(|p| p.name.eq_ignore_ascii_case(name))
        .cloned();
    let mut person = existing.clone().unwrap_or(Person {
        id: PersonId::new(),
        name: name.to_string(),
        email: String::new(),
        role: String::new(),
        color: String::new(),
    });
    if let Some(v) = arg_str(args, "new_name") {
        person.name = v.trim().to_string();
    }
    if let Some(v) = arg_str(args, "email") {
        person.email = v.trim().to_string();
    }
    if let Some(v) = arg_str(args, "role") {
        person.role = v.trim().to_string();
    }
    let created = existing.is_none();
    run(
        session,
        if created {
            Command::AddPerson { person }
        } else {
            Command::UpdatePerson { person }
        },
    )?;
    Ok(if created {
        "Person added."
    } else {
        "Person updated."
    }
    .into())
}

fn set_owners(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let (sid, node) = locate(doc, need_str(args, "id")?)?;
    let wanted = args.get("owners").ok_or("missing argument 'owners'")?;
    let mut commands = Vec::new();
    let mut created = Vec::new();
    let owners = people_ids(doc, &strings(wanted), &mut commands, &mut created);
    let count = owners.len();
    commands.push(Command::SetNodeOwners {
        sheet: sid,
        node,
        owners,
    });
    run(session, Command::Batch { commands })?;
    Ok(format!(
        "{count} person(s) responsible for this topic and, unless a subtopic names its own, for its whole branch."
    ))
}

// ---------- tables ----------

fn table_from(args: &Value) -> Result<Table, String> {
    let rows = args
        .get("rows")
        .and_then(Value::as_array)
        .ok_or("'rows' must be an array of rows, each an array of cell texts")?;
    let mut out: Vec<Vec<String>> = Vec::new();
    for r in rows {
        let cells = r
            .as_array()
            .ok_or("every row must be an array of cell texts")?;
        out.push(
            cells
                .iter()
                .map(|c| match c {
                    Value::String(s) => s.clone(),
                    Value::Null => String::new(),
                    other => other.to_string(),
                })
                .collect(),
        );
    }
    // Short rows are filled up, so the table is rectangular.
    let width = out.iter().map(Vec::len).max().unwrap_or(0);
    for r in &mut out {
        r.resize(width, String::new());
    }
    Ok(Table {
        header: args.get("header").and_then(Value::as_bool).unwrap_or(true),
        rows: out,
    })
}

fn set_table(session: &mut Session, args: &Value) -> Result<String, String> {
    let (sid, node) = locate(session.document(), need_str(args, "id")?)?;
    let table = match args.get("rows") {
        None | Some(Value::Null) => None,
        Some(_) => Some(table_from(args)?),
    };
    let what = match &table {
        Some(t) => format!("Table set ({} x {}).", t.rows.len(), t.columns()),
        None => "Table removed.".into(),
    };
    run(
        session,
        Command::SetTable {
            sheet: sid,
            node,
            table,
        },
    )?;
    Ok(what)
}

fn add_table(session: &mut Session, args: &Value) -> Result<String, String> {
    let table = table_from(args)?;
    let title = arg_str(args, "title").unwrap_or("Table");
    let doc = session.document();
    let (sid, parent) = match arg_str(args, "parent") {
        Some(p) => {
            let (s, n) = locate(doc, p)?;
            (s, Some(n))
        }
        None => (sheet_or_current(session, args)?.id, None),
    };
    let sheet = sheet_of(doc, sid);
    let id = NodeId::new();
    let (index, position) = match parent {
        Some(p) => (
            sheet.nodes[&p].children.len(),
            place(sheet, p, &[], sheet.nodes[&p].children.len()),
        ),
        None => (sheet.roots.len(), free_place(sheet, 260.0)),
    };
    run(
        session,
        Command::Batch {
            commands: vec![
                Command::AddNode {
                    sheet: sid,
                    node: id,
                    parent,
                    index,
                    text: title.to_string(),
                    position,
                },
                Command::SetTable {
                    sheet: sid,
                    node: id,
                    table: Some(table),
                },
            ],
        },
    )?;
    Ok(format!("Added table \"{title}\" [id: {}].", id.0))
}

// ---------- BPMN and ArchiMate ----------

fn notation_of(kind: &str) -> &str {
    kind.split('.').next().unwrap_or_default()
}

fn list_element_types(_: &mut Session, args: &Value) -> Result<String, String> {
    let notation = need_str(args, "notation")?;
    if notation != "bpmn" && notation != "archimate" {
        return Err("notation must be 'bpmn' or 'archimate'".into());
    }
    let query = arg_str(args, "query").unwrap_or_default().to_lowercase();
    let cat = mindmap_notation::catalog();
    let mut out = String::new();
    let mut group = String::new();
    for e in cat.elements.iter().filter(|e| e.notation == notation) {
        let hay = format!("{} {} {}", e.kind, e.label_en, e.label_de).to_lowercase();
        if !query.is_empty() && !hay.contains(&query) {
            continue;
        }
        if e.group != group {
            group.clone_from(&e.group);
            let _ = writeln!(out, "## {group}");
        }
        let _ = writeln!(
            out,
            "- {} — {} / {} ({} x {}{})",
            e.kind,
            e.label_en,
            e.label_de,
            e.width,
            e.height,
            if e.container { ", container" } else { "" }
        );
    }
    if query.is_empty() {
        let _ = writeln!(out, "## relationships (for connections)");
        for r in cat.relations.iter().filter(|r| r.notation == notation) {
            let _ = writeln!(out, "- {} — {} / {}", r.kind, r.label_en, r.label_de);
        }
    }
    if out.is_empty() {
        return Err(format!("no {notation} element matches '{query}'"));
    }
    Ok(out)
}

/// A place right of everything on the sheet, on the row of what is there.
fn free_place(sheet: &Sheet, width: f64) -> Point {
    let right = sheet
        .nodes
        .values()
        .map(|n| n.position.x + n.size.map_or(60.0, |s| s.x / 2.0))
        .fold(f64::NEG_INFINITY, f64::max);
    if right.is_finite() {
        let y = sheet.nodes.values().map(|n| n.position.y).sum::<f64>() / sheet.nodes.len() as f64;
        Point::new(right + 60.0 + width / 2.0, (y / 10.0).round() * 10.0)
    } else {
        Point::new(0.0, 0.0)
    }
}

fn number(v: &Value, key: &str) -> Option<f64> {
    v.get(key).and_then(Value::as_f64).filter(|x| x.is_finite())
}

pub(crate) fn relation_for(a: Option<&str>, b: Option<&str>) -> Option<String> {
    match (a.map(notation_of), b.map(notation_of)) {
        (Some("bpmn"), Some("bpmn")) => Some("bpmn.sequence_flow".into()),
        (Some("archimate"), Some("archimate")) => Some("archimate.Association".into()),
        _ => None,
    }
}

pub(crate) fn check_relation(kind: &str) -> Result<(), String> {
    if mindmap_notation::catalog()
        .relations
        .iter()
        .any(|r| r.kind == kind)
    {
        Ok(())
    } else {
        Err(format!(
            "unknown relationship type '{kind}'; list_element_types shows the valid ones"
        ))
    }
}

fn add_elements(session: &mut Session, args: &Value) -> Result<String, String> {
    let items = args
        .get("elements")
        .and_then(Value::as_array)
        .filter(|a| !a.is_empty())
        .ok_or("'elements' must be a non-empty array")?;
    let doc = session.document();
    let sid = sheet_or_current(session, args)?.id;
    let sheet = sheet_of(doc, sid);
    let mut commands = Vec::new();
    let mut keys: HashMap<String, NodeId> = HashMap::new();
    let mut kinds: HashMap<NodeId, String> = HashMap::new();
    let mut report = String::new();
    let mut cursor = free_place(sheet, 0.0);
    let mut roots = sheet.roots.len();
    let mut added_children: HashMap<NodeId, usize> = HashMap::new();
    for item in items {
        let kind = item
            .get("type")
            .and_then(Value::as_str)
            .ok_or("every element needs a 'type' (see list_element_types)")?;
        let info = mindmap_notation::element(kind).ok_or_else(|| {
            format!("unknown element type '{kind}'; list_element_types shows the valid ones")
        })?;
        let label = item
            .get("text")
            .and_then(Value::as_str)
            .unwrap_or(&info.label_en);
        let w = number(item, "width").unwrap_or(info.width);
        let h = number(item, "height").unwrap_or(info.height);
        let id = NodeId::new();
        let parent = match item.get("parent").and_then(Value::as_str) {
            Some(p) => {
                let (psid, pnode) = locate(doc, p)?;
                if psid != sid {
                    return Err("the parent topic must be on the same sheet".into());
                }
                Some(pnode)
            }
            None => None,
        };
        let (index, position) = match (parent, number(item, "x"), number(item, "y")) {
            (Some(p), _, _) => {
                let extra = added_children.entry(p).or_insert(0);
                let index = sheet.nodes[&p].children.len() + *extra;
                *extra += 1;
                (index, place(sheet, p, &[], index))
            }
            (None, Some(x), Some(y)) => (roots, Point::new(x, y)),
            (None, _, _) => {
                // No place given: next to the previous one, left to right.
                let p = Point::new(cursor.x + w / 2.0, cursor.y);
                cursor = Point::new(p.x + w / 2.0 + 60.0, cursor.y);
                (roots, p)
            }
        };
        if parent.is_none() {
            // Containers go behind what is there (earlier in the drawing order).
            let at = if info.container { 0 } else { roots };
            commands.push(Command::AddNode {
                sheet: sid,
                node: id,
                parent: None,
                index: at.min(index),
                text: label.to_string(),
                position,
            });
            roots += 1;
        } else {
            commands.push(Command::AddNode {
                sheet: sid,
                node: id,
                parent,
                index,
                text: label.to_string(),
                position,
            });
        }
        commands.push(Command::SetNodeKind {
            sheet: sid,
            node: id,
            kind: Some(kind.to_string()),
        });
        commands.push(Command::SetNodeSize {
            sheet: sid,
            node: id,
            size: Some(Point::new(w, h)),
        });
        kinds.insert(id, kind.to_string());
        if let Some(key) = item.get("key").and_then(Value::as_str) {
            keys.insert(key.to_string(), id);
        }
        let _ = writeln!(report, "- {label} ({kind}) [id: {}]", id.0);
    }
    let mut links = 0;
    for c in args
        .get("connections")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or_default()
    {
        let end = |k: &str| -> Result<NodeId, String> {
            let v = c
                .get(k)
                .and_then(Value::as_str)
                .ok_or_else(|| format!("every connection needs '{k}'"))?;
            match keys.get(v) {
                Some(id) => Ok(*id),
                None => {
                    let (s, n) = locate(doc, v).map_err(|_| {
                        format!("'{v}' is neither a key of this call nor a topic id")
                    })?;
                    if s != sid {
                        return Err("connections stay on one sheet".into());
                    }
                    Ok(n)
                }
            }
        };
        let (from, to) = (end("from")?, end("to")?);
        if from == to {
            return Err("an element cannot be connected to itself".into());
        }
        let kind_of = |id: &NodeId| {
            kinds
                .get(id)
                .cloned()
                .or_else(|| sheet.nodes.get(id).and_then(|n| n.kind.clone()))
        };
        let kind = match c.get("type").and_then(Value::as_str) {
            Some(k) => {
                check_relation(k)?;
                Some(k.to_string())
            }
            None => relation_for(kind_of(&from).as_deref(), kind_of(&to).as_deref()),
        };
        let mut edge = Edge::new(
            EdgeId::new(),
            from,
            to,
            c.get("label").and_then(Value::as_str).unwrap_or_default(),
        );
        edge.kind = kind;
        commands.push(Command::AddEdge { sheet: sid, edge });
        links += 1;
    }
    run(session, Command::Batch { commands })?;
    Ok(format!(
        "Added {} element(s) and {links} connection(s) in one undo step:\n{report}Call check_diagram to see rule hints.",
        items.len()
    ))
}

fn set_element_type(session: &mut Session, args: &Value) -> Result<String, String> {
    let (sid, node) = locate(session.document(), need_str(args, "id")?)?;
    match arg_str(args, "type") {
        Some(kind) => {
            let info = mindmap_notation::element(kind).ok_or_else(|| {
                format!("unknown element type '{kind}'; list_element_types shows the valid ones")
            })?;
            run(
                session,
                Command::Batch {
                    commands: vec![
                        Command::SetNodeKind {
                            sheet: sid,
                            node,
                            kind: Some(kind.to_string()),
                        },
                        Command::SetNodeSize {
                            sheet: sid,
                            node,
                            size: Some(Point::new(info.width, info.height)),
                        },
                    ],
                },
            )?;
            Ok(format!("The topic now is a {}.", info.label_en))
        }
        None => {
            run(
                session,
                Command::Batch {
                    commands: vec![
                        Command::SetNodeKind {
                            sheet: sid,
                            node,
                            kind: None,
                        },
                        Command::SetNodeSize {
                            sheet: sid,
                            node,
                            size: None,
                        },
                    ],
                },
            )?;
            Ok("The topic is a plain topic again.".into())
        }
    }
}

/// Sizes for the rule check: the element's own size, else its type's, else a plain topic's.
fn sizes(sheet: &Sheet) -> mindmap_notation::Sizes {
    sheet
        .nodes
        .values()
        .map(|n| {
            let size = n.size.map(|s| (s.x, s.y)).or_else(|| {
                n.kind
                    .as_deref()
                    .and_then(mindmap_notation::element)
                    .map(|e| (e.width, e.height))
            });
            (n.id, size.unwrap_or((120.0, 40.0)))
        })
        .collect()
}

fn check_diagram(session: &mut Session, args: &Value) -> Result<String, String> {
    let sheet = sheet_or_current(session, args)?;
    if sheet.kind == SheetKind::Mindmap {
        return Ok(
            "Rule hints exist for BPMN and ArchiMate sheets only; this is a mind map.".into(),
        );
    }
    let problems = mindmap_notation::check(sheet, &sizes(sheet));
    if problems.is_empty() {
        return Ok(format!("No rule hints for sheet \"{}\".", sheet.name));
    }
    let mut out = format!(
        "{} hint(s) for sheet \"{}\" (hints, nothing is blocked):\n",
        problems.len(),
        sheet.name
    );
    for p in problems {
        let ids: Vec<String> = p.nodes.iter().map(|n| n.0.to_string()).collect();
        let _ = writeln!(
            out,
            "- {} [{}] elements: {}",
            p.message_en,
            p.rule,
            ids.join(", ")
        );
    }
    Ok(out)
}

fn move_elements(session: &mut Session, args: &Value) -> Result<String, String> {
    let list = args
        .get("moves")
        .and_then(Value::as_array)
        .filter(|a| !a.is_empty())
        .ok_or("'moves' must be a non-empty array of { id, x, y }")?;
    let doc = session.document();
    let mut sheet = None;
    let mut moves = Vec::new();
    for m in list {
        let (sid, node) = locate(
            doc,
            m.get("id")
                .and_then(Value::as_str)
                .ok_or("every move needs an 'id'")?,
        )?;
        if *sheet.get_or_insert(sid) != sid {
            return Err("all moved elements must be on the same sheet".into());
        }
        let (x, y) = (
            number(m, "x").ok_or("every move needs 'x'")?,
            number(m, "y").ok_or("every move needs 'y'")?,
        );
        moves.push(NodeMove {
            node,
            position: Point::new(x, y),
        });
    }
    let sid = sheet.expect("at least one move");
    let count = moves.len();
    run(session, Command::MoveNodes { sheet: sid, moves })?;
    let automatic = sheet_of(session.document(), sid).layout != mindmap_core::LayoutKind::Free;
    Ok(format!(
        "Moved {count} element(s).{}",
        if automatic {
            " This sheet is arranged automatically, so the app may place topics anew; use set_layout 'free' to keep positions."
        } else {
            ""
        }
    ))
}

// ---------- sheets, frames, links, formatting ----------

fn update_sheet(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let sid = sheet_by(doc, need_str(args, "sheet")?)?.id;
    let mut commands = Vec::new();
    if let Some(name) = arg_str(args, "name") {
        commands.push(Command::RenameSheet {
            sheet: sid,
            name: name.to_string(),
        });
    }
    if let Some(i) = args.get("index").and_then(Value::as_u64) {
        commands.push(Command::MoveSheet {
            sheet: sid,
            index: (i as usize).min(doc.sheets.len() - 1),
        });
    }
    if commands.is_empty() {
        return Err("give 'name' and/or 'index'".into());
    }
    run(session, Command::Batch { commands })?;
    Ok("Sheet updated.".into())
}

fn delete_sheet(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let sheet = sheet_by(doc, need_str(args, "sheet")?)?;
    let (sid, name, topics) = (sheet.id, sheet.name.clone(), sheet.nodes.len());
    run(session, Command::RemoveSheet { sheet: sid })?;
    Ok(format!(
        "Deleted sheet \"{name}\" with {topics} topic(s). The user can take it back with undo."
    ))
}

fn add_frame(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let ids = args.get("ids").map(strings).unwrap_or_default();
    if ids.is_empty() {
        return Err("'ids' must list the topics the frame goes around".into());
    }
    let mut sheet = None;
    let mut members = Vec::new();
    for id in ids {
        let (sid, node) = locate(doc, id)?;
        if *sheet.get_or_insert(sid) != sid {
            return Err("a frame groups topics of one sheet".into());
        }
        members.push(node);
    }
    let frame = Frame {
        id: FrameId::new(),
        title: arg_str(args, "title").unwrap_or_default().to_string(),
        members,
        style: Style::default(),
    };
    run(
        session,
        Command::AddFrame {
            sheet: sheet.expect("has members"),
            frame,
        },
    )?;
    Ok("Frame added.".into())
}

fn add_link(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let (sid, node) = locate(doc, need_str(args, "id")?)?;
    let target = match (
        arg_str(args, "url"),
        arg_str(args, "topic"),
        arg_str(args, "sheet"),
    ) {
        (Some(url), None, None) => {
            let url = url.trim();
            let ok = url.contains(':') && !url.contains(char::is_whitespace);
            if !ok {
                return Err("'url' must be a full address such as https://example.org or mailto:name@example.org".into());
            }
            LinkTarget::Url {
                url: url.to_string(),
            }
        }
        (None, Some(topic), None) => {
            let (s, n) = locate(doc, topic)?;
            LinkTarget::Node { sheet: s, node: n }
        }
        (None, None, Some(sheet)) => LinkTarget::Sheet {
            sheet: sheet_by(doc, sheet)?.id,
        },
        _ => return Err("give exactly one of 'url', 'topic' (a topic id) or 'sheet'".into()),
    };
    let index = sheet_of(doc, sid).nodes[&node].links.len();
    run(
        session,
        Command::AddLink {
            sheet: sid,
            node,
            index,
            link: Link {
                id: LinkId::new(),
                target,
                title: arg_str(args, "title").unwrap_or_default().to_string(),
            },
        },
    )?;
    Ok("Link added.".into())
}

fn set_collapsed(session: &mut Session, args: &Value) -> Result<String, String> {
    let (sid, node) = locate(session.document(), need_str(args, "id")?)?;
    let collapsed = args
        .get("collapsed")
        .and_then(Value::as_bool)
        .ok_or("missing argument 'collapsed' (true or false)")?;
    run(
        session,
        Command::SetCollapsed {
            sheet: sid,
            node,
            collapsed,
        },
    )?;
    Ok(if collapsed {
        "Branch collapsed."
    } else {
        "Branch expanded."
    }
    .into())
}

fn list_themes(_: &mut Session, _: &Value) -> Result<String, String> {
    let cat = mindmap_core::catalog();
    let mut out = String::from("Colour schemes (set_theme):\n");
    for t in &cat.themes {
        let _ = writeln!(out, "- {} — {} / {}", t.id, t.name_en, t.name_de);
    }
    let shapes: Vec<String> = cat
        .shapes
        .iter()
        .map(|s| {
            serde_json::to_value(s)
                .ok()
                .and_then(|v| v.as_str().map(str::to_owned))
                .unwrap_or_default()
        })
        .collect();
    let _ = writeln!(
        out,
        "Shapes (format_topics, style.shape): {}",
        shapes.join(", ")
    );
    let _ = writeln!(out, "Fonts (style.font_family): {}", cat.fonts.join(", "));
    Ok(out)
}

fn set_theme(session: &mut Session, args: &Value) -> Result<String, String> {
    let theme = need_str(args, "theme")?;
    run(
        session,
        Command::SetTheme {
            theme: theme.to_string(),
        },
    )
    .map_err(|e| format!("{e}; list_themes shows the valid ids"))?;
    Ok(format!("Colour scheme set to {theme}."))
}

fn format_topics(session: &mut Session, args: &Value) -> Result<String, String> {
    let doc = session.document();
    let ids = args.get("ids").map(strings).unwrap_or_default();
    if ids.is_empty() {
        return Err("'ids' must list the topics to format".into());
    }
    let reset = args.get("reset").and_then(Value::as_bool).unwrap_or(false);
    let patch: Style = match args.get("style") {
        Some(v @ Value::Object(_)) => serde_json::from_value(v.clone()).map_err(|e| {
            format!("'style' is not valid: {e}. Colours are \"#rrggbbaa\"; a fill is {{\"type\":\"solid\",\"color\":\"#rrggbbaa\"}}.")
        })?,
        None if reset => Style::default(),
        _ => return Err("give 'style' (an object of style properties) or 'reset': true".into()),
    };
    let mut commands = Vec::new();
    for id in &ids {
        let (sid, node) = locate(doc, id)?;
        // Only the given properties change; the topic's other own formatting stays.
        let own = &sheet_of(doc, sid).nodes[&node].style;
        let style = if reset {
            patch.clone()
        } else {
            own.merged(&patch)
        };
        commands.push(Command::SetStyle {
            target: StyleTarget::Node { sheet: sid, node },
            style,
        });
    }
    run(session, Command::Batch { commands })?;
    Ok(format!("Formatted {} topic(s).", ids.len()))
}

fn redo(session: &mut Session, _: &Value) -> Result<String, String> {
    session.redo().map_err(|e| e.message)?;
    Ok("Redone.".into())
}

// ---------- exchange formats as text ----------

fn export_text(session: &mut Session, args: &Value) -> Result<String, String> {
    let format = need_str(args, "format")?;
    let doc = session.document();
    let sheet = sheet_or_current(session, args)?;
    let content = ExportContent::default();
    let all: Vec<SheetId> = match arg_str(args, "sheet") {
        Some(_) => vec![sheet.id],
        None => doc.sheets.iter().map(|s| s.id).collect(),
    };
    let out = match format {
        "opml" => opml(doc, &all, None, &content),
        "text" => text(doc, &all, None, &content),
        "freemind" => freemind(doc, sheet.id, None, &content),
        // Without pictures of the maps and without media: text only.
        "html" => html(doc, &all, None, &content, &[], &|_| None, "en"),
        "bpmn" => {
            if sheet.kind != SheetKind::Bpmn {
                return Err(format!("sheet \"{}\" is not a BPMN sheet; give 'sheet'", sheet.name));
            }
            mindmap_notation::bpmn_xml::export(sheet, &sizes(sheet), &HashMap::new())
        }
        "archimate" => {
            let diagrams: Vec<&Sheet> = doc
                .sheets
                .iter()
                .filter(|s| s.kind == SheetKind::Archimate && all.contains(&s.id))
                .collect();
            if diagrams.is_empty() {
                return Err("there is no ArchiMate sheet to export".into());
            }
            let sized: Vec<(&Sheet, mindmap_notation::Sizes)> =
                diagrams.iter().map(|s| (*s, sizes(s))).collect();
            let refs: Vec<(&Sheet, &mindmap_notation::Sizes)> =
                sized.iter().map(|(s, z)| (*s, z)).collect();
            mindmap_notation::archimate_xml::export(&doc.title, &refs, "en")
        }
        _ => return Err("format must be one of opml, text, freemind, html, bpmn, archimate (Markdown: export_markdown)".into()),
    };
    Ok(out)
}

// ---------- the tools ----------

pub static MORE_TOOLS: &[Tool] = &[
    Tool {
        name: "set_task_status",
        read_only: false,
        description: "Set the status of a task (the topic becomes a task if it is none). Completing notes the day and sets progress to 100 %. Tasks above follow: when all subtasks are closed the task above is done too; reopening a subtask puts it back to in_progress.",
        schema: || {
            obj(
                json!({ "id": { "type": "string" }, "status": { "type": "string", "enum": ["open", "in_progress", "blocked", "done", "cancelled"] } }),
                &["id", "status"],
            )
        },
        run: set_task_status,
    },
    Tool {
        name: "list_people",
        read_only: true,
        description: "The document's people with role and e-mail, and how many topics each is responsible for, involved in or assigned to.",
        schema: || obj(json!({}), &[]),
        run: list_people,
    },
    Tool {
        name: "upsert_person",
        read_only: false,
        description: "Add a person to the document's directory, or change role, e-mail or name of an existing one (found by name).",
        schema: || {
            obj(
                json!({ "name": { "type": "string" }, "new_name": { "type": "string" }, "email": { "type": "string" }, "role": { "type": "string" } }),
                &["name"],
            )
        },
        run: upsert_person,
    },
    Tool {
        name: "set_owners",
        read_only: false,
        description: "Set who is responsible for a topic. Responsibility covers the whole branch below until a subtopic names its own. People are given by name and created if missing; an empty list removes the responsibility.",
        schema: || {
            obj(
                json!({ "id": { "type": "string" }, "owners": { "type": "array", "items": { "type": "string" }, "description": "Names of people." } }),
                &["id", "owners"],
            )
        },
        run: set_owners,
    },
    Tool {
        name: "add_table",
        read_only: false,
        description: "Add a topic that carries a table, below a parent topic or free on a sheet. Works on mind maps, BPMN and ArchiMate sheets.",
        schema: || {
            obj(
                json!({
                    "title": { "type": "string" },
                    "parent": { "type": "string", "description": "Topic id to add it below; free on the sheet when omitted." },
                    "sheet": { "type": "string", "description": "Sheet id or name when no parent is given; the sheet the user looks at when omitted." },
                    "header": { "type": "boolean", "description": "First row holds the column titles (default true)." },
                    "rows": { "type": "array", "items": { "type": "array", "items": { "type": "string" } }, "description": "Rows of cell texts, at most 100 x 20." }
                }),
                &["rows"],
            )
        },
        run: add_table,
    },
    Tool {
        name: "set_table",
        read_only: false,
        description: "Give an existing topic a table, replace its table, or remove it (omit 'rows'). get_map shows the cells.",
        schema: || {
            obj(
                json!({
                    "id": { "type": "string" },
                    "header": { "type": "boolean" },
                    "rows": { "type": "array", "items": { "type": "array", "items": { "type": "string" } } }
                }),
                &["id"],
            )
        },
        run: set_table,
    },
    Tool {
        name: "list_element_types",
        read_only: true,
        description: "The BPMN 2.0 or ArchiMate element types (events, tasks, gateways, pools; business, application, technology …) and relationship types, with the ids to use in add_elements, set_element_type and connect_topics.",
        schema: || {
            obj(
                json!({ "notation": { "type": "string", "enum": ["bpmn", "archimate"] }, "query": { "type": "string", "description": "Only types whose name contains this, e.g. 'gateway' or 'service'." } }),
                &["notation"],
            )
        },
        run: list_element_types,
    },
    Tool {
        name: "add_elements",
        read_only: false,
        description: "Add BPMN or ArchiMate elements and the connections between them in one undo step, to build a whole diagram at once. On a BPMN or ArchiMate sheet give x and y (centre) for a tidy layout, otherwise elements are lined up left to right. On a mind map give 'parent' to hang an element below a topic. Connections name elements by the 'key' given in this call or by existing topic ids; without a 'type' they become a sequence flow (BPMN) or an association (ArchiMate).",
        schema: || {
            obj(
                json!({
                    "sheet": { "type": "string", "description": "Sheet id or name; the sheet the user looks at when omitted. Create one with add_sheet (kind bpmn or archimate)." },
                    "elements": { "type": "array", "items": { "type": "object", "properties": {
                        "key": { "type": "string", "description": "Your own short name, to connect it below." },
                        "type": { "type": "string", "description": "Element type id, e.g. bpmn.task.user, bpmn.gateway.exclusive, archimate.BusinessProcess." },
                        "text": { "type": "string" },
                        "x": { "type": "number" }, "y": { "type": "number" },
                        "width": { "type": "number", "description": "For pools, lanes and groupings." }, "height": { "type": "number" },
                        "parent": { "type": "string", "description": "Mind maps: topic id to add it below." }
                    }, "required": ["type"] } },
                    "connections": { "type": "array", "items": { "type": "object", "properties": {
                        "from": { "type": "string" }, "to": { "type": "string" },
                        "type": { "type": "string", "description": "Relationship type id, e.g. bpmn.message_flow, archimate.Serving." },
                        "label": { "type": "string" }
                    }, "required": ["from", "to"] } }
                }),
                &["elements"],
            )
        },
        run: add_elements,
    },
    Tool {
        name: "set_element_type",
        read_only: false,
        description: "Turn a topic into a BPMN or ArchiMate element of the given type, change its type, or (without 'type') make it a plain topic again.",
        schema: || {
            obj(
                json!({ "id": { "type": "string" }, "type": { "type": "string" } }),
                &["id"],
            )
        },
        run: set_element_type,
    },
    Tool {
        name: "check_diagram",
        read_only: true,
        description: "Rule hints for a BPMN or ArchiMate sheet (for example a sequence flow across pools, a start event with an incoming flow, a relationship ArchiMate does not allow). Hints explain; they block nothing.",
        schema: || {
            obj(
                json!({ "sheet": { "type": "string", "description": "Sheet id or name; the sheet the user looks at when omitted." } }),
                &[],
            )
        },
        run: check_diagram,
    },
    Tool {
        name: "move_elements",
        read_only: false,
        description: "Place topics or elements at exact positions (centre x, y), to tidy a diagram. Positions hold on sheets with the layout 'free' (all BPMN and ArchiMate sheets).",
        schema: || {
            obj(
                json!({ "moves": { "type": "array", "items": { "type": "object", "properties": { "id": { "type": "string" }, "x": { "type": "number" }, "y": { "type": "number" } }, "required": ["id", "x", "y"] } } }),
                &["moves"],
            )
        },
        run: move_elements,
    },
    Tool {
        name: "update_sheet",
        read_only: false,
        description: "Rename a sheet and/or move it to another position among the sheets.",
        schema: || {
            obj(
                json!({ "sheet": { "type": "string", "description": "Sheet id or name." }, "name": { "type": "string" }, "index": { "type": "integer", "minimum": 0 } }),
                &["sheet"],
            )
        },
        run: update_sheet,
    },
    Tool {
        name: "delete_sheet",
        read_only: false,
        description: "Delete a sheet with everything on it (the last sheet cannot be deleted). One undo step.",
        schema: || {
            obj(
                json!({ "sheet": { "type": "string", "description": "Sheet id or name." } }),
                &["sheet"],
            )
        },
        run: delete_sheet,
    },
    Tool {
        name: "add_frame",
        read_only: false,
        description: "Draw a titled frame around topics of one sheet to group them.",
        schema: || {
            obj(
                json!({ "ids": { "type": "array", "items": { "type": "string" } }, "title": { "type": "string" } }),
                &["ids"],
            )
        },
        run: add_frame,
    },
    Tool {
        name: "add_link",
        read_only: false,
        description: "Add a link to a topic: a web or e-mail address ('url'), another topic ('topic', also on another sheet) or a whole sheet ('sheet').",
        schema: || {
            obj(
                json!({ "id": { "type": "string" }, "url": { "type": "string" }, "topic": { "type": "string" }, "sheet": { "type": "string" }, "title": { "type": "string" } }),
                &["id"],
            )
        },
        run: add_link,
    },
    Tool {
        name: "set_collapsed",
        read_only: false,
        description: "Collapse or expand the branch below a topic.",
        schema: || {
            obj(
                json!({ "id": { "type": "string" }, "collapsed": { "type": "boolean" } }),
                &["id", "collapsed"],
            )
        },
        run: set_collapsed,
    },
    Tool {
        name: "list_themes",
        read_only: true,
        description: "The colour schemes, shapes and fonts the document can use.",
        schema: || obj(json!({}), &[]),
        run: list_themes,
    },
    Tool {
        name: "set_theme",
        read_only: false,
        description: "Change the colour scheme of the whole document. Formatting set on individual topics stays.",
        schema: || {
            obj(
                json!({ "theme": { "type": "string", "description": "Id from list_themes." } }),
                &["theme"],
            )
        },
        run: set_theme,
    },
    Tool {
        name: "format_topics",
        read_only: false,
        description: "Format topics. 'style' holds only the properties to change, e.g. {\"shape\":\"ellipse\",\"fill\":{\"type\":\"solid\",\"color\":\"#ffcc00ff\"},\"text_color\":\"#000000ff\",\"border_color\":\"#333333ff\",\"border_width\":2,\"font_size\":16,\"font_weight\":700,\"italic\":true,\"icon\":\"★\"}. Colours are #rrggbbaa. 'reset': true removes the topics' own formatting.",
        schema: || {
            obj(
                json!({ "ids": { "type": "array", "items": { "type": "string" } }, "style": { "type": "object" }, "reset": { "type": "boolean" } }),
                &["ids"],
            )
        },
        run: format_topics,
    },
    Tool {
        name: "redo",
        read_only: false,
        description: "Repeat the change that was last taken back.",
        schema: || obj(json!({}), &[]),
        run: redo,
    },
    Tool {
        name: "export_text",
        read_only: true,
        description: "The document in an exchange format, returned as text (nothing is written to disk): opml, text, freemind, html, bpmn (BPMN 2.0 XML of a BPMN sheet) or archimate (Open Group exchange XML of the ArchiMate sheets).",
        schema: || {
            obj(
                json!({ "format": { "type": "string", "enum": ["opml", "text", "freemind", "html", "bpmn", "archimate"] }, "sheet": { "type": "string", "description": "Only this sheet; all sheets when omitted (freemind and bpmn: the sheet the user looks at)." } }),
                &["format"],
            )
        },
        run: export_text,
    },
];

/// Used by `update_topic` so a status changed there follows the same rules.
pub fn status_change(doc: &Document, sid: SheetId, node: NodeId, task: Task) -> Vec<Command> {
    let sheet = sheet_of(doc, sid);
    let before = sheet.nodes[&node].task.clone();
    match before {
        Some(old) if old.status != task.status => {
            // The other fields first, then the status through the rule.
            let mut staged = task.clone();
            staged.status = old.status;
            staged.completed.clone_from(&old.completed);
            let mut working = sheet.clone();
            working.nodes.get_mut(&node).expect("located").task = Some(staged.clone());
            let mut commands = vec![Command::SetTask {
                sheet: sid,
                node,
                task: Some(staged),
            }];
            commands.extend(status_commands(&working, node, task.status, &today()));
            commands.extend(column_move(sheet, node, task.status));
            commands
        }
        _ => vec![Command::SetTask {
            sheet: sid,
            node,
            task: Some(task),
        }],
    }
}
