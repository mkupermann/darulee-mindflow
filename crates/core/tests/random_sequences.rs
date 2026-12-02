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
    AddLink(u8, u8),
    RemoveLink(u8, u8),
    AddAttachment(u8, u8),
    RemoveAttachment(u8, u8),
    Batch(Vec<Op>),
}

fn op() -> impl Strategy<Value = Op> {
    let leaf = prop_oneof![
        6 => (proptest::option::weighted(0.8, any::<u8>()), any::<u8>())
            .prop_map(|(parent, index)| Op::AddNode { parent, index }),
        1 => any::<u8>().prop_map(Op::RemoveNode),
        1 => (any::<u8>(), "[a-zäö ]{0,8}").prop_map(|(n, t)| Op::SetText(n, t)),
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
        1 => (any::<u8>(), any::<u8>()).prop_map(|(n, i)| Op::AddLink(n, i)),
        1 => (any::<u8>(), any::<u8>()).prop_map(|(n, i)| Op::RemoveLink(n, i)),
        1 => (any::<u8>(), any::<u8>()).prop_map(|(n, i)| Op::AddAttachment(n, i)),
        1 => (any::<u8>(), any::<u8>()).prop_map(|(n, i)| Op::RemoveAttachment(n, i)),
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
            edge: Edge {
                id: EdgeId(ids.next()),
                source: node(*a),
                target: node(*b),
                label: String::new(),
            },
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
                assignees: assignee.map(person).into_iter().collect(),
            }),
        },
        Op::SetPeople(n, list) => Command::SetNodePeople {
            sheet: s,
            node: node(*n),
            people: list.iter().map(|&p| person(p)).collect(),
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
    let edge = Edge {
        id: EdgeId(ids.next()),
        source: nodes[3],
        target: nodes[2],
        label: String::new(),
    };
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
