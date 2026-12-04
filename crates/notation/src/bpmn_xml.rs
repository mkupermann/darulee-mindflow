//! BPMN 2.0 XML with diagram interchange (BPMN DI), as Camunda Modeler and
//! bpmn.io read and write it.

use std::collections::{BTreeMap, HashMap};
use std::fmt::Write;

use mindmap_core::uuid::Uuid;
use mindmap_core::{Edge, EdgeId, LayoutKind, Node, NodeId, Point, Sheet, SheetId, SheetKind};

use crate::rules::{is_flow_node, pool_of};
use crate::{Bounds, ExchangeError, Sizes, bounds, xml_escape};

const EVENT_TAGS: [(&str, &str); 5] = [
    ("start", "startEvent"),
    ("intermediate_catch", "intermediateCatchEvent"),
    ("intermediate_throw", "intermediateThrowEvent"),
    ("boundary", "boundaryEvent"),
    ("end", "endEvent"),
];

const TRIGGERS: [(&str, &str); 7] = [
    ("message", "messageEventDefinition"),
    ("timer", "timerEventDefinition"),
    ("error", "errorEventDefinition"),
    ("signal", "signalEventDefinition"),
    ("conditional", "conditionalEventDefinition"),
    ("escalation", "escalationEventDefinition"),
    ("terminate", "terminateEventDefinition"),
];

const ACTIVITY_TAGS: [(&str, &str); 11] = [
    ("task", "task"),
    ("task.user", "userTask"),
    ("task.service", "serviceTask"),
    ("task.script", "scriptTask"),
    ("task.send", "sendTask"),
    ("task.receive", "receiveTask"),
    ("task.manual", "manualTask"),
    ("task.business_rule", "businessRuleTask"),
    ("subprocess", "subProcess"),
    ("subprocess_expanded", "subProcess"),
    ("call_activity", "callActivity"),
];

const GATEWAY_TAGS: [(&str, &str); 5] = [
    ("gateway.exclusive", "exclusiveGateway"),
    ("gateway.parallel", "parallelGateway"),
    ("gateway.inclusive", "inclusiveGateway"),
    ("gateway.event_based", "eventBasedGateway"),
    ("gateway.complex", "complexGateway"),
];

/// XML tag and event definition for a node kind (`bpmn.` already removed).
fn tag_of(kind: &str) -> Option<(&'static str, Option<&'static str>)> {
    for (k, tag) in EVENT_TAGS {
        if kind == k {
            return Some((tag, None));
        }
        if let Some(t) = kind.strip_prefix(k).and_then(|r| r.strip_prefix('.')) {
            return Some((tag, TRIGGERS.iter().find(|x| x.0 == t).map(|x| x.1)));
        }
    }
    ACTIVITY_TAGS
        .iter()
        .chain(&GATEWAY_TAGS)
        .find(|x| x.0 == kind)
        .map(|x| (x.1, None))
}

fn nid(id: NodeId) -> String {
    format!("N_{}", id.0.simple())
}

fn eid(id: EdgeId) -> String {
    format!("E_{}", id.0.simple())
}

/// Where the straight line between two boxes leaves the first one.
fn border_point(from: &Bounds, to: &Bounds) -> (f64, f64) {
    let (cx, cy) = from.center();
    let (tx, ty) = to.center();
    let (dx, dy) = (tx - cx, ty - cy);
    if dx == 0.0 && dy == 0.0 {
        return (cx, cy);
    }
    let sx = if dx != 0.0 {
        (from.w / 2.0) / dx.abs()
    } else {
        f64::INFINITY
    };
    let sy = if dy != 0.0 {
        (from.h / 2.0) / dy.abs()
    } else {
        f64::INFINITY
    };
    let s = sx.min(sy);
    (cx + dx * s, cy + dy * s)
}

/// Writes one sheet as BPMN 2.0 XML. `routes` gives waypoints for edges the
/// UI routed (orthogonal); other edges get a straight line.
pub fn export(sheet: &Sheet, sizes: &Sizes, routes: &HashMap<EdgeId, Vec<Point>>) -> String {
    let kind = |n: &Node| {
        n.kind
            .as_deref()
            .and_then(|k| k.strip_prefix("bpmn."))
            .unwrap_or("")
            .to_string()
    };
    let boxes: BTreeMap<NodeId, Bounds> = sheet
        .nodes
        .values()
        .map(|n| (n.id, bounds(n, sizes)))
        .collect();
    let nodes: Vec<&Node> = sheet
        .nodes
        .values()
        .filter(|n| n.kind.as_deref().is_some_and(|k| k.starts_with("bpmn.")))
        .collect();
    let pools: Vec<&Node> = nodes
        .iter()
        .copied()
        .filter(|n| kind(n) == "pool")
        .collect();

    // Innermost expanded sub-process around each element (by centre).
    let parent_sub = |n: &Node| -> Option<NodeId> {
        nodes
            .iter()
            .filter(|s| {
                kind(s) == "subprocess_expanded"
                    && s.id != n.id
                    && boxes[&s.id].contains(n.position.x, n.position.y)
                    && boxes[&s.id].area() > boxes[&n.id].area()
            })
            .min_by(|a, b| boxes[&a.id].area().total_cmp(&boxes[&b.id].area()))
            .map(|s| s.id)
    };
    // Activity a boundary event sits on.
    let attached_to = |n: &Node| -> Option<NodeId> {
        nodes
            .iter()
            .filter(|a| {
                let k = kind(a);
                (k.starts_with("task") || k.starts_with("subprocess") || k == "call_activity")
                    && a.id != n.id
            })
            .filter(|a| {
                let b = boxes[&a.id];
                let grown = Bounds {
                    x: b.x - 20.0,
                    y: b.y - 20.0,
                    w: b.w + 40.0,
                    h: b.h + 40.0,
                };
                grown.contains(n.position.x, n.position.y)
            })
            .min_by(|a, b| boxes[&a.id].area().total_cmp(&boxes[&b.id].area()))
            .map(|a| a.id)
    };

    let mut out = String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
    out.push_str("<definitions xmlns=\"http://www.omg.org/spec/BPMN/20100524/MODEL\" xmlns:bpmndi=\"http://www.omg.org/spec/BPMN/20100524/DI\" xmlns:dc=\"http://www.omg.org/spec/DD/20100524/DC\" xmlns:di=\"http://www.omg.org/spec/DD/20100524/DI\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\" id=\"Definitions_1\" targetNamespace=\"http://bpmn.io/schema/bpmn\" exporter=\"D'arulee MindFlow\">\n");

    let process_id = |pool: Option<NodeId>| {
        pool.map_or_else(
            || "Process_1".to_string(),
            |p| format!("Process_{}", p.0.simple()),
        )
    };
    let edge_kind = |e: &Edge| e.kind.as_deref().unwrap_or("").to_string();
    let exportable = |id: NodeId| {
        sheet
            .nodes
            .get(&id)
            .is_some_and(|n| n.kind.as_deref().is_some_and(|k| k.starts_with("bpmn.")))
    };
    let edges: Vec<&Edge> = sheet
        .edges
        .values()
        .filter(|e| exportable(e.source) && exportable(e.target))
        .collect();
    let is_message = |e: &Edge| edge_kind(e) == "bpmn.message_flow" && !pools.is_empty();

    if !pools.is_empty() {
        out.push_str("  <collaboration id=\"Collaboration_1\">\n");
        for p in &pools {
            let _ = writeln!(
                out,
                "    <participant id=\"{}\" name=\"{}\" processRef=\"{}\"/>",
                nid(p.id),
                xml_escape(&p.text),
                process_id(Some(p.id))
            );
        }
        for e in edges.iter().filter(|e| is_message(e)) {
            let _ = writeln!(
                out,
                "    <messageFlow id=\"{}\" name=\"{}\" sourceRef=\"{}\" targetRef=\"{}\"/>",
                eid(e.id),
                xml_escape(&e.label),
                nid(e.source),
                nid(e.target)
            );
        }
        out.push_str("  </collaboration>\n");
    }

    // One process per pool, plus one for everything outside pools.
    let home = |n: &Node| pool_of(sheet, sizes, n.id).filter(|_| kind(n) != "pool");
    let mut groups: Vec<Option<NodeId>> = pools.iter().map(|p| Some(p.id)).collect();
    if pools.is_empty() || nodes.iter().any(|n| kind(n) != "pool" && home(n).is_none()) {
        groups.push(None);
    }
    for pool in &groups {
        let _ = writeln!(
            out,
            "  <process id=\"{}\" isExecutable=\"false\">",
            process_id(*pool)
        );
        let members: Vec<&Node> = nodes
            .iter()
            .copied()
            .filter(|n| kind(n) != "pool" && home(n) == *pool)
            .collect();
        let lanes: Vec<&Node> = members
            .iter()
            .copied()
            .filter(|n| kind(n) == "lane")
            .collect();
        if !lanes.is_empty() {
            let _ = writeln!(out, "    <laneSet id=\"LaneSet_{}\">", process_id(*pool));
            for lane in &lanes {
                let _ = writeln!(
                    out,
                    "      <lane id=\"{}\" name=\"{}\">",
                    nid(lane.id),
                    xml_escape(&lane.text)
                );
                for m in members.iter().filter(|m| {
                    is_flow_node(m.kind.as_deref())
                        && boxes[&lane.id].contains(m.position.x, m.position.y)
                }) {
                    let _ = writeln!(out, "        <flowNodeRef>{}</flowNodeRef>", nid(m.id));
                }
                out.push_str("      </lane>\n");
            }
            out.push_str("    </laneSet>\n");
        }
        // Elements level by level: `within` is the enclosing expanded sub-process.
        #[allow(clippy::too_many_arguments)]
        fn level(
            out: &mut String,
            within: Option<NodeId>,
            depth: usize,
            members: &[&Node],
            edges: &[&Edge],
            parent_sub: &dyn Fn(&Node) -> Option<NodeId>,
            attached_to: &dyn Fn(&Node) -> Option<NodeId>,
            is_message: &dyn Fn(&Edge) -> bool,
            sheet: &Sheet,
        ) {
            let pad = "  ".repeat(depth);
            for n in members.iter().filter(|n| parent_sub(n) == within) {
                let k = n
                    .kind
                    .as_deref()
                    .and_then(|k| k.strip_prefix("bpmn."))
                    .unwrap_or("");
                let name = xml_escape(&n.text);
                let id = nid(n.id);
                match k {
                    "lane" => {}
                    "data_object" => {
                        let _ = writeln!(
                            out,
                            "{pad}<dataObjectReference id=\"{id}\" name=\"{name}\" dataObjectRef=\"{id}_data\"/>\n{pad}<dataObject id=\"{id}_data\"/>"
                        );
                    }
                    "data_store" => {
                        let _ = writeln!(
                            out,
                            "{pad}<dataStoreReference id=\"{id}\" name=\"{name}\"/>"
                        );
                    }
                    "annotation" => {
                        let _ = writeln!(
                            out,
                            "{pad}<textAnnotation id=\"{id}\"><text>{name}</text></textAnnotation>"
                        );
                    }
                    "subprocess_expanded" => {
                        let _ = writeln!(out, "{pad}<subProcess id=\"{id}\" name=\"{name}\">");
                        level(
                            out,
                            Some(n.id),
                            depth + 1,
                            members,
                            edges,
                            parent_sub,
                            attached_to,
                            is_message,
                            sheet,
                        );
                        let _ = writeln!(out, "{pad}</subProcess>");
                    }
                    _ => {
                        let Some((tag, def)) = tag_of(k) else {
                            continue;
                        };
                        let attached = if tag == "boundaryEvent" {
                            match attached_to(n) {
                                Some(a) => format!(" attachedToRef=\"{}\"", nid(a)),
                                // Not on an activity: written as a catching event so the file stays valid.
                                None => String::new(),
                            }
                        } else {
                            String::new()
                        };
                        let tag = if tag == "boundaryEvent" && attached.is_empty() {
                            "intermediateCatchEvent"
                        } else {
                            tag
                        };
                        match def {
                            Some(d) => {
                                let _ = writeln!(
                                    out,
                                    "{pad}<{tag} id=\"{id}\" name=\"{name}\"{attached}><{d} id=\"{id}_def\"/></{tag}>"
                                );
                            }
                            None => {
                                let _ = writeln!(
                                    out,
                                    "{pad}<{tag} id=\"{id}\" name=\"{name}\"{attached}/>"
                                );
                            }
                        }
                    }
                }
            }
            // Flows belong to the level of their source.
            for e in edges.iter().filter(|e| !is_message(e)) {
                let Some(src) = members.iter().find(|n| n.id == e.source) else {
                    continue;
                };
                if parent_sub(src) != within {
                    continue;
                }
                let (id, name, s, t) = (
                    eid(e.id),
                    xml_escape(&e.label),
                    nid(e.source),
                    nid(e.target),
                );
                let flow = e.kind.as_deref() == Some("bpmn.sequence_flow")
                    && is_flow_node(src.kind.as_deref())
                    && is_flow_node(sheet.nodes.get(&e.target).and_then(|n| n.kind.as_deref()));
                if flow {
                    let _ = writeln!(
                        out,
                        "{pad}<sequenceFlow id=\"{id}\" name=\"{name}\" sourceRef=\"{s}\" targetRef=\"{t}\"/>"
                    );
                } else {
                    let _ = writeln!(
                        out,
                        "{pad}<association id=\"{id}\" sourceRef=\"{s}\" targetRef=\"{t}\"/>"
                    );
                }
            }
        }
        level(
            &mut out,
            None,
            2,
            &members,
            &edges,
            &parent_sub,
            &attached_to,
            &is_message,
            sheet,
        );
        out.push_str("  </process>\n");
    }

    // Diagram interchange.
    let plane = if pools.is_empty() {
        "Process_1".to_string()
    } else {
        "Collaboration_1".to_string()
    };
    let _ = writeln!(
        out,
        "  <bpmndi:BPMNDiagram id=\"BPMNDiagram_1\" name=\"{}\">\n    <bpmndi:BPMNPlane id=\"BPMNPlane_1\" bpmnElement=\"{plane}\">",
        xml_escape(&sheet.name)
    );
    // Containers first, large before small, so viewers draw them behind.
    let mut shapes: Vec<&Node> = nodes.clone();
    shapes.sort_by(|a, b| boxes[&b.id].area().total_cmp(&boxes[&a.id].area()));
    for n in shapes {
        let b = boxes[&n.id];
        let k = kind(n);
        let extra = match k.as_str() {
            "pool" | "lane" => " isHorizontal=\"true\"",
            "subprocess_expanded" => " isExpanded=\"true\"",
            "subprocess" => " isExpanded=\"false\"",
            _ => "",
        };
        let _ = writeln!(
            out,
            "      <bpmndi:BPMNShape id=\"{0}_di\" bpmnElement=\"{0}\"{extra}><dc:Bounds x=\"{1:.1}\" y=\"{2:.1}\" width=\"{3:.1}\" height=\"{4:.1}\"/></bpmndi:BPMNShape>",
            nid(n.id),
            b.x,
            b.y,
            b.w,
            b.h
        );
    }
    for e in &edges {
        if edge_kind(e) == "bpmn.message_flow" && pools.is_empty() {
            continue;
        }
        let points: Vec<(f64, f64)> = match routes.get(&e.id).filter(|r| r.len() >= 2) {
            Some(r) => r.iter().map(|p| (p.x, p.y)).collect(),
            None => vec![
                border_point(&boxes[&e.source], &boxes[&e.target]),
                border_point(&boxes[&e.target], &boxes[&e.source]),
            ],
        };
        let _ = write!(
            out,
            "      <bpmndi:BPMNEdge id=\"{0}_di\" bpmnElement=\"{0}\">",
            eid(e.id)
        );
        for (x, y) in points {
            let _ = write!(out, "<di:waypoint x=\"{x:.1}\" y=\"{y:.1}\"/>");
        }
        out.push_str("</bpmndi:BPMNEdge>\n");
    }
    out.push_str("    </bpmndi:BPMNPlane>\n  </bpmndi:BPMNDiagram>\n</definitions>\n");
    out
}

/// Node kind for an element of a BPMN file.
fn kind_of(el: roxmltree::Node, expanded: Option<bool>) -> Option<String> {
    let tag = el.tag_name().name();
    if let Some((k, _)) = EVENT_TAGS.iter().find(|x| x.1 == tag) {
        let trigger = el.children().find_map(|c| {
            TRIGGERS
                .iter()
                .find(|t| t.1 == c.tag_name().name())
                .map(|t| t.0)
        });
        return Some(match trigger {
            Some(t) => format!("bpmn.{k}.{t}"),
            // Our catalogue has no plain catching or boundary event.
            None if *k == "intermediate_catch" || *k == "boundary" => format!("bpmn.{k}.message"),
            None => format!("bpmn.{k}"),
        });
    }
    let k = match tag {
        "subProcess" | "transaction" | "adHocSubProcess" => {
            if expanded == Some(false) {
                "subprocess"
            } else {
                "subprocess_expanded"
            }
        }
        "participant" => "pool",
        "lane" => "lane",
        "dataObjectReference" | "dataObject" | "dataInput" | "dataOutput" => "data_object",
        "dataStoreReference" => "data_store",
        "textAnnotation" => "annotation",
        "group" => return None,
        other => {
            ACTIVITY_TAGS
                .iter()
                .chain(&GATEWAY_TAGS)
                .find(|x| x.1 == other && x.0 != "subprocess" && x.0 != "subprocess_expanded")?
                .0
        }
    };
    Some(format!("bpmn.{k}"))
}

/// Reads a BPMN 2.0 file into a new sheet (free layout, fixed sizes from DI).
pub fn import(xml: &str, sheet_name: &str) -> Result<Sheet, ExchangeError> {
    let doc = roxmltree::Document::parse(xml)?;
    let root = doc.root_element();
    if root.tag_name().name() != "definitions" {
        return Err(ExchangeError::Format("not a BPMN file (no <definitions>)"));
    }
    let num = |n: roxmltree::Node, a: &str| n.attribute(a).and_then(|v| v.parse::<f64>().ok());
    // DI: bounds and waypoints by element id (first diagram only).
    let mut di_bounds: HashMap<&str, (Bounds, Option<bool>)> = HashMap::new();
    let plane = root
        .descendants()
        .find(|n| n.tag_name().name() == "BPMNPlane");
    for shape in plane
        .iter()
        .flat_map(|p| p.descendants())
        .filter(|n| n.tag_name().name() == "BPMNShape")
    {
        let (Some(el), Some(b)) = (
            shape.attribute("bpmnElement"),
            shape.children().find(|c| c.tag_name().name() == "Bounds"),
        ) else {
            continue;
        };
        if let (Some(x), Some(y), Some(w), Some(h)) =
            (num(b, "x"), num(b, "y"), num(b, "width"), num(b, "height"))
        {
            di_bounds.insert(
                el,
                (
                    Bounds {
                        x,
                        y,
                        w: w.max(1.0),
                        h: h.max(1.0),
                    },
                    shape.attribute("isExpanded").map(|v| v == "true"),
                ),
            );
        }
    }

    let mut sheet = Sheet::new(SheetId::new(), sheet_name, SheetKind::Bpmn);
    sheet.layout = LayoutKind::Free;
    let mut ids: HashMap<String, NodeId> = HashMap::new();
    let mut without_di = 0usize;
    let mut add =
        |sheet: &mut Sheet, xml_id: &str, kind: String, text: String, b: Option<Bounds>| {
            let id = NodeId(Uuid::new_v4());
            let info = crate::element(&kind);
            let b = b.unwrap_or_else(|| {
                // No diagram information: a simple row, so nothing is lost.
                let (w, h) = info.map_or((110.0, 76.0), |i| (i.width, i.height));
                without_di += 1;
                Bounds {
                    x: 160.0 * (without_di - 1) as f64,
                    y: -300.0,
                    w,
                    h,
                }
            });
            let mut n = Node::new(id, None, text, Point::new(b.x + b.w / 2.0, b.y + b.h / 2.0));
            n.kind = Some(kind);
            n.size = Some(Point::new(b.w, b.h));
            sheet.nodes.insert(id, n);
            ids.insert(xml_id.to_string(), id);
        };

    // A participant stands for its process in message flows.
    let mut process_pool: HashMap<&str, &str> = HashMap::new();
    let mut elements: Vec<roxmltree::Node> = Vec::new();
    for el in root.descendants().filter(|n| n.is_element()) {
        let tag = el.tag_name().name();
        if tag == "participant"
            && let (Some(id), Some(p)) = (el.attribute("id"), el.attribute("processRef"))
        {
            process_pool.insert(p, id);
        }
        if el.attribute("id").is_some() && !tag.starts_with("BPMN") {
            elements.push(el);
        }
    }
    // Larger shapes first: containers end up behind their content.
    let area = |el: &roxmltree::Node| {
        el.attribute("id")
            .and_then(|i| di_bounds.get(i))
            .map_or(0.0, |b| b.0.area())
    };
    elements.sort_by(|a, b| area(b).total_cmp(&area(a)));
    for el in &elements {
        let id = el.attribute("id").expect("filtered");
        let di = di_bounds.get(id);
        let tag = el.tag_name().name();
        // Pools without a shape (collapsed away) and data objects behind references are not drawn.
        if di.is_none()
            && matches!(
                tag,
                "participant" | "lane" | "dataObject" | "dataInput" | "dataOutput"
            )
        {
            continue;
        }
        let Some(kind) = kind_of(*el, di.and_then(|d| d.1)) else {
            continue;
        };
        let text = match tag {
            "textAnnotation" => el
                .children()
                .find(|c| c.tag_name().name() == "text")
                .and_then(|t| t.text())
                .unwrap_or_default()
                .to_string(),
            _ => el.attribute("name").unwrap_or_default().to_string(),
        };
        add(&mut sheet, id, kind, text, di.map(|d| d.0));
    }
    sheet.roots = sheet.nodes.keys().copied().collect();
    // Draw order: big containers first.
    let size = |s: &Sheet, id: &NodeId| s.nodes[id].size.map_or(0.0, |p| p.x * p.y);
    let mut roots = sheet.roots.clone();
    roots.sort_by(|a, b| size(&sheet, b).total_cmp(&size(&sheet, a)));
    sheet.roots = roots;

    let resolve = |r: &str| {
        ids.get(r)
            .or_else(|| process_pool.get(r).and_then(|p| ids.get(*p)))
            .copied()
    };
    let connect =
        |sheet: &mut Sheet, kind: &str, s: Option<NodeId>, t: Option<NodeId>, label: &str| {
            if let (Some(s), Some(t)) = (s, t)
                && s != t
            {
                let mut e = Edge::new(EdgeId(Uuid::new_v4()), s, t, label);
                e.kind = Some(kind.to_string());
                sheet.edges.insert(e.id, e);
            }
        };
    for el in root.descendants().filter(|n| n.is_element()) {
        let (s, t) = (
            el.attribute("sourceRef").and_then(resolve),
            el.attribute("targetRef").and_then(resolve),
        );
        let name = el.attribute("name").unwrap_or_default();
        match el.tag_name().name() {
            "sequenceFlow" => connect(&mut sheet, "bpmn.sequence_flow", s, t, name),
            "messageFlow" => connect(&mut sheet, "bpmn.message_flow", s, t, name),
            "association" => connect(&mut sheet, "bpmn.association", s, t, ""),
            tag @ ("dataInputAssociation" | "dataOutputAssociation") => {
                // The activity is the parent; the other end is in a child element.
                let activity = el
                    .parent()
                    .and_then(|p| p.attribute("id"))
                    .and_then(resolve);
                let child = |name: &str| {
                    el.children()
                        .find(|c| c.tag_name().name() == name)
                        .and_then(|c| c.text())
                        .and_then(|r| resolve(r.trim()))
                };
                if tag == "dataInputAssociation" {
                    connect(
                        &mut sheet,
                        "bpmn.data_association",
                        child("sourceRef"),
                        activity,
                        "",
                    );
                } else {
                    connect(
                        &mut sheet,
                        "bpmn.data_association",
                        activity,
                        child("targetRef"),
                        "",
                    );
                }
            }
            _ => {}
        }
    }
    if sheet.nodes.is_empty() {
        return Err(ExchangeError::Format("the BPMN file contains no elements"));
    }
    Ok(sheet)
}
