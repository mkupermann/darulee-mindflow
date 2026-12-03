//! Automatic arrangements. Every root keeps its position; its descendants are
//! placed around it. Subtrees get disjoint bands (or wedges), which guarantees
//! that no two nodes overlap, including their margins.

use std::collections::{BTreeMap, HashMap};
use std::f64::consts::PI;

use mindmap_core::{LayoutKind, NodeId, NodeMove, Point, Sheet};

use crate::NodeSize;

/// Horizontal distance between a parent's edge and its children's edges.
pub const LEVEL_GAP_X: f64 = 64.0;
/// Vertical distance between a parent and its children in top-down layouts.
pub const LEVEL_GAP_Y: f64 = 48.0;
/// Space between the central topic and the main branches in radial layouts.
pub const RING_GAP: f64 = 40.0;
/// Shortest bone from a main topic to the fishbone spine.
pub const FISH_MIN_BONE: f64 = 90.0;
/// Stacked leaf columns in top-down layouts: indent from the connecting line
/// and gap below the parent.
pub const STACK_INDENT: f64 = 22.0;
pub const STACK_GAP_Y: f64 = 22.0;

struct Ctx<'a> {
    sheet: &'a Sheet,
    sizes: &'a HashMap<NodeId, NodeSize>,
    out: BTreeMap<NodeId, Point>,
}

impl Ctx<'_> {
    fn size(&self, id: NodeId) -> NodeSize {
        self.sizes.get(&id).copied().unwrap_or_default()
    }

    /// Shown children (none for collapsed nodes) that the layout places;
    /// pinned children keep their own position and are handled separately.
    fn kids(&self, id: NodeId) -> Vec<NodeId> {
        match self.sheet.nodes.get(&id) {
            Some(n) if !n.collapsed => n
                .children
                .iter()
                .copied()
                .filter(|c| !self.sheet.nodes.get(c).is_some_and(|c| c.pinned))
                .collect(),
            _ => Vec::new(),
        }
    }

    /// Pinned nodes in the shown tree, parents before children.
    fn pinned(&self, roots: &[NodeId]) -> Vec<NodeId> {
        let mut out = Vec::new();
        let mut queue: std::collections::VecDeque<NodeId> = roots.iter().copied().collect();
        while let Some(id) = queue.pop_front() {
            let Some(n) = self.sheet.nodes.get(&id) else {
                continue;
            };
            if n.pinned && n.parent.is_some() {
                out.push(id);
            }
            if !n.collapsed {
                queue.extend(&n.children);
            }
        }
        out
    }

    /// A pinned node stays where it was put; its subtree is arranged around
    /// it, growing away from its parent.
    fn arrange_pinned(&mut self, id: NodeId, vertical: bool) {
        let p = self.pos(id);
        let parent = self.sheet.nodes[&id].parent.map(|q| self.pos(q));
        if vertical {
            self.place_children_v(id, p.x);
        } else {
            let dir = match parent {
                Some(q) if p.x < q.x => -1.0,
                _ => 1.0,
            };
            let kids = self.kids(id);
            self.place_children_h(id, &kids, dir, p.y);
        }
    }

    fn pos(&self, id: NodeId) -> Point {
        self.out
            .get(&id)
            .copied()
            .unwrap_or_else(|| self.sheet.nodes[&id].position)
    }

    // ---- horizontal trees -------------------------------------------------

    /// Height of the band a subtree needs.
    fn band_h(&self, id: NodeId) -> f64 {
        let s = self.size(id);
        let own = s.h + 2.0 * s.margin;
        let kids: f64 = self.kids(id).into_iter().map(|c| self.band_h(c)).sum();
        own.max(kids)
    }

    /// Width of a subtree laid out horizontally.
    fn width_h(&self, id: NodeId) -> f64 {
        let s = self.size(id);
        let kids = self
            .kids(id)
            .into_iter()
            .map(|c| self.width_h(c))
            .fold(0.0, f64::max);
        if kids > 0.0 {
            s.w + LEVEL_GAP_X + kids
        } else {
            s.w
        }
    }

    /// Places `children` of `parent` towards `dir` (+1 right, -1 left),
    /// stacked in a band centred on `center_y`.
    fn place_children_h(&mut self, parent: NodeId, children: &[NodeId], dir: f64, center_y: f64) {
        let p = self.pos(parent);
        let pw = self.size(parent).w;
        let total: f64 = children.iter().map(|&c| self.band_h(c)).sum();
        let mut top = center_y - total / 2.0;
        for &c in children {
            let band = self.band_h(c);
            let cw = self.size(c).w;
            let x = p.x + dir * (pw / 2.0 + LEVEL_GAP_X + cw / 2.0);
            self.out.insert(c, Point::new(x, top + band / 2.0));
            let kids = self.kids(c);
            self.place_children_h(c, &kids, dir, top + band / 2.0);
            top += band;
        }
    }

    // ---- vertical trees ---------------------------------------------------

    /// Width of the indented list below `id` (its descendants, each level
    /// indented by `STACK_INDENT`), not counting `id` itself.
    fn list_w(&self, id: NodeId) -> f64 {
        self.kids(id)
            .into_iter()
            .map(|c| self.size(c).w.max(STACK_INDENT + self.list_w(c)))
            .fold(0.0, f64::max)
    }

    /// Band of a main branch in top-down layouts: the topic plus its list.
    fn band_w(&self, id: NodeId) -> f64 {
        let s = self.size(id);
        let list = if self.kids(id).is_empty() {
            0.0
        } else {
            STACK_INDENT + self.list_w(id)
        };
        s.w.max(list) + 2.0 * s.margin
    }

    /// Places the descendants of `id` as an indented list starting below it;
    /// returns the bottom of the list. Lines run down the left side.
    fn place_list(&mut self, id: NodeId, mut y: f64) -> f64 {
        let p = self.pos(id);
        let left = p.x - self.size(id).w / 2.0 + STACK_INDENT;
        for c in self.kids(id) {
            let s = self.size(c);
            let cy = y + s.margin + s.h / 2.0;
            self.out.insert(c, Point::new(left + s.w / 2.0, cy));
            y = self.place_list(c, cy + s.h / 2.0 + s.margin);
        }
        y
    }

    /// Top-down trees: main branches side by side under their root, each
    /// with its descendants as an indented list (compact, like an org chart).
    fn place_children_v(&mut self, parent: NodeId, center_x: f64) {
        let p = self.pos(parent);
        let ph = self.size(parent).h;
        let children = self.kids(parent);
        let total: f64 = children.iter().map(|&c| self.band_w(c)).sum();
        let mut left = center_x - total / 2.0;
        for c in children {
            let band = self.band_w(c);
            let s = self.size(c);
            let y = p.y + ph / 2.0 + LEVEL_GAP_Y + s.h / 2.0;
            // Left-aligned in its band, so the list below has room to the right.
            self.out
                .insert(c, Point::new(left + s.margin + s.w / 2.0, y));
            self.place_list(c, y + s.h / 2.0 + STACK_GAP_Y - s.margin.min(STACK_GAP_Y));
            left += band;
        }
    }

    /// How many leading branches lie right of the root at present, if the
    /// branches are arranged as "first some right, then the rest left".
    fn present_split(&self, root: NodeId, kids: &[NodeId]) -> Option<usize> {
        let x = self.sheet.nodes.get(&root)?.position.x;
        let right = |id: &NodeId| self.sheet.nodes.get(id).is_some_and(|n| n.position.x > x);
        let split = kids.iter().take_while(|id| right(id)).count();
        kids[split..].iter().all(|id| !right(id)).then_some(split)
    }

    // ---- arrangements per root -------------------------------------------

    fn mindmap(&mut self, root: NodeId) {
        let kids = self.kids(root);
        let bands: Vec<f64> = kids.iter().map(|&c| self.band_h(c)).collect();
        let total: f64 = bands.iter().sum();
        // The first `split` branches go right, chosen to balance both sides.
        // On a tie the right side gets more, so a single branch grows right.
        let mut split = 0;
        let mut best = f64::INFINITY;
        let prefix = std::iter::once(0.0).chain(bands.iter().scan(0.0, |acc, b| {
            *acc += b;
            Some(*acc)
        }));
        for (k, acc) in prefix.enumerate() {
            let diff = (2.0 * acc - total).abs();
            if diff <= best + 1e-9 {
                best = diff;
                split = k;
            }
        }
        // Branches keep the side they are on. Balancing again after every small
        // change would make a branch jump to the other side because a topic
        // somewhere grew by a line. The present split gives way only when it
        // is clearly lopsided (worse than the best one by 30 % of the height).
        if kids.len() > 1
            && let Some(present) = self.present_split(root, &kids)
        {
            let acc: f64 = bands[..present].iter().sum();
            if (2.0 * acc - total).abs() <= best + 0.3 * total {
                split = present;
            }
        }
        let y = self.pos(root).y;
        let (right, left) = kids.split_at(split);
        self.place_children_h(root, right, 1.0, y);
        self.place_children_h(root, left, -1.0, y);
    }

    fn tree_right(&mut self, root: NodeId) {
        let kids = self.kids(root);
        let y = self.pos(root).y;
        self.place_children_h(root, &kids, 1.0, y);
    }

    fn tree_down(&mut self, root: NodeId) {
        let x = self.pos(root).x;
        self.place_children_v(root, x);
    }

    /// Main branches around the central topic; each grows outwards as a
    /// compact tree (right half to the right, left half to the left). The
    /// radius is the smallest that keeps all branches apart.
    fn radial(&mut self, root: NodeId) {
        let c = self.pos(root);
        let rs = self.size(root);
        let mains = self.kids(root);
        if mains.is_empty() {
            return;
        }
        let bands: Vec<f64> = mains.iter().map(|&m| self.band_h(m)).collect();
        let total: f64 = bands.iter().sum();
        // Angle share by branch size, clockwise from 12 o'clock.
        let mut angles = Vec::with_capacity(mains.len());
        let mut acc = 0.0;
        for b in &bands {
            angles.push(-PI / 2.0 + 2.0 * PI * (acc + b / 2.0) / total);
            acc += b;
        }
        let blocks = |r: f64, ctx: &Ctx| -> Vec<(f64, Point, Rect4)> {
            mains
                .iter()
                .zip(&angles)
                .map(|(&m, &a)| {
                    let dir = if a.cos() >= -1e-9 { 1.0 } else { -1.0 };
                    let s = ctx.size(m);
                    let p = Point::new(c.x + r * a.cos(), c.y + r * a.sin());
                    let near = p.x - dir * s.w / 2.0;
                    let far = near + dir * ctx.width_h(m);
                    let band = ctx.band_h(m);
                    let rect = Rect4 {
                        x0: near.min(far) - s.margin,
                        x1: near.max(far) + s.margin,
                        y0: p.y - band / 2.0,
                        y1: p.y + band / 2.0,
                    };
                    (dir, p, rect)
                })
                .collect()
        };
        let root_rect = Rect4 {
            x0: c.x - rs.w / 2.0 - RING_GAP,
            x1: c.x + rs.w / 2.0 + RING_GAP,
            y0: c.y - rs.h / 2.0 - RING_GAP,
            y1: c.y + rs.h / 2.0 + RING_GAP,
        };
        let mut r = rs.w.hypot(rs.h) / 2.0 + RING_GAP;
        let mut placed = blocks(r, self);
        for _ in 0..400 {
            let clash = placed.iter().enumerate().any(|(i, (_, _, a))| {
                a.overlaps(&root_rect) || placed[i + 1..].iter().any(|(_, _, b)| a.overlaps(b))
            });
            if !clash {
                break;
            }
            r *= 1.06;
            placed = blocks(r, self);
        }
        for (&m, (dir, p, _)) in mains.iter().zip(placed) {
            self.out.insert(m, p);
            let kids = self.kids(m);
            self.place_children_h(m, &kids, dir, p.y);
        }
    }

    /// Head on the right, spine to the left, main branches as bones above and
    /// below, causes stacked along each bone.
    fn fishbone(&mut self, root: NodeId) {
        let head = self.pos(root);
        let head_w = self.size(root).w;
        let mut cursor = [
            head.x - head_w / 2.0 - 40.0,
            head.x - head_w / 2.0 - 40.0 - 60.0,
        ];
        for (i, main) in self.kids(root).into_iter().enumerate() {
            let side = i % 2; // 0 = above, 1 = below
            let sign = if side == 0 { -1.0 } else { 1.0 };
            let ms = self.size(main);
            let subs = self.kids(main);
            let bands: Vec<f64> = subs.iter().map(|&s| self.band_h(s)).collect();
            // A bone is never a stub, even before it has causes.
            let length = (bands.iter().sum::<f64>() + 24.0).max(FISH_MIN_BONE);
            let slant = length * 0.45 + 20.0;
            // A wide main topic must not reach past its own bone into the
            // previous one: move the whole bone left rather than the topic
            // off its bone (the UI draws the bone from the topic's centre).
            let spine_x = cursor[side].min(cursor[side] + slant - ms.w / 2.0 - ms.margin);

            // Main topic at the outer end of the bone.
            let main_y = head.y + sign * (length + ms.h / 2.0 + ms.margin);
            let main_x = spine_x - slant;
            self.out.insert(main, Point::new(main_x, main_y));
            let mut min_x = main_x - ms.w / 2.0 - ms.margin;

            // Causes from the main topic towards the spine, text left of the bone.
            let mut d = length;
            for (&s, band) in subs.iter().zip(&bands) {
                let mid = d - band / 2.0;
                // The bone runs from the topic's edge (length + margin from the spine).
                let bone_x = spine_x - slant * (mid / (length + ms.margin));
                let sw = self.size(s).w;
                let x = bone_x - 10.0 - sw / 2.0;
                let y = head.y + sign * mid;
                self.out.insert(s, Point::new(x, y));
                let kids = self.kids(s);
                self.place_children_h(s, &kids, -1.0, y);
                min_x = min_x.min(bone_x - 10.0 - self.width_h(s) - self.size(s).margin);
                d -= band;
            }
            cursor[side] = min_x - 32.0;
        }
    }

    /// Central topic on the left, an axis to the right, main topics
    /// alternating above and below it, details stacked away from the axis.
    fn timeline(&mut self, root: NodeId) {
        let start = self.pos(root);
        let root_w = self.size(root).w;
        let first = start.x + root_w / 2.0 + 48.0;
        let mut cursor = [first, first + 90.0];
        for (i, main) in self.kids(root).into_iter().enumerate() {
            let side = i % 2;
            let sign = if side == 0 { -1.0 } else { 1.0 };
            let ms = self.size(main);
            let subs = self.kids(main);
            let indent = 24.0;
            let sub_w = subs.iter().map(|&s| self.width_h(s)).fold(0.0, f64::max);
            let block_w = ms.w.max(indent + sub_w);
            let left = cursor[side];
            let main_y = start.y + sign * (36.0 + ms.h / 2.0 + ms.margin);
            self.out.insert(main, Point::new(left + ms.w / 2.0, main_y));

            let mut edge = main_y + sign * (ms.h / 2.0 + ms.margin);
            for s in subs {
                let band = self.band_h(s);
                let sw = self.size(s).w;
                let y = edge + sign * band / 2.0;
                self.out.insert(s, Point::new(left + indent + sw / 2.0, y));
                let kids = self.kids(s);
                self.place_children_h(s, &kids, 1.0, y);
                edge += sign * band;
            }
            cursor[side] = left + block_w + 2.0 * ms.margin + 32.0;
        }
    }
}

/// New positions for every node that `kind` moves. Positions that do not
/// change are left out; `Free` returns nothing.
pub fn arrange(
    sheet: &Sheet,
    kind: LayoutKind,
    sizes: &HashMap<NodeId, NodeSize>,
) -> Vec<NodeMove> {
    changed(sheet, arranged(sheet, kind, sizes))
}

/// Like [`arrange`], and on mind maps no topic lies on another afterwards:
/// floating topics and pinned branches move to the nearest free place (see
/// `separate`). `last` names the topics just moved or created; `container`
/// tells diagram elements that hold others, which may contain topics.
pub fn arrange_separated(
    sheet: &Sheet,
    kind: LayoutKind,
    sizes: &HashMap<NodeId, NodeSize>,
    last: &[NodeId],
    container: &dyn Fn(&str) -> bool,
) -> Vec<NodeMove> {
    let mut pos = arranged(sheet, kind, sizes);
    if !crate::separate::separate(sheet, kind, sizes, &mut pos, last, container) {
        return changed(sheet, pos);
    }
    // A shift can change the arrangement itself: a pinned branch grows away
    // from its parent, and the parent may just have moved. Arrange and
    // separate again until nothing changes any more.
    let mut work = sheet.clone();
    for _ in 0..6 {
        for (id, p) in &pos {
            if let Some(n) = work.nodes.get_mut(id) {
                n.position = *p;
            }
        }
        pos = arranged(&work, kind, sizes);
        let shifted = crate::separate::separate(&work, kind, sizes, &mut pos, last, container);
        let moved = pos.iter().any(|(id, p)| {
            let old = work.nodes[id].position;
            (old.x - p.x).abs() > 1e-6 || (old.y - p.y).abs() > 1e-6
        });
        if !shifted && !moved {
            break;
        }
    }
    for (id, p) in &pos {
        if let Some(n) = work.nodes.get_mut(id) {
            n.position = *p;
        }
    }
    changed(
        sheet,
        work.nodes.iter().map(|(&id, n)| (id, n.position)).collect(),
    )
}

fn changed(sheet: &Sheet, pos: BTreeMap<NodeId, Point>) -> Vec<NodeMove> {
    pos.into_iter()
        .filter(|(id, p)| {
            let old = sheet.nodes[id].position;
            (old.x - p.x).abs() > 1e-6 || (old.y - p.y).abs() > 1e-6
        })
        .map(|(node, position)| NodeMove { node, position })
        .collect()
}

/// Positions of every node the arrangement places.
fn arranged(
    sheet: &Sheet,
    kind: LayoutKind,
    sizes: &HashMap<NodeId, NodeSize>,
) -> BTreeMap<NodeId, Point> {
    let mut ctx = Ctx {
        sheet,
        sizes,
        out: BTreeMap::new(),
    };
    for (i, &root) in sheet.roots.iter().enumerate() {
        let central = i == 0;
        match kind {
            LayoutKind::Free => {}
            LayoutKind::Mindmap if central => ctx.mindmap(root),
            LayoutKind::Radial if central => ctx.radial(root),
            LayoutKind::Fishbone if central => ctx.fishbone(root),
            LayoutKind::Timeline if central => ctx.timeline(root),
            LayoutKind::TreeDown | LayoutKind::OrgChart => ctx.tree_down(root),
            // Floating topics grow to the right in all other arrangements.
            _ => ctx.tree_right(root),
        }
    }
    if kind != LayoutKind::Free {
        let vertical = matches!(kind, LayoutKind::TreeDown | LayoutKind::OrgChart);
        for id in ctx.pinned(&sheet.roots) {
            ctx.arrange_pinned(id, vertical);
        }
    }
    ctx.out
}

/// Box by its edges, for clash tests in the radial layout.
#[derive(Clone, Copy)]
struct Rect4 {
    x0: f64,
    x1: f64,
    y0: f64,
    y1: f64,
}

impl Rect4 {
    fn overlaps(&self, o: &Rect4) -> bool {
        self.x0 < o.x1 && o.x0 < self.x1 && self.y0 < o.y1 && o.y0 < self.y1
    }
}
