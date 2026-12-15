//! Random command sequences: every intermediate document is valid, undoing
//! everything restores each earlier state exactly, and redo replays it.

use mindmap_core::uuid::Uuid;
use mindmap_core::*;
use proptest::prelude::*;

/// A command template whose numbers are resolved against the current document,
/// so most generated commands are valid but some deliberately are not.
#[derive(Debug, Clone)]
enum Op {
    AddNode {
        parent: Option<u8>,
        index: u8,
    },
    RemoveNode(u8),
    SetText(u8, String),
    Move(Vec<(u8, i16, i16)>),
    Reparent {
        node: u8,
        parent: Option<u8>,
        index: u8,
    },
    Collapse(u8, bool),
    AddEdge(u8, u8),
    RemoveEdge(u8),
    LabelEdge(u8, String),
    AddSheet(u8),
    RemoveSheet(u8),
    MoveSheet(u8, u8),
    RenameSheet(u8, String),
    AddPerson,
    RemovePerson(u8),
    SetTask {
        node: u8,
        clear: bool,
        priority: u8,
        progress: u8,
        assignee: Option<u8>,
    },
    SetPeople(u8, Vec<u8>),
    SetOwners(u8, Vec<u8>),
    AddLink(u8, u8),
    RemoveLink(u8, u8),
    AddAttachment(u8, u8),
    RemoveAttachment(u8, u8),
    SetStyle(u8, u8),
    SetTemplate(u8, u8),
    SetTheme(u8),
    FormatText(u8, u8, u8),
    SetLayout(u8),
    Pin(u8, bool),
    Reconnect(u8, u8, u8),
    SetNote(u8, String),
    SetTable(u8, Option<(u8, u8)>),
    SetTags(u8, Vec<String>),
    Frame(u8, u8, u8),
    Stroke(u8, u8, u8),
    /// Handwriting on a topic (count of strokes, 0 clears) and its page lines.
    Ink(u8, u8),
    Page(u8, u8),
    Batch(Vec<Op>),
}

fn op() -> impl Strategy<Value = Op> {
    let leaf = prop_oneof![
        6 => (proptest::option::weighted(0.8, any::<u8>()), any::<u8>())
            .prop_map(|(parent, index)| Op::AddNode { parent, index }),
        1 => any::<u8>().prop_map(Op::RemoveNode),
        1 => (any::<u8>(), "[a-zäö😀 ]{0,8}").prop_map(|(n, t)| Op::SetText(n, t)),
        1 => proptest::collection::vec((any::<u8>(), any::<i16>(), any::<i16>()), 1..4).prop_map(Op::Move),
        2 => (any::<u8>(), proptest::option::of(any::<u8>()), any::<u8>())
            .prop_map(|(node, parent, index)| Op::Reparent { node, parent, index }),
        1 => (any::<u8>(), any::<bool>()).prop_map(|(n, c)| Op::Collapse(n, c)),
        2 => (any::<u8>(), any::<u8>()).prop_map(|(a, b)| Op::AddEdge(a, b)),
        1 => any::<u8>().prop_map(Op::RemoveEdge),
        1 => (any::<u8>(), "[a-z]{0,5}").prop_map(|(e, l)| Op::LabelEdge(e, l)),
        1 => any::<u8>().prop_map(Op::AddSheet),
        1 => any::<u8>().prop_map(Op::RemoveSheet),
        1 => (any::<u8>(), any::<u8>()).prop_map(|(s, i)| Op::MoveSheet(s, i)),
        1 => (any::<u8>(), "[a-z]{0,5}").prop_map(|(s, n)| Op::RenameSheet(s, n)),
        1 => Just(Op::AddPerson),
        1 => any::<u8>().prop_map(Op::RemovePerson),
        2 => (any::<u8>(), proptest::bool::weighted(0.2), 0..11u8, 0..102u8, proptest::option::of(any::<u8>()))
            .prop_map(|(node, clear, priority, progress, assignee)| Op::SetTask { node, clear, priority, progress, assignee }),
        1 => (any::<u8>(), proptest::collection::vec(any::<u8>(), 0..3)).prop_map(|(n, p)| Op::SetPeople(n, p)),
        1 => (any::<u8>(), proptest::collection::vec(any::<u8>(), 0..3)).prop_map(|(n, p)| Op::SetOwners(n, p)),
        1 => (any::<u8>(), any::<u8>()).prop_map(|(n, i)| Op::AddLink(n, i)),
        1 => (any::<u8>(), any::<u8>()).prop_map(|(n, i)| Op::RemoveLink(n, i)),
        1 => (any::<u8>(), any::<u8>()).prop_map(|(n, i)| Op::AddAttachment(n, i)),
        1 => (any::<u8>(), any::<u8>()).prop_map(|(n, i)| Op::RemoveAttachment(n, i)),
        2 => (any::<u8>(), any::<u8>()).prop_map(|(n, i)| Op::SetStyle(n, i)),
        1 => (any::<u8>(), any::<u8>()).prop_map(|(n, i)| Op::SetTemplate(n, i)),
        1 => any::<u8>().prop_map(Op::SetTheme),
        2 => (any::<u8>(), any::<u8>(), any::<u8>()).prop_map(|(n, a, b)| Op::FormatText(n, a, b)),
        1 => any::<u8>().prop_map(Op::SetLayout),
        1 => (any::<u8>(), any::<bool>()).prop_map(|(n, p)| Op::Pin(n, p)),
        1 => (any::<u8>(), any::<u8>(), any::<u8>()).prop_map(|(e, a, b)| Op::Reconnect(e, a, b)),
        1 => (any::<u8>(), "[a-z#* \n]{0,12}").prop_map(|(n, t)| Op::SetNote(n, t)),
        1 => (any::<u8>(), proptest::option::of((any::<u8>(), any::<u8>()))).prop_map(|(n, t)| Op::SetTable(n, t)),
        1 => (any::<u8>(), proptest::collection::vec("[a-c ]{0,2}", 0..3)).prop_map(|(n, t)| Op::SetTags(n, t)),
        2 => (any::<u8>(), any::<u8>(), any::<u8>()).prop_map(|(k, a, b)| Op::Frame(k, a, b)),
        3 => (any::<u8>(), any::<u8>(), any::<u8>()).prop_map(|(k, a, b)| Op::Stroke(k, a, b)),
        1 => (any::<u8>(), 0..4u8).prop_map(|(n, c)| Op::Ink(n, c)),
        1 => (any::<u8>(), any::<u8>()).prop_map(|(n, k)| Op::Page(n, k)),
    ];
    leaf.prop_recursive(1, 8, 4, |inner| {
        proptest::collection::vec(inner, 1..4).prop_map(Op::Batch)
    })
}

struct Ids(u128);
impl Ids {
    fn next(&mut self) -> Uuid {
        self.0 += 1;
        Uuid::from_u128(self.0)
    }
}

fn pick<T: Copy>(items: &[T], n: u8) -> Option<T> {
    (!items.is_empty()).then(|| items[n as usize % items.len()])
}

/// Turns an op into a command. The command may be invalid on purpose.
fn resolve(doc: &Document, op: &Op, ids: &mut Ids) -> Command {
    // Target the richest sheet so that trees and edges actually grow.
    let sheet = doc
        .sheets
        .iter()
        .rev()
        .max_by_key(|s| s.nodes.len())
        .expect("documents have a sheet");
    let s = sheet.id;
    let nodes: Vec<NodeId> = sheet.nodes.keys().copied().collect();
    let edges: Vec<EdgeId> = sheet.edges.keys().copied().collect();
    let sheets: Vec<SheetId> = doc.sheets.iter().map(|s| s.id).collect();
    let people: Vec<PersonId> = doc.people.keys().copied().collect();
    let node = |n: u8| pick(&nodes, n).unwrap_or(NodeId(Uuid::nil()));
    let person = |n: u8| pick(&people, n).unwrap_or(PersonId(Uuid::nil()));
    let node_data = |n: u8| sheet.nodes.get(&node(n));
    let edge = |n: u8| pick(&edges, n).unwrap_or(EdgeId(Uuid::nil()));
    match op {
        Op::AddNode { parent, index } => {
            let parent = parent.and_then(|p| pick(&nodes, p));
            let len = sheet.siblings_len(parent);
            Command::AddNode {
                sheet: s,
                node: NodeId(ids.next()),
                parent,
                // Mostly valid; 255 deliberately points one past the end.
                index: if *index == u8::MAX {
                    len + 1
                } else {
                    *index as usize % (len + 1)
                },
                text: "n".into(),
                position: Point::new(1.5, -2.25),
            }
        }
        Op::RemoveNode(n) => Command::RemoveNode {
            sheet: s,
            node: node(*n),
        },
        Op::SetText(n, t) => Command::SetNodeText {
            sheet: s,
            node: node(*n),
            text: t.clone(),
        },
        Op::Move(moves) => Command::MoveNodes {
            sheet: s,
            moves: moves
                .iter()
                .map(|&(n, x, y)| NodeMove {
                    node: node(n),
                    position: Point::new(x as f64 / 3.0, y as f64),
                })
                .collect(),
        },
        Op::Reparent {
            node: n,
            parent,
            index,
        } => {
            let parent = parent.and_then(|p| pick(&nodes, p));
            Command::ReparentNode {
                sheet: s,
                node: node(*n),
                parent,
                index: *index as usize % (sheet.siblings_len(parent) + 1),
            }
        }
        Op::Collapse(n, c) => Command::SetCollapsed {
            sheet: s,
            node: node(*n),
            collapsed: *c,
        },
        Op::AddEdge(a, b) => Command::AddEdge {
            sheet: s,
            edge: Edge::new(EdgeId(ids.next()), node(*a), node(*b), String::new()),
        },
        Op::RemoveEdge(e) => Command::RemoveEdge {
            sheet: s,
            edge: edge(*e),
        },
        Op::LabelEdge(e, l) => Command::SetEdgeLabel {
            sheet: s,
            edge: edge(*e),
            label: l.clone(),
        },
        Op::AddSheet(i) => Command::AddSheet {
            sheet: Sheet::new(SheetId(ids.next()), "S", SheetKind::Bpmn),
            index: *i as usize % (sheets.len() + 1),
        },
        Op::RemoveSheet(i) => Command::RemoveSheet {
            sheet: pick(&sheets, *i).unwrap(),
        },
        Op::MoveSheet(i, to) => Command::MoveSheet {
            sheet: pick(&sheets, *i).unwrap(),
            index: *to as usize % (sheets.len() + 1),
        },
        Op::RenameSheet(i, n) => Command::RenameSheet {
            sheet: pick(&sheets, *i).unwrap(),
            name: n.clone(),
        },
        Op::AddPerson => {
            let id = PersonId(ids.next());
            Command::AddPerson {
                person: Person {
                    id,
                    name: "p".into(),
                    email: String::new(),
                    role: String::new(),
                    color: String::new(),
                },
            }
        }
        Op::RemovePerson(i) => Command::RemovePerson { person: person(*i) },
        Op::SetTask {
            node: n,
            clear,
            priority,
            progress,
            assignee,
        } => Command::SetTask {
            sheet: s,
            node: node(*n),
            // Priority 0 and 10, progress 101 are deliberately invalid.
            task: (!clear).then(|| Task {
                status: TaskStatus::InProgress,
                priority: (*priority != 0 || *n % 2 == 0).then_some(*priority),
                progress: Some(*progress),
                start: Some("2026-12-01".into()),
                due: Some(
                    if *n % 7 == 0 {
                        "2026-11-30"
                    } else {
                        "2027-01-31"
                    }
                    .into(),
                ),
                // Every third task carries a completion date, valid or not on purpose.
                completed: (*n % 3 == 0).then(|| {
                    if *n % 2 == 0 {
                        "2026-12-02"
                    } else {
                        "2026-13-40"
                    }
                    .into()
                }),
                assignees: assignee.map(person).into_iter().collect(),
                // Also an invalid one now and then, to see it rejected.
                project: if *n % 5 == 0 { " Haus" } else { "Haus" }.into(),
                subject: String::new(),
            }),
        },
        Op::SetPeople(n, list) => Command::SetNodePeople {
            sheet: s,
            node: node(*n),
            people: list.iter().map(|&p| person(p)).collect(),
        },
        Op::SetOwners(n, list) => Command::SetNodeOwners {
            sheet: s,
            node: node(*n),
            owners: list.iter().map(|&p| person(p)).collect(),
        },
        Op::AddLink(n, i) => {
            let len = node_data(*n).map_or(0, |d| d.links.len());
            Command::AddLink {
                sheet: s,
                node: node(*n),
                index: *i as usize % (len + 1),
                link: Link {
                    id: LinkId(ids.next()),
                    target: LinkTarget::Sheet { sheet: s },
                    title: "l".into(),
                },
            }
        }
        Op::RemoveLink(n, i) => {
            let links: Vec<LinkId> = node_data(*n)
                .map(|d| d.links.iter().map(|l| l.id).collect())
                .unwrap_or_default();
            Command::RemoveLink {
                sheet: s,
                node: node(*n),
                link: pick(&links, *i).unwrap_or(LinkId(Uuid::nil())),
            }
        }
        Op::AddAttachment(n, i) => {
            let len = node_data(*n).map_or(0, |d| d.attachments.len());
            Command::AddAttachment {
                sheet: s,
                node: node(*n),
                index: *i as usize % (len + 1),
                attachment: Attachment {
                    id: AttachmentId(ids.next()),
                    kind: AttachmentKind::Image,
                    asset: "a.png".into(),
                    file_name: "a.png".into(),
                    mime_type: "image/png".into(),
                    size: u64::from(*i),
                    duration_ms: None,
                    width: None,
                    height: None,
                },
            }
        }
        Op::RemoveAttachment(n, i) => {
            let list: Vec<AttachmentId> = node_data(*n)
                .map(|d| d.attachments.iter().map(|a| a.id).collect())
                .unwrap_or_default();
            Command::RemoveAttachment {
                sheet: s,
                node: node(*n),
                attachment: pick(&list, *i).unwrap_or(AttachmentId(Uuid::nil())),
            }
        }
        Op::SetStyle(n, i) => {
            // Index 3 is invalid on purpose.
            let styles = [
                Style::default(),
                Style {
                    shape: Some(ShapeKind::Cloud),
                    fill: Some(Fill::Solid {
                        color: Color::hex("branch:20"),
                    }),
                    ..Style::default()
                },
                Style {
                    font_size: Some(22.0),
                    italic: Some(true),
                    line_dash: Some(Dash::Dotted),
                    ..Style::default()
                },
                Style {
                    border_width: Some(-3.0),
                    ..Style::default()
                },
            ];
            let style = styles[*i as usize % styles.len()].clone();
            let target = if *i % 5 == 0 {
                StyleTarget::Sheet { sheet: s }
            } else if *i % 5 == 1 {
                StyleTarget::Edge {
                    sheet: s,
                    edge: edge(*n),
                }
            } else {
                StyleTarget::Node {
                    sheet: s,
                    node: node(*n),
                }
            };
            Command::SetStyle { target, style }
        }
        Op::SetTemplate(n, i) => {
            let ids = [
                None,
                Some("builtin:ellipse:soft"),
                Some("builtin:note:filled"),
                Some("missing"),
            ];
            Command::SetTemplate {
                target: StyleTarget::Node {
                    sheet: s,
                    node: node(*n),
                },
                template: ids[*i as usize % ids.len()].map(String::from),
            }
        }
        Op::SetTheme(i) => {
            let ids = ["classic", "night", "print", "contrast", "nope"];
            Command::SetTheme {
                theme: ids[*i as usize % ids.len()].into(),
            }
        }
        Op::FormatText(n, a, b) => {
            let len = node_data(*n).map_or(1, |d| d.text.chars().count() as u32 + 1);
            Command::FormatText {
                sheet: s,
                node: node(*n),
                start: u32::from(*a) % len,
                end: u32::from(*b) % len,
                style: SpanStyle {
                    bold: Some(*a % 2 == 0),
                    color: Some(Color::hex("#ff0000")),
                    ..SpanStyle::default()
                },
            }
        }
        Op::SetLayout(i) => {
            let kinds = [
                LayoutKind::Free,
                LayoutKind::Mindmap,
                LayoutKind::Radial,
                LayoutKind::Fishbone,
            ];
            Command::SetLayout {
                sheet: s,
                layout: kinds[*i as usize % kinds.len()],
            }
        }
        Op::SetNote(n, t) => Command::SetNote {
            sheet: s,
            node: node(*n),
            note: t.clone(),
        },
        // Sizes run past the limits on purpose: refused commands must leave no trace.
        Op::SetTable(n, size) => Command::SetTable {
            sheet: s,
            node: node(*n),
            table: size
                .map(|(r, c)| Table::new(usize::from(r % 4), usize::from(c % 24), r % 2 == 0)),
        },
        // Untrimmed, empty or duplicate tags are rejected on purpose.
        Op::SetTags(n, t) => Command::SetTags {
            sheet: s,
            node: node(*n),
            tags: t.clone(),
        },
        // Indexes past the end, unknown strokes, a width of zero and a
        // pressure above 1 are rejected on purpose.
        Op::Ink(n, count) if count % 2 == 1 && n % 3 == 0 => Command::SetNoteInk {
            sheet: s,
            node: node(*n),
            ink: vec![Stroke {
                id: StrokeId(ids.next()),
                tool: StrokeTool::Pencil,
                color: Color("#202124".into()),
                width: 2.5,
                opacity: 1.0,
                layer: None,
                origin: Point {
                    x: 40.0,
                    y: f64::from(*n),
                },
                points: vec![0.0, 0.0, 0.5, 9.0, 3.0, 0.6],
                cut_ends: [false, false],
                nib: None,
            }],
        },
        Op::Ink(n, count) => Command::SetNodeInk {
            sheet: s,
            node: node(*n),
            ink: (0..*count)
                .map(|i| Stroke {
                    id: StrokeId(ids.next()),
                    tool: StrokeTool::Pen,
                    color: Color("#1a3a8f".into()),
                    width: 2.0,
                    opacity: 1.0,
                    layer: None,
                    origin: Point {
                        x: f64::from(i) * 7.0 - 10.0,
                        y: f64::from(*n % 9),
                    },
                    points: vec![0.0, 0.0, 0.5, 6.0, -2.0, 0.7],
                    cut_ends: [false, false],
                    nib: None,
                })
                .collect(),
        },
        Op::Page(n, k) => Command::SetPage {
            sheet: s,
            node: node(*n),
            // Every seventh is cleared, one in eleven has an invalid spacing on purpose.
            page: (k % 7 != 0).then(|| Page {
                lines: [
                    PageLines::Blank,
                    PageLines::Ruled,
                    PageLines::Squared,
                    PageLines::Dotted,
                ][usize::from(*k % 4)],
                spacing: if k % 11 == 0 {
                    0.5
                } else {
                    f64::from(*k % 40) + 8.0
                },
            }),
        },
        Op::Stroke(k, a, b) => {
            let strokes: Vec<StrokeId> = sheet.strokes.iter().map(|s| s.id).collect();
            let stroke = pick(&strokes, *a).unwrap_or(StrokeId(Uuid::nil()));
            let tools = [
                StrokeTool::Pencil,
                StrokeTool::Crayon,
                StrokeTool::Pen,
                StrokeTool::Fineliner,
                StrokeTool::Airbrush,
                StrokeTool::Brush,
                StrokeTool::Marker,
            ];
            let tool = tools[usize::from(*b) % tools.len()];
            match k % 8 {
                0 | 1 => Command::AddStroke {
                    sheet: s,
                    stroke: Stroke {
                        id: StrokeId(ids.next()),
                        tool,
                        color: Color("#336699".into()),
                        width: f64::from(*a % 9),
                        opacity: f64::from(*b % 5) / 4.0,
                        layer: None,
                        origin: Point {
                            x: f64::from(*a),
                            y: -f64::from(*b),
                        },
                        points: vec![0.0, 0.0, 0.5, f64::from(*a), 2.0, f64::from(*b % 6) / 4.0],
                        cut_ends: [a % 2 == 0, b % 3 == 0],
                        nib: None,
                    },
                    index: usize::from(*b % 4),
                },
                2 => Command::RemoveStroke { sheet: s, stroke },
                3 => Command::MoveStrokes {
                    sheet: s,
                    moves: vec![StrokeMove {
                        stroke,
                        origin: Point {
                            x: f64::from(*b) * 1.5,
                            y: f64::from(*a),
                        },
                    }],
                },
                4 => Command::SetStrokeStyle {
                    sheet: s,
                    stroke,
                    tool,
                    color: Color(if b % 7 == 0 { "branch" } else { "#ff0000aa" }.into()),
                    width: f64::from(*b % 12),
                    opacity: f64::from(*a % 3) / 2.0,
                    // Now and then a tip out of range on purpose.
                    nib: (a % 3 == 0).then(|| Nib {
                        angle: f64::from(*b) * 0.8,
                        roundness: f64::from(*a % 11) / 10.0,
                    }),
                },
                // Two or three layers; now and then a list without content
                // layer or with a doubled id, which is refused.
                5 | 6 => {
                    let layer = |n: u8, content: bool| Layer {
                        id: LayerId(Uuid::from_u128(9000 + u128::from(n))),
                        name: format!("L{n}"),
                        visible: a % 2 == 0,
                        locked: b % 3 == 0,
                        opacity: f64::from(*b % 6) / 4.0,
                        content,
                    };
                    Command::SetLayers {
                        sheet: s,
                        layers: match a % 5 {
                            0 => vec![],
                            1 => vec![layer(1, false)],
                            2 => vec![layer(1, true), layer(1, false)],
                            3 => vec![layer(1, false), layer(2, true)],
                            _ => vec![layer(1, true), layer(2, false), layer(3, false)],
                        },
                    }
                }
                _ if a % 2 == 0 => Command::ReshapeStrokes {
                    sheet: s,
                    // Doubled in size; every fifth has a broken path on purpose.
                    shapes: vec![StrokeShape {
                        stroke,
                        origin: Point {
                            x: f64::from(*b),
                            y: f64::from(*a),
                        },
                        points: if b % 5 == 0 {
                            vec![1.0]
                        } else {
                            vec![0.0, 0.0, 0.5, f64::from(*a) * 2.0, 4.0, 0.5]
                        },
                        width: f64::from(*b % 7) + 0.5,
                        nib: None,
                    }],
                },
                _ => Command::SetStrokeLayers {
                    sheet: s,
                    moves: vec![StrokeLayer {
                        stroke,
                        layer: (b % 4 != 0)
                            .then(|| LayerId(Uuid::from_u128(9000 + u128::from(*b % 4)))),
                    }],
                },
            }
        }
        Op::Frame(k, a, b) => {
            let frames: Vec<FrameId> = sheet.frames.keys().copied().collect();
            let frame = pick(&frames, *a).unwrap_or(FrameId(Uuid::nil()));
            match k % 4 {
                0 | 1 => Command::AddFrame {
                    sheet: s,
                    frame: Frame {
                        id: FrameId(ids.next()),
                        title: "f".into(),
                        members: vec![node(*a), node(*b)],
                        style: Style::default(),
                    },
                },
                2 => Command::UpdateFrame {
                    sheet: s,
                    frame,
                    title: "g".into(),
                    members: vec![node(*b)],
                },
                _ => Command::RemoveFrame { sheet: s, frame },
            }
        }
        Op::Pin(n, p) => Command::SetPinned {
            sheet: s,
            node: node(*n),
            pinned: *p,
        },
        Op::Reconnect(e, a, b) => {
            let anchors = [
                None,
                Some(Anchor::Top),
                Some(Anchor::Right),
                Some(Anchor::Center),
            ];
            Command::SetEdgeEnds {
                sheet: s,
                edge: edge(*e),
                source: node(*a),
                target: node(*b),
                source_anchor: anchors[*a as usize % 4],
                target_anchor: anchors[*b as usize % 4],
            }
        }
        // Batches resolve each member against the document as it is before the batch;
        // later members may therefore be invalid, which exercises rollback.
        Op::Batch(ops) => Command::Batch {
            commands: ops.iter().map(|o| resolve(doc, o, ids)).collect(),
        },
    }
}

trait SiblingsLen {
    fn siblings_len(&self, parent: Option<NodeId>) -> usize;
}
impl SiblingsLen for Sheet {
    fn siblings_len(&self, parent: Option<NodeId>) -> usize {
        match parent {
            None => self.roots.len(),
            Some(p) => self.nodes[&p].children.len(),
        }
    }
}

/// A document with a small tree and one edge, so early ops have targets.
fn start_document(ids: &mut Ids) -> Document {
    let sheet = SheetId(ids.next());
    let mut doc = Document::new("Doc", Sheet::new(sheet, "Main", SheetKind::Mindmap));
    let mut nodes = Vec::new();
    for parent in [None, Some(0), Some(0), Some(1)] {
        let node = NodeId(ids.next());
        let parent = parent.map(|i: usize| nodes[i]);
        apply(
            &mut doc,
            Command::AddNode {
                sheet,
                node,
                parent,
                index: 0,
                text: "s".into(),
                position: Point::default(),
            },
        )
        .unwrap();
        nodes.push(node);
    }
    let edge = Edge::new(EdgeId(ids.next()), nodes[3], nodes[2], String::new());
    apply(&mut doc, Command::AddEdge { sheet, edge }).unwrap();
    doc
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]

    #[test]
    fn undo_restores_every_state(ops in proptest::collection::vec(op(), 1..60)) {
        let mut ids = Ids(0);
        let start = start_document(&mut ids);
        let mut ed = Editor::new(start.clone());
        let mut states = vec![start];

        for op in &ops {
            let cmd = resolve(ed.document(), op, &mut ids);
            let before = ed.document().clone();
            match ed.execute(cmd) {
                Ok(_) => states.push(ed.document().clone()),
                Err(_) => prop_assert_eq!(ed.document(), &before, "failed command changed the document"),
            }
            prop_assert!(validate_document(ed.document()).is_ok(), "invalid document after {:?}", op);
        }

        for expected in states.iter().rev().skip(1) {
            ed.undo().expect("undo available").expect("undo succeeds");
            prop_assert_eq!(ed.document(), expected);
        }
        prop_assert!(!ed.can_undo());

        for expected in states.iter().skip(1) {
            ed.redo().expect("redo available").expect("redo succeeds");
            prop_assert_eq!(ed.document(), expected);
        }
    }

    #[test]
    fn json_roundtrip_of_random_documents(ops in proptest::collection::vec(op(), 1..40)) {
        let mut ids = Ids(0);
        let mut doc = start_document(&mut ids);
        for op in &ops {
            let cmd = resolve(&doc, op, &mut ids);
            let _ = apply(&mut doc, cmd);
        }
        let json = serde_json::to_string(&doc).unwrap();
        let back: Document = serde_json::from_str(&json).unwrap();
        prop_assert_eq!(back, doc);
    }
}
