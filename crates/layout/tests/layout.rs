use std::collections::HashMap;

use mindmap_core::uuid::Uuid;
use mindmap_core::*;
use mindmap_layout::*;
use proptest::prelude::*;

const KINDS: [LayoutKind; 7] = [
    LayoutKind::Mindmap,
    LayoutKind::Radial,
    LayoutKind::TreeRight,
    LayoutKind::TreeDown,
    LayoutKind::OrgChart,
    LayoutKind::Fishbone,
    LayoutKind::Timeline,
];

/// A tree from parent indices (`parents[i] < i + 1`) with random sizes.
fn build(
    parents: &[usize],
    sizes: &[(f64, f64)],
    collapsed: &[bool],
) -> (Sheet, HashMap<NodeId, NodeSize>) {
    let id = |i: usize| NodeId(Uuid::from_u128(i as u128 + 1));
    let mut sheet = Sheet::new(SheetId(Uuid::from_u128(999)), "S", SheetKind::Mindmap);
    let mut map = HashMap::new();
    sheet.roots.push(id(0));
    sheet.nodes.insert(
        id(0),
        Node::new(id(0), None, "root", Point::new(13.0, -7.0)),
    );
    for (i, &p) in parents.iter().enumerate() {
        let child = id(i + 1);
        let parent = id(p % (i + 1));
        sheet
            .nodes
            .insert(child, Node::new(child, Some(parent), "n", Point::default()));
        sheet.nodes.get_mut(&parent).unwrap().children.push(child);
    }
    for (i, &(w, h)) in sizes.iter().enumerate().take(parents.len() + 1) {
        map.insert(id(i), NodeSize { w, h, margin: 8.0 });
    }
    for (i, &c) in collapsed.iter().enumerate().take(parents.len() + 1) {
        sheet.nodes.get_mut(&id(i)).unwrap().collapsed = c;
    }
    (sheet, map)
}

fn apply_moves(sheet: &mut Sheet, moves: &[NodeMove]) {
    for m in moves {
        sheet.nodes.get_mut(&m.node).unwrap().position = m.position;
    }
}

fn visible(sheet: &Sheet) -> Vec<NodeId> {
    let mut out = Vec::new();
    let mut stack = sheet.roots.clone();
    while let Some(id) = stack.pop() {
        out.push(id);
        let n = &sheet.nodes[&id];
        if !n.collapsed {
            stack.extend(&n.children);
        }
    }
    out
}

fn rect(sheet: &Sheet, sizes: &HashMap<NodeId, NodeSize>, id: NodeId) -> Rect {
    let s = sizes[&id];
    Rect::centered(sheet.nodes[&id].position, s.w, s.h)
}

fn overlap(a: &Rect, b: &Rect) -> bool {
    a.x < b.x + b.w - 1e-6
        && b.x < a.x + a.w - 1e-6
        && a.y < b.y + b.h - 1e-6
        && b.y < a.y + a.h - 1e-6
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(300))]

    #[test]
    fn no_layout_produces_overlaps(
        parents in proptest::collection::vec(0usize..1000, 0..40),
        sizes in proptest::collection::vec((20.0..260.0f64, 18.0..90.0f64), 41),
        collapsed in proptest::collection::vec(proptest::bool::weighted(0.1), 41),
    ) {
        for kind in KINDS {
            let (mut sheet, map) = build(&parents, &sizes, &collapsed);
            let root_before = sheet.nodes[&sheet.roots[0]].position;
            let moves = arrange(&sheet, kind, &map);
            apply_moves(&mut sheet, &moves);
            prop_assert_eq!(sheet.nodes[&sheet.roots[0]].position, root_before, "{:?} moved the root", kind);

            let ids = visible(&sheet);
            for (i, &a) in ids.iter().enumerate() {
                let p = sheet.nodes[&a].position;
                prop_assert!(p.x.is_finite() && p.y.is_finite());
                for &b in &ids[i + 1..] {
                    let (ra, rb) = (rect(&sheet, &map, a), rect(&sheet, &map, b));
                    prop_assert!(!overlap(&ra, &rb), "{:?}: {:?} and {:?} overlap", kind, ra, rb);
                }
            }

            // Arranging an arranged sheet changes nothing.
            prop_assert!(arrange(&sheet, kind, &map).is_empty(), "{:?} is not stable", kind);
        }
    }
}

#[test]
fn a_single_main_branch_grows_to_the_right() {
    let (mut sheet, map) = build(&[0, 1], &[(80.0, 30.0); 3], &[false; 3]);
    let moves = arrange(&sheet, LayoutKind::Mindmap, &map);
    apply_moves(&mut sheet, &moves);
    let root = sheet.nodes[&sheet.roots[0]].position;
    assert!(
        sheet
            .nodes
            .values()
            .filter(|n| n.parent.is_some())
            .all(|n| n.position.x > root.x)
    );
}

#[test]
fn free_layout_moves_nothing() {
    let (sheet, map) = build(&[0, 0, 1], &[(80.0, 30.0); 4], &[false; 4]);
    assert!(arrange(&sheet, LayoutKind::Free, &map).is_empty());
}

#[test]
fn mindmap_balances_both_sides_and_tree_right_stays_right() {
    let (mut sheet, map) = build(&[0, 0, 0, 0], &[(80.0, 30.0); 5], &[false; 5]);
    let moves = arrange(&sheet, LayoutKind::Mindmap, &map);
    apply_moves(&mut sheet, &moves);
    let root = sheet.nodes[&sheet.roots[0]].position;
    let right = sheet.nodes[&sheet.roots[0]]
        .children
        .iter()
        .filter(|c| sheet.nodes[c].position.x > root.x)
        .count();
    assert_eq!(right, 2);

    let moves = arrange(&sheet, LayoutKind::TreeRight, &map);
    apply_moves(&mut sheet, &moves);
    assert!(
        sheet
            .nodes
            .values()
            .filter(|n| n.parent.is_some())
            .all(|n| n.position.x > root.x)
    );
    let moves = arrange(&sheet, LayoutKind::TreeDown, &map);
    apply_moves(&mut sheet, &moves);
    assert!(
        sheet
            .nodes
            .values()
            .filter(|n| n.parent.is_some())
            .all(|n| n.position.y > root.y)
    );
}

#[test]
fn main_branches_keep_their_side_when_a_topic_grows() {
    let (mut sheet, mut map) = build(&[0, 0, 0, 0], &[(80.0, 30.0); 5], &[false; 5]);
    let moves = arrange(&sheet, LayoutKind::Mindmap, &map);
    apply_moves(&mut sheet, &moves);
    let root_id = sheet.roots[0];
    let sides = |sheet: &Sheet| -> Vec<bool> {
        let root = sheet.nodes[&root_id].position;
        sheet.nodes[&root_id]
            .children
            .iter()
            .map(|c| sheet.nodes[c].position.x > root.x)
            .collect()
    };
    let before = sides(&sheet);
    assert_eq!(before, [true, true, false, false]);

    // The first branch gets taller (a task badge, a second line): nobody changes sides.
    let first = sheet.nodes[&root_id].children[0];
    map.get_mut(&first).unwrap().h = 58.0;
    let moves = arrange(&sheet, LayoutKind::Mindmap, &map);
    apply_moves(&mut sheet, &moves);
    assert_eq!(sides(&sheet), before);

    // Clearly lopsided (both branches on the left become very tall): balanced anew.
    for c in &sheet.nodes[&root_id].children[2..] {
        map.get_mut(c).unwrap().h = 600.0;
    }
    let moves = arrange(&sheet, LayoutKind::Mindmap, &map);
    apply_moves(&mut sheet, &moves);
    assert_eq!(sides(&sheet), [true, true, true, false]);
}

// ---- routing ---------------------------------------------------------------

fn segments_ok(path: &[Point], rects: &[Rect]) -> Result<(), String> {
    for w in path.windows(2) {
        let (a, b) = (w[0], w[1]);
        if (a.x - b.x).abs() > 1e-6 && (a.y - b.y).abs() > 1e-6 {
            return Err(format!("diagonal segment {a:?} {b:?}"));
        }
        for r in rects {
            if r.blocks(a, b) {
                return Err(format!("segment {a:?}-{b:?} crosses {r:?}"));
            }
        }
    }
    Ok(())
}

fn on_border(p: Point, r: &Rect) -> bool {
    let e = 1e-6;
    let within_x = p.x >= r.x - e && p.x <= r.x + r.w + e;
    let within_y = p.y >= r.y - e && p.y <= r.y + r.h + e;
    within_x
        && within_y
        && ((p.x - r.x).abs() < e
            || (p.x - r.x - r.w).abs() < e
            || (p.y - r.y).abs() < e
            || (p.y - r.y - r.h).abs() < e)
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(200))]

    #[test]
    fn routes_are_orthogonal_and_avoid_obstacles(
        cells in proptest::collection::vec((any::<bool>(), 20.0..90.0f64, 14.0..60.0f64), 36),
        from_cell in 0usize..36,
        to_cell in 0usize..36,
    ) {
        prop_assume!(from_cell != to_cell);
        // A 6×6 grid of 160×120 cells; each cell may hold one box.
        let mut rects = Vec::new();
        let mut from = None;
        let mut to = None;
        for (i, &(present, w, h)) in cells.iter().enumerate() {
            let c = Point::new((i % 6) as f64 * 160.0, (i / 6) as f64 * 120.0);
            let r = Rect::centered(c, w, h);
            if i == from_cell { from = Some(r) } else if i == to_cell { to = Some(r) } else if present { rects.push(r) }
        }
        let (from, to) = (from.unwrap(), to.unwrap());
        let path = route_orthogonal(&from, &to, &rects);
        prop_assert!(path.len() >= 2);
        prop_assert!(on_border(path[0], &from), "start {:?} not on {:?}", path[0], from);
        prop_assert!(on_border(*path.last().unwrap(), &to), "end not on target");
        let mut all = rects.clone();
        all.push(from);
        all.push(to);
        prop_assert!(segments_ok(&path, &all).is_ok(), "{:?}", segments_ok(&path, &all));
    }
}

#[test]
fn route_goes_around_a_wall() {
    let from = Rect {
        x: 0.0,
        y: 0.0,
        w: 60.0,
        h: 30.0,
    };
    let to = Rect {
        x: 400.0,
        y: 0.0,
        w: 60.0,
        h: 30.0,
    };
    let wall = Rect {
        x: 200.0,
        y: -100.0,
        w: 20.0,
        h: 230.0,
    };
    let path = route_orthogonal(&from, &to, &[wall]);
    segments_ok(&path, &[wall, from, to]).unwrap();
    assert!(path.len() >= 4, "must bend around the wall: {path:?}");
    let straight = route_orthogonal(&from, &to, &[]);
    assert_eq!(straight.len(), 2, "free line is straight: {straight:?}");
}

#[test]
fn pinned_topics_stay_and_take_their_subtree_along() {
    // root -> a -> a1, root -> b, root -> c
    let (mut sheet, map) = build(&[0, 1, 0, 0], &[(80.0, 30.0); 5], &[false; 5]);
    let id = |i: u128| NodeId(Uuid::from_u128(i + 1));
    let moves = arrange(&sheet, LayoutKind::Mindmap, &map);
    apply_moves(&mut sheet, &moves);

    // The user drags `a` far to the left and up; it gets pinned there.
    let spot = Point::new(-900.0, -400.0);
    let a = sheet.nodes.get_mut(&id(1)).unwrap();
    a.position = spot;
    a.pinned = true;
    for kind in KINDS {
        let moves = arrange(&sheet, kind, &map);
        let mut s = sheet.clone();
        apply_moves(&mut s, &moves);
        assert_eq!(
            s.nodes[&id(1)].position,
            spot,
            "{kind:?} moved a pinned topic"
        );
        let child = s.nodes[&id(2)].position;
        assert!(
            (child.y - spot.y).abs() < 1e-6 || (child.x - spot.x).abs() < 1e-6,
            "{kind:?}: subtree follows the pinned topic: {child:?}"
        );
        if !matches!(kind, LayoutKind::TreeDown | LayoutKind::OrgChart) {
            assert!(
                child.x < spot.x,
                "{kind:?}: left of its parent, the subtree grows left"
            );
        }
        // Siblings close the gap and still do not overlap each other.
        let (rb, rc) = (rect(&s, &map, id(3)), rect(&s, &map, id(4)));
        assert!(!overlap(&rb, &rc), "{kind:?}");
        assert!(
            arrange(&s, kind, &map).is_empty(),
            "{kind:?} is not stable with pins"
        );
    }
    // Free layout leaves everything alone.
    assert!(arrange(&sheet, LayoutKind::Free, &map).is_empty());
}

#[test]
fn routes_respect_anchors() {
    let from = Rect {
        x: 0.0,
        y: 0.0,
        w: 60.0,
        h: 30.0,
    };
    let to = Rect {
        x: 300.0,
        y: 0.0,
        w: 60.0,
        h: 30.0,
    };
    let path = route_orthogonal_anchored(&from, &to, &[], Some(Anchor::Top), Some(Anchor::Bottom));
    assert_eq!(path[0], Point::new(30.0, 0.0), "leaves through the top");
    assert_eq!(
        *path.last().unwrap(),
        Point::new(330.0, 30.0),
        "enters through the bottom"
    );
    segments_ok(&path, &[from, to]).unwrap();
    let centre = route_orthogonal_anchored(&from, &to, &[], Some(Anchor::Center), None);
    assert_eq!(
        centre.len(),
        2,
        "centre anchor behaves like automatic: {centre:?}"
    );
}

/// The realistic map from scripts/layout_gallery.py: 6 branches, 2–3 levels.
fn gallery() -> (Sheet, HashMap<NodeId, NodeSize>) {
    let mut parents = Vec::new();
    let mut next = 1usize;
    for subs in [
        vec![2, 0, 0],
        vec![2, 0, 0],
        vec![0, 2, 0],
        vec![0, 0],
        vec![0, 0],
        vec![0, 3, 0],
    ] {
        let main = next;
        parents.push(0);
        next += 1;
        for leaves in subs {
            let sub = next;
            parents.push(main);
            next += 1;
            for _ in 0..leaves {
                parents.push(sub);
                next += 1;
            }
        }
    }
    let sizes: Vec<(f64, f64)> = (0..next)
        .map(|i| {
            if i == 0 {
                (190.0, 46.0)
            } else {
                (70.0 + (i * 37 % 90) as f64, 30.0)
            }
        })
        .collect();
    build(&parents, &sizes, &vec![false; next])
}

fn bounds(sheet: &Sheet, map: &HashMap<NodeId, NodeSize>) -> (f64, f64) {
    let rects: Vec<Rect> = sheet.nodes.keys().map(|&id| rect(sheet, map, id)).collect();
    let x0 = rects.iter().map(|r| r.x).fold(f64::MAX, f64::min);
    let x1 = rects.iter().map(|r| r.x + r.w).fold(f64::MIN, f64::max);
    let y0 = rects.iter().map(|r| r.y).fold(f64::MAX, f64::min);
    let y1 = rects.iter().map(|r| r.y + r.h).fold(f64::MIN, f64::max);
    (x1 - x0, y1 - y0)
}

#[test]
fn layouts_stay_compact_enough_to_read() {
    let size = |kind| {
        let (mut s, map) = gallery();
        let moves = arrange(&s, kind, &map);
        apply_moves(&mut s, &moves);
        bounds(&s, &map)
    };
    let (mw, mh) = size(LayoutKind::Mindmap);
    for kind in KINDS {
        let (w, h) = size(kind);
        println!("{kind:?}: {w:.0} × {h:.0}");
        assert!(
            w * h <= 2.5 * mw * mh,
            "{kind:?} needs {:.1}× the area of the mind map",
            w * h / (mw * mh)
        );
    }
    let (dw, _) = size(LayoutKind::TreeDown);
    assert!(dw <= 1.6 * mw.max(mh), "tree down is {dw:.0} wide");
}

/// The UI draws each bone from the main topic's centre with the same slant
/// as the layout; causes must end right at their bone, and bones without
/// causes must still be real bones. A very wide main topic is the hard case.
#[test]
fn fishbone_causes_sit_on_the_drawn_bone() {
    // 0 root; 1 wide main with 2 causes; 4 main without causes; 5 main with 1 cause.
    let parents = [0, 0, 1, 1, 0, 0, 5];
    let sizes = [
        (180.0, 46.0),
        (420.0, 30.0),
        (90.0, 30.0),
        (120.0, 30.0),
        (80.0, 30.0),
        (100.0, 30.0),
        (70.0, 30.0),
    ];
    let (mut s, map) = build(&parents[1..], &sizes, &[false; 7]);
    let moves = arrange(&s, LayoutKind::Fishbone, &map);
    apply_moves(&mut s, &moves);
    let r = |i: usize| rect(&s, &map, NodeId(Uuid::from_u128(i as u128 + 1)));
    let spine = r(0).y + r(0).h / 2.0;
    for (main, causes) in [(1usize, vec![2usize, 3]), (4, vec![]), (5, vec![6])] {
        let m = r(main);
        let above = m.y + m.h / 2.0 < spine;
        let edge = if above { m.y + m.h } else { m.y };
        let len = (spine - edge).abs() - 8.0;
        assert!(
            len >= arrange::FISH_MIN_BONE - 1e-6,
            "bone of {main} is a stub: {len}"
        );
        let (fx, tx) = (m.x + m.w / 2.0, m.x + m.w / 2.0 + len * 0.45 + 20.0);
        assert!(tx < r(0).x, "bone of {main} ends inside the head");
        for c in causes {
            let cr = r(c);
            let y = cr.y + cr.h / 2.0;
            let bone = fx + (y - edge) / (spine - edge) * (tx - fx);
            assert!(
                (cr.x + cr.w + 10.0 - bone).abs() < 1.0,
                "cause {c} is {} off its bone",
                cr.x + cr.w + 10.0 - bone
            );
        }
    }
}

// ---------- topics never lie on each other ----------

const NONE: &dyn Fn(&str) -> bool = &|_| false;

fn nid(i: u128) -> NodeId {
    NodeId(Uuid::from_u128(i))
}

/// Pairs of visible topics whose boxes overlap.
fn clashes(sheet: &Sheet, sizes: &HashMap<NodeId, NodeSize>) -> Vec<(NodeId, NodeId)> {
    let ids: Vec<NodeId> = visible(sheet)
        .into_iter()
        .filter(|id| sizes.contains_key(id))
        .collect();
    let mut out = Vec::new();
    for (i, &a) in ids.iter().enumerate() {
        for &b in &ids[i + 1..] {
            if overlap(&rect(sheet, sizes, a), &rect(sheet, sizes, b)) {
                out.push((a, b));
            }
        }
    }
    out
}

/// A central topic with three children, laid out as a mind map.
fn central() -> (Sheet, HashMap<NodeId, NodeSize>) {
    let (mut sheet, map) = build(
        &[0, 0, 0],
        &[(160.0, 50.0), (100.0, 30.0), (100.0, 30.0), (100.0, 30.0)],
        &[],
    );
    let moves = arrange(&sheet, LayoutKind::Mindmap, &map);
    apply_moves(&mut sheet, &moves);
    (sheet, map)
}

fn add_root(
    sheet: &mut Sheet,
    map: &mut HashMap<NodeId, NodeSize>,
    id: NodeId,
    at: Point,
    size: (f64, f64),
) {
    sheet.nodes.insert(id, Node::new(id, None, "frei", at));
    sheet.roots.push(id);
    map.insert(
        id,
        NodeSize {
            w: size.0,
            h: size.1,
            margin: 8.0,
        },
    );
}

#[test]
fn a_floating_topic_on_the_tree_moves_to_the_nearest_free_place() {
    let (mut sheet, mut map) = central();
    let before = sheet.clone();
    let child = sheet.nodes[&sheet.roots[0]].children[0];
    let at = sheet.nodes[&child].position;
    add_root(
        &mut sheet,
        &mut map,
        nid(500),
        Point::new(at.x + 10.0, at.y + 5.0),
        (90.0, 30.0),
    );
    assert!(!clashes(&sheet, &map).is_empty());
    let moves = arrange_separated(&sheet, LayoutKind::Mindmap, &map, &[], NONE);
    apply_moves(&mut sheet, &moves);
    assert!(
        clashes(&sheet, &map).is_empty(),
        "{:?}",
        clashes(&sheet, &map)
    );
    // The central tree stays; only the floating topic moved, and not far.
    for id in before.nodes.keys() {
        assert_eq!(sheet.nodes[id].position, before.nodes[id].position);
    }
    let p = sheet.nodes[&nid(500)].position;
    let moved = ((p.x - at.x - 10.0).powi(2) + (p.y - at.y - 5.0).powi(2)).sqrt();
    assert!(moved < 60.0, "moved {moved}");
    // Nothing to do the second time.
    assert!(arrange_separated(&sheet, LayoutKind::Mindmap, &map, &[], NONE).is_empty());
}

#[test]
fn a_new_branch_pushes_a_floating_topic_away() {
    let (mut sheet, mut map) = central();
    let root = sheet.roots[0];
    // A floating topic just below the lowest child on the right.
    let lowest = sheet.nodes[&root]
        .children
        .iter()
        .map(|c| sheet.nodes[c].position)
        .filter(|p| p.x > 0.0)
        .fold(
            Point::new(0.0, f64::MIN),
            |a, p| if p.y > a.y { p } else { a },
        );
    add_root(
        &mut sheet,
        &mut map,
        nid(500),
        Point::new(lowest.x, lowest.y + 46.0),
        (100.0, 30.0),
    );
    assert!(arrange_separated(&sheet, LayoutKind::Mindmap, &map, &[], NONE).is_empty());
    // New children make the band of the tree grow into the floating topic.
    for i in 0..4 {
        let id = nid(600 + i);
        sheet
            .nodes
            .insert(id, Node::new(id, Some(root), "neu", Point::default()));
        sheet.nodes.get_mut(&root).unwrap().children.push(id);
        map.insert(
            id,
            NodeSize {
                w: 100.0,
                h: 30.0,
                margin: 8.0,
            },
        );
    }
    let moves = arrange_separated(&sheet, LayoutKind::Mindmap, &map, &[nid(603)], NONE);
    apply_moves(&mut sheet, &moves);
    assert!(
        clashes(&sheet, &map).is_empty(),
        "{:?}",
        clashes(&sheet, &map)
    );
    let plain = arrange(&sheet, LayoutKind::Mindmap, &map);
    assert!(
        plain.iter().all(|m| m.node == nid(500)),
        "the tree itself is arranged as without separation"
    );
}

#[test]
fn a_pinned_branch_dropped_on_the_tree_gives_way() {
    let (mut sheet, map) = central();
    let root = sheet.roots[0];
    let kids = sheet.nodes[&root].children.clone();
    // Drop the first child on the second one and pin it there.
    let target = sheet.nodes[&kids[1]].position;
    let n = sheet.nodes.get_mut(&kids[0]).unwrap();
    n.pinned = true;
    n.position = Point::new(target.x + 4.0, target.y + 3.0);
    let moves = arrange_separated(&sheet, LayoutKind::Mindmap, &map, &[kids[0]], NONE);
    apply_moves(&mut sheet, &moves);
    assert!(
        clashes(&sheet, &map).is_empty(),
        "{:?}",
        clashes(&sheet, &map)
    );
    let p = sheet.nodes[&kids[0]].position;
    assert!(
        (p.x - target.x).abs() + (p.y - target.y).abs() < 80.0,
        "lands next to where it was dropped: {p:?}"
    );
    assert!(arrange_separated(&sheet, LayoutKind::Mindmap, &map, &[], NONE).is_empty());
}

#[test]
fn the_block_moved_last_gives_way() {
    for (moved, still) in [(nid(500), nid(501)), (nid(501), nid(500))] {
        let (mut sheet, mut map) = central();
        add_root(
            &mut sheet,
            &mut map,
            nid(500),
            Point::new(0.0, 400.0),
            (120.0, 40.0),
        );
        add_root(
            &mut sheet,
            &mut map,
            nid(501),
            Point::new(20.0, 410.0),
            (120.0, 40.0),
        );
        let before = sheet.nodes[&still].position;
        let moves = arrange_separated(&sheet, LayoutKind::Mindmap, &map, &[moved], NONE);
        apply_moves(&mut sheet, &moves);
        assert!(clashes(&sheet, &map).is_empty());
        assert_eq!(
            sheet.nodes[&still].position, before,
            "{still:?} stays, {moved:?} gives way"
        );
    }
}

#[test]
fn free_sheets_shift_only_what_was_just_moved() {
    let (mut sheet, mut map) = central();
    add_root(
        &mut sheet,
        &mut map,
        nid(500),
        Point::new(0.0, 300.0),
        (120.0, 40.0),
    );
    // Old content that overlaps stays as the user left it.
    add_root(
        &mut sheet,
        &mut map,
        nid(501),
        Point::new(30.0, 310.0),
        (120.0, 40.0),
    );
    assert!(arrange_separated(&sheet, LayoutKind::Free, &map, &[], NONE).is_empty());
    // A topic dropped on the central one moves aside; nothing else moves.
    let c = sheet.nodes[&sheet.roots[0]].position;
    add_root(
        &mut sheet,
        &mut map,
        nid(502),
        Point::new(c.x + 5.0, c.y),
        (80.0, 30.0),
    );
    let moves = arrange_separated(&sheet, LayoutKind::Free, &map, &[nid(502)], NONE);
    assert_eq!(moves.len(), 1);
    assert_eq!(moves[0].node, nid(502));
    apply_moves(&mut sheet, &moves);
    let r = rect(&sheet, &map, nid(502));
    for id in visible(&sheet).into_iter().filter(|&id| id != nid(502)) {
        assert!(!overlap(&r, &rect(&sheet, &map, id)));
    }
}

#[test]
fn pools_and_groups_may_hold_topics() {
    let (mut sheet, mut map) = central();
    let c = sheet.nodes[&sheet.roots[0]].position;
    add_root(&mut sheet, &mut map, nid(500), c, (900.0, 500.0));
    sheet.nodes.get_mut(&nid(500)).unwrap().kind = Some("bpmn.pool".into());
    let pool = |k: &str| k == "bpmn.pool";
    assert!(arrange_separated(&sheet, LayoutKind::Mindmap, &map, &[nid(500)], &pool).is_empty());
    // Without telling it is a container, the pool would be pushed away.
    assert!(!arrange_separated(&sheet, LayoutKind::Mindmap, &map, &[nid(500)], NONE).is_empty());
}

#[test]
fn connected_diagram_elements_move_together() {
    let (mut sheet, mut map) = central();
    let c = sheet.nodes[&sheet.roots[0]].position;
    add_root(
        &mut sheet,
        &mut map,
        nid(500),
        Point::new(c.x, c.y + 10.0),
        (100.0, 60.0),
    );
    add_root(
        &mut sheet,
        &mut map,
        nid(501),
        Point::new(c.x + 400.0, c.y + 300.0),
        (100.0, 60.0),
    );
    for id in [nid(500), nid(501)] {
        sheet.nodes.get_mut(&id).unwrap().kind = Some("bpmn.task".into());
    }
    let e = EdgeId(Uuid::from_u128(700));
    sheet
        .edges
        .insert(e, Edge::new(e, nid(500), nid(501), String::new()));
    let (a, b) = (
        sheet.nodes[&nid(500)].position,
        sheet.nodes[&nid(501)].position,
    );
    let moves = arrange_separated(&sheet, LayoutKind::Mindmap, &map, &[], NONE);
    apply_moves(&mut sheet, &moves);
    assert!(clashes(&sheet, &map).is_empty());
    let (a2, b2) = (
        sheet.nodes[&nid(500)].position,
        sheet.nodes[&nid(501)].position,
    );
    assert!(a2 != a, "the element on the tree moved");
    assert!(
        ((a2.x - a.x) - (b2.x - b.x)).abs() < 1e-9 && ((a2.y - a.y) - (b2.y - b.y)).abs() < 1e-9,
        "both by the same amount"
    );
}

#[test]
fn other_sheet_kinds_are_left_alone() {
    let (mut sheet, mut map) = central();
    sheet.kind = SheetKind::Bpmn;
    let c = sheet.nodes[&sheet.roots[0]].position;
    add_root(&mut sheet, &mut map, nid(500), c, (90.0, 30.0));
    assert!(arrange_separated(&sheet, LayoutKind::Free, &map, &[nid(500)], NONE).is_empty());
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(150))]

    #[test]
    fn no_topic_lies_on_another_after_separation(
        parents in proptest::collection::vec(0usize..1000, 0..30),
        sizes in proptest::collection::vec((20.0..220.0f64, 18.0..80.0f64), 31),
        floating in proptest::collection::vec((-400.0..400.0f64, -300.0..300.0f64, 30.0..160.0f64, 20.0..60.0f64), 0..6),
        pinned in proptest::collection::vec((0usize..1000, -300.0..300.0f64, -300.0..300.0f64), 0..4),
        kind_index in 0usize..7,
        last_floating in proptest::bool::ANY,
    ) {
        let kind = KINDS[kind_index];
        let (mut sheet, mut map) = build(&parents, &sizes, &[]);
        let moves = arrange(&sheet, kind, &map);
        apply_moves(&mut sheet, &moves);
        for (i, &(x, y, w, h)) in floating.iter().enumerate() {
            add_root(&mut sheet, &mut map, nid(5000 + i as u128), Point::new(x, y), (w, h));
        }
        let n = parents.len();
        for &(i, x, y) in &pinned {
            if n == 0 { break; }
            let id = NodeId(Uuid::from_u128((i % n) as u128 + 2));
            let node = sheet.nodes.get_mut(&id).unwrap();
            node.pinned = true;
            node.position = Point::new(x, y);
        }
        let last: Vec<NodeId> = if last_floating && !floating.is_empty() { vec![nid(5000)] } else { vec![] };
        let moves = arrange_separated(&sheet, kind, &map, &last, NONE);
        apply_moves(&mut sheet, &moves);
        let clash = clashes(&sheet, &map);
        prop_assert!(clash.is_empty(), "{:?}: {:?}", kind, clash);
        prop_assert!(arrange_separated(&sheet, kind, &map, &[], NONE).is_empty(), "{:?} is not stable", kind);
    }
}

/// Regression: a sheet without topics crashed the app (index into an empty
/// list of blocks) when a change asked for its layout.
#[test]
fn a_sheet_without_topics_is_no_problem() {
    let sheet = Sheet::new(SheetId(Uuid::from_u128(1)), "leer", SheetKind::Mindmap);
    let map = HashMap::new();
    for kind in KINDS.into_iter().chain([LayoutKind::Free]) {
        assert!(arrange_separated(&sheet, kind, &map, &[], NONE).is_empty());
        assert!(arrange_separated(&sheet, kind, &map, &[nid(5)], NONE).is_empty());
    }
}
