//! ArchiMate Model Exchange File Format (The Open Group), as Archi reads and
//! writes it: elements, relationships and one diagram view per sheet.

use std::collections::HashMap;
use std::fmt::Write;

use mindmap_core::uuid::Uuid;
use mindmap_core::{Edge, EdgeId, LayoutKind, Node, NodeId, Point, Sheet, SheetId, SheetKind};

use crate::{Bounds, ExchangeError, Sizes, bounds, xml_escape};

const NS: &str = "http://www.opengroup.org/xsd/archimate/3.0/";

fn nid(id: NodeId) -> String {
    format!("id-{}", id.0.simple())
}

fn eid(id: EdgeId) -> String {
    format!("id-{}", id.0.simple())
}

fn ty(kind: Option<&str>) -> Option<&str> {
    kind?.strip_prefix("archimate.")
}

/// Writes the sheets as one model with a view per sheet.
pub fn export(title: &str, sheets: &[(&Sheet, &Sizes)]) -> String {
    let mut out = String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
    let _ = writeln!(
        out,
        "<model xmlns=\"{NS}\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\" xsi:schemaLocation=\"{NS} http://www.opengroup.org/xsd/archimate/3.1/archimate3_Diagram.xsd\" identifier=\"id-model\">"
    );
    let name = if title.trim().is_empty() {
        "Model"
    } else {
        title.trim()
    };
    let _ = writeln!(out, "  <name xml:lang=\"en\">{}</name>", xml_escape(name));
    out.push_str("  <elements>\n");
    for (sheet, _) in sheets {
        for n in sheet.nodes.values() {
            let Some(t) = ty(n.kind.as_deref()) else {
                continue;
            };
            let _ = writeln!(
                out,
                "    <element identifier=\"{}\" xsi:type=\"{t}\">",
                nid(n.id)
            );
            let _ = writeln!(
                out,
                "      <name xml:lang=\"en\">{}</name>",
                xml_escape(&n.text)
            );
            if !n.note.trim().is_empty() {
                let _ = writeln!(
                    out,
                    "      <documentation xml:lang=\"en\">{}</documentation>",
                    xml_escape(n.note.trim())
                );
            }
            out.push_str("    </element>\n");
        }
    }
    out.push_str("  </elements>\n");
    let valid = |sheet: &Sheet, e: &Edge| {
        ty(e.kind.as_deref()).is_some()
            && [e.source, e.target].iter().all(|id| {
                sheet
                    .nodes
                    .get(id)
                    .is_some_and(|n| ty(n.kind.as_deref()).is_some())
            })
    };
    if sheets
        .iter()
        .any(|(s, _)| s.edges.values().any(|e| valid(s, e)))
    {
        out.push_str("  <relationships>\n");
        for (sheet, _) in sheets {
            for e in sheet.edges.values().filter(|e| valid(sheet, e)) {
                let t = ty(e.kind.as_deref()).expect("valid");
                let _ = write!(
                    out,
                    "    <relationship identifier=\"{}\" source=\"{}\" target=\"{}\" xsi:type=\"{t}\"",
                    eid(e.id),
                    nid(e.source),
                    nid(e.target)
                );
                if e.label.is_empty() {
                    out.push_str("/>\n");
                } else {
                    let _ = writeln!(
                        out,
                        ">\n      <name xml:lang=\"en\">{}</name>\n    </relationship>",
                        xml_escape(&e.label)
                    );
                }
            }
        }
        out.push_str("  </relationships>\n");
    }
    out.push_str("  <views>\n    <diagrams>\n");
    for (sheet, sizes) in sheets {
        let _ = writeln!(
            out,
            "      <view identifier=\"id-view-{}\" xsi:type=\"Diagram\">",
            sheet.id.0.simple()
        );
        let _ = writeln!(
            out,
            "        <name xml:lang=\"en\">{}</name>",
            xml_escape(&sheet.name)
        );
        // Larger boxes first, so groupings lie behind.
        let mut nodes: Vec<(&Node, Bounds)> = sheet
            .nodes
            .values()
            .filter(|n| ty(n.kind.as_deref()).is_some())
            .map(|n| (n, bounds(n, sizes)))
            .collect();
        nodes.sort_by(|a, b| b.1.area().total_cmp(&a.1.area()));
        for (n, b) in nodes {
            let _ = writeln!(
                out,
                "        <node identifier=\"{0}-v\" elementRef=\"{0}\" xsi:type=\"Element\" x=\"{1}\" y=\"{2}\" w=\"{3}\" h=\"{4}\"/>",
                nid(n.id),
                b.x.round() as i64,
                b.y.round() as i64,
                b.w.round().max(1.0) as i64,
                b.h.round().max(1.0) as i64
            );
        }
        for e in sheet.edges.values().filter(|e| valid(sheet, e)) {
            let _ = writeln!(
                out,
                "        <connection identifier=\"{0}-v\" relationshipRef=\"{0}\" xsi:type=\"Relationship\" source=\"{1}-v\" target=\"{2}-v\"/>",
                eid(e.id),
                nid(e.source),
                nid(e.target)
            );
        }
        out.push_str("      </view>\n");
    }
    out.push_str("    </diagrams>\n  </views>\n</model>\n");
    out
}

fn child_text(n: roxmltree::Node, tag: &str) -> String {
    n.children()
        .find(|c| c.tag_name().name() == tag)
        .and_then(|c| c.text())
        .unwrap_or_default()
        .trim()
        .to_string()
}

/// Reads a model: one sheet per diagram view; without views, one sheet with
/// all elements in a grid. Returns the model name and the sheets.
pub fn import(xml: &str, default_sheet: &str) -> Result<(String, Vec<Sheet>), ExchangeError> {
    let doc = roxmltree::Document::parse(xml)?;
    let model = doc.root_element();
    if model.tag_name().name() != "model"
        || model
            .tag_name()
            .namespace()
            .is_none_or(|ns| !ns.contains("archimate"))
    {
        return Err(ExchangeError::Format(
            "not an ArchiMate exchange file (no <model>)",
        ));
    }
    let xsi_type = |n: roxmltree::Node| {
        n.attributes()
            .find(|a| a.name() == "type")
            .map(|a| a.value().rsplit(':').next().unwrap_or_default().to_string())
    };
    struct El {
        ty: String,
        name: String,
        doc: String,
    }
    let mut elements: HashMap<&str, El> = HashMap::new();
    let mut order: Vec<&str> = Vec::new();
    for e in model
        .descendants()
        .filter(|n| n.tag_name().name() == "element")
    {
        let (Some(id), Some(t)) = (e.attribute("identifier"), xsi_type(e)) else {
            continue;
        };
        // Older files call the junctions just "Junction".
        let t = if t == "Junction" {
            "AndJunction".to_string()
        } else {
            t
        };
        if crate::element(&format!("archimate.{t}")).is_none() {
            continue;
        }
        elements.insert(
            id,
            El {
                ty: t,
                name: child_text(e, "name"),
                doc: child_text(e, "documentation"),
            },
        );
        order.push(id);
    }
    struct Rel<'a> {
        ty: String,
        source: &'a str,
        target: &'a str,
        name: String,
    }
    let mut rels: HashMap<&str, Rel> = HashMap::new();
    for r in model
        .descendants()
        .filter(|n| n.tag_name().name() == "relationship")
    {
        if let (Some(id), Some(t), Some(s), Some(g)) = (
            r.attribute("identifier"),
            xsi_type(r),
            r.attribute("source"),
            r.attribute("target"),
        ) {
            let t = if crate::edge_style(&format!("archimate.{t}")).is_some() {
                t
            } else {
                "Association".to_string()
            };
            rels.insert(
                id,
                Rel {
                    ty: t,
                    source: s,
                    target: g,
                    name: child_text(r, "name"),
                },
            );
        }
    }
    if elements.is_empty() {
        return Err(ExchangeError::Format(
            "the ArchiMate file contains no elements",
        ));
    }
    let make = |el: &El, b: Bounds| {
        let mut n = Node::new(
            NodeId(Uuid::new_v4()),
            None,
            el.name.clone(),
            Point::new(b.x + b.w / 2.0, b.y + b.h / 2.0),
        );
        n.kind = Some(format!("archimate.{}", el.ty));
        n.note = el.doc.clone();
        n.size = Some(Point::new(b.w, b.h));
        n
    };
    let edge = |r: &Rel, s: NodeId, t: NodeId| {
        let mut e = Edge::new(EdgeId(Uuid::new_v4()), s, t, r.name.clone());
        e.kind = Some(format!("archimate.{}", r.ty));
        e
    };
    let mut sheets = Vec::new();
    for view in model
        .descendants()
        .filter(|n| n.tag_name().name() == "view")
    {
        let name = child_text(view, "name");
        let mut sheet = Sheet::new(
            SheetId::new(),
            if name.is_empty() {
                default_sheet.to_string()
            } else {
                name
            },
            SheetKind::Archimate,
        );
        sheet.layout = LayoutKind::Free;
        // View node id → our node; and element id → our node (for relationships).
        let mut by_view: HashMap<&str, NodeId> = HashMap::new();
        let mut by_element: HashMap<&str, NodeId> = HashMap::new();
        let mut placed: Vec<(NodeId, f64)> = Vec::new();
        for vn in view.descendants().filter(|n| n.tag_name().name() == "node") {
            let Some(el) = vn
                .attribute("elementRef")
                .and_then(|r| elements.get_key_value(r))
            else {
                continue;
            };
            let num = |a: &str| vn.attribute(a).and_then(|v| v.parse::<f64>().ok());
            let b = Bounds {
                x: num("x").unwrap_or(0.0),
                y: num("y").unwrap_or(0.0),
                w: num("w").unwrap_or(130.0).max(1.0),
                h: num("h").unwrap_or(60.0).max(1.0),
            };
            let n = make(el.1, b);
            if let Some(id) = vn.attribute("identifier") {
                by_view.insert(id, n.id);
            }
            by_element.insert(*el.0, n.id);
            placed.push((n.id, b.area()));
            sheet.nodes.insert(n.id, n);
        }
        placed.sort_by(|a, b| b.1.total_cmp(&a.1));
        sheet.roots = placed.into_iter().map(|p| p.0).collect();
        for c in view
            .descendants()
            .filter(|n| n.tag_name().name() == "connection")
        {
            let Some(r) = c.attribute("relationshipRef").and_then(|r| rels.get(r)) else {
                continue;
            };
            let end = |attr: &str, el: &str| {
                c.attribute(attr)
                    .and_then(|v| by_view.get(v))
                    .or_else(|| by_element.get(el))
                    .copied()
            };
            if let (Some(s), Some(t)) = (end("source", r.source), end("target", r.target))
                && s != t
            {
                let e = edge(r, s, t);
                sheet.edges.insert(e.id, e);
            }
        }
        if !sheet.nodes.is_empty() {
            sheets.push(sheet);
        }
    }
    if sheets.is_empty() {
        // A model without diagrams: everything in a grid.
        let mut sheet = Sheet::new(SheetId::new(), default_sheet, SheetKind::Archimate);
        sheet.layout = LayoutKind::Free;
        let mut by_element: HashMap<&str, NodeId> = HashMap::new();
        for (i, id) in order.iter().enumerate() {
            let b = Bounds {
                x: (i % 6) as f64 * 170.0,
                y: (i / 6) as f64 * 100.0,
                w: 130.0,
                h: 60.0,
            };
            let n = make(&elements[id], b);
            by_element.insert(id, n.id);
            sheet.roots.push(n.id);
            sheet.nodes.insert(n.id, n);
        }
        for r in rels.values() {
            if let (Some(&s), Some(&t)) = (by_element.get(r.source), by_element.get(r.target))
                && s != t
            {
                let e = edge(r, s, t);
                sheet.edges.insert(e.id, e);
            }
        }
        sheets.push(sheet);
    }
    Ok((child_text(model, "name"), sheets))
}
