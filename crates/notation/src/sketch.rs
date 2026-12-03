//! Sketch to structure: freehand boxes become topics, lines and arrows
//! between them become connections.
//!
//! Shape recognition without a learned model. Every closed stroke is scaled
//! into the unit square of its bounding box, and the mean distance of its
//! points to three ideal outlines decides: `max(|u|,|v|) = 1` (rectangle),
//! `u² + v² = 1` (ellipse), `|u| + |v| = 1` (diamond). An open stroke whose
//! two ends lie at two different shapes is a connection; it points from where
//! the pen started to where it ended, or to the tip of a drawn arrowhead.
//! Handwriting is not read; strokes that are neither shape nor connection
//! stay as they are.

use mindmap_core::{
    Command, Edge, EdgeId, Node, NodeId, Point, ShapeKind, Sheet, SheetKind, Stroke, StrokeId,
};

use crate::catalog::element;

/// What a closed stroke was recognised as.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Shape {
    Rectangle,
    Ellipse,
    Diamond,
}

/// The words for topics that get a placeholder name.
#[derive(Debug, Clone)]
pub struct Names {
    pub topic: String,
    pub task: String,
}

impl Names {
    pub fn for_locale(locale: &str) -> Self {
        if locale.starts_with("de") {
            Names {
                topic: "Thema".into(),
                task: "Aufgabe".into(),
            }
        } else {
            Names {
                topic: "Topic".into(),
                task: "Task".into(),
            }
        }
    }
}

/// The result: one batch command plus what it contains.
#[derive(Debug)]
pub struct Plan {
    pub command: Command,
    pub topics: usize,
    pub connections: usize,
    /// Strokes that were left as drawing (handwriting, scribbles, loose lines).
    pub kept: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SketchError {
    /// No stroke was recognised as a shape.
    Nothing,
}

impl std::fmt::Display for SketchError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("no shape was recognised")
    }
}

#[derive(Debug, Clone, Copy)]
struct BBox {
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
}

impl BBox {
    fn w(&self) -> f64 {
        self.x1 - self.x0
    }
    fn h(&self) -> f64 {
        self.y1 - self.y0
    }
    fn center(&self) -> (f64, f64) {
        ((self.x0 + self.x1) / 2.0, (self.y0 + self.y1) / 2.0)
    }
    fn contains(&self, p: (f64, f64), margin: f64) -> bool {
        p.0 >= self.x0 - margin
            && p.0 <= self.x1 + margin
            && p.1 >= self.y0 - margin
            && p.1 <= self.y1 + margin
    }
    fn inside(&self, other: &BBox) -> bool {
        self.x0 >= other.x0 && self.x1 <= other.x1 && self.y0 >= other.y0 && self.y1 <= other.y1
    }
}

fn points(s: &Stroke) -> Vec<(f64, f64)> {
    s.points
        .as_chunks::<3>()
        .0
        .iter()
        .map(|c| (s.origin.x + c[0], s.origin.y + c[1]))
        .collect()
}

fn bbox(p: &[(f64, f64)]) -> BBox {
    let mut b = BBox {
        x0: f64::INFINITY,
        y0: f64::INFINITY,
        x1: f64::NEG_INFINITY,
        y1: f64::NEG_INFINITY,
    };
    for &(x, y) in p {
        b.x0 = b.x0.min(x);
        b.y0 = b.y0.min(y);
        b.x1 = b.x1.max(x);
        b.y1 = b.y1.max(y);
    }
    b
}

fn dist(a: (f64, f64), b: (f64, f64)) -> f64 {
    (a.0 - b.0).hypot(a.1 - b.1)
}

fn length(p: &[(f64, f64)]) -> f64 {
    p.windows(2).map(|w| dist(w[0], w[1])).sum()
}

/// Smallest side a shape must have, in sheet units.
const MIN_SIDE: f64 = 16.0;
/// Largest mean distance to an ideal outline, in units of the half size.
const MAX_ERROR: f64 = 0.2;

/// Recognises one closed stroke. `None` for open strokes, tiny ones and
/// outlines that fit none of the three shapes well enough.
pub fn recognise(stroke: &Stroke) -> Option<Shape> {
    classify(&points(stroke))
}

fn classify(p: &[(f64, f64)]) -> Option<Shape> {
    if p.len() < 8 {
        return None;
    }
    let b = bbox(p);
    if b.w() < MIN_SIDE || b.h() < MIN_SIDE {
        return None;
    }
    let len = length(p);
    let gap = dist(p[0], p[p.len() - 1]);
    // Closed: the ends meet within a fifth of the shorter side, or the pen
    // went round at least once (gap small against the length).
    if gap > (0.25 * b.w().min(b.h())).max(0.12 * len) {
        return None;
    }
    // Resample by arc length so slow, dense corners do not dominate.
    let samples = resample(p, 96);
    let (cx, cy) = b.center();
    let (hw, hh) = (b.w() / 2.0, b.h() / 2.0);
    let mut err = [0.0f64; 3];
    for &(x, y) in &samples {
        let u = ((x - cx) / hw).abs();
        let v = ((y - cy) / hh).abs();
        err[0] += (u.max(v) - 1.0).abs();
        err[1] += (u.hypot(v) - 1.0).abs();
        err[2] += (u + v - 1.0).abs();
    }
    let n = samples.len() as f64;
    let shapes = [Shape::Rectangle, Shape::Ellipse, Shape::Diamond];
    let (best, e) = err
        .iter()
        .map(|e| e / n)
        .enumerate()
        .min_by(|a, b| a.1.total_cmp(&b.1))
        .expect("three candidates");
    (e <= MAX_ERROR).then_some(shapes[best])
}

fn resample(p: &[(f64, f64)], n: usize) -> Vec<(f64, f64)> {
    let total = length(p);
    if total <= 0.0 {
        return p.to_vec();
    }
    let step = total / n as f64;
    let mut out = vec![p[0]];
    let mut carry = 0.0;
    for w in p.windows(2) {
        let d = dist(w[0], w[1]);
        let mut t = step - carry;
        while t <= d {
            let f = t / d;
            out.push((
                w[0].0 + (w[1].0 - w[0].0) * f,
                w[0].1 + (w[1].1 - w[0].1) * f,
            ));
            t += step;
        }
        carry = (carry + d) % step;
    }
    out
}

/// The two ends of an open stroke as (from, to). The far end is the point
/// farthest from the start, so a head drawn in the same go (the pen comes
/// back from the tip along a barb) does not shorten the line.
fn ends(p: &[(f64, f64)]) -> ((f64, f64), (f64, f64)) {
    let start = p[0];
    let tip = p
        .iter()
        .copied()
        .max_by(|a, b| dist(start, *a).total_cmp(&dist(start, *b)))
        .expect("points");
    (start, tip)
}

/// A connection: from shape, to shape, the stroke, its start and its far end.
type Line = (usize, usize, StrokeId, (f64, f64), (f64, f64));

struct Found {
    stroke: StrokeId,
    shape: Shape,
    b: BBox,
    node: NodeId,
    /// Strokes drawn inside the shape (writing): the topic then stays without
    /// a placeholder name so the writing remains readable.
    writing: bool,
    /// Those strokes; they become the topic's handwriting and move with it.
    ink: Vec<StrokeId>,
}

/// Turns the given strokes of `sheet` into topics and connections, as one
/// batch that also removes the strokes it used.
pub fn sketch_to_structure(
    sheet: &Sheet,
    strokes: &[StrokeId],
    names: &Names,
) -> Result<Plan, SketchError> {
    let chosen: Vec<&Stroke> = sheet
        .strokes
        .iter()
        .filter(|s| strokes.contains(&s.id))
        .collect();
    let mut shapes: Vec<Found> = Vec::new();
    for s in &chosen {
        if let Some(shape) = recognise(s) {
            shapes.push(Found {
                stroke: s.id,
                shape,
                b: bbox(&points(s)),
                node: NodeId::new(),
                writing: false,
                ink: Vec::new(),
            });
        }
    }
    // A shape drawn inside another one is writing (an "o" or a "D"), not a topic.
    let boxes: Vec<BBox> = shapes.iter().map(|f| f.b).collect();
    shapes.retain(|f| {
        !boxes
            .iter()
            .any(|o| f.b.inside(o) && o.w() * o.h() > f.b.w() * f.b.h() * 1.5)
    });
    if shapes.is_empty() {
        return Err(SketchError::Nothing);
    }
    let used_shape: Vec<StrokeId> = shapes.iter().map(|f| f.stroke).collect();
    let at = |p: (f64, f64)| -> Option<usize> {
        shapes
            .iter()
            .enumerate()
            .filter(|(_, f)| f.b.contains(p, (0.3 * f.b.w().min(f.b.h())).max(28.0)))
            .min_by(|a, b| dist(p, a.1.b.center()).total_cmp(&dist(p, b.1.b.center())))
            .map(|(i, _)| i)
    };
    // Connections, and small strokes near a line's end as its arrowhead.
    let mut links: Vec<Line> = Vec::new();
    let mut loose: Vec<&Stroke> = Vec::new();
    for s in &chosen {
        if used_shape.contains(&s.id) {
            continue;
        }
        let p = points(s);
        if p.len() < 2 {
            loose.push(s);
            continue;
        }
        let (a, b) = ends(&p);
        match (at(a), at(b)) {
            (Some(i), Some(j)) if i != j => links.push((i, j, s.id, a, b)),
            _ => loose.push(s),
        }
    }
    // A loose small stroke near the start of a line means the arrow points back.
    let mut used_heads: Vec<StrokeId> = Vec::new();
    for link in links.iter_mut() {
        for s in &loose {
            let p = points(s);
            let b = bbox(&p);
            if b.w().max(b.h()) > 48.0 || used_heads.contains(&s.id) {
                continue;
            }
            let c = b.center();
            let near_end = dist(c, link.4) < 30.0;
            let near_start = dist(c, link.3) < 30.0;
            if near_start && !near_end {
                std::mem::swap(&mut link.0, &mut link.1);
                used_heads.push(s.id);
            } else if near_end {
                used_heads.push(s.id);
            }
        }
    }
    // Writing inside a shape.
    for s in &loose {
        if used_heads.contains(&s.id) {
            continue;
        }
        let b = bbox(&points(s));
        if let Some(f) = shapes.iter_mut().find(|f| b.inside(&f.b)) {
            f.writing = true;
            f.ink.push(s.id);
        }
    }

    let bpmn = sheet.kind == SheetKind::Bpmn;
    let mut commands = Vec::new();
    let mut nth = 0;
    let mut order: Vec<usize> = (0..shapes.len()).collect();
    // Number the topics in reading order: top to bottom, left to right.
    order.sort_by(|&a, &b| {
        let (ax, ay) = shapes[a].b.center();
        let (bx, by) = shapes[b].b.center();
        ((ay / 40.0).round(), ax)
            .partial_cmp(&((by / 40.0).round(), bx))
            .expect("finite")
    });
    let roots = sheet.roots.len();
    for (k, &i) in order.iter().enumerate() {
        let f = &shapes[i];
        let incoming = links.iter().filter(|l| l.1 == i).count();
        let outgoing = links.iter().filter(|l| l.0 == i).count();
        let (cx, cy) = f.b.center();
        let mut size = Point::new(f.b.w().max(60.0), f.b.h().max(30.0));
        let (kind, placeholder) = if bpmn {
            match f.shape {
                Shape::Rectangle => (Some("bpmn.task"), true),
                Shape::Diamond => (Some("bpmn.gateway.exclusive"), false),
                Shape::Ellipse => (
                    Some(if incoming == 0 {
                        "bpmn.start"
                    } else if outgoing == 0 {
                        "bpmn.end"
                    } else {
                        "bpmn.intermediate_throw"
                    }),
                    false,
                ),
            }
        } else {
            (None, true)
        };
        if let Some(e) = kind.and_then(element)
            && f.shape != Shape::Rectangle
        {
            size = Point::new(e.width, e.height);
        }
        let text = if placeholder && !f.writing {
            nth += 1;
            format!("{} {nth}", if bpmn { &names.task } else { &names.topic })
        } else {
            String::new()
        };
        let mut node = Node::new(f.node, None, text, Point::new(cx, cy));
        node.size = Some(size);
        node.kind = kind.map(str::to_string);
        node.ink = chosen
            .iter()
            .filter(|s| f.ink.contains(&s.id))
            .map(|s| Stroke {
                origin: Point::new(s.origin.x - cx, s.origin.y - cy),
                layer: None,
                ..(*s).clone()
            })
            .collect();
        if !bpmn {
            node.style.shape = Some(match f.shape {
                Shape::Rectangle => ShapeKind::RoundedRectangle,
                Shape::Ellipse => ShapeKind::Ellipse,
                Shape::Diamond => ShapeKind::Diamond,
            });
        }
        commands.push(Command::InsertSubtree {
            sheet: sheet.id,
            index: roots + k,
            nodes: vec![node],
            edges: Vec::new(),
        });
    }
    let mut seen: Vec<(usize, usize)> = Vec::new();
    let mut connections = 0;
    for l in &links {
        if seen.contains(&(l.0, l.1)) {
            continue;
        }
        seen.push((l.0, l.1));
        let mut edge = Edge::new(EdgeId::new(), shapes[l.0].node, shapes[l.1].node, "");
        if bpmn {
            edge.kind = Some("bpmn.sequence_flow".into());
        }
        commands.push(Command::AddEdge {
            sheet: sheet.id,
            edge,
        });
        connections += 1;
    }
    let mut removed: Vec<StrokeId> = used_shape;
    removed.extend(links.iter().map(|l| l.2));
    removed.extend(used_heads);
    removed.extend(shapes.iter().flat_map(|f| f.ink.iter().copied()));
    for id in &removed {
        commands.push(Command::RemoveStroke {
            sheet: sheet.id,
            stroke: *id,
        });
    }
    Ok(Plan {
        command: Command::Batch { commands },
        topics: shapes.len(),
        connections,
        kept: chosen.len() - removed.len(),
    })
}

/// Points every `step` units along the polyline `corners`.
fn dense(corners: &[(f64, f64)], step: f64) -> Vec<(f64, f64)> {
    let mut out = vec![corners[0]];
    for w in corners.windows(2) {
        let n = (dist(w[0], w[1]) / step).ceil().max(1.0) as usize;
        for i in 1..=n {
            let t = i as f64 / n as f64;
            out.push((
                w[0].0 + (w[1].0 - w[0].0) * t,
                w[0].1 + (w[1].1 - w[0].1) * t,
            ));
        }
    }
    out
}

/// What a held stroke becomes: a straight line, or a clean rectangle,
/// ellipse or diamond. `points` are flat triples `x, y, pressure` in sheet
/// coordinates; the result has the same form, with the stroke's mean
/// pressure throughout. `None` when the stroke is neither straight enough
/// nor one of the shapes.
pub fn straighten(points: &[f64]) -> Option<Vec<f64>> {
    let (p, pressure): (Vec<(f64, f64)>, Vec<f64>) = points
        .as_chunks::<3>()
        .0
        .iter()
        .map(|c| ((c[0], c[1]), c[2]))
        .unzip();
    if p.len() < 2 || p.iter().any(|q| !q.0.is_finite() || !q.1.is_finite()) {
        return None;
    }
    let mean = (pressure.iter().sum::<f64>() / pressure.len() as f64).clamp(0.05, 1.0);
    let ideal = match classify(&p) {
        Some(shape) => {
            let b = bbox(&p);
            let (cx, cy) = b.center();
            let step = (b.w().max(b.h()) / 48.0).max(2.0);
            match shape {
                Shape::Rectangle => dense(
                    &[
                        (b.x0, b.y0),
                        (b.x1, b.y0),
                        (b.x1, b.y1),
                        (b.x0, b.y1),
                        (b.x0, b.y0),
                    ],
                    step,
                ),
                Shape::Diamond => dense(
                    &[(cx, b.y0), (b.x1, cy), (cx, b.y1), (b.x0, cy), (cx, b.y0)],
                    step,
                ),
                Shape::Ellipse => (0..=72)
                    .map(|i| {
                        let a =
                            i as f64 / 72.0 * std::f64::consts::TAU - std::f64::consts::FRAC_PI_2;
                        (cx + b.w() / 2.0 * a.cos(), cy + b.h() / 2.0 * a.sin())
                    })
                    .collect(),
            }
        }
        None => {
            let (a, z) = (p[0], p[p.len() - 1]);
            let chord = dist(a, z);
            // Straight enough: the way the pen went is at most a fifth longer than the line.
            if chord < MIN_SIDE || length(&p) > chord * 1.2 {
                return None;
            }
            dense(&[a, z], (chord / 32.0).max(2.0))
        }
    };
    Some(ideal.into_iter().flat_map(|(x, y)| [x, y, mean]).collect())
}
