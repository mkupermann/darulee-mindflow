//! Sketch to structure: drawn boxes become topics, lines become connections.

use mindmap_core::*;
use mindmap_notation::check;
use mindmap_notation::sketch::{Names, Shape, SketchError, recognise, sketch_to_structure};

/// A stroke through absolute points, with a little wobble so it looks drawn.
fn stroke(pts: &[(f64, f64)]) -> Stroke {
    let (ox, oy) = pts[0];
    let mut flat = Vec::new();
    for (i, (x, y)) in pts.iter().enumerate() {
        let wobble = ((i as f64) * 1.7).sin() * 1.2;
        flat.extend([x - ox + wobble, y - oy - wobble, 0.5]);
    }
    Stroke {
        id: StrokeId::new(),
        tool: StrokeTool::Fineliner,
        color: Color::hex("#222222"),
        width: 2.0,
        opacity: 1.0,
        layer: None,
        origin: Point::new(ox, oy),
        points: flat,
        cut_ends: [false, false],
        nib: None,
    }
}

fn along(a: (f64, f64), b: (f64, f64), n: usize) -> Vec<(f64, f64)> {
    (0..n)
        .map(|i| {
            let t = i as f64 / n as f64;
            (a.0 + (b.0 - a.0) * t, a.1 + (b.1 - a.1) * t)
        })
        .collect()
}

fn rect(x: f64, y: f64, w: f64, h: f64) -> Vec<(f64, f64)> {
    let c = [(x, y), (x + w, y), (x + w, y + h), (x, y + h), (x, y)];
    let mut p: Vec<_> = c.windows(2).flat_map(|s| along(s[0], s[1], 20)).collect();
    p.push((x + 3.0, y + 1.0)); // the pen overshoots a little
    p
}

fn ellipse(cx: f64, cy: f64, rx: f64, ry: f64) -> Vec<(f64, f64)> {
    (0..=72)
        .map(|i| {
            let a = i as f64 / 72.0 * std::f64::consts::TAU;
            (cx + rx * a.cos(), cy + ry * a.sin())
        })
        .collect()
}

fn diamond(cx: f64, cy: f64, rx: f64, ry: f64) -> Vec<(f64, f64)> {
    let c = [
        (cx, cy - ry),
        (cx + rx, cy),
        (cx, cy + ry),
        (cx - rx, cy),
        (cx, cy - ry),
    ];
    c.windows(2)
        .flat_map(|s| along(s[0], s[1], 18))
        .chain([(cx, cy - ry)])
        .collect()
}

fn sheet_with(kind: SheetKind, strokes: Vec<Stroke>) -> (Document, SheetId, Vec<StrokeId>) {
    let mut sheet = Sheet::new(SheetId::new(), "Skizze", kind);
    let ids = strokes.iter().map(|s| s.id).collect();
    sheet.strokes = strokes;
    let id = sheet.id;
    (Document::new("Test", sheet), id, ids)
}

fn names() -> Names {
    Names::for_locale("de")
}

#[test]
fn rectangles_ellipses_and_diamonds_are_told_apart() {
    assert_eq!(
        recognise(&stroke(&rect(0.0, 0.0, 160.0, 70.0))),
        Some(Shape::Rectangle)
    );
    assert_eq!(
        recognise(&stroke(&ellipse(0.0, 0.0, 80.0, 40.0))),
        Some(Shape::Ellipse)
    );
    assert_eq!(
        recognise(&stroke(&ellipse(0.0, 0.0, 30.0, 30.0))),
        Some(Shape::Ellipse)
    );
    assert_eq!(
        recognise(&stroke(&diamond(0.0, 0.0, 50.0, 40.0))),
        Some(Shape::Diamond)
    );
    // A square is a rectangle, not a diamond, and a rotated square a diamond.
    assert_eq!(
        recognise(&stroke(&rect(0.0, 0.0, 80.0, 80.0))),
        Some(Shape::Rectangle)
    );
    assert_eq!(
        recognise(&stroke(&diamond(0.0, 0.0, 40.0, 40.0))),
        Some(Shape::Diamond)
    );
}

#[test]
fn open_tiny_and_shapeless_strokes_are_not_shapes() {
    assert_eq!(
        recognise(&stroke(&along((0.0, 0.0), (200.0, 10.0), 40))),
        None
    );
    assert_eq!(recognise(&stroke(&rect(0.0, 0.0, 8.0, 8.0))), None);
    // An open "U": three sides of a box.
    let u: Vec<_> = [(0.0, 0.0), (0.0, 80.0), (120.0, 80.0), (120.0, 0.0)]
        .windows(2)
        .flat_map(|s| along(s[0], s[1], 20))
        .collect();
    assert_eq!(recognise(&stroke(&u)), None);
    // A zigzag scribble that closes on itself fits no outline.
    let zig: Vec<_> = (0..=40)
        .map(|i| (i as f64 * 5.0, if i % 2 == 0 { 0.0 } else { 60.0 }))
        .chain(along((200.0, 0.0), (0.0, 0.0), 20))
        .collect();
    assert_eq!(recognise(&stroke(&zig)), None);
}

#[test]
fn boxes_and_arrows_become_topics_and_connections_in_one_undoable_step() {
    let a = stroke(&rect(0.0, 0.0, 160.0, 70.0));
    let b = stroke(&ellipse(400.0, 35.0, 80.0, 40.0));
    // An arrow from a to b, drawn in one go with a hook for the head.
    let mut arrow = along((165.0, 35.0), (315.0, 35.0), 30);
    arrow.extend(along((315.0, 35.0), (300.0, 25.0), 6));
    let line = stroke(&arrow);
    // A note scribbled far away stays a drawing.
    let scribble = stroke(&along((0.0, 400.0), (60.0, 420.0), 12));
    let (doc, sheet, ids) = sheet_with(SheetKind::Mindmap, vec![a, b, line, scribble]);
    let plan = sketch_to_structure(doc.sheet(sheet).unwrap(), &ids, &names()).unwrap();
    assert_eq!((plan.topics, plan.connections, plan.kept), (2, 1, 1));

    let mut editor = Editor::new(doc.clone());
    editor.execute(plan.command).unwrap();
    let s = editor.document().sheet(sheet).unwrap();
    assert_eq!(s.nodes.len(), 2);
    assert_eq!(s.strokes.len(), 1, "only the scribble is left");
    let mut texts: Vec<_> = s.nodes.values().map(|n| n.text.clone()).collect();
    texts.sort();
    assert_eq!(texts, ["Thema 1", "Thema 2"]);
    let ellipse = s
        .nodes
        .values()
        .find(|n| n.style.shape == Some(ShapeKind::Ellipse))
        .unwrap();
    let edge = s.edges.values().next().unwrap();
    assert_eq!(edge.target, ellipse.id, "the arrow points to the ellipse");
    // Placed where they were drawn, at the drawn size.
    let rect = s.nodes.values().find(|n| n.id != ellipse.id).unwrap();
    assert!((rect.position.x - 80.0).abs() < 4.0 && (rect.position.y - 35.0).abs() < 4.0);
    assert!((rect.size.unwrap().x - 160.0).abs() < 6.0);

    editor.undo().unwrap().unwrap();
    assert_eq!(
        editor.document(),
        &doc,
        "one undo restores the drawing exactly"
    );
}

#[test]
fn an_arrowhead_drawn_as_its_own_stroke_sets_the_direction() {
    let a = stroke(&rect(0.0, 0.0, 120.0, 60.0));
    let b = stroke(&rect(300.0, 0.0, 120.0, 60.0));
    // The pen moves from b to a, but the head is drawn at b: the arrow points to b.
    let line = stroke(&along((295.0, 30.0), (125.0, 30.0), 30));
    let head = stroke(&[(285.0, 20.0), (296.0, 30.0), (285.0, 40.0)]);
    let (doc, sheet, ids) = sheet_with(SheetKind::Mindmap, vec![a.clone(), b.clone(), line, head]);
    let plan = sketch_to_structure(doc.sheet(sheet).unwrap(), &ids, &names()).unwrap();
    assert_eq!((plan.topics, plan.connections, plan.kept), (2, 1, 0));
    let mut editor = Editor::new(doc);
    editor.execute(plan.command).unwrap();
    let s = editor.document().sheet(sheet).unwrap();
    let edge = s.edges.values().next().unwrap();
    let target = &s.nodes[&edge.target];
    assert!(target.position.x > 200.0, "points to the right box");
}

#[test]
fn writing_inside_a_box_becomes_the_topics_handwriting() {
    let a = stroke(&rect(0.0, 0.0, 200.0, 90.0));
    // "Ok" written inside: an o (a small closed loop) and a k.
    let o = stroke(&ellipse(60.0, 45.0, 12.0, 14.0));
    let k = stroke(&along((90.0, 30.0), (90.0, 60.0), 8));
    let k_origin = k.origin;
    let (doc, sheet, ids) = sheet_with(SheetKind::Mindmap, vec![a, o, k]);
    let plan = sketch_to_structure(doc.sheet(sheet).unwrap(), &ids, &names()).unwrap();
    assert_eq!((plan.topics, plan.connections, plan.kept), (1, 0, 0));
    let mut editor = Editor::new(doc);
    editor.execute(plan.command).unwrap();
    let s = editor.document().sheet(sheet).unwrap();
    let topic = s.nodes.values().next().unwrap();
    assert_eq!(topic.text, "", "no placeholder over the writing");
    assert_eq!(s.strokes.len(), 0, "the writing left the sheet");
    assert_eq!(topic.ink.len(), 2, "and sits on the topic");
    // Relative to the topic's centre, so it stays where it was written.
    let k_ink = topic.ink.iter().find(|i| i.points.len() == 8 * 3).unwrap();
    assert!((topic.position.x + k_ink.origin.x - k_origin.x).abs() < 1e-9);
    assert!((topic.position.y + k_ink.origin.y - k_origin.y).abs() < 1e-9);
}

/// Holding the pen at the end of a stroke straightens it.
#[test]
fn a_held_stroke_becomes_a_clean_line_or_shape() {
    use mindmap_notation::sketch::straighten;
    let flat = |pts: &[(f64, f64)]| -> Vec<f64> {
        pts.iter()
            .enumerate()
            .flat_map(|(i, (x, y))| {
                [
                    *x,
                    *y + ((i as f64) * 1.3).sin() * 1.5,
                    0.4 + (i % 3) as f64 * 0.1,
                ]
            })
            .collect()
    };
    // A wobbly line becomes exactly straight, from start to end.
    let line = straighten(&flat(&along((0.0, 0.0), (200.0, 20.0), 30))).unwrap();
    let n = line.len() / 3;
    for i in 0..n {
        let (x, y) = (line[i * 3], line[i * 3 + 1]);
        let t = x / 200.0;
        assert!((y - (t * 20.0)).abs() < 2.0, "point {i} off the line");
        assert!(
            (line[i * 3 + 2] - line[2]).abs() < 1e-12,
            "one pressure throughout"
        );
    }
    // A wobbly rectangle becomes an axis-parallel one: every point on its border.
    let r = straighten(&flat(&rect(10.0, 10.0, 160.0, 80.0))).unwrap();
    let (x0, x1) = (
        r.iter().step_by(3).cloned().fold(f64::MAX, f64::min),
        r.iter().step_by(3).cloned().fold(f64::MIN, f64::max),
    );
    for c in r.chunks(3) {
        let on_side = (c[0] - x0).abs() < 1e-6 || (c[0] - x1).abs() < 1e-6;
        let on_top_bottom = r
            .chunks(3)
            .any(|d| (d[1] - c[1]).abs() < 1e-6 && (d[0] - c[0]).abs() > 1.0);
        assert!(on_side || on_top_bottom);
    }
    // An ellipse stays an ellipse; a scribble and a curve are left alone.
    assert!(straighten(&flat(&ellipse(0.0, 0.0, 60.0, 30.0))).is_some());
    let curve: Vec<(f64, f64)> = (0..40)
        .map(|i| (i as f64 * 5.0, (i as f64 / 6.0).sin() * 60.0))
        .collect();
    assert_eq!(straighten(&flat(&curve)), None);
    assert_eq!(straighten(&[1.0, 1.0, 0.5]), None);
    assert_eq!(straighten(&[f64::NAN, 0.0, 0.5, 1.0, 1.0, 0.5]), None);
}

#[test]
fn on_a_bpmn_sheet_the_shapes_become_events_tasks_and_gateways() {
    let start = stroke(&ellipse(0.0, 0.0, 20.0, 20.0));
    let task = stroke(&rect(80.0, -30.0, 120.0, 60.0));
    let gate = stroke(&diamond(300.0, 0.0, 30.0, 30.0));
    let end = stroke(&ellipse(420.0, 0.0, 20.0, 20.0));
    let l1 = stroke(&along((22.0, 0.0), (78.0, 0.0), 12));
    let l2 = stroke(&along((202.0, 0.0), (268.0, 0.0), 12));
    let l3 = stroke(&along((332.0, 0.0), (398.0, 0.0), 12));
    let (doc, sheet, ids) = sheet_with(SheetKind::Bpmn, vec![start, task, gate, end, l1, l2, l3]);
    let plan =
        sketch_to_structure(doc.sheet(sheet).unwrap(), &ids, &Names::for_locale("en")).unwrap();
    assert_eq!((plan.topics, plan.connections), (4, 3));
    let mut editor = Editor::new(doc);
    editor.execute(plan.command).unwrap();
    let s = editor.document().sheet(sheet).unwrap();
    let mut kinds: Vec<(i64, String)> = s
        .nodes
        .values()
        .map(|n| (n.position.x as i64, n.kind.clone().unwrap()))
        .collect();
    kinds.sort();
    let kinds: Vec<_> = kinds.into_iter().map(|k| k.1).collect();
    assert_eq!(
        kinds,
        [
            "bpmn.start",
            "bpmn.task",
            "bpmn.gateway.exclusive",
            "bpmn.end"
        ]
    );
    assert!(
        s.edges
            .values()
            .all(|e| e.kind.as_deref() == Some("bpmn.sequence_flow"))
    );
    assert!(s.nodes.values().any(|n| n.text == "Task 1"));
    let problems = check(s, &Default::default());
    assert!(problems.is_empty(), "{problems:?}");
}

#[test]
fn nothing_recognised_is_an_error_and_changes_nothing() {
    let line = stroke(&along((0.0, 0.0), (100.0, 0.0), 20));
    let (doc, sheet, ids) = sheet_with(SheetKind::Mindmap, vec![line]);
    let err = sketch_to_structure(doc.sheet(sheet).unwrap(), &ids, &names()).unwrap_err();
    assert_eq!(err, SketchError::Nothing);
}

#[test]
fn only_the_chosen_strokes_are_used() {
    let a = stroke(&rect(0.0, 0.0, 120.0, 60.0));
    let b = stroke(&rect(300.0, 0.0, 120.0, 60.0));
    let keep = b.id;
    let (doc, sheet, _) = sheet_with(SheetKind::Mindmap, vec![a.clone(), b]);
    let plan = sketch_to_structure(doc.sheet(sheet).unwrap(), &[a.id], &names()).unwrap();
    assert_eq!(plan.topics, 1);
    let mut editor = Editor::new(doc);
    editor.execute(plan.command).unwrap();
    let s = editor.document().sheet(sheet).unwrap();
    assert_eq!(s.strokes.iter().map(|s| s.id).collect::<Vec<_>>(), [keep]);
}

/// Regression: a short barb drawn in the same go at the end of a long line
/// used to make the barb's end the line's end, which then missed the shape.
#[test]
fn a_short_barb_at_the_end_does_not_cut_the_line_short() {
    let a = stroke(&rect(0.0, 0.0, 170.0, 80.0));
    let b = stroke(&ellipse(580.0, 40.0, 70.0, 45.0));
    let mut arrow = along((180.0, 40.0), (490.0, 42.0), 24);
    arrow.extend(along((490.0, 42.0), (472.0, 30.0), 4));
    let line = stroke(&arrow);
    let (doc, sheet, ids) = sheet_with(SheetKind::Mindmap, vec![a, b, line]);
    let plan = sketch_to_structure(doc.sheet(sheet).unwrap(), &ids, &names()).unwrap();
    assert_eq!((plan.topics, plan.connections, plan.kept), (2, 1, 0));
}
