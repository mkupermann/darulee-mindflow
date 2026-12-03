//! A branch of a mind map turned into a model: a BPMN process or an
//! ArchiMate view. The rules are fixed and simple enough to predict; the
//! rule check of the notation shows what the result still lacks.
//!
//! BPMN: the subtopics in order are the steps, between a start and an end
//! event. A step whose text ends with "?" and that has at least two subtopics
//! becomes an exclusive gateway, each subtopic a path ("yes: Ship goods" is
//! the label "yes" and the step "Ship goods"; a bare "yes" or "no" only
//! labels the path, its subtopics are the steps). Another step with
//! subtopics becomes a collapsed subprocess. People responsible for a step
//! (owners, else the task's assignees) become lanes of one pool; a step
//! without a person stays in the lane before it. Steps that already are BPMN
//! elements keep their type.
//!
//! ArchiMate: subtopics named after a layer (Business, Application, ...)
//! become groupings; the type of every other topic comes from its tags
//! (`#actor`, `#process`, `#data`, ...), else from its layer. A topic and its
//! subtopic are related according to their types (assignment, composition,
//! access, else association); connections inside the branch are read from
//! their label ("uses", "realizes", ...).

use std::collections::{BTreeMap, HashMap};

use mindmap_core::{
    Edge, EdgeId, Node, NodeId, Person, PersonId, Point, Sheet, SheetId, SheetKind, Style,
};

use crate::element;

#[derive(Debug, thiserror::Error, PartialEq)]
pub enum ConvertError {
    #[error("the topic does not exist")]
    NoTopic,
    #[error("the topic has no subtopics to turn into a model")]
    Empty,
}

/// Words the result is named with, in the language of the interface.
#[derive(Debug, Clone)]
pub struct Words {
    pub start: String,
    pub end: String,
    /// The lane of steps nobody is responsible for, when others are.
    pub others: String,
}

impl Words {
    pub fn for_locale(locale: &str) -> Self {
        if locale.starts_with("de") {
            Self {
                start: "Start".into(),
                end: "Ende".into(),
                others: "Weitere".into(),
            }
        } else {
            Self {
                start: "Start".into(),
                end: "End".into(),
                others: "Others".into(),
            }
        }
    }
}

fn first_line(s: &str) -> String {
    s.lines().next().unwrap_or("").trim().to_string()
}

/// The first line without `#words`, and the words: "Customer #actor" is
/// named "Customer" and tagged "actor". Tags of the topic count as well.
fn name_and_tags(node: &Node) -> (String, Vec<String>) {
    let line = first_line(&node.text);
    let mut tags: Vec<String> = node
        .tags
        .iter()
        .map(|t| t.trim_start_matches('#').to_lowercase())
        .collect();
    let mut words = Vec::new();
    for w in line.split_whitespace() {
        match w.strip_prefix('#') {
            Some(tag)
                if !tag.is_empty()
                    && tag
                        .chars()
                        .all(|c| c.is_alphanumeric() || c == '-' || c == '_') =>
            {
                tags.push(tag.to_lowercase())
            }
            _ => words.push(w),
        }
    }
    let name = words.join(" ");
    (if name.is_empty() { line } else { name }, tags)
}

/// The kind of task a tag stands for.
fn task_kind(tags: &[String]) -> Option<&'static str> {
    tags.iter().find_map(|t| {
        Some(match t.as_str() {
            "user" | "benutzer" | "mensch" => "bpmn.task.user",
            "service" | "system" | "automatisch" | "automatic" => "bpmn.task.service",
            "script" | "skript" => "bpmn.task.script",
            "send" | "senden" => "bpmn.task.send",
            "receive" | "empfangen" => "bpmn.task.receive",
            "manual" | "manuell" => "bpmn.task.manual",
            "rule" | "regel" | "business_rule" => "bpmn.task.business_rule",
            _ => return None,
        })
    })
}

/// A sheet for a diagram: white with a dot grid, as the templates make them.
fn diagram(name: &str, kind: SheetKind) -> Sheet {
    let mut sheet = Sheet::new(SheetId::new(), name, kind);
    sheet.style = Style {
        fill: Some(mindmap_core::Fill::Solid {
            color: mindmap_core::Color::hex("#ffffffff"),
        }),
        grid: Some(mindmap_core::GridKind::Dots),
        grid_spacing: Some(10.0),
        snap_to_grid: Some(true),
        ..Style::default()
    };
    sheet
}

fn add(
    sheet: &mut Sheet,
    kind: &str,
    text: &str,
    center: Point,
    size: Option<(f64, f64)>,
) -> NodeId {
    let id = NodeId::new();
    let mut node = Node::new(id, None, text, center);
    node.kind = Some(kind.into());
    let (w, h) = size
        .or_else(|| element(kind).map(|e| (e.width, e.height)))
        .unwrap_or((120.0, 60.0));
    node.size = Some(Point::new(w, h));
    sheet.nodes.insert(id, node);
    sheet.roots.push(id);
    id
}

fn connect(sheet: &mut Sheet, kind: &str, source: NodeId, target: NodeId, label: &str) {
    let id = EdgeId::new();
    let mut edge = Edge::new(id, source, target, label);
    edge.kind = Some(kind.into());
    sheet.edges.insert(id, edge);
}

// ---------- BPMN ----------

#[derive(Debug)]
enum Step {
    Element {
        kind: String,
        text: String,
        lane: Option<PersonId>,
    },
    Split {
        text: String,
        lane: Option<PersonId>,
        paths: Vec<(String, Vec<Step>)>,
    },
}

const ANSWERS: [&str; 12] = [
    "ja",
    "nein",
    "yes",
    "no",
    "sonst",
    "else",
    "otherwise",
    "andernfalls",
    "ok",
    "nicht ok",
    "true",
    "false",
];

/// "yes: Ship goods" → ("yes", "Ship goods"); "yes" → ("yes", ""); "Ship goods" → ("", "Ship goods").
fn split_label(text: &str) -> (String, String) {
    if let Some((a, b)) = text.split_once(':') {
        let (a, b) = (a.trim(), b.trim());
        if !a.is_empty() && a.chars().count() <= 24 {
            return (a.to_string(), b.to_string());
        }
    }
    if ANSWERS.contains(&text.to_lowercase().as_str()) {
        return (text.to_string(), String::new());
    }
    (String::new(), text.to_string())
}

fn person_of(node: &Node) -> Option<PersonId> {
    node.owners.first().copied().or_else(|| {
        node.task
            .as_ref()
            .and_then(|t| t.assignees.first().copied())
    })
}

fn steps(sheet: &Sheet, children: &[NodeId], lane: &mut Option<PersonId>) -> Vec<Step> {
    let mut out = Vec::new();
    for &c in children {
        let Some(n) = sheet.nodes.get(&c) else {
            continue;
        };
        let (text, tags) = name_and_tags(n);
        if let Some(p) = person_of(n) {
            *lane = Some(p);
        }
        let own_kind = n
            .kind
            .as_deref()
            .filter(|k| k.starts_with("bpmn.") && !element(k).is_some_and(|e| e.container));
        if own_kind.is_none() && text.ends_with('?') && n.children.len() >= 2 {
            let at = *lane;
            let paths = n
                .children
                .iter()
                .filter_map(|g| sheet.nodes.get(g))
                .map(|g| {
                    let (g_text, g_tags) = name_and_tags(g);
                    let (label, step) = split_label(&g_text);
                    let mut path_lane = person_of(g).or(at);
                    let mut path = Vec::new();
                    if !step.is_empty() {
                        let kind = g
                            .kind
                            .as_deref()
                            .filter(|k| k.starts_with("bpmn."))
                            .map_or_else(
                                || {
                                    if g.children.is_empty() || !label.is_empty() {
                                        task_kind(&g_tags).unwrap_or("bpmn.task")
                                    } else {
                                        "bpmn.subprocess"
                                    }
                                },
                                |k| k,
                            );
                        let kind = if !label.is_empty() || g.children.is_empty() {
                            kind
                        } else {
                            "bpmn.subprocess"
                        };
                        path.push(Step::Element {
                            kind: kind.to_string(),
                            text: step.clone(),
                            lane: path_lane,
                        });
                        if kind == "bpmn.subprocess" {
                            return (label, path);
                        }
                    }
                    path.extend(steps(sheet, &g.children, &mut path_lane));
                    (label, path)
                })
                .collect();
            out.push(Step::Split {
                text,
                lane: at,
                paths,
            });
        } else {
            let kind = own_kind.map_or_else(
                || {
                    if n.children.is_empty() {
                        task_kind(&tags).unwrap_or("bpmn.task")
                    } else {
                        "bpmn.subprocess"
                    }
                },
                |k| k,
            );
            out.push(Step::Element {
                kind: kind.to_string(),
                text,
                lane: *lane,
            });
        }
    }
    out
}

/// Where an element goes before it gets coordinates.
struct Placed {
    kind: String,
    text: String,
    col: usize,
    lane: usize,
    track: usize,
}

struct Layout {
    placed: Vec<Placed>,
    lanes: Vec<Option<PersonId>>,
    edges: Vec<(usize, usize, String)>,
}

impl Layout {
    fn lane(&mut self, p: Option<PersonId>) -> usize {
        match self.lanes.iter().position(|l| *l == p) {
            Some(i) => i,
            None => {
                self.lanes.push(p);
                self.lanes.len() - 1
            }
        }
    }

    fn put(
        &mut self,
        kind: &str,
        text: &str,
        col: usize,
        lane: Option<PersonId>,
        track: usize,
    ) -> usize {
        let lane = self.lane(lane);
        self.placed.push(Placed {
            kind: kind.into(),
            text: text.into(),
            col,
            lane,
            track,
        });
        self.placed.len() - 1
    }

    /// Places `steps` from column `col` on `track`, after element `prev`
    /// (with `label` on the first flow). Returns the last element (None when
    /// the sequence ended in an end event), the next free column and the
    /// highest track used.
    fn sequence(
        &mut self,
        steps: &[Step],
        mut col: usize,
        track: usize,
        mut prev: Option<usize>,
        mut label: String,
    ) -> (Option<usize>, usize, usize) {
        let mut top = track;
        for step in steps {
            match step {
                Step::Element { kind, text, lane } => {
                    let id = self.put(kind, text, col, *lane, track);
                    if let Some(p) = prev {
                        self.edges.push((p, id, std::mem::take(&mut label)));
                    }
                    col += 1;
                    prev = if kind.starts_with("bpmn.end") {
                        None
                    } else {
                        Some(id)
                    };
                }
                Step::Split { text, lane, paths } => {
                    let split = self.put("bpmn.gateway.exclusive", text, col, *lane, track);
                    if let Some(p) = prev {
                        self.edges.push((p, split, std::mem::take(&mut label)));
                    }
                    let mut ends = Vec::new();
                    let mut far = col + 1;
                    let mut path_track = track;
                    for (path_label, path) in paths {
                        if path.is_empty() {
                            ends.push((split, path_label.clone()));
                            continue;
                        }
                        let (last, next, used) = self.sequence(
                            path,
                            col + 1,
                            path_track,
                            Some(split),
                            path_label.clone(),
                        );
                        if let Some(l) = last {
                            ends.push((l, String::new()));
                        }
                        far = far.max(next);
                        top = top.max(used);
                        path_track = used + 1;
                    }
                    col = far;
                    if ends.is_empty() {
                        prev = None;
                    } else {
                        let merge = self.put("bpmn.gateway.exclusive", "", col, *lane, track);
                        for (from, l) in ends {
                            self.edges.push((from, merge, l));
                        }
                        col += 1;
                        prev = Some(merge);
                    }
                }
            }
        }
        (prev, col, top)
    }
}

const COL_W: f64 = 170.0;
const TRACK_H: f64 = 130.0;
const LANE_HEAD: f64 = 30.0;

/// The branch below `root` as a BPMN process on a new sheet named `name`.
pub fn branch_to_bpmn(
    sheet: &Sheet,
    people: &BTreeMap<PersonId, Person>,
    root: NodeId,
    name: &str,
    words: &Words,
) -> Result<Sheet, ConvertError> {
    let r = sheet.nodes.get(&root).ok_or(ConvertError::NoTopic)?;
    if r.children.is_empty() {
        return Err(ConvertError::Empty);
    }
    let mut lane = person_of(r);
    let body = steps(sheet, &r.children, &mut lane);
    let first_lane = match body.first() {
        Some(Step::Element { lane, .. } | Step::Split { lane, .. }) => *lane,
        None => None,
    };
    let mut lay = Layout {
        placed: Vec::new(),
        lanes: Vec::new(),
        edges: Vec::new(),
    };
    let starts_itself =
        matches!(body.first(), Some(Step::Element { kind, .. }) if kind.starts_with("bpmn.start"));
    let start = (!starts_itself).then(|| lay.put("bpmn.start", &words.start, 0, first_lane, 0));
    let (last, col, _) = lay.sequence(&body, usize::from(start.is_some()), 0, start, String::new());
    if let Some(last) = last {
        let lane = lay.lanes[lay.placed[last].lane];
        let end = lay.put("bpmn.end", &words.end, col, lane, 0);
        lay.edges.push((last, end, String::new()));
    }

    // Lanes are only drawn when somebody is responsible for a step.
    let with_lanes = lay.lanes.iter().any(Option::is_some);
    let tracks: Vec<usize> = (0..lay.lanes.len())
        .map(|l| {
            lay.placed
                .iter()
                .filter(|p| p.lane == l)
                .map(|p| p.track)
                .max()
                .unwrap_or(0)
                + 1
        })
        .collect();
    // Without lanes everything shares one band.
    let lane_top: Vec<f64> = if with_lanes {
        tracks
            .iter()
            .scan(0.0, |y, t| {
                let top = *y;
                *y += *t as f64 * TRACK_H;
                Some(top)
            })
            .collect()
    } else {
        vec![0.0; lay.lanes.len()]
    };
    let height = if with_lanes {
        tracks.iter().sum::<usize>() as f64 * TRACK_H
    } else {
        (lay.placed.iter().map(|p| p.track).max().unwrap_or(0) + 1) as f64 * TRACK_H
    };
    let cols = lay.placed.iter().map(|p| p.col).max().unwrap_or(0) + 1;
    let x0 = if with_lanes {
        2.0 * LANE_HEAD + 40.0
    } else {
        0.0
    };
    let width = x0 + cols as f64 * COL_W;

    let mut out = diagram(name, SheetKind::Bpmn);
    if with_lanes {
        let pool_name = first_line(&r.text);
        add(
            &mut out,
            "bpmn.pool",
            &pool_name,
            Point::new(width / 2.0, height / 2.0),
            Some((width, height)),
        );
        for (i, l) in lay.lanes.iter().enumerate() {
            let label = l
                .and_then(|p| people.get(&p))
                .map_or_else(|| words.others.clone(), |p| p.name.clone());
            let h = tracks[i] as f64 * TRACK_H;
            add(
                &mut out,
                "bpmn.lane",
                &label,
                Point::new(width / 2.0 + LANE_HEAD / 2.0, lane_top[i] + h / 2.0),
                Some((width - LANE_HEAD, h)),
            );
        }
    }
    let ids: Vec<NodeId> = lay
        .placed
        .iter()
        .map(|p| {
            let y = if with_lanes { lane_top[p.lane] } else { 0.0 }
                + p.track as f64 * TRACK_H
                + TRACK_H / 2.0;
            add(
                &mut out,
                &p.kind,
                &p.text,
                Point::new(x0 + p.col as f64 * COL_W + COL_W / 2.0, y),
                None,
            )
        })
        .collect();
    for (a, b, label) in lay.edges {
        connect(&mut out, "bpmn.sequence_flow", ids[a], ids[b], &label);
    }
    Ok(out)
}

// ---------- ArchiMate ----------

#[derive(Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Debug)]
enum Layer {
    Motivation,
    Strategy,
    Business,
    Application,
    Technology,
    Physical,
    Implementation,
    Other,
}

fn layer_of_name(text: &str) -> Option<Layer> {
    let t = text.trim().to_lowercase();
    let t = t.trim_end_matches(|c: char| !c.is_alphanumeric());
    Some(match t {
        "motivation" | "ziele" | "goals" => Layer::Motivation,
        "strategy" | "strategie" => Layer::Strategy,
        "business" | "geschäft" | "fachlich" | "business layer" | "geschäftsschicht" => {
            Layer::Business
        }
        "application" | "anwendung" | "anwendungen" | "applications" | "application layer"
        | "anwendungsschicht" => Layer::Application,
        "technology" | "technologie" | "technik" | "infrastruktur" | "infrastructure"
        | "technology layer" | "technologieschicht" => Layer::Technology,
        "physical" | "physisch" => Layer::Physical,
        "implementation"
        | "implementierung"
        | "migration"
        | "implementation & migration"
        | "implementierung & migration" => Layer::Implementation,
        _ => return None,
    })
}

fn default_kind(layer: Layer) -> &'static str {
    match layer {
        Layer::Motivation => "Goal",
        Layer::Strategy => "Capability",
        Layer::Business => "BusinessProcess",
        Layer::Application | Layer::Other => "ApplicationComponent",
        Layer::Technology => "Node",
        Layer::Physical => "Equipment",
        Layer::Implementation => "WorkPackage",
    }
}

/// The type a tag stands for; layer-dependent words (process, service, ...)
/// take the prefix of the layer.
fn kind_of_tag(tag: &str, layer: Layer) -> Option<String> {
    let t = tag.trim_start_matches('#').to_lowercase();
    let prefix = match layer {
        Layer::Application => "Application",
        Layer::Technology | Layer::Physical => "Technology",
        _ => "Business",
    };
    let layered = |s: &str| Some(format!("{prefix}{s}"));
    match t.as_str() {
        "process" | "prozess" => layered("Process"),
        "function" | "funktion" => layered("Function"),
        "service" | "dienst" => layered("Service"),
        "interface" | "schnittstelle" => layered("Interface"),
        "event" | "ereignis" => layered("Event"),
        "interaction" | "interaktion" => layered("Interaction"),
        "collaboration" | "kollaboration" => layered("Collaboration"),
        "actor" | "akteur" => Some("BusinessActor".into()),
        "role" | "rolle" => Some("BusinessRole".into()),
        "object" | "objekt" | "geschäftsobjekt" => Some("BusinessObject".into()),
        "data" | "daten" | "datenobjekt" => Some("DataObject".into()),
        "component" | "komponente" | "app" | "anwendung" | "application" => {
            Some("ApplicationComponent".into())
        }
        "node" | "knoten" | "server" => Some("Node".into()),
        "device" | "gerät" => Some("Device".into()),
        "software" | "system" | "systemsoftware" => Some("SystemSoftware".into()),
        "network" | "netz" | "netzwerk" => Some("CommunicationNetwork".into()),
        "artifact" | "artefakt" => Some("Artifact".into()),
        "goal" | "ziel" => Some("Goal".into()),
        "requirement" | "anforderung" => Some("Requirement".into()),
        "driver" | "treiber" => Some("Driver".into()),
        "stakeholder" => Some("Stakeholder".into()),
        "principle" | "prinzip" => Some("Principle".into()),
        "outcome" | "ergebnis" => Some("Outcome".into()),
        "constraint" | "einschränkung" => Some("Constraint".into()),
        "capability" | "fähigkeit" => Some("Capability".into()),
        "resource" | "ressource" => Some("Resource".into()),
        "valuestream" | "wertstrom" => Some("ValueStream".into()),
        "courseofaction" | "vorgehen" => Some("CourseOfAction".into()),
        "workpackage" | "arbeitspaket" => Some("WorkPackage".into()),
        "deliverable" | "liefergegenstand" => Some("Deliverable".into()),
        "plateau" => Some("Plateau".into()),
        "gap" | "lücke" => Some("Gap".into()),
        "product" | "produkt" => Some("Product".into()),
        "contract" | "vertrag" => Some("Contract".into()),
        "location" | "ort" | "standort" => Some("Location".into()),
        "equipment" | "anlage" => Some("Equipment".into()),
        "facility" | "einrichtung" => Some("Facility".into()),
        "material" => Some("Material".into()),
        _ => None,
    }
}

fn is_active(kind: &str) -> bool {
    [
        "Actor",
        "Role",
        "Component",
        "Collaboration",
        "Interface",
        "Node",
        "Device",
        "SystemSoftware",
        "Equipment",
        "Facility",
    ]
    .iter()
    .any(|s| kind.ends_with(s))
}
fn is_behavior(kind: &str) -> bool {
    ["Process", "Function", "Service", "Event", "Interaction"]
        .iter()
        .any(|s| kind.ends_with(s))
}
fn is_passive(kind: &str) -> bool {
    [
        "BusinessObject",
        "DataObject",
        "Artifact",
        "Contract",
        "Representation",
        "Material",
    ]
    .iter()
    .any(|s| kind.ends_with(s))
}
fn is_motivation(kind: &str) -> bool {
    [
        "Goal",
        "Requirement",
        "Driver",
        "Stakeholder",
        "Principle",
        "Outcome",
        "Constraint",
        "Assessment",
        "Meaning",
        "Value",
    ]
    .iter()
    .any(|s| kind.ends_with(s))
}

/// The relationship between a topic and its subtopic, by their types.
fn relation_between(parent: &str, child: &str) -> &'static str {
    if parent == child {
        return "Composition";
    }
    if is_active(parent) && is_behavior(child) {
        return "Assignment";
    }
    if is_behavior(parent) && is_passive(child) {
        return "Access";
    }
    if (is_behavior(parent) && is_behavior(child))
        || (is_motivation(parent) && is_motivation(child))
    {
        return "Composition";
    }
    let layer = |k: &str| {
        ["Business", "Application", "Technology"]
            .into_iter()
            .find(|p| k.starts_with(p))
    };
    if is_active(parent)
        && is_active(child)
        && layer(parent).is_some()
        && layer(parent) == layer(child)
    {
        return "Composition";
    }
    "Association"
}

/// A connection label read as a relationship type.
fn relation_of_label(label: &str) -> &'static str {
    let l = label.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| l.contains(w));
    if has(&["dient", "serves", "nutzt", "uses", "bedient"]) {
        "Serving"
    } else if has(&[
        "realisiert",
        "realizes",
        "realises",
        "implementiert",
        "implements",
    ]) {
        "Realization"
    } else if has(&["liest", "schreibt", "reads", "writes", "zugriff", "access"]) {
        "Access"
    } else if has(&["löst aus", "triggers", "auslöser", "dann", "then"]) {
        "Triggering"
    } else if has(&["fließt", "flows", "flow", "sendet", "sends", "liefert"]) {
        "Flow"
    } else if has(&["beeinflusst", "influences"]) {
        "Influence"
    } else if has(&["ist ein", "is a", "spezialisiert"]) {
        "Specialization"
    } else if has(&["besteht aus", "consists of", "teil von", "part of"]) {
        "Composition"
    } else {
        "Association"
    }
}

const EL_W: f64 = 150.0;
const EL_H: f64 = 64.0;
const GAP_X: f64 = 40.0;
const GAP_Y: f64 = 34.0;
const PER_ROW: usize = 5;
const GROUP_HEAD: f64 = 36.0;
const GROUP_PAD: f64 = 24.0;

/// The branch below `root` as an ArchiMate view on a new sheet named `name`.
pub fn branch_to_archimate(sheet: &Sheet, root: NodeId, name: &str) -> Result<Sheet, ConvertError> {
    let r = sheet.nodes.get(&root).ok_or(ConvertError::NoTopic)?;
    if r.children.is_empty() {
        return Err(ConvertError::Empty);
    }
    // Every topic below the root, in tree order, with its layer and type.
    struct Item {
        source: NodeId,
        parent: Option<NodeId>,
        layer: Layer,
        kind: String,
        text: String,
    }
    let mut items: Vec<Item> = Vec::new();
    let mut groups: Vec<(Layer, String)> = Vec::new();
    fn walk(
        sheet: &Sheet,
        id: NodeId,
        parent: Option<NodeId>,
        layer: Layer,
        items: &mut Vec<Item>,
    ) {
        let Some(n) = sheet.nodes.get(&id) else {
            return;
        };
        let (text, tags) = name_and_tags(n);
        let kind = n
            .kind
            .as_deref()
            .and_then(|k| k.strip_prefix("archimate."))
            .map(str::to_owned)
            .or_else(|| tags.iter().find_map(|t| kind_of_tag(t, layer)))
            .unwrap_or_else(|| default_kind(layer).to_string());
        items.push(Item {
            source: id,
            parent,
            layer,
            kind,
            text,
        });
        for &c in &n.children {
            walk(sheet, c, Some(id), layer, items);
        }
    }
    for &c in &r.children {
        let Some(n) = sheet.nodes.get(&c) else {
            continue;
        };
        match layer_of_name(&first_line(&n.text)) {
            Some(layer) if n.kind.is_none() => {
                groups.push((layer, first_line(&n.text)));
                for &g in &n.children {
                    walk(sheet, g, None, layer, &mut items);
                }
            }
            _ => walk(sheet, c, None, Layer::Other, &mut items),
        }
    }
    // Layers top to bottom in the usual order; topics outside a layer last.
    let mut order: Vec<Layer> = items.iter().map(|i| i.layer).collect();
    order.sort();
    order.dedup();
    let mut out = diagram(name, SheetKind::Archimate);
    let mut ids: HashMap<NodeId, (NodeId, String)> = HashMap::new();
    let mut y = 0.0;
    let row_w = PER_ROW as f64 * EL_W + (PER_ROW - 1) as f64 * GAP_X;
    let mut placements = Vec::new();
    for layer in order {
        let members: Vec<&Item> = items.iter().filter(|i| i.layer == layer).collect();
        let rows = members.len().div_ceil(PER_ROW);
        let grouped = groups
            .iter()
            .find(|(l, _)| *l == layer)
            .map(|(_, n)| n.clone());
        let inner_top = y + if grouped.is_some() { GROUP_HEAD } else { 0.0 };
        let inner_h = rows as f64 * EL_H + rows.saturating_sub(1) as f64 * GAP_Y;
        if let Some(title) = grouped {
            let h = GROUP_HEAD + inner_h + GROUP_PAD;
            let w = row_w + 2.0 * GROUP_PAD;
            add(
                &mut out,
                "archimate.Grouping",
                &title,
                Point::new(row_w / 2.0, y + h / 2.0),
                Some((w, h)),
            );
            y += h + GAP_Y * 1.5;
        } else {
            y += inner_h + GAP_Y * 1.5;
        }
        for (i, item) in members.iter().enumerate() {
            let (row, col) = (i / PER_ROW, i % PER_ROW);
            let cx = col as f64 * (EL_W + GAP_X) + EL_W / 2.0;
            let cy = inner_top + row as f64 * (EL_H + GAP_Y) + EL_H / 2.0;
            placements.push((
                item.source,
                format!("archimate.{}", item.kind),
                item.text.clone(),
                Point::new(cx, cy),
            ));
        }
    }
    for (source, kind, text, at) in placements {
        let kind = if element(&kind).is_some() {
            kind
        } else {
            "archimate.ApplicationComponent".into()
        };
        let id = add(&mut out, &kind, &text, at, Some((EL_W, EL_H)));
        ids.insert(source, (id, kind));
    }
    for item in &items {
        if let Some(parent) = item.parent {
            let (Some((p, pk)), Some((c, ck))) = (ids.get(&parent), ids.get(&item.source)) else {
                continue;
            };
            let rel = relation_between(
                pk.trim_start_matches("archimate."),
                ck.trim_start_matches("archimate."),
            );
            connect(&mut out, &format!("archimate.{rel}"), *p, *c, "");
        }
    }
    // Connections drawn between topics of the branch.
    for e in sheet.edges.values() {
        if let (Some((a, _)), Some((b, _))) = (ids.get(&e.source), ids.get(&e.target)) {
            let rel = e
                .kind
                .as_deref()
                .filter(|k| k.starts_with("archimate."))
                .map_or_else(
                    || format!("archimate.{}", relation_of_label(&e.label)),
                    str::to_owned,
                );
            connect(&mut out, &rel, *a, *b, &e.label);
        }
    }
    Ok(out)
}
