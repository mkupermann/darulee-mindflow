//! Turning a branch of a mind map into a BPMN process or an ArchiMate view.

use std::collections::BTreeMap;

use mindmap_core::uuid::Uuid;
use mindmap_core::*;
use mindmap_notation::convert::{ConvertError, Words, branch_to_archimate, branch_to_bpmn};
use mindmap_notation::{Sizes, check};

/// A mind map from (text, parent index) pairs; index 0 is the central topic.
fn map(topics: &[(&str, Option<usize>)]) -> (Sheet, Vec<NodeId>) {
    let ids: Vec<NodeId> = (0..topics.len())
        .map(|i| NodeId(Uuid::from_u128(i as u128 + 1)))
        .collect();
    let mut sheet = Sheet::new(SheetId(Uuid::from_u128(999)), "Map", SheetKind::Mindmap);
    for (i, (text, parent)) in topics.iter().enumerate() {
        let p = parent.map(|p| ids[p]);
        sheet
            .nodes
            .insert(ids[i], Node::new(ids[i], p, *text, Point::default()));
        match p {
            Some(p) => sheet.nodes.get_mut(&p).unwrap().children.push(ids[i]),
            None => sheet.roots.push(ids[i]),
        }
    }
    (sheet, ids)
}

fn texts_of(sheet: &Sheet, kind_prefix: &str) -> Vec<String> {
    let mut v: Vec<(f64, String)> = sheet
        .nodes
        .values()
        .filter(|n| {
            n.kind
                .as_deref()
                .is_some_and(|k| k.starts_with(kind_prefix))
        })
        .map(|n| (n.position.x, n.text.clone()))
        .collect();
    v.sort_by(|a, b| a.0.total_cmp(&b.0));
    v.into_iter().map(|(_, t)| t).collect()
}

fn flows(sheet: &Sheet) -> Vec<(String, String, String)> {
    let name = |id: &NodeId| {
        let n = &sheet.nodes[id];
        if n.text.is_empty() {
            n.kind.clone().unwrap_or_default()
        } else {
            n.text.clone()
        }
    };
    let mut v: Vec<_> = sheet
        .edges
        .values()
        .map(|e| (name(&e.source), name(&e.target), e.label.clone()))
        .collect();
    v.sort();
    v
}

fn sizes(sheet: &Sheet) -> Sizes {
    sheet
        .nodes
        .iter()
        .map(|(id, n)| (*id, n.size.map_or((100.0, 60.0), |s| (s.x, s.y))))
        .collect()
}

fn valid(sheet: Sheet) -> Sheet {
    // The sheet must be acceptable to the core as a new sheet of a document.
    let mut doc = Document::new("t", Sheet::new(SheetId::new(), "x", SheetKind::Mindmap));
    apply(
        &mut doc,
        Command::AddSheet {
            sheet: sheet.clone(),
            index: 1,
        },
    )
    .expect("a valid sheet");
    sheet
}

#[test]
fn a_plain_branch_becomes_a_sequence_between_start_and_end() {
    let (sheet, ids) = map(&[
        ("Order handling", None),
        ("Receive order", Some(0)),
        ("Check order", Some(0)),
        ("Ship", Some(0)),
    ]);
    let bpmn = valid(
        branch_to_bpmn(
            &sheet,
            &BTreeMap::new(),
            ids[0],
            "Order handling",
            &Words::for_locale("en"),
        )
        .unwrap(),
    );
    assert_eq!(bpmn.kind, SheetKind::Bpmn);
    assert_eq!(
        texts_of(&bpmn, "bpmn."),
        ["Start", "Receive order", "Check order", "Ship", "End"]
    );
    assert_eq!(bpmn.edges.len(), 4);
    assert!(
        bpmn.edges
            .values()
            .all(|e| e.kind.as_deref() == Some("bpmn.sequence_flow"))
    );
    assert!(
        texts_of(&bpmn, "bpmn.pool").is_empty(),
        "no pool without people"
    );
    assert!(
        check(&bpmn, &sizes(&bpmn)).is_empty(),
        "{:?}",
        check(&bpmn, &sizes(&bpmn))
    );
}

#[test]
fn a_question_with_subtopics_becomes_a_gateway_with_labelled_paths() {
    let (sheet, ids) = map(&[
        ("Order", None),
        ("Check stock", Some(0)),
        ("In stock?", Some(0)),
        ("yes: Ship goods", Some(2)),
        ("Send invoice", Some(3)),
        ("no", Some(2)),
        ("Order goods", Some(5)),
        ("Archive", Some(0)),
    ]);
    let bpmn = valid(
        branch_to_bpmn(
            &sheet,
            &BTreeMap::new(),
            ids[0],
            "Order",
            &Words::for_locale("en"),
        )
        .unwrap(),
    );
    let f = flows(&bpmn);
    let gw = "bpmn.gateway.exclusive".to_string();
    assert!(
        f.contains(&("In stock?".into(), "Ship goods".into(), "yes".into())),
        "{f:?}"
    );
    assert!(
        f.contains(&("In stock?".into(), "Order goods".into(), "no".into())),
        "{f:?}"
    );
    assert!(f.contains(&("Ship goods".into(), "Send invoice".into(), String::new())));
    assert!(
        f.contains(&("Send invoice".into(), gw.clone(), String::new())),
        "paths meet again"
    );
    assert!(f.contains(&("Order goods".into(), gw.clone(), String::new())));
    assert!(f.contains(&(gw, "Archive".into(), String::new())));
    assert!(f.contains(&("Archive".into(), "End".into(), String::new())));
    // The paths lie on different rows, the merge after the longer one.
    let y = |t: &str| bpmn.nodes.values().find(|n| n.text == t).unwrap().position;
    assert!(y("Ship goods").y != y("Order goods").y);
    assert!(y("Archive").x > y("Send invoice").x);
    assert!(
        check(&bpmn, &sizes(&bpmn)).is_empty(),
        "{:?}",
        check(&bpmn, &sizes(&bpmn))
    );
}

#[test]
fn people_become_lanes_and_unassigned_steps_stay_in_the_lane_before() {
    let (mut sheet, ids) = map(&[
        ("Hiring", None),
        ("Write job ad", Some(0)),
        ("Publish", Some(0)),
        ("Interview", Some(0)),
        ("Sign contract", Some(0)),
    ]);
    let (anna, ben) = (
        PersonId(Uuid::from_u128(500)),
        PersonId(Uuid::from_u128(501)),
    );
    let person = |id, name: &str| Person {
        id,
        name: name.into(),
        email: String::new(),
        role: String::new(),
        color: String::new(),
    };
    let people: BTreeMap<_, _> = [(anna, person(anna, "Anna")), (ben, person(ben, "Ben"))].into();
    sheet.nodes.get_mut(&ids[1]).unwrap().owners = vec![anna];
    sheet.nodes.get_mut(&ids[3]).unwrap().task = Some(Task {
        assignees: vec![ben],
        ..Task::default()
    });
    let bpmn =
        valid(branch_to_bpmn(&sheet, &people, ids[0], "Hiring", &Words::for_locale("de")).unwrap());
    assert_eq!(texts_of(&bpmn, "bpmn.pool"), ["Hiring"]);
    let lanes: Vec<&Node> = bpmn
        .nodes
        .values()
        .filter(|n| n.kind.as_deref() == Some("bpmn.lane"))
        .collect();
    let mut names: Vec<&str> = lanes.iter().map(|n| n.text.as_str()).collect();
    names.sort();
    assert_eq!(names, ["Anna", "Ben"]);
    let inside = |text: &str, lane: &str| {
        let n = bpmn.nodes.values().find(|n| n.text == text).unwrap();
        let l = lanes.iter().find(|l| l.text == lane).unwrap();
        let s = l.size.unwrap();
        (n.position.y - l.position.y).abs() < s.y / 2.0
    };
    assert!(inside("Write job ad", "Anna") && inside("Publish", "Anna"));
    assert!(inside("Interview", "Ben") && inside("Sign contract", "Ben"));
    assert!(inside("Start", "Anna") && inside("Ende", "Ben"));
    assert!(
        check(&bpmn, &sizes(&bpmn)).is_empty(),
        "{:?}",
        check(&bpmn, &sizes(&bpmn))
    );
}

#[test]
fn existing_elements_keep_their_type_and_detailed_steps_become_subprocesses() {
    let (mut sheet, ids) = map(&[
        ("P", None),
        ("Order arrives", Some(0)),
        ("Prepare", Some(0)),
        ("Detail", Some(2)),
        ("Rejected", Some(0)),
    ]);
    sheet.nodes.get_mut(&ids[1]).unwrap().kind = Some("bpmn.start.message".into());
    sheet.nodes.get_mut(&ids[4]).unwrap().kind = Some("bpmn.end.error".into());
    let bpmn = valid(
        branch_to_bpmn(
            &sheet,
            &BTreeMap::new(),
            ids[0],
            "P",
            &Words::for_locale("en"),
        )
        .unwrap(),
    );
    let kind = |t: &str| {
        bpmn.nodes
            .values()
            .find(|n| n.text == t)
            .and_then(|n| n.kind.clone())
    };
    assert_eq!(kind("Order arrives").as_deref(), Some("bpmn.start.message"));
    assert_eq!(kind("Prepare").as_deref(), Some("bpmn.subprocess"));
    assert_eq!(kind("Rejected").as_deref(), Some("bpmn.end.error"));
    assert!(
        kind("Start").is_none() && kind("End").is_none(),
        "no extra start or end event"
    );
    assert!(
        kind("Detail").is_none(),
        "details of a subprocess are not drawn"
    );
}

#[test]
fn a_path_ending_in_an_end_event_does_not_rejoin() {
    let (mut sheet, ids) = map(&[
        ("P", None),
        ("Valid?", Some(0)),
        ("yes: Book", Some(1)),
        ("no: Cancelled", Some(1)),
    ]);
    sheet.nodes.get_mut(&ids[3]).unwrap().kind = Some("bpmn.end".into());
    let bpmn = valid(
        branch_to_bpmn(
            &sheet,
            &BTreeMap::new(),
            ids[0],
            "P",
            &Words::for_locale("en"),
        )
        .unwrap(),
    );
    let f = flows(&bpmn);
    assert!(f.contains(&("Valid?".into(), "Cancelled".into(), "no".into())));
    assert!(!f.iter().any(|(a, _, _)| a == "Cancelled"), "{f:?}");
}

#[test]
fn nothing_to_convert_is_said_so() {
    let (sheet, ids) = map(&[("Alone", None)]);
    assert_eq!(
        branch_to_bpmn(
            &sheet,
            &BTreeMap::new(),
            ids[0],
            "x",
            &Words::for_locale("en")
        )
        .unwrap_err(),
        ConvertError::Empty
    );
    assert_eq!(
        branch_to_archimate(&sheet, ids[0], "x").unwrap_err(),
        ConvertError::Empty
    );
    assert_eq!(
        branch_to_archimate(&sheet, NodeId::new(), "x").unwrap_err(),
        ConvertError::NoTopic
    );
}

#[test]
fn layers_become_groupings_and_types_come_from_tags_and_layers() {
    let (mut sheet, ids) = map(&[
        ("Shop", None),
        ("Business", Some(0)),
        ("Customer", Some(1)),
        ("Place order", Some(2)),
        ("Order", Some(3)),
        ("Application", Some(0)),
        ("Web shop", Some(5)),
        ("Cart", Some(6)),
        ("Technology", Some(0)),
        ("App server", Some(8)),
    ]);
    sheet.nodes.get_mut(&ids[2]).unwrap().tags = vec!["#akteur".into()];
    sheet.nodes.get_mut(&ids[3]).unwrap().tags = vec!["process".into()];
    sheet.nodes.get_mut(&ids[4]).unwrap().tags = vec!["#object".into()];
    // A connection between topics of the branch, named.
    let e = EdgeId(Uuid::from_u128(800));
    sheet
        .edges
        .insert(e, Edge::new(e, ids[6], ids[3], "serves"));
    let view = valid(branch_to_archimate(&sheet, ids[0], "Shop").unwrap());
    let kind = |t: &str| {
        view.nodes
            .values()
            .find(|n| n.text == t)
            .and_then(|n| n.kind.clone())
            .unwrap_or_default()
    };
    assert_eq!(kind("Business"), "archimate.Grouping");
    assert_eq!(kind("Customer"), "archimate.BusinessActor");
    assert_eq!(kind("Place order"), "archimate.BusinessProcess");
    assert_eq!(kind("Order"), "archimate.BusinessObject");
    assert_eq!(kind("Web shop"), "archimate.ApplicationComponent");
    assert_eq!(kind("App server"), "archimate.Node");
    let rel = |a: &str, b: &str| {
        let id = |t: &str| *view.nodes.iter().find(|(_, n)| n.text == t).unwrap().0;
        view.edges
            .values()
            .find(|e| e.source == id(a) && e.target == id(b))
            .and_then(|e| e.kind.clone())
            .unwrap_or_default()
    };
    assert_eq!(rel("Customer", "Place order"), "archimate.Assignment");
    assert_eq!(rel("Place order", "Order"), "archimate.Access");
    assert_eq!(rel("Web shop", "Cart"), "archimate.Composition");
    assert_eq!(rel("Web shop", "Place order"), "archimate.Serving");
    // Every element lies inside its layer's grouping; layers top to bottom.
    let at = |t: &str| view.nodes.values().find(|n| n.text == t).unwrap().position;
    let within = |t: &str, g: &str| {
        let gn = view.nodes.values().find(|n| n.text == g).unwrap();
        let s = gn.size.unwrap();
        let p = at(t);
        (p.x - gn.position.x).abs() < s.x / 2.0 && (p.y - gn.position.y).abs() < s.y / 2.0
    };
    assert!(within("Customer", "Business") && within("Order", "Business"));
    assert!(within("Cart", "Application") && within("App server", "Technology"));
    assert!(at("Customer").y < at("Web shop").y && at("Web shop").y < at("App server").y);
    assert!(
        check(&view, &sizes(&view)).is_empty(),
        "{:?}",
        check(&view, &sizes(&view))
    );
}

#[test]
fn hashtags_in_the_text_count_as_tags_and_leave_the_name() {
    let (sheet, ids) = map(&[
        ("Shop", None),
        ("Business", Some(0)),
        ("Customer #akteur", Some(1)),
        ("Order #prozess", Some(1)),
    ]);
    let view = branch_to_archimate(&sheet, ids[0], "Shop").unwrap();
    let kind = |t: &str| {
        view.nodes
            .values()
            .find(|n| n.text == t)
            .and_then(|n| n.kind.clone())
            .unwrap_or_default()
    };
    assert_eq!(kind("Customer"), "archimate.BusinessActor");
    assert_eq!(kind("Order"), "archimate.BusinessProcess");
    let (sheet, ids) = map(&[
        ("P", None),
        ("Check order #benutzer", Some(0)),
        ("Book payment #service", Some(0)),
        ("Call customer", Some(0)),
    ]);
    let bpmn = branch_to_bpmn(
        &sheet,
        &BTreeMap::new(),
        ids[0],
        "P",
        &Words::for_locale("en"),
    )
    .unwrap();
    let kind = |t: &str| {
        bpmn.nodes
            .values()
            .find(|n| n.text == t)
            .and_then(|n| n.kind.clone())
            .unwrap_or_default()
    };
    assert_eq!(kind("Check order"), "bpmn.task.user");
    assert_eq!(kind("Book payment"), "bpmn.task.service");
    assert_eq!(kind("Call customer"), "bpmn.task");
}
