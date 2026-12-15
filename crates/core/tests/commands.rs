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
            edge: Edge::new(eid(1), nid(4), nid(3), "x"),
        },
        Command::AddEdge {
            sheet: sid(S),
            edge: Edge::new(eid(2), nid(5), nid(1), String::new()),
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
        edge: Edge::new(eid(3), nid(2), nid(5), String::new()),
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
            edge: Edge::new(eid(9), nid(2), nid(2), String::new()),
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

fn pid(n: u128) -> PersonId {
    PersonId(Uuid::from_u128(9000 + n))
}

fn person(n: u128, name: &str) -> Person {
    Person {
        id: pid(n),
        name: name.into(),
        email: format!("{name}@example.com"),
        role: String::new(),
        color: String::new(),
    }
}

fn link(n: u128) -> Link {
    Link {
        id: LinkId(Uuid::from_u128(7000 + n)),
        target: LinkTarget::Url {
            url: format!("https://example.com/{n}"),
        },
        title: format!("Link {n}"),
    }
}

fn attachment(n: u128, kind: AttachmentKind) -> Attachment {
    Attachment {
        id: AttachmentId(Uuid::from_u128(8000 + n)),
        kind,
        asset: format!("{n:064x}.webm"),
        file_name: format!("Aufnahme {n}.webm"),
        mime_type: "audio/webm".into(),
        size: 1234,
        duration_ms: Some(5000),
        width: None,
        height: None,
    }
}

/// The fixture plus two people, a task, a link and an attachment on node 2.
fn rich_fixture() -> Document {
    let mut doc = fixture();
    for cmd in [
        Command::AddPerson {
            person: person(1, "anna"),
        },
        Command::AddPerson {
            person: person(2, "ben"),
        },
        Command::SetTask {
            sheet: sid(S),
            node: nid(2),
            task: Some(Task {
                status: TaskStatus::InProgress,
                priority: Some(1),
                progress: Some(40),
                start: Some("2026-12-01".into()),
                due: Some("2026-12-24".into()),
                completed: None,
                assignees: vec![pid(1)],
                project: "Umzug".into(),
                subject: String::new(),
            }),
        },
        Command::SetNodePeople {
            sheet: sid(S),
            node: nid(2),
            people: vec![pid(2)],
        },
        Command::AddLink {
            sheet: sid(S),
            node: nid(2),
            index: 0,
            link: link(1),
        },
        Command::AddAttachment {
            sheet: sid(S),
            node: nid(2),
            index: 0,
            attachment: attachment(1, AttachmentKind::Audio),
        },
    ] {
        apply(&mut doc, cmd).unwrap();
    }
    validate_document(&doc).unwrap();
    doc
}

fn rich_roundtrip(cmd: Command) -> Document {
    let original = rich_fixture();
    let mut doc = original.clone();
    let inverse = apply(&mut doc, cmd.clone()).expect("command applies");
    validate_document(&doc).expect("valid after apply");
    assert_ne!(doc, original, "{cmd:?} should change the document");
    apply(&mut doc, inverse).unwrap();
    assert_eq!(doc, original, "undo of {cmd:?} restores the document");
    let mut redone = original.clone();
    apply(&mut redone, cmd).unwrap();
    redone
}

fn rich_rejected(cmd: Command) -> CommandError {
    let original = rich_fixture();
    let mut doc = original.clone();
    let err = apply(&mut doc, cmd).expect_err("command must fail");
    assert_eq!(doc, original);
    err
}

fn node2(doc: &Document) -> &Node {
    &sheet(doc).nodes[&nid(2)]
}

#[test]
fn people_commands() {
    rich_roundtrip(Command::AddPerson {
        person: person(3, "cara"),
    });
    rich_roundtrip(Command::UpdatePerson {
        person: person(1, "anna-maria"),
    });
    let d = rich_roundtrip(Command::AddPerson {
        person: person(4, "dora"),
    });
    let mut doc = d.clone();
    let inv = apply(&mut doc, Command::RemovePerson { person: pid(4) }).unwrap();
    apply(&mut doc, inv).unwrap();
    assert_eq!(doc, d, "removing an unused person is undoable");
}

#[test]
fn person_in_use_cannot_be_removed_alone() {
    assert_eq!(
        rich_rejected(Command::RemovePerson { person: pid(1) }),
        CommandError::PersonInUse(pid(1))
    );
    assert_eq!(
        rich_rejected(Command::RemovePerson { person: pid(2) }),
        CommandError::PersonInUse(pid(2))
    );
    // Removing the references and the person together works and is undoable.
    let d = rich_roundtrip(Command::Batch {
        commands: vec![
            Command::SetNodePeople {
                sheet: sid(S),
                node: nid(2),
                people: vec![],
            },
            Command::RemovePerson { person: pid(2) },
        ],
    });
    assert!(!d.people.contains_key(&pid(2)));
}

#[test]
fn a_table_can_be_set_replaced_and_removed() {
    let table = Table {
        header: true,
        rows: vec![
            vec!["Phase".into(), "Termin".into()],
            vec!["Konzept".into(), "31.01.".into()],
        ],
    };
    let d = rich_roundtrip(Command::SetTable {
        sheet: sid(S),
        node: nid(1),
        table: Some(table.clone()),
    });
    assert_eq!(d.sheets[0].nodes[&nid(1)].table.as_ref(), Some(&table));

    // Replacing and removing are undone exactly, too.
    let mut doc = d;
    let grown = Table {
        header: false,
        rows: vec![vec!["a".into(), "b".into(), "c".into()]],
    };
    let undo_replace = apply(
        &mut doc,
        Command::SetTable {
            sheet: sid(S),
            node: nid(1),
            table: Some(grown),
        },
    )
    .unwrap();
    let undo_remove = apply(
        &mut doc,
        Command::SetTable {
            sheet: sid(S),
            node: nid(1),
            table: None,
        },
    )
    .unwrap();
    assert!(doc.sheets[0].nodes[&nid(1)].table.is_none());
    apply(&mut doc, undo_remove).unwrap();
    apply(&mut doc, undo_replace).unwrap();
    assert_eq!(doc.sheets[0].nodes[&nid(1)].table.as_ref(), Some(&table));

    // Ragged, empty or oversized tables are refused and change nothing.
    for bad in [
        Table {
            header: false,
            rows: vec![],
        },
        Table {
            header: false,
            rows: vec![vec![]],
        },
        Table {
            header: false,
            rows: vec![vec!["a".into(), "b".into()], vec!["c".into()]],
        },
        Table::new(Table::MAX_ROWS + 1, 1, false),
        Table::new(1, Table::MAX_COLUMNS + 1, false),
        Table {
            header: false,
            rows: vec![vec!["x".repeat(Table::MAX_CELL_CHARS + 1)]],
        },
    ] {
        let err = rich_rejected(Command::SetTable {
            sheet: sid(S),
            node: nid(1),
            table: Some(bad),
        });
        assert!(matches!(err, CommandError::InvalidValue(_)));
    }
}

#[test]
fn people_can_be_responsible_for_topics() {
    // Setting and clearing who is responsible, each undone exactly.
    let d = rich_roundtrip(Command::SetNodeOwners {
        sheet: sid(S),
        node: nid(1),
        owners: vec![pid(1), pid(2)],
    });
    assert_eq!(d.sheets[0].nodes[&nid(1)].owners, vec![pid(1), pid(2)]);

    // Unknown people and duplicates are refused; the document stays as it was.
    let mut doc = rich_fixture();
    let before = doc.clone();
    for owners in [vec![pid(99)], vec![pid(1), pid(1)]] {
        let refused = apply(
            &mut doc,
            Command::SetNodeOwners {
                sheet: sid(S),
                node: nid(1),
                owners,
            },
        );
        assert!(refused.is_err());
        assert_eq!(doc, before);
    }

    // A person responsible for a topic cannot be removed from the directory.
    apply(
        &mut doc,
        Command::SetNodeOwners {
            sheet: sid(S),
            node: nid(1),
            owners: vec![pid(2)],
        },
    )
    .unwrap();
    apply(
        &mut doc,
        Command::SetNodePeople {
            sheet: sid(S),
            node: nid(2),
            people: vec![],
        },
    )
    .unwrap();
    assert_eq!(
        apply(&mut doc, Command::RemovePerson { person: pid(2) }).unwrap_err(),
        CommandError::PersonInUse(pid(2))
    );
}

#[test]
fn task_commands() {
    let d = rich_roundtrip(Command::SetTask {
        sheet: sid(S),
        node: nid(3),
        task: Some(Task::default()),
    });
    assert_eq!(sheet(&d).nodes[&nid(3)].task, Some(Task::default()));
    let d = rich_roundtrip(Command::SetTask {
        sheet: sid(S),
        node: nid(2),
        task: None,
    });
    assert_eq!(node2(&d).task, None);
    rich_roundtrip(Command::SetTask {
        sheet: sid(S),
        node: nid(2),
        task: Some(Task {
            status: TaskStatus::Done,
            progress: Some(100),
            start: Some("2028-02-29".into()),
            assignees: vec![pid(1), pid(2)],
            ..Task::default()
        }),
    });
}

#[test]
fn invalid_tasks_are_rejected() {
    let bad = |task: Task| {
        rich_rejected(Command::SetTask {
            sheet: sid(S),
            node: nid(3),
            task: Some(task),
        })
    };
    assert!(matches!(
        bad(Task {
            priority: Some(0),
            ..Task::default()
        }),
        CommandError::InvalidValue(_)
    ));
    assert!(matches!(
        bad(Task {
            priority: Some(10),
            ..Task::default()
        }),
        CommandError::InvalidValue(_)
    ));
    assert!(matches!(
        bad(Task {
            progress: Some(101),
            ..Task::default()
        }),
        CommandError::InvalidValue(_)
    ));
    for date in [
        "2026-02-29",
        "2026-13-01",
        "2026-1-01",
        "26-01-01",
        "2026-04-31",
        "2026-01-0x",
        "heute",
    ] {
        assert!(
            matches!(
                bad(Task {
                    due: Some(date.into()),
                    ..Task::default()
                }),
                CommandError::InvalidValue(_)
            ),
            "{date}"
        );
    }
    assert!(matches!(
        bad(Task {
            start: Some("2026-12-24".into()),
            due: Some("2026-12-01".into()),
            ..Task::default()
        }),
        CommandError::InvalidValue(_)
    ));
    assert_eq!(
        bad(Task {
            assignees: vec![pid(99)],
            ..Task::default()
        }),
        CommandError::PersonNotFound(pid(99))
    );
    assert!(matches!(
        bad(Task {
            assignees: vec![pid(1), pid(1)],
            ..Task::default()
        }),
        CommandError::InvalidValue(_)
    ));
}

#[test]
fn node_people_commands() {
    let d = rich_roundtrip(Command::SetNodePeople {
        sheet: sid(S),
        node: nid(3),
        people: vec![pid(2), pid(1)],
    });
    assert_eq!(sheet(&d).nodes[&nid(3)].people, vec![pid(2), pid(1)]);
    assert_eq!(
        rich_rejected(Command::SetNodePeople {
            sheet: sid(S),
            node: nid(3),
            people: vec![pid(42)]
        }),
        CommandError::PersonNotFound(pid(42))
    );
}

#[test]
fn link_commands() {
    let d = rich_roundtrip(Command::AddLink {
        sheet: sid(S),
        node: nid(2),
        index: 0,
        link: link(2),
    });
    assert_eq!(node2(&d).links[0].id, link(2).id);
    let cross_sheet = Link {
        target: LinkTarget::Node {
            sheet: sid(S),
            node: nid(5),
        },
        ..link(1)
    };
    rich_roundtrip(Command::UpdateLink {
        sheet: sid(S),
        node: nid(2),
        link: cross_sheet,
    });
    rich_roundtrip(Command::RemoveLink {
        sheet: sid(S),
        node: nid(2),
        link: link(1).id,
    });
    assert_eq!(
        rich_rejected(Command::AddLink {
            sheet: sid(S),
            node: nid(2),
            index: 0,
            link: link(1)
        }),
        CommandError::LinkExists(link(1).id)
    );
    assert_eq!(
        rich_rejected(Command::RemoveLink {
            sheet: sid(S),
            node: nid(2),
            link: link(9).id
        }),
        CommandError::LinkNotFound(link(9).id)
    );
}

#[test]
fn attachment_commands() {
    let d = rich_roundtrip(Command::AddAttachment {
        sheet: sid(S),
        node: nid(2),
        index: 1,
        attachment: attachment(2, AttachmentKind::Video),
    });
    assert_eq!(node2(&d).attachments.len(), 2);
    rich_roundtrip(Command::UpdateAttachment {
        sheet: sid(S),
        node: nid(2),
        attachment: Attachment {
            file_name: "Interview.webm".into(),
            ..attachment(1, AttachmentKind::Audio)
        },
    });
    rich_roundtrip(Command::RemoveAttachment {
        sheet: sid(S),
        node: nid(2),
        attachment: attachment(1, AttachmentKind::Audio).id,
    });
    assert!(matches!(
        rich_rejected(Command::AddAttachment {
            sheet: sid(S),
            node: nid(3),
            index: 0,
            attachment: Attachment {
                asset: String::new(),
                ..attachment(3, AttachmentKind::File)
            },
        }),
        CommandError::InvalidValue(_)
    ));
    let doc = rich_fixture();
    assert!(
        doc.referenced_assets()
            .contains(attachment(1, AttachmentKind::Audio).asset.as_str())
    );
}

#[test]
fn deleting_a_branch_restores_its_content_on_undo() {
    let original = rich_fixture();
    let mut ed = Editor::new(original.clone());
    ed.execute(Command::RemoveNode {
        sheet: sid(S),
        node: nid(1),
    })
    .unwrap();
    assert!(ed.document().referenced_assets().is_empty());
    ed.undo().unwrap().unwrap();
    assert_eq!(ed.document(), &original);
}

#[test]
fn canvas_is_unbounded_but_finite() {
    let far = Point::new(-1.0e12, 7.5e11);
    let d = roundtrip(Command::MoveNodes {
        sheet: sid(S),
        moves: vec![NodeMove {
            node: nid(2),
            position: far,
        }],
    });
    assert_eq!(sheet(&d).nodes[&nid(2)].position, far);
    for bad in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        assert!(matches!(
            rejected(Command::MoveNodes {
                sheet: sid(S),
                moves: vec![NodeMove {
                    node: nid(2),
                    position: Point::new(bad, 0.0)
                }]
            }),
            CommandError::InvalidValue(_)
        ));
        assert!(matches!(
            rejected(Command::AddNode {
                sheet: sid(S),
                node: nid(50),
                parent: None,
                index: 0,
                text: String::new(),
                position: Point::new(0.0, bad)
            }),
            CommandError::InvalidValue(_)
        ));
    }
}

#[test]
fn amend_folds_a_follow_up_into_the_last_step() {
    let original = fixture();
    let mut ed = Editor::new(original.clone());
    // Without history the change is applied but not recorded.
    ed.amend(Command::SetLayout {
        sheet: sid(S),
        layout: LayoutKind::TreeDown,
    })
    .unwrap();
    assert!(!ed.can_undo());
    let base = ed.document().clone();

    ed.execute(Command::SetNodeText {
        sheet: sid(S),
        node: nid(2),
        text: "neu".into(),
    })
    .unwrap();
    ed.amend(Command::MoveNodes {
        sheet: sid(S),
        moves: vec![NodeMove {
            node: nid(2),
            position: Point::new(9.0, 9.0),
        }],
    })
    .unwrap();
    let after = ed.document().clone();
    ed.undo().unwrap().unwrap();
    assert_eq!(ed.document(), &base, "one undo reverts edit and follow-up");
    ed.redo().unwrap().unwrap();
    assert_eq!(ed.document(), &after);
    assert_ne!(base, original);
}

#[test]
fn notes_and_tags() {
    roundtrip(Command::SetNote {
        sheet: sid(S),
        node: nid(2),
        note: "# Titel\n\n- Punkt **fett**".into(),
    });
    let d = roundtrip(Command::SetTags {
        sheet: sid(S),
        node: nid(2),
        tags: vec!["wichtig".into(), "Q1".into()],
    });
    assert_eq!(sheet(&d).nodes[&nid(2)].tags, vec!["wichtig", "Q1"]);
    for bad in [
        vec![" x".to_string()],
        vec![String::new()],
        vec!["a".into(), "a".into()],
    ] {
        assert!(matches!(
            rejected(Command::SetTags {
                sheet: sid(S),
                node: nid(2),
                tags: bad
            }),
            CommandError::InvalidValue(_)
        ));
    }
}

#[test]
fn frames() {
    let f = FrameId(Uuid::from_u128(4000));
    let frame = Frame {
        id: f,
        title: "Gruppe".into(),
        members: vec![nid(2), nid(3)],
        style: Style::default(),
    };
    let d = roundtrip(Command::AddFrame {
        sheet: sid(S),
        frame: frame.clone(),
    });
    assert_eq!(sheet(&d).frames[&f].members.len(), 2);

    let mut doc = fixture();
    apply(
        &mut doc,
        Command::AddFrame {
            sheet: sid(S),
            frame: frame.clone(),
        },
    )
    .unwrap();
    let before = doc.clone();
    for cmd in [
        Command::UpdateFrame {
            sheet: sid(S),
            frame: f,
            title: "Neu".into(),
            members: vec![nid(5)],
        },
        Command::SetStyle {
            target: StyleTarget::Frame {
                sheet: sid(S),
                frame: f,
            },
            style: Style {
                border_dash: Some(Dash::Solid),
                ..Style::default()
            },
        },
        Command::RemoveFrame {
            sheet: sid(S),
            frame: f,
        },
        Command::RemoveNode {
            sheet: sid(S),
            node: nid(2),
        },
    ] {
        let inv = apply(&mut doc, cmd.clone()).unwrap();
        validate_document(&doc).unwrap();
        apply(&mut doc, inv).unwrap();
        assert_eq!(doc, before, "{cmd:?}");
    }
    // Deleting a member leaves the frame alone; dangling members are ignored.
    apply(
        &mut doc,
        Command::RemoveNode {
            sheet: sid(S),
            node: nid(2),
        },
    )
    .unwrap();
    validate_document(&doc).unwrap();
    assert!(doc.sheets[0].frames.contains_key(&f));
    assert_eq!(
        apply(
            &mut doc,
            Command::AddFrame {
                sheet: sid(S),
                frame
            }
        )
        .unwrap_err(),
        CommandError::FrameExists(f)
    );
    assert!(
        apply(
            &mut doc,
            Command::SetTemplate {
                target: StyleTarget::Frame {
                    sheet: sid(S),
                    frame: f
                },
                template: Some("builtin:star:soft".into())
            }
        )
        .is_err()
    );
    let resolved = resolve_sheet(&doc, &doc.sheets[0]);
    assert_eq!(
        resolved.frames[&f].border_dash,
        Some(Dash::Dashed),
        "theme frame style"
    );
}

#[test]
fn pinning_and_reconnecting() {
    let d = roundtrip(Command::SetPinned {
        sheet: sid(S),
        node: nid(2),
        pinned: true,
    });
    assert!(sheet(&d).nodes[&nid(2)].pinned);
    let d = roundtrip(Command::SetEdgeEnds {
        sheet: sid(S),
        edge: eid(1),
        source: nid(5),
        target: nid(2),
        source_anchor: Some(Anchor::Right),
        target_anchor: Some(Anchor::Top),
    });
    let e = &sheet(&d).edges[&eid(1)];
    assert_eq!(
        (e.source, e.target, e.source_anchor, e.target_anchor),
        (nid(5), nid(2), Some(Anchor::Right), Some(Anchor::Top))
    );
    assert_eq!(
        rejected(Command::SetEdgeEnds {
            sheet: sid(S),
            edge: eid(1),
            source: nid(2),
            target: nid(2),
            source_anchor: None,
            target_anchor: None
        }),
        CommandError::SelfLoop
    );
    assert_eq!(
        rejected(Command::SetEdgeEnds {
            sheet: sid(S),
            edge: eid(1),
            source: nid(99),
            target: nid(2),
            source_anchor: None,
            target_anchor: None
        }),
        CommandError::NodeNotFound(nid(99))
    );
}

#[test]
fn notation_kind_and_size() {
    let d = roundtrip(Command::SetNodeKind {
        sheet: sid(S),
        node: nid(2),
        kind: Some("bpmn.task.user".into()),
    });
    assert_eq!(
        sheet(&d).nodes[&nid(2)].kind.as_deref(),
        Some("bpmn.task.user")
    );
    let d = roundtrip(Command::SetEdgeKind {
        sheet: sid(S),
        edge: eid(1),
        kind: Some("bpmn.sequence_flow".into()),
    });
    assert_eq!(
        sheet(&d).edges[&eid(1)].kind.as_deref(),
        Some("bpmn.sequence_flow")
    );
    let d = roundtrip(Command::SetNodeSize {
        sheet: sid(S),
        node: nid(2),
        size: Some(Point::new(100.0, 80.0)),
    });
    assert_eq!(sheet(&d).nodes[&nid(2)].size, Some(Point::new(100.0, 80.0)));
    rejected(Command::SetNodeSize {
        sheet: sid(S),
        node: nid(2),
        size: Some(Point::new(0.0, 80.0)),
    });

    let d = roundtrip(Command::SetNoteRef {
        sheet: sid(S),
        node: nid(2),
        note_ref: Some("Projekte/Angebot".into()),
    });
    assert_eq!(
        sheet(&d).nodes[&nid(2)].note_ref.as_deref(),
        Some("Projekte/Angebot")
    );

    // The notation's standard look replaces the mind map role; own style still wins.
    let mut doc = d;
    let node = nid(2);
    let n = doc.sheets[0].nodes.get_mut(&node).unwrap();
    n.kind = Some("bpmn.task.user".into());
    n.style.border_width = Some(7.0);
    let kind_style = |k: &str, edge: bool| {
        (!edge && k == "bpmn.task.user").then(|| Style {
            shape: Some(ShapeKind::Hexagon),
            border_width: Some(1.0),
            ..Style::default()
        })
    };
    let r = mindmap_core::resolve::resolve_sheet_with(&doc, &doc.sheets[0], &kind_style);
    assert_eq!(r.nodes[&node].style.shape, Some(ShapeKind::Hexagon));
    assert_eq!(r.nodes[&node].style.border_width, Some(7.0));
}

#[test]
fn study_cards_and_reviews() {
    let d = roundtrip(Command::SetStudy {
        sheet: sid(S),
        node: nid(2),
        study: true,
    });
    assert!(sheet(&d).nodes[&nid(2)].study);
    let card = |id: &str| Card {
        id: id.into(),
        front: "Was?".into(),
        back: "Das.".into(),
        proposed: false,
    };
    let d = roundtrip(Command::SetCards {
        sheet: sid(S),
        node: nid(2),
        cards: vec![card("a"), card("b")],
    });
    assert_eq!(sheet(&d).nodes[&nid(2)].cards.len(), 2);
    rejected(Command::SetCards {
        sheet: sid(S),
        node: nid(2),
        cards: vec![card("a"), card("a")],
    });
    let review = mindmap_core::learn::rate(None, Grade::Good, "2026-12-02").unwrap();
    let d = roundtrip(Command::SetReview {
        sheet: sid(S),
        node: nid(2),
        card: "topic".into(),
        review: Some(review.clone()),
    });
    assert_eq!(sheet(&d).nodes[&nid(2)].reviews["topic"], review);
    rejected(Command::SetReview {
        sheet: sid(S),
        node: nid(2),
        card: "topic".into(),
        review: Some(Review {
            due: "morgen".into(),
            ..review
        }),
    });
}

fn stroke(id: u128) -> Stroke {
    Stroke {
        id: StrokeId(Uuid::from_u128(id)),
        tool: StrokeTool::Pen,
        color: Color("#1a73e8".into()),
        width: 4.0,
        opacity: 1.0,
        layer: None,
        origin: Point { x: 10.0, y: 20.0 },
        points: vec![0.0, 0.0, 0.2, 5.0, 1.0, 0.8, 9.5, -2.0, 1.0],
        cut_ends: [false, false],
        nib: None,
    }
}

fn layer(id: u128, name: &str, content: bool) -> Layer {
    Layer {
        id: LayerId(Uuid::from_u128(id)),
        name: name.into(),
        visible: true,
        locked: false,
        opacity: 1.0,
        content,
    }
}

#[test]
fn layers() {
    let list = vec![
        layer(6000, "Skizze", false),
        layer(6001, "Inhalt", true),
        layer(6002, "Notizen", false),
    ];
    let set = |layers: Vec<Layer>| Command::SetLayers {
        sheet: sid(S),
        layers,
    };
    let d = roundtrip(set(list.clone()));
    assert_eq!(sheet(&d).layers, list);

    let mut doc = fixture();
    apply(&mut doc, set(list.clone())).unwrap();
    apply(
        &mut doc,
        Command::AddStroke {
            sheet: sid(S),
            stroke: stroke(5000),
            index: 0,
        },
    )
    .unwrap();
    let before = doc.clone();

    // Hiding, fading, locking, renaming and re-ordering are one new list.
    let mut changed = list.clone();
    changed[0].visible = false;
    changed[2].opacity = 0.4;
    changed[2].locked = true;
    changed[2].name = "Anmerkungen".into();
    changed.swap(0, 1);
    let undo = apply(&mut doc, set(changed.clone())).unwrap();
    assert_eq!(sheet(&doc).layers, changed);
    apply(&mut doc, undo).unwrap();
    assert_eq!(doc, before);

    // A stroke moves to another drawing layer and back.
    let to = |l: Option<u128>| Command::SetStrokeLayers {
        sheet: sid(S),
        moves: vec![StrokeLayer {
            stroke: stroke(5000).id,
            layer: l.map(|l| LayerId(Uuid::from_u128(l))),
        }],
    };
    let undo = apply(&mut doc, to(Some(6002))).unwrap();
    assert_eq!(sheet(&doc).strokes[0].layer, Some(list[2].id));
    apply(&mut doc, undo).unwrap();
    assert_eq!(doc, before);
    // Not onto the content layer, and not onto a layer that does not exist.
    assert!(apply(&mut doc, to(Some(6001))).is_err());
    assert!(apply(&mut doc, to(Some(1))).is_err());
    assert_eq!(doc, before);

    // Back to the two layers a sheet starts with.
    let undo = apply(&mut doc, set(vec![])).unwrap();
    validate_document(&doc).unwrap();
    apply(&mut doc, undo).unwrap();
    assert_eq!(doc, before);
}

#[test]
fn invalid_layers_are_rejected() {
    let set = |layers: Vec<Layer>| {
        rejected(Command::SetLayers {
            sheet: sid(S),
            layers,
        })
    };
    set(vec![layer(1, "Zeichnung", false)]);
    set(vec![
        layer(1, "Inhalt", true),
        layer(2, "Noch ein Inhalt", true),
    ]);
    set(vec![layer(1, "Inhalt", true), layer(1, "Zeichnung", false)]);
    set(vec![layer(1, "Inhalt", true), layer(2, " ", false)]);
    set(vec![layer(1, "Inhalt", true), layer(2, " Rand", false)]);
    let mut faded = layer(2, "Zeichnung", false);
    faded.opacity = 1.5;
    set(vec![layer(1, "Inhalt", true), faded]);
    let many = (0..65).map(|i| layer(100 + i, "Ebene", i == 0)).collect();
    set(many);
}

#[test]
fn strokes() {
    let add = |id, index| Command::AddStroke {
        sheet: sid(S),
        stroke: stroke(id),
        index,
    };
    let d = roundtrip(add(5000, 0));
    assert_eq!(sheet(&d).strokes, [stroke(5000)]);

    // Drawing order, and removing gives back the same place.
    let mut doc = fixture();
    for (id, index) in [(5000, 0), (5001, 1), (5002, 1)] {
        apply(&mut doc, add(id, index)).unwrap();
    }
    let order =
        |d: &Document| -> Vec<u128> { sheet(d).strokes.iter().map(|s| s.id.0.as_u128()).collect() };
    assert_eq!(order(&doc), [5000, 5002, 5001]);
    let before = doc.clone();
    let undo = apply(
        &mut doc,
        Command::RemoveStroke {
            sheet: sid(S),
            stroke: stroke(5002).id,
        },
    )
    .unwrap();
    assert_eq!(order(&doc), [5000, 5001]);
    apply(&mut doc, undo).unwrap();
    assert_eq!(doc, before);

    // Moving changes only where the stroke lies.
    let undo = apply(
        &mut doc,
        Command::MoveStrokes {
            sheet: sid(S),
            moves: vec![StrokeMove {
                stroke: stroke(5001).id,
                origin: Point { x: -300.0, y: 7.5 },
            }],
        },
    )
    .unwrap();
    let moved = &sheet(&doc).strokes[2];
    assert_eq!(moved.origin, Point { x: -300.0, y: 7.5 });
    assert_eq!(moved.points, stroke(5001).points);
    apply(&mut doc, undo).unwrap();
    assert_eq!(doc, before);

    let undo = apply(
        &mut doc,
        Command::SetStrokeStyle {
            sheet: sid(S),
            stroke: stroke(5000).id,
            tool: StrokeTool::Marker,
            color: Color("#ffcc00".into()),
            width: 18.0,
            opacity: 0.5,
            nib: Some(Nib {
                angle: 30.0,
                roundness: 0.3,
            }),
        },
    )
    .unwrap();
    let styled = &sheet(&doc).strokes[0];
    assert_eq!(
        (styled.tool, styled.width, styled.opacity),
        (StrokeTool::Marker, 18.0, 0.5)
    );
    apply(&mut doc, undo).unwrap();
    assert_eq!(doc, before);
    validate_document(&doc).unwrap();
}

#[test]
fn invalid_strokes_are_rejected() {
    let with = |change: fn(&mut Stroke)| {
        let mut s = stroke(5000);
        change(&mut s);
        rejected(Command::AddStroke {
            sheet: sid(S),
            stroke: s,
            index: 0,
        })
    };
    with(|s| s.points = vec![]);
    with(|s| s.points = vec![0.0, 0.0]);
    with(|s| s.points = vec![0.0, f64::NAN, 0.5]);
    with(|s| s.points = vec![0.0, 0.0, 1.5]);
    with(|s| s.width = 0.0);
    with(|s| s.opacity = 2.0);
    with(|s| s.color = Color("branch".into()));
    with(|s| s.origin.x = f64::INFINITY);
    assert!(matches!(
        rejected(Command::AddStroke {
            sheet: sid(S),
            stroke: stroke(5000),
            index: 1,
        }),
        CommandError::IndexOutOfRange { .. }
    ));
    assert!(matches!(
        rejected(Command::RemoveStroke {
            sheet: sid(S),
            stroke: stroke(1).id,
        }),
        CommandError::StrokeNotFound(_)
    ));
}

#[test]
fn restoring_an_earlier_document_is_one_undoable_step() {
    let earlier = fixture();
    let mut later = earlier.clone();
    later.title = "Changed".into();
    later.sheets[0].nodes.clear();
    later.sheets[0].roots.clear();
    later.sheets[0].edges.clear();
    later.sheets[0].frames.clear();
    let mut doc = later.clone();
    let undo = apply(
        &mut doc,
        Command::RestoreDocument {
            document: Box::new(earlier.clone()),
        },
    )
    .unwrap();
    assert_eq!(doc, earlier);
    apply(&mut doc, undo).unwrap();
    assert_eq!(doc, later);
    // An inconsistent document is refused.
    let mut broken = earlier.clone();
    broken.sheets.clear();
    assert!(
        apply(
            &mut doc,
            Command::RestoreDocument {
                document: Box::new(broken)
            }
        )
        .is_err()
    );
    assert_eq!(doc, later);
}

#[test]
fn the_editor_shows_the_document_some_steps_back_without_changing_it() {
    let start = fixture();
    let mut ed = Editor::new(start.clone());
    ed.execute(Command::SetDocumentTitle {
        title: "one".into(),
    })
    .unwrap();
    let after_one = ed.document().clone();
    ed.execute(Command::SetDocumentTitle {
        title: "two".into(),
    })
    .unwrap();
    assert_eq!(ed.step_times().len(), 2);
    assert_eq!(ed.document_back(1).unwrap(), after_one);
    assert_eq!(ed.document_back(2).unwrap(), start);
    assert_eq!(
        ed.document_back(9).unwrap(),
        start,
        "more steps than there are stop at the start"
    );
    assert_eq!(ed.document().title, "two");
}

fn ink_stroke(n: u128) -> Stroke {
    Stroke {
        id: StrokeId(mindmap_core::uuid::Uuid::from_u128(n)),
        tool: StrokeTool::Pen,
        color: Color::hex("#1a3a8f"),
        width: 2.0,
        opacity: 1.0,
        layer: None,
        origin: Point::new(-20.0, 4.0),
        points: vec![0.0, 0.0, 0.5, 12.0, -3.0, 0.6, 24.0, 2.0, 0.4],
        cut_ends: [false, false],
        nib: None,
    }
}

/// Handwriting on a topic and pages: set, undo, and what is refused.
#[test]
fn handwriting_and_pages_on_topics() {
    let d = roundtrip(Command::SetNodeInk {
        sheet: sid(S),
        node: nid(2),
        ink: vec![ink_stroke(1), ink_stroke(2)],
    });
    assert_eq!(sheet(&d).nodes[&nid(2)].ink.len(), 2);
    // Twice the same stroke, a stroke on a layer, a broken stroke.
    rejected(Command::SetNodeInk {
        sheet: sid(S),
        node: nid(2),
        ink: vec![ink_stroke(1), ink_stroke(1)],
    });
    let mut on_layer = ink_stroke(3);
    on_layer.layer = Some(LayerId(mindmap_core::uuid::Uuid::from_u128(9)));
    rejected(Command::SetNodeInk {
        sheet: sid(S),
        node: nid(2),
        ink: vec![on_layer],
    });
    let mut broken = ink_stroke(4);
    broken.points.push(1.0);
    rejected(Command::SetNodeInk {
        sheet: sid(S),
        node: nid(2),
        ink: vec![broken],
    });

    let page = Page {
        lines: PageLines::Squared,
        spacing: 20.0,
    };
    let d = roundtrip(Command::SetPage {
        sheet: sid(S),
        node: nid(2),
        page: Some(page),
    });
    assert_eq!(sheet(&d).nodes[&nid(2)].page, Some(page));
    for spacing in [0.0, f64::NAN, 1000.0] {
        rejected(Command::SetPage {
            sheet: sid(S),
            node: nid(2),
            page: Some(Page {
                lines: PageLines::Ruled,
                spacing,
            }),
        });
    }
}

/// A removed topic takes its handwriting along, and undo brings both back.
#[test]
fn removing_a_topic_with_handwriting_is_undone_exactly() {
    let mut editor = Editor::new(fixture());
    editor
        .execute(Command::SetNodeInk {
            sheet: sid(S),
            node: nid(2),
            ink: vec![ink_stroke(1)],
        })
        .unwrap();
    let before = editor.document().clone();
    editor
        .execute(Command::RemoveNode {
            sheet: sid(S),
            node: nid(2),
        })
        .unwrap();
    editor.undo().unwrap().unwrap();
    assert_eq!(editor.document(), &before);
}

/// The handwritten note of a topic, and a new page as the core makes it.
#[test]
fn handwritten_notes_and_new_pages() {
    let d = roundtrip(Command::SetNoteInk {
        sheet: sid(S),
        node: nid(2),
        ink: vec![ink_stroke(5), ink_stroke(6)],
    });
    assert_eq!(sheet(&d).nodes[&nid(2)].note_ink.len(), 2);
    assert!(
        sheet(&d).nodes[&nid(2)].ink.is_empty(),
        "the note is not drawn on the topic"
    );
    rejected(Command::SetNoteInk {
        sheet: sid(S),
        node: nid(2),
        ink: vec![ink_stroke(5), ink_stroke(5)],
    });
    // A new page is a valid free topic that the core accepts as it is.
    let page = Page::node(nid(77), Point::new(400.0, 0.0), PageLines::Squared);
    assert_eq!(page.page.unwrap().spacing, 24.0);
    assert_eq!(page.size, Some(Page::A4));
    let d = roundtrip(Command::InsertSubtree {
        sheet: sid(S),
        index: sheet(&fixture()).roots.len(),
        nodes: vec![page],
        edges: vec![],
    });
    assert!(sheet(&d).nodes[&nid(77)].page.is_some());
}

/// Scaling or rotating strokes is one undoable step; a bad shape changes nothing.
#[test]
fn strokes_are_reshaped_all_or_nothing() {
    let mut doc = fixture();
    for (id, index) in [(6000, 0), (6001, 1)] {
        apply(
            &mut doc,
            Command::AddStroke {
                sheet: sid(S),
                stroke: stroke(id),
                index,
            },
        )
        .unwrap();
    }
    let before = doc.clone();
    let doubled: Vec<f64> = stroke(6000)
        .points
        .iter()
        .enumerate()
        .map(|(i, v)| if i % 3 == 2 { *v } else { v * 2.0 })
        .collect();
    let undo = apply(
        &mut doc,
        Command::ReshapeStrokes {
            sheet: sid(S),
            shapes: vec![StrokeShape {
                stroke: stroke(6000).id,
                origin: Point::new(10.0, 20.0),
                points: doubled.clone(),
                width: stroke(6000).width * 2.0,
                nib: None,
            }],
        },
    )
    .unwrap();
    let s = &sheet(&doc).strokes[0];
    assert_eq!(
        (s.origin, &s.points, s.width),
        (Point::new(10.0, 20.0), &doubled, stroke(6000).width * 2.0)
    );
    assert_eq!(s.tool, stroke(6000).tool, "only the shape changes");
    apply(&mut doc, undo).unwrap();
    assert_eq!(doc, before);
    // One good and one broken shape: nothing changes.
    let mut copy = before.clone();
    let err = apply(
        &mut copy,
        Command::ReshapeStrokes {
            sheet: sid(S),
            shapes: vec![
                StrokeShape {
                    stroke: stroke(6000).id,
                    origin: Point::new(1.0, 1.0),
                    points: stroke(6000).points,
                    width: 3.0,
                    nib: None,
                },
                StrokeShape {
                    stroke: stroke(6001).id,
                    origin: Point::new(1.0, 1.0),
                    points: vec![0.0, 0.0],
                    width: 3.0,
                    nib: None,
                },
            ],
        },
    );
    assert!(err.is_err());
    assert_eq!(copy, before);
}

/// The tip of a stroke: kept, changed with the style, refused when out of range.
#[test]
fn stroke_nibs() {
    let mut doc = fixture();
    let mut s = stroke(7000);
    s.nib = Some(Nib {
        angle: 45.0,
        roundness: 0.25,
    });
    apply(
        &mut doc,
        Command::AddStroke {
            sheet: sid(S),
            stroke: s.clone(),
            index: 0,
        },
    )
    .unwrap();
    assert_eq!(sheet(&doc).strokes[0].nib, s.nib);
    for bad in [
        Nib {
            angle: 200.0,
            roundness: 0.5,
        },
        Nib {
            angle: 10.0,
            roundness: 0.0,
        },
        Nib {
            angle: f64::NAN,
            roundness: 0.5,
        },
    ] {
        let mut b = stroke(7001);
        b.nib = Some(bad);
        assert!(
            apply(
                &mut doc.clone(),
                Command::AddStroke {
                    sheet: sid(S),
                    stroke: b,
                    index: 0
                }
            )
            .is_err()
        );
    }
    // A stored stroke without the field reads as a round tip.
    let json = serde_json::to_string(&stroke(7002))
        .unwrap()
        .replace(",\"nib\":null", "");
    let back: Stroke = serde_json::from_str(&json).unwrap();
    assert_eq!(back.nib, None);
}

#[test]
fn column_status_marks_a_topic_as_board_column() {
    let d = roundtrip(Command::SetColumnStatus {
        sheet: sid(S),
        node: nid(2),
        status: Some(TaskStatus::InProgress),
    });
    assert_eq!(
        sheet(&d).nodes[&nid(2)].column_status,
        Some(TaskStatus::InProgress)
    );
    assert!(matches!(
        rejected(Command::SetColumnStatus {
            sheet: sid(S),
            node: nid(99),
            status: Some(TaskStatus::Done),
        }),
        CommandError::NodeNotFound(_)
    ));
    // Files written before the field existed still open.
    let mut json = serde_json::to_value(fixture()).unwrap();
    for node in json["sheets"][0]["nodes"]
        .as_object_mut()
        .unwrap()
        .values_mut()
    {
        node.as_object_mut().unwrap().remove("column_status");
    }
    let old: Document = serde_json::from_value(json).unwrap();
    assert_eq!(old, fixture());
}

#[test]
fn properties_are_set_on_a_topic_and_older_files_open_without_them() {
    let props = vec![
        Property {
            name: "Umfang".into(),
            value: "gebaut".into(),
        },
        Property {
            name: "Kosten".into(),
            value: String::new(),
        },
    ];
    let d = roundtrip(Command::SetProperties {
        sheet: sid(S),
        node: nid(2),
        properties: props.clone(),
    });
    assert_eq!(sheet(&d).nodes[&nid(2)].properties, props);
    // A property needs a name.
    assert!(matches!(
        rejected(Command::SetProperties {
            sheet: sid(S),
            node: nid(2),
            properties: vec![Property {
                name: "  ".into(),
                value: "x".into(),
            }],
        }),
        CommandError::InvalidValue(_)
    ));
    assert!(matches!(
        rejected(Command::SetProperties {
            sheet: sid(S),
            node: nid(99),
            properties: Vec::new(),
        }),
        CommandError::NodeNotFound(_)
    ));
    // Files written before the field existed still open.
    let mut json = serde_json::to_value(fixture()).unwrap();
    for node in json["sheets"][0]["nodes"]
        .as_object_mut()
        .unwrap()
        .values_mut()
    {
        node.as_object_mut().unwrap().remove("properties");
    }
    let old: Document = serde_json::from_value(json).unwrap();
    assert_eq!(old, fixture());
}

#[test]
fn a_task_has_a_project_and_a_subject_and_older_files_open_without_them() {
    let task = Task {
        project: "Haus am See".into(),
        subject: "Einkauf".into(),
        ..Task::default()
    };
    let d = roundtrip(Command::SetTask {
        sheet: sid(S),
        node: nid(2),
        task: Some(task.clone()),
    });
    assert_eq!(sheet(&d).nodes[&nid(2)].task, Some(task));
    assert!(matches!(
        rejected(Command::SetTask {
            sheet: sid(S),
            node: nid(2),
            task: Some(Task {
                project: " Haus ".into(),
                ..Task::default()
            }),
        }),
        CommandError::InvalidValue(_)
    ));
    // A task written before the fields existed reads with both empty.
    let old: Task = serde_json::from_str(
        r#"{"status":"open","priority":null,"progress":null,"start":null,"due":null,"assignees":[]}"#,
    )
    .unwrap();
    assert_eq!(old, Task::default());
}
