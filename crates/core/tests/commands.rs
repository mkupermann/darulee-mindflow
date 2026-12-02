//! Each command: apply then apply its inverse restores the exact document,
//! and invalid commands leave the document unchanged.

use mindmap_core::uuid::Uuid;
use mindmap_core::*;

fn nid(n: u128) -> NodeId {
    NodeId(Uuid::from_u128(n))
}
fn eid(n: u128) -> EdgeId {
    EdgeId(Uuid::from_u128(1000 + n))
}
fn sid(n: u128) -> SheetId {
    SheetId(Uuid::from_u128(5000 + n))
}

const S: u128 = 1;

/// root(1) -> [a(2) -> [c(4)], b(3)], floating(5); edges 4->3, 5->1
fn fixture() -> Document {
    let mut doc = Document::new("Test", Sheet::new(sid(S), "Sheet 1", SheetKind::Mindmap));
    let add = |parent: Option<u128>, node: u128, index: usize| Command::AddNode {
        sheet: sid(S),
        node: nid(node),
        parent: parent.map(nid),
        index,
        text: format!("n{node}"),
        position: Point::new(node as f64 * 10.0, 0.5),
    };
    for cmd in [
        add(None, 1, 0),
        add(Some(1), 2, 0),
        add(Some(1), 3, 1),
        add(Some(2), 4, 0),
        add(None, 5, 1),
        Command::AddEdge {
            sheet: sid(S),
            edge: Edge {
                id: eid(1),
                source: nid(4),
                target: nid(3),
                label: "x".into(),
            },
        },
        Command::AddEdge {
            sheet: sid(S),
            edge: Edge {
                id: eid(2),
                source: nid(5),
                target: nid(1),
                label: String::new(),
            },
        },
    ] {
        apply(&mut doc, cmd).unwrap();
    }
    validate_document(&doc).unwrap();
    doc
}

fn roundtrip(cmd: Command) -> Document {
    let original = fixture();
    let mut doc = original.clone();
    let inverse = apply(&mut doc, cmd.clone()).expect("command applies");
    validate_document(&doc).expect("valid after apply");
    assert_ne!(doc, original, "command {cmd:?} should change the document");
    let redo = apply(&mut doc, inverse).expect("inverse applies");
    assert_eq!(doc, original, "undo of {cmd:?} restores the document");
    apply(&mut doc, redo).expect("inverse of inverse applies");
    validate_document(&doc).unwrap();
    doc
}

fn rejected(cmd: Command) -> CommandError {
    let original = fixture();
    let mut doc = original.clone();
    let err = apply(&mut doc, cmd).expect_err("command must fail");
    assert_eq!(doc, original, "failed command must not change the document");
    err
}

fn sheet(doc: &Document) -> &Sheet {
    doc.sheet(sid(S)).unwrap()
}

#[test]
fn document_and_sheet_commands() {
    roundtrip(Command::SetDocumentTitle {
        title: "New".into(),
    });
    let d = roundtrip(Command::AddSheet {
        sheet: Sheet::new(sid(2), "BPMN", SheetKind::Bpmn),
        index: 0,
    });
    assert_eq!(d.sheets[0].id, sid(2));
    roundtrip(Command::RenameSheet {
        sheet: sid(S),
        name: "Renamed".into(),
    });

    let mut doc = fixture();
    apply(
        &mut doc,
        Command::AddSheet {
            sheet: Sheet::new(sid(2), "B", SheetKind::Archimate),
            index: 1,
        },
    )
    .unwrap();
    let before = doc.clone();
    let inv = apply(
        &mut doc,
        Command::MoveSheet {
            sheet: sid(S),
            index: 1,
        },
    )
    .unwrap();
    assert_eq!(doc.sheets[1].id, sid(S));
    apply(&mut doc, inv).unwrap();
    assert_eq!(doc, before);
    let inv = apply(&mut doc, Command::RemoveSheet { sheet: sid(S) }).unwrap();
    apply(&mut doc, inv).unwrap();
    assert_eq!(doc, before);
}

#[test]
fn node_commands() {
    let d = roundtrip(Command::AddNode {
        sheet: sid(S),
        node: nid(9),
        parent: Some(nid(1)),
        index: 1,
        text: "new".into(),
        position: Point::default(),
    });
    assert_eq!(
        sheet(&d).nodes[&nid(1)].children,
        vec![nid(2), nid(9), nid(3)]
    );

    let d = roundtrip(Command::RemoveNode {
        sheet: sid(S),
        node: nid(2),
    });
    assert!(!sheet(&d).nodes.contains_key(&nid(4)), "subtree removed");
    assert!(
        !sheet(&d).edges.contains_key(&eid(1)),
        "edges of subtree removed"
    );
    assert!(sheet(&d).edges.contains_key(&eid(2)));

    roundtrip(Command::RemoveNode {
        sheet: sid(S),
        node: nid(1),
    });
    roundtrip(Command::SetNodeText {
        sheet: sid(S),
        node: nid(3),
        text: "changed".into(),
    });
    roundtrip(Command::SetCollapsed {
        sheet: sid(S),
        node: nid(2),
        collapsed: true,
    });
    roundtrip(Command::MoveNodes {
        sheet: sid(S),
        moves: vec![
            NodeMove {
                node: nid(2),
                position: Point::new(1.0, 2.0),
            },
            NodeMove {
                node: nid(3),
                position: Point::new(3.0, 4.0),
            },
            NodeMove {
                node: nid(2),
                position: Point::new(5.0, 6.0),
            },
        ],
    });
}

#[test]
fn reparent() {
    let d = roundtrip(Command::ReparentNode {
        sheet: sid(S),
        node: nid(4),
        parent: Some(nid(3)),
        index: 0,
    });
    assert_eq!(sheet(&d).nodes[&nid(4)].parent, Some(nid(3)));
    let d = roundtrip(Command::ReparentNode {
        sheet: sid(S),
        node: nid(2),
        parent: Some(nid(1)),
        index: 1,
    });
    assert_eq!(sheet(&d).nodes[&nid(1)].children, vec![nid(3), nid(2)]);
    let d = roundtrip(Command::ReparentNode {
        sheet: sid(S),
        node: nid(2),
        parent: None,
        index: 0,
    });
    assert_eq!(sheet(&d).roots, vec![nid(2), nid(1), nid(5)]);
    roundtrip(Command::ReparentNode {
        sheet: sid(S),
        node: nid(5),
        parent: Some(nid(4)),
        index: 0,
    });
}

#[test]
fn edge_commands() {
    roundtrip(Command::AddEdge {
        sheet: sid(S),
        edge: Edge {
            id: eid(3),
            source: nid(2),
            target: nid(5),
            label: String::new(),
        },
    });
    roundtrip(Command::RemoveEdge {
        sheet: sid(S),
        edge: eid(1),
    });
    roundtrip(Command::SetEdgeLabel {
        sheet: sid(S),
        edge: eid(1),
        label: "y".into(),
    });
}

#[test]
fn batch_is_atomic() {
    roundtrip(Command::Batch {
        commands: vec![
            Command::SetNodeText {
                sheet: sid(S),
                node: nid(1),
                text: "a".into(),
            },
            Command::RemoveNode {
                sheet: sid(S),
                node: nid(3),
            },
        ],
    });
    let err = rejected(Command::Batch {
        commands: vec![
            Command::SetNodeText {
                sheet: sid(S),
                node: nid(1),
                text: "a".into(),
            },
            Command::RemoveNode {
                sheet: sid(S),
                node: nid(3),
            },
            Command::RemoveNode {
                sheet: sid(S),
                node: nid(3),
            },
        ],
    });
    assert_eq!(err, CommandError::NodeNotFound(nid(3)));
}

#[test]
fn invalid_commands_are_rejected() {
    assert_eq!(
        rejected(Command::RemoveSheet { sheet: sid(S) }),
        CommandError::LastSheet
    );
    assert_eq!(
        rejected(Command::ReparentNode {
            sheet: sid(S),
            node: nid(1),
            parent: Some(nid(4)),
            index: 0
        }),
        CommandError::Cycle(nid(1))
    );
    assert_eq!(
        rejected(Command::ReparentNode {
            sheet: sid(S),
            node: nid(2),
            parent: Some(nid(1)),
            index: 2
        }),
        CommandError::IndexOutOfRange { index: 2, max: 1 }
    );
    assert_eq!(
        rejected(Command::AddNode {
            sheet: sid(S),
            node: nid(1),
            parent: None,
            index: 0,
            text: String::new(),
            position: Point::default(),
        }),
        CommandError::NodeExists(nid(1))
    );
    assert_eq!(
        rejected(Command::AddEdge {
            sheet: sid(S),
            edge: Edge {
                id: eid(9),
                source: nid(2),
                target: nid(2),
                label: String::new()
            },
        }),
        CommandError::SelfLoop
    );
    assert_eq!(
        rejected(Command::SetNodeText {
            sheet: sid(7),
            node: nid(1),
            text: String::new()
        }),
        CommandError::SheetNotFound(sid(7))
    );
    assert!(matches!(
        rejected(Command::InsertSubtree {
            sheet: sid(S),
            index: 0,
            nodes: vec![Node {
                children: vec![nid(77)],
                ..Node::new(nid(70), None, "", Point::default())
            }],
            edges: vec![],
        }),
        CommandError::InvalidSubtree(_)
    ));
}

#[test]
fn editor_undo_redo_and_merging() {
    let original = fixture();
    let mut ed = Editor::new(original.clone());
    assert!(ed.undo().is_none());

    for (i, x) in [1.0, 2.0, 3.0].into_iter().enumerate() {
        ed.execute_merging(
            Command::MoveNodes {
                sheet: sid(S),
                moves: vec![NodeMove {
                    node: nid(2),
                    position: Point::new(x, x),
                }],
            },
            "drag",
        )
        .unwrap();
        assert_eq!(ed.revision(), i as u64 + 1);
    }
    ed.seal();
    ed.execute_merging(
        Command::SetNodeText {
            sheet: sid(S),
            node: nid(2),
            text: "t".into(),
        },
        "drag",
    )
    .unwrap();
    let after = ed.document().clone();

    ed.undo().unwrap().unwrap();
    assert_eq!(
        sheet(ed.document()).nodes[&nid(2)].position,
        Point::new(3.0, 3.0)
    );
    ed.undo().unwrap().unwrap();
    assert_eq!(
        ed.document(),
        &original,
        "three drag moves are one undo step"
    );
    assert!(!ed.can_undo());

    ed.redo().unwrap().unwrap();
    ed.redo().unwrap().unwrap();
    assert_eq!(ed.document(), &after);

    ed.undo().unwrap().unwrap();
    ed.execute(Command::SetDocumentTitle { title: "x".into() })
        .unwrap();
    assert!(!ed.can_redo(), "a new command clears redo");

    let rev = ed.revision();
    assert!(ed.execute(Command::RemoveSheet { sheet: sid(S) }).is_err());
    assert_eq!(
        ed.revision(),
        rev,
        "failed command does not count as change"
    );
}

#[test]
fn commands_serialize_with_type_tag() {
    let cmd = Command::SetNodeText {
        sheet: sid(S),
        node: nid(1),
        text: "a".into(),
    };
    let json = serde_json::to_value(&cmd).unwrap();
    assert_eq!(json["type"], "set_node_text");
    assert_eq!(serde_json::from_value::<Command>(json).unwrap(), cmd);
}
