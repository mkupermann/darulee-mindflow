//! SIPOC-R / ETVX steps: built as five tables in a frame, and the method's
//! rules as hints. The complete example raises none; each broken rule does.

use mindmap_core::*;
use mindmap_notation::check;
use mindmap_notation::etvx::{self, ENTRY, EXIT, HANDOVER, HEADER, TASK};

/// The example's two steps on one sheet, chained exit → entry.
fn chained() -> (Sheet, NodeId, NodeId) {
    let mut sheet = Sheet::new(SheetId::new(), "P", SheetKind::Mindmap);
    let (p2, p3) = etvx::example(true);
    let (n2, e2, f2, _) = etvx::step_nodes(&p2, Point::new(0.0, 0.0), true);
    let (n3, e3, f3, _) = etvx::step_nodes(&p3, Point::new(2100.0, 0.0), true);
    let (exit, entry) = (n2[3].id, n3[1].id);
    let hand = etvx::handover_edge(exit, entry, true);
    for n in n2.into_iter().chain(n3) {
        sheet.roots.push(n.id);
        sheet.nodes.insert(n.id, n);
    }
    for e in e2.into_iter().chain(e3).chain([hand]) {
        sheet.edges.insert(e.id, e);
    }
    sheet.frames.insert(f2.id, f2);
    sheet.frames.insert(f3.id, f3);
    (sheet, exit, entry)
}

fn rows(sheet: &mut Sheet, node: NodeId) -> &mut Vec<Vec<String>> {
    &mut sheet
        .nodes
        .get_mut(&node)
        .unwrap()
        .table
        .as_mut()
        .unwrap()
        .rows
}

#[test]
fn a_step_is_five_tables_in_a_frame_stacked_without_overlap() {
    let (nodes, edges, frame, height) =
        etvx::step_nodes(&etvx::blank("P-01", true), Point::new(0.0, 0.0), true);
    let kinds: Vec<_> = nodes.iter().map(|n| n.kind.clone().unwrap()).collect();
    assert_eq!(kinds, [HEADER, ENTRY, TASK, EXIT, HANDOVER]);
    assert!(
        nodes
            .iter()
            .all(|n| n.table.as_ref().is_some_and(|t| t.header))
    );
    assert_eq!(frame.members.len(), 5);
    assert_eq!(edges.len(), 2, "entry → task → exit");
    // Each table lies below the one before.
    for w in nodes.windows(2) {
        assert!(w[1].position.y > w[0].position.y);
    }
    assert!(height > 0.0);
    // The handover checklist holds the method's checks, unticked.
    let hand = nodes[4].table.as_ref().unwrap();
    assert_eq!(hand.rows.len(), 7);
    assert!(hand.rows[1][1].contains("Exit A ≥ Entry B"));
    assert!(hand.rows.iter().skip(1).all(|r| r[2] == "☐"));
    // The sheet with it is valid for the core.
    let mut sheet = Sheet::new(SheetId::new(), "P", SheetKind::Mindmap);
    for n in nodes {
        sheet.roots.push(n.id);
        sheet.nodes.insert(n.id, n);
    }
    let doc = Document::new("D", sheet);
    validate_document(&doc).unwrap();
}

#[test]
fn the_complete_example_raises_no_hint() {
    let (sheet, _, _) = chained();
    let p = check(&sheet, &Default::default());
    assert!(p.is_empty(), "{p:?}");
}

#[test]
fn an_entry_criterion_not_covered_by_the_exit_is_a_gap() {
    let (mut sheet, exit, entry) = chained();
    // A2 no longer says it covers E2.
    rows(&mut sheet, exit)[2][8] = String::new();
    let p = check(&sheet, &Default::default());
    assert_eq!(p.len(), 1, "{p:?}");
    assert_eq!(p[0].rule, "etvx.handover_gap");
    assert!(p[0].message_de.contains("E2") && !p[0].message_de.contains("E1"));
    assert_eq!(p[0].nodes, vec![exit, entry]);
}

#[test]
fn criteria_without_method_or_measure_or_with_vague_words_are_pointed_out() {
    let (mut sheet, exit, _) = chained();
    rows(&mut sheet, exit)[1][5] = String::new();
    rows(&mut sheet, exit)[2][7] = String::new();
    rows(&mut sheet, exit)[3][4] = "Bestätigung in guter Qualität und zeitnah".into();
    let p = check(&sheet, &Default::default());
    let msgs: Vec<&str> = p.iter().map(|x| x.message_de.as_str()).collect();
    assert_eq!(p.len(), 3, "{msgs:?}");
    assert!(
        msgs.iter()
            .any(|m| m.contains("A1") && m.contains("keine Prüfmethode"))
    );
    assert!(
        msgs.iter()
            .any(|m| m.contains("A2") && m.contains("keine Maßnahme"))
    );
    assert!(
        msgs.iter()
            .any(|m| m.contains("A3") && m.contains("zeitnah"))
    );
}

#[test]
fn empty_rows_of_the_blank_template_are_not_criticised() {
    let (nodes, edges, _, _) =
        etvx::step_nodes(&etvx::blank("P-01", false), Point::new(0.0, 0.0), false);
    let mut sheet = Sheet::new(SheetId::new(), "P", SheetKind::Mindmap);
    for n in nodes {
        sheet.roots.push(n.id);
        sheet.nodes.insert(n.id, n);
    }
    for e in edges {
        sheet.edges.insert(e.id, e);
    }
    assert!(check(&sheet, &Default::default()).is_empty());
}
