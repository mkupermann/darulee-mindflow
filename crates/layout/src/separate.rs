//! Keeps topics of a mind map from lying on top of each other. Lines may
//! cross topics and each other; boxes may not.
//!
//! An automatic arrangement already keeps the topics of one tree apart. What
//! it does not see are blocks it places independently: floating topics with
//! their branches, and branches the user pinned somewhere by dragging. Each
//! such block moves as a whole to the nearest place where none of its topics
//! touches a topic of another block. The central tree never moves; blocks the
//! user has just moved or created give way last, so a branch dropped on
//! another one is the one that shifts.
//!
//! On a sheet without automatic arrangement only the topics just moved or
//! created are shifted; everything else stays where the user put it, even
//! where older content overlaps.

use std::cmp::Ordering;
use std::collections::{BTreeMap, BinaryHeap, HashMap, HashSet};

use mindmap_core::{LayoutKind, NodeId, Point, Sheet, SheetKind};

use crate::NodeSize;

/// Box by its edges.
#[derive(Debug, Clone, Copy)]
struct Box4 {
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
}

impl Box4 {
    fn shifted(self, dx: f64, dy: f64) -> Self {
        Self {
            x0: self.x0 + dx,
            y0: self.y0 + dy,
            x1: self.x1 + dx,
            y1: self.y1 + dy,
        }
    }

    fn overlaps(&self, o: &Box4) -> bool {
        self.x0 < o.x1 - EPS && o.x0 < self.x1 - EPS && self.y0 < o.y1 - EPS && o.y0 < self.y1 - EPS
    }
}

const EPS: f64 = 1e-6;
/// Shifts end a little beyond the edge they aim for, against rounding.
const NUDGE: f64 = 0.01;
const CELL: f64 = 256.0;
/// Candidate places looked at before giving up on the nearest one.
const MAX_TRIES: usize = 4000;

/// Boxes already placed, found by a coarse grid.
#[derive(Default)]
struct Placed {
    boxes: Vec<Box4>,
    cells: HashMap<(i64, i64), Vec<usize>>,
}

impl Placed {
    fn cells_of(b: &Box4) -> impl Iterator<Item = (i64, i64)> {
        let (cx0, cy0) = ((b.x0 / CELL).floor() as i64, (b.y0 / CELL).floor() as i64);
        let (cx1, cy1) = ((b.x1 / CELL).floor() as i64, (b.y1 / CELL).floor() as i64);
        (cx0..=cx1).flat_map(move |x| (cy0..=cy1).map(move |y| (x, y)))
    }

    fn add(&mut self, b: Box4) {
        let i = self.boxes.len();
        self.boxes.push(b);
        for c in Self::cells_of(&b) {
            self.cells.entry(c).or_default().push(i);
        }
    }

    /// Placed boxes that `b` overlaps.
    fn hits(&self, b: &Box4, out: &mut Vec<Box4>) {
        let mut seen = HashSet::new();
        for c in Self::cells_of(b) {
            for &i in self.cells.get(&c).into_iter().flatten() {
                if seen.insert(i) && self.boxes[i].overlaps(b) {
                    out.push(self.boxes[i]);
                }
            }
        }
    }

    fn right_edge(&self) -> f64 {
        self.boxes
            .iter()
            .map(|b| b.x1)
            .fold(f64::NEG_INFINITY, f64::max)
    }
}

/// A shift to try, ordered by its length (shortest first in the heap).
#[derive(PartialEq)]
struct Try(f64, f64, f64);

impl Eq for Try {}

impl Ord for Try {
    fn cmp(&self, o: &Self) -> Ordering {
        o.0.total_cmp(&self.0)
    }
}

impl PartialOrd for Try {
    fn partial_cmp(&self, o: &Self) -> Option<Ordering> {
        Some(self.cmp(o))
    }
}

/// The shortest shift that puts all `boxes` clear of `placed`. Every shift
/// tried ends one box right at the edge of a box it hit, so the result is
/// the nearest free place in the four directions and their combinations.
fn nearest_free(boxes: &[Box4], placed: &Placed) -> (f64, f64) {
    let mut heap = BinaryHeap::from([Try(0.0, 0.0, 0.0)]);
    let mut seen = HashSet::new();
    let mut hits = Vec::new();
    for _ in 0..MAX_TRIES {
        let Some(Try(_, dx, dy)) = heap.pop() else {
            break;
        };
        if !seen.insert(((dx * 4.0).round() as i64, (dy * 4.0).round() as i64)) {
            continue;
        }
        let mut free = true;
        for b in boxes {
            let s = b.shifted(dx, dy);
            hits.clear();
            placed.hits(&s, &mut hits);
            for o in hits.iter().take(16) {
                free = false;
                for (ndx, ndy) in [
                    (dx + o.x1 - s.x0 + NUDGE, dy),
                    (dx - (s.x1 - o.x0) - NUDGE, dy),
                    (dx, dy + o.y1 - s.y0 + NUDGE),
                    (dx, dy - (s.y1 - o.y0) - NUDGE),
                ] {
                    heap.push(Try(ndx * ndx + ndy * ndy, ndx, ndy));
                }
            }
        }
        if free {
            return (dx, dy);
        }
    }
    // Hemmed in on all sides: to the right of everything.
    let left = boxes.iter().map(|b| b.x0).fold(f64::INFINITY, f64::min);
    (placed.right_edge() - left + NUDGE, 0.0)
}

/// Moves blocks of topics apart. `pos` holds the positions after the
/// arrangement (topics it did not move are read from the sheet); shifted
/// positions are written back into it. `last` names the topics just moved or
/// created; `container` tells diagram elements that hold others (pools,
/// groups), which are neither obstacles nor moved.
pub(crate) fn separate(
    sheet: &Sheet,
    kind: LayoutKind,
    sizes: &HashMap<NodeId, NodeSize>,
    pos: &mut BTreeMap<NodeId, Point>,
    last: &[NodeId],
    container: &dyn Fn(&str) -> bool,
) -> bool {
    if sheet.kind != SheetKind::Mindmap {
        return false;
    }
    let at = |pos: &BTreeMap<NodeId, Point>, id: NodeId| {
        pos.get(&id).copied().unwrap_or(sheet.nodes[&id].position)
    };
    let solid = |id: NodeId| {
        sizes.contains_key(&id) && !sheet.nodes[&id].kind.as_deref().is_some_and(container)
    };
    let boxes = |pos: &BTreeMap<NodeId, Point>, ids: &[NodeId]| -> Vec<Box4> {
        ids.iter()
            .filter(|&&id| solid(id))
            .map(|&id| {
                let p = at(pos, id);
                let s = sizes[&id];
                let (hw, hh) = (s.w / 2.0 + s.margin / 2.0, s.h / 2.0 + s.margin / 2.0);
                Box4 {
                    x0: p.x - hw,
                    y0: p.y - hh,
                    x1: p.x + hw,
                    y1: p.y + hh,
                }
            })
            .collect()
    };
    let last: HashSet<NodeId> = last
        .iter()
        .copied()
        .filter(|id| sheet.nodes.contains_key(id))
        .collect();

    // Blocks: what moves together. Visible topics only.
    let mut blocks: Vec<Vec<NodeId>> = Vec::new();
    if kind == LayoutKind::Free {
        let mut visible = Vec::new();
        let mut stack = sheet.roots.clone();
        while let Some(id) = stack.pop() {
            let Some(n) = sheet.nodes.get(&id) else {
                continue;
            };
            visible.push(id);
            if !n.collapsed {
                stack.extend(&n.children);
            }
        }
        let (moved, rest): (Vec<_>, Vec<_>) = visible.into_iter().partition(|id| last.contains(id));
        if moved.iter().all(|&id| !solid(id)) {
            return false;
        }
        blocks.push(rest);
        blocks.push(moved);
    } else {
        // Each root and each pinned topic anchors a block: itself and what the
        // arrangement places around it, up to the next pinned topic.
        let mut anchors: Vec<NodeId> = sheet.roots.clone();
        let mut i = 0;
        while i < anchors.len() {
            let mut block = Vec::new();
            let mut stack = vec![anchors[i]];
            while let Some(id) = stack.pop() {
                let Some(n) = sheet.nodes.get(&id) else {
                    continue;
                };
                block.push(id);
                if n.collapsed {
                    continue;
                }
                for &c in &n.children {
                    if sheet.nodes.get(&c).is_some_and(|c| c.pinned) {
                        anchors.push(c);
                    } else {
                        stack.push(c);
                    }
                }
            }
            blocks.push(block);
            i += 1;
        }
        // Elements of a diagram drawn on the mind map stay together when
        // they are connected: their connections would get tangled otherwise.
        let block_of: HashMap<NodeId, usize> = blocks
            .iter()
            .enumerate()
            .flat_map(|(b, ids)| ids.iter().map(move |&id| (id, b)))
            .collect();
        let mut parent: Vec<usize> = (0..blocks.len()).collect();
        fn root(p: &mut [usize], mut i: usize) -> usize {
            while p[i] != i {
                p[i] = p[p[i]];
                i = p[i];
            }
            i
        }
        for e in sheet.edges.values() {
            let notation = |id: &NodeId| sheet.nodes.get(id).is_some_and(|n| n.kind.is_some());
            if !(notation(&e.source) && notation(&e.target)) {
                continue;
            }
            if let (Some(&a), Some(&b)) = (block_of.get(&e.source), block_of.get(&e.target)) {
                let (ra, rb) = (root(&mut parent, a), root(&mut parent, b));
                if ra != rb {
                    // The lower index keeps the place in the order (the central tree is 0).
                    let (keep, join) = if ra < rb { (ra, rb) } else { (rb, ra) };
                    parent[join] = keep;
                }
            }
        }
        let mut merged: BTreeMap<usize, Vec<NodeId>> = BTreeMap::new();
        for (b, ids) in blocks.into_iter().enumerate() {
            let r = root(&mut parent, b);
            merged.entry(r).or_default().extend(ids);
        }
        blocks = merged.into_values().collect();
        // A sheet without topics has nothing to keep apart.
        if blocks.is_empty() {
            return false;
        }
        // The central tree first; then the others, those just moved or
        // created last.
        let central = blocks.remove(0);
        let (moved, still): (Vec<_>, Vec<_>) = blocks
            .into_iter()
            .partition(|b| b.iter().any(|id| last.contains(id)));
        blocks = std::iter::once(central).chain(still).chain(moved).collect();
    }

    let mut placed = Placed::default();
    let mut shifted = false;
    for (i, block) in blocks.iter().enumerate() {
        let own = boxes(pos, block);
        if i > 0 && !own.is_empty() {
            let (dx, dy) = nearest_free(&own, &placed);
            if dx != 0.0 || dy != 0.0 {
                shifted = true;
                for &id in block {
                    let p = at(pos, id);
                    pos.insert(id, Point::new(p.x + dx, p.y + dy));
                }
            }
            for b in own {
                placed.add(b.shifted(dx, dy));
            }
        } else {
            for b in own {
                placed.add(b);
            }
        }
    }
    shifted
}
