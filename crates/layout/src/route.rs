//! Orthogonal edge routing around obstacles.
//!
//! Builds a sparse grid from the obstacle borders (inflated by a clearance)
//! and runs Dijkstra over it. The cost is path length plus a penalty per bend,
//! so routes are short and calm. Source and target are obstacles too, and the
//! route leaves and enters them through the middle of a side.

use std::cmp::Ordering;
use std::collections::{BinaryHeap, HashMap};

use mindmap_core::{Anchor, Point};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Axis-aligned rectangle; `x`/`y` is the top-left corner.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, rename = "RouteRect")]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Rect {
    pub fn centered(c: Point, w: f64, h: f64) -> Self {
        Self {
            x: c.x - w / 2.0,
            y: c.y - h / 2.0,
            w,
            h,
        }
    }

    fn inflate(&self, d: f64) -> Rect {
        Rect {
            x: self.x - d,
            y: self.y - d,
            w: self.w + 2.0 * d,
            h: self.h + 2.0 * d,
        }
    }

    fn right(&self) -> f64 {
        self.x + self.w
    }

    fn bottom(&self) -> f64 {
        self.y + self.h
    }

    fn center(&self) -> Point {
        Point::new(self.x + self.w / 2.0, self.y + self.h / 2.0)
    }

    fn intersects(&self, o: &Rect) -> bool {
        self.x < o.right() && o.x < self.right() && self.y < o.bottom() && o.y < self.bottom()
    }

    /// True if the axis-aligned segment a–b passes through the interior.
    pub fn blocks(&self, a: Point, b: Point) -> bool {
        const E: f64 = 1e-7;
        if (a.y - b.y).abs() < E {
            let (x0, x1) = (a.x.min(b.x), a.x.max(b.x));
            a.y > self.y + E && a.y < self.bottom() - E && x1 > self.x + E && x0 < self.right() - E
        } else {
            let (y0, y1) = (a.y.min(b.y), a.y.max(b.y));
            a.x > self.x + E && a.x < self.right() - E && y1 > self.y + E && y0 < self.bottom() - E
        }
    }
}

/// Clearance kept between routes and nodes.
pub const CLEARANCE: f64 = 12.0;
const BEND_COST: f64 = 24.0;
/// Obstacles farther than this from the source–target box are ignored.
const SEARCH_MARGIN: f64 = 400.0;

#[derive(Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
enum Dir {
    H,
    V,
}

#[derive(PartialEq)]
struct State {
    cost: f64,
    x: usize,
    y: usize,
    dir: Dir,
}

impl Eq for State {}

impl Ord for State {
    fn cmp(&self, o: &Self) -> Ordering {
        o.cost.partial_cmp(&self.cost).unwrap_or(Ordering::Equal)
    }
}

impl PartialOrd for State {
    fn partial_cmp(&self, o: &Self) -> Option<Ordering> {
        Some(self.cmp(o))
    }
}

/// Ports: middle of a side and the point `CLEARANCE` outside it. A side
/// anchor allows only that side; no anchor or `Center` allows all four.
fn ports(r: &Rect, anchor: Option<Anchor>) -> Vec<(Point, Point, Dir)> {
    let c = r.center();
    let all = [
        (
            Anchor::Right,
            Point::new(r.right(), c.y),
            Point::new(r.right() + CLEARANCE, c.y),
            Dir::H,
        ),
        (
            Anchor::Left,
            Point::new(r.x, c.y),
            Point::new(r.x - CLEARANCE, c.y),
            Dir::H,
        ),
        (
            Anchor::Bottom,
            Point::new(c.x, r.bottom()),
            Point::new(c.x, r.bottom() + CLEARANCE),
            Dir::V,
        ),
        (
            Anchor::Top,
            Point::new(c.x, r.y),
            Point::new(c.x, r.y - CLEARANCE),
            Dir::V,
        ),
    ];
    all.into_iter()
        .filter(|(side, ..)| matches!(anchor, None | Some(Anchor::Center)) || anchor == Some(*side))
        .map(|(_, border, port, dir)| (border, port, dir))
        .collect()
}

/// Orthogonal route from `from` to `to` avoiding `obstacles`. The first point
/// lies on `from`'s border, the last on `to`'s. Falls back to a simple elbow
/// if every way is blocked.
pub fn route_orthogonal(from: &Rect, to: &Rect, obstacles: &[Rect]) -> Vec<Point> {
    route_orthogonal_anchored(from, to, obstacles, None, None)
}

/// Like [`route_orthogonal`], leaving and entering through the given sides.
pub fn route_orthogonal_anchored(
    from: &Rect,
    to: &Rect,
    obstacles: &[Rect],
    from_anchor: Option<Anchor>,
    to_anchor: Option<Anchor>,
) -> Vec<Point> {
    let span = Rect {
        x: from.x.min(to.x),
        y: from.y.min(to.y),
        w: from.right().max(to.right()) - from.x.min(to.x),
        h: from.bottom().max(to.bottom()) - from.y.min(to.y),
    }
    .inflate(SEARCH_MARGIN);
    let mut blocks: Vec<Rect> = obstacles
        .iter()
        .filter(|o| o.intersects(&span))
        .map(|o| o.inflate(CLEARANCE))
        .collect();
    blocks.push(from.inflate(CLEARANCE));
    blocks.push(to.inflate(CLEARANCE));
    // Obstacles overlapping an endpoint would seal it in; ignore them.
    let src_ports = ports(from, from_anchor);
    let dst_ports = ports(to, to_anchor);
    blocks.retain(|b| {
        !src_ports
            .iter()
            .chain(&dst_ports)
            // With a tolerance: a port lies exactly on the edge of its own
            // inflated box, and rounding must not count that as "inside" (the
            // box would be dropped and the line could run through it).
            .any(|(_, p, _)| {
                p.x > b.x + 1e-7
                    && p.x < b.right() - 1e-7
                    && p.y > b.y + 1e-7
                    && p.y < b.bottom() - 1e-7
            })
    });

    let mut xs: Vec<f64> = Vec::new();
    let mut ys: Vec<f64> = Vec::new();
    for b in &blocks {
        xs.extend([b.x, b.right()]);
        ys.extend([b.y, b.bottom()]);
    }
    for (_, p, _) in src_ports.iter().chain(&dst_ports) {
        xs.push(p.x);
        ys.push(p.y);
    }
    // An outer frame, so a route can go round everything to reach any side.
    let (x0, x1) = xs
        .iter()
        .fold((f64::MAX, f64::MIN), |(a, b), &x| (a.min(x), b.max(x)));
    let (y0, y1) = ys
        .iter()
        .fold((f64::MAX, f64::MIN), |(a, b), &y| (a.min(y), b.max(y)));
    xs.extend([x0 - 2.0 * CLEARANCE, x1 + 2.0 * CLEARANCE]);
    ys.extend([y0 - 2.0 * CLEARANCE, y1 + 2.0 * CLEARANCE]);
    // Channels halfway between obstacles give calmer routes.
    let mid = |v: &mut Vec<f64>| {
        v.sort_by(|a, b| a.partial_cmp(b).unwrap_or(Ordering::Equal));
        v.dedup_by(|a, b| (*a - *b).abs() < 1e-6);
        let extra: Vec<f64> = v.windows(2).map(|w| (w[0] + w[1]) / 2.0).collect();
        v.extend(extra);
        v.sort_by(|a, b| a.partial_cmp(b).unwrap_or(Ordering::Equal));
    };
    mid(&mut xs);
    mid(&mut ys);

    let index = |v: &[f64], x: f64| {
        v.iter()
            .position(|&a| (a - x).abs() < 1e-6)
            .expect("grid contains port")
    };
    let point = |x: usize, y: usize| Point::new(xs[x], ys[y]);
    let free = |a: Point, b: Point| !blocks.iter().any(|r| r.blocks(a, b));
    let inside = |p: Point| {
        blocks.iter().any(|r| {
            p.x > r.x + 1e-7
                && p.x < r.right() - 1e-7
                && p.y > r.y + 1e-7
                && p.y < r.bottom() - 1e-7
        })
    };

    let mut best: HashMap<(usize, usize, Dir), f64> = HashMap::new();
    let mut prev: HashMap<(usize, usize, Dir), (usize, usize, Dir)> = HashMap::new();
    let mut heap = BinaryHeap::new();
    let mut starts: HashMap<(usize, usize), Point> = HashMap::new();
    for &(border, p, dir) in &src_ports {
        let key = (index(&xs, p.x), index(&ys, p.y), dir);
        starts.insert((key.0, key.1), border);
        best.insert(key, 0.0);
        heap.push(State {
            cost: 0.0,
            x: key.0,
            y: key.1,
            dir,
        });
    }
    let goals: HashMap<(usize, usize), (Point, Dir)> = dst_ports
        .iter()
        .map(|(border, p, dir)| ((index(&xs, p.x), index(&ys, p.y)), (*border, *dir)))
        .collect();

    let mut found = None;
    while let Some(State { cost, x, y, dir }) = heap.pop() {
        if best.get(&(x, y, dir)).is_some_and(|&c| cost > c) {
            continue;
        }
        if let Some(&(_, goal_dir)) = goals.get(&(x, y)) {
            // Entering the target must continue straight into the port.
            if goal_dir == dir {
                found = Some((x, y, dir));
                break;
            }
        }
        let here = point(x, y);
        let steps: [(isize, isize, Dir); 4] = [
            (1, 0, Dir::H),
            (-1, 0, Dir::H),
            (0, 1, Dir::V),
            (0, -1, Dir::V),
        ];
        for (dx, dy, ndir) in steps {
            let nx = x as isize + dx;
            let ny = y as isize + dy;
            if nx < 0 || ny < 0 || nx as usize >= xs.len() || ny as usize >= ys.len() {
                continue;
            }
            let (nx, ny) = (nx as usize, ny as usize);
            let next = point(nx, ny);
            if inside(next) || !free(here, next) {
                continue;
            }
            let bend = if ndir == dir { 0.0 } else { BEND_COST };
            let c = cost + (next.x - here.x).abs() + (next.y - here.y).abs() + bend;
            let key = (nx, ny, ndir);
            if best.get(&key).is_none_or(|&old| c < old - 1e-9) {
                best.insert(key, c);
                prev.insert(key, (x, y, dir));
                heap.push(State {
                    cost: c,
                    x: nx,
                    y: ny,
                    dir: ndir,
                });
            }
        }
    }

    let Some(mut cur) = found else {
        return elbow(from, to);
    };
    let mut pts = vec![goals[&(cur.0, cur.1)].0, point(cur.0, cur.1)];
    while let Some(&p) = prev.get(&cur) {
        pts.push(point(p.0, p.1));
        cur = p;
    }
    pts.push(starts[&(cur.0, cur.1)]);
    pts.reverse();
    simplify(pts)
}

/// Drops repeated and collinear points.
fn simplify(pts: Vec<Point>) -> Vec<Point> {
    let mut out: Vec<Point> = Vec::with_capacity(pts.len());
    for p in pts {
        if out
            .last()
            .is_some_and(|q: &Point| (q.x - p.x).abs() < 1e-9 && (q.y - p.y).abs() < 1e-9)
        {
            continue;
        }
        if out.len() >= 2 {
            let a = out[out.len() - 2];
            let b = out[out.len() - 1];
            let collinear = ((a.x - b.x).abs() < 1e-9 && (b.x - p.x).abs() < 1e-9)
                || ((a.y - b.y).abs() < 1e-9 && (b.y - p.y).abs() < 1e-9);
            if collinear {
                out.pop();
            }
        }
        out.push(p);
    }
    out
}

fn elbow(from: &Rect, to: &Rect) -> Vec<Point> {
    let a = from.center();
    let b = to.center();
    let horizontal = (b.x - a.x).abs() >= (b.y - a.y).abs();
    if horizontal {
        let side = if b.x >= a.x { 1.0 } else { -1.0 };
        let s = Point::new(a.x + side * from.w / 2.0, a.y);
        let e = Point::new(b.x - side * to.w / 2.0, b.y);
        let mx = (s.x + e.x) / 2.0;
        simplify(vec![s, Point::new(mx, s.y), Point::new(mx, e.y), e])
    } else {
        let side = if b.y >= a.y { 1.0 } else { -1.0 };
        let s = Point::new(a.x, a.y + side * from.h / 2.0);
        let e = Point::new(b.x, b.y - side * to.h / 2.0);
        let my = (s.y + e.y) / 2.0;
        simplify(vec![s, Point::new(s.x, my), Point::new(e.x, my), e])
    }
}
