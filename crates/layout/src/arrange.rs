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
/// Space between the central topic and the first ring in radial layouts.
pub const RING_GAP: f64 = 40.0;

struct Ctx<'a> {
    sheet: &'a Sheet,
    sizes: &'a HashMap<NodeId, NodeSize>,
    out: BTreeMap<NodeId, Point>,
}

impl Ctx<'_> {
    fn size(&self, id: NodeId) -> NodeSize {
        self.sizes.get(&id).copied().unwrap_or_default()
    }

    /// Children that are shown (none for collapsed nodes).
    fn kids(&self, id: NodeId) -> &[NodeId] {
        match self.sheet.nodes.get(&id) {
            Some(n) if !n.collapsed => &n.children,
            _ => &[],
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
        let kids: f64 = self.kids(id).iter().map(|&c| self.band_h(c)).sum();
        own.max(kids)
    }

    /// Width of a subtree laid out horizontally.
    fn width_h(&self, id: NodeId) -> f64 {
        let s = self.size(id);
        let kids = self
            .kids(id)
            .iter()
            .map(|&c| self.width_h(c))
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
            let kids = self.kids(c).to_vec();
            self.place_children_h(c, &kids, dir, top + band / 2.0);
            top += band;
        }
    }

    // ---- vertical trees ---------------------------------------------------

    fn band_w(&self, id: NodeId) -> f64 {
        let s = self.size(id);
        let own = s.w + 2.0 * s.margin;
        let kids: f64 = self.kids(id).iter().map(|&c| self.band_w(c)).sum();
        own.max(kids)
    }

    fn place_children_v(&mut self, parent: NodeId, center_x: f64) {
        let p = self.pos(parent);
        let ph = self.size(parent).h;
        let children = self.kids(parent).to_vec();
        let total: f64 = children.iter().map(|&c| self.band_w(c)).sum();
        let mut left = center_x - total / 2.0;
        for c in children {
            let band = self.band_w(c);
            let ch = self.size(c).h;
            let y = p.y + ph / 2.0 + LEVEL_GAP_Y + ch / 2.0;
            self.out.insert(c, Point::new(left + band / 2.0, y));
            self.place_children_v(c, left + band / 2.0);
            left += band;
        }
    }

    // ---- arrangements per root -------------------------------------------

    fn mindmap(&mut self, root: NodeId) {
        let kids = self.kids(root).to_vec();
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
        let y = self.pos(root).y;
        let (right, left) = kids.split_at(split);
        self.place_children_h(root, right, 1.0, y);
        self.place_children_h(root, left, -1.0, y);
    }

    fn tree_right(&mut self, root: NodeId) {
        let kids = self.kids(root).to_vec();
        let y = self.pos(root).y;
        self.place_children_h(root, &kids, 1.0, y);
    }

    fn tree_down(&mut self, root: NodeId) {
        let x = self.pos(root).x;
        self.place_children_v(root, x);
    }

    fn radial(&mut self, root: NodeId) {
        fn leaves(c: &Ctx, id: NodeId) -> f64 {
            let kids = c.kids(id);
            if kids.is_empty() {
                1.0
            } else {
                kids.iter().map(|&k| leaves(c, k)).sum()
            }
        }
        let diameter = |c: &Ctx, id: NodeId| {
            let s = c.size(id);
            s.w.hypot(s.h) + 2.0 * s.margin
        };

        // Angular wedge per node, by number of leaves below it.
        let mut wedges: Vec<(NodeId, usize, f64, f64)> = Vec::new(); // id, depth, start, span
        let mut stack = vec![(root, 0usize, -PI / 2.0, 2.0 * PI)];
        while let Some((id, depth, start, span)) = stack.pop() {
            if id != root {
                wedges.push((id, depth, start, span));
            }
            let kids = self.kids(id).to_vec();
            let total: f64 = kids.iter().map(|&k| leaves(self, k)).sum();
            let mut a = start;
            for k in kids {
                let s = span * leaves(self, k) / total;
                stack.push((k, depth + 1, a, s));
                a += s;
            }
        }

        // Ring radius per depth: every node's bounding circle fits in its
        // wedge, and rings do not overlap.
        let max_depth = wedges.iter().map(|w| w.1).max().unwrap_or(0);
        let mut radius = vec![0.0; max_depth + 1];
        let mut prev_r = 0.0;
        let mut prev_d = diameter(self, root);
        for (d, r) in radius.iter_mut().enumerate().skip(1) {
            let ring: Vec<_> = wedges.iter().filter(|w| w.1 == d).collect();
            let max_d = ring.iter().map(|w| diameter(self, w.0)).fold(0.0, f64::max);
            let mut need = prev_r + prev_d / 2.0 + max_d / 2.0 + RING_GAP;
            for w in &ring {
                let half = (w.3.min(PI) / 2.0).sin().max(1e-6);
                need = need.max(diameter(self, w.0) / 2.0 / half);
            }
            *r = need;
            prev_r = need;
            prev_d = max_d;
        }

        let c = self.pos(root);
        for (id, depth, start, span) in wedges {
            let a = start + span / 2.0;
            let r = radius[depth];
            self.out
                .insert(id, Point::new(c.x + r * a.cos(), c.y + r * a.sin()));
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
        for (i, main) in self.kids(root).to_vec().into_iter().enumerate() {
            let side = i % 2; // 0 = above, 1 = below
            let sign = if side == 0 { -1.0 } else { 1.0 };
            let ms = self.size(main);
            let subs = self.kids(main).to_vec();
            let bands: Vec<f64> = subs.iter().map(|&s| self.band_h(s)).collect();
            let length = bands.iter().sum::<f64>() + 24.0;
            let slant = length * 0.45 + 20.0;
            let spine_x = cursor[side];

            // Main topic at the outer end of the bone.
            let main_y = head.y + sign * (length + ms.h / 2.0 + ms.margin);
            // A wide main topic must not reach past its own bone into the previous one.
            let main_x = (spine_x - slant).min(spine_x - ms.w / 2.0 - ms.margin);
            self.out.insert(main, Point::new(main_x, main_y));
            let mut min_x = main_x - ms.w / 2.0 - ms.margin;

            // Causes from the main topic towards the spine, text left of the bone.
            let mut d = length;
            for (&s, band) in subs.iter().zip(&bands) {
                let mid = d - band / 2.0;
                let bone_x = spine_x - slant * (mid / length);
                let sw = self.size(s).w;
                let x = bone_x - 10.0 - sw / 2.0;
                let y = head.y + sign * mid;
                self.out.insert(s, Point::new(x, y));
                let kids = self.kids(s).to_vec();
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
        for (i, main) in self.kids(root).to_vec().into_iter().enumerate() {
            let side = i % 2;
            let sign = if side == 0 { -1.0 } else { 1.0 };
            let ms = self.size(main);
            let subs = self.kids(main).to_vec();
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
                let kids = self.kids(s).to_vec();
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
    ctx.out
        .into_iter()
        .filter(|(id, p)| {
            let old = sheet.nodes[id].position;
            (old.x - p.x).abs() > 1e-6 || (old.y - p.y).abs() > 1e-6
        })
        .map(|(node, position)| NodeMove { node, position })
        .collect()
}
