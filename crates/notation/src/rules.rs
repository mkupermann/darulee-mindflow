//! Rule checks as hints. Only rules that the specifications state plainly
//! are checked; see docs/DECISIONS.md for what is deliberately left out.

use mindmap_core::{EdgeId, NodeId, Sheet};
use serde::Serialize;
use ts_rs::TS;

use crate::{Bounds, Sizes, bounds};

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Problem {
    /// Stable id of the rule, e.g. `bpmn.sequence_flow_crosses_pool`.
    pub rule: String,
    pub nodes: Vec<NodeId>,
    pub edges: Vec<EdgeId>,
    pub message_de: String,
    pub message_en: String,
}

fn is(kind: Option<&str>, prefix: &str) -> bool {
    kind.is_some_and(|k| k == prefix || k.strip_prefix(prefix).is_some_and(|r| r.starts_with('.')))
}

/// BPMN flow nodes: events, activities, gateways.
pub fn is_flow_node(kind: Option<&str>) -> bool {
    [
        "bpmn.start",
        "bpmn.intermediate_catch",
        "bpmn.intermediate_throw",
        "bpmn.boundary",
        "bpmn.end",
        "bpmn.task",
        "bpmn.subprocess",
        "bpmn.subprocess_expanded",
        "bpmn.call_activity",
        "bpmn.gateway",
    ]
    .iter()
    .any(|p| is(kind, p))
}

/// The pool a node lies in (by its centre), if any.
pub fn pool_of(sheet: &Sheet, sizes: &Sizes, node: NodeId) -> Option<NodeId> {
    let n = sheet.nodes.get(&node)?;
    if n.kind.as_deref() == Some("bpmn.pool") {
        return Some(node);
    }
    let (cx, cy) = (n.position.x, n.position.y);
    sheet
        .nodes
        .values()
        .filter(|p| p.kind.as_deref() == Some("bpmn.pool"))
        .map(|p| (p.id, bounds(p, sizes)))
        .filter(|(_, b): &(NodeId, Bounds)| b.contains(cx, cy))
        .min_by(|a, b| a.1.area().total_cmp(&b.1.area()))
        .map(|(id, _)| id)
}

pub fn check(sheet: &Sheet, sizes: &Sizes) -> Vec<Problem> {
    let mut out = Vec::new();
    let kind = |id: NodeId| sheet.nodes.get(&id).and_then(|n| n.kind.as_deref());
    let name = |id: NodeId| {
        sheet
            .nodes
            .get(&id)
            .map(|n| n.text.replace('\n', " "))
            .unwrap_or_default()
    };
    let mut add = |rule: &str, nodes: Vec<NodeId>, edges: Vec<EdgeId>, de: String, en: String| {
        out.push(Problem {
            rule: rule.into(),
            nodes,
            edges,
            message_de: de,
            message_en: en,
        });
    };
    for e in sheet.edges.values() {
        let (s, t) = (e.source, e.target);
        match e.kind.as_deref() {
            Some("bpmn.sequence_flow") => {
                if !is_flow_node(kind(s)) || !is_flow_node(kind(t)) {
                    add(
                        "bpmn.sequence_flow_ends",
                        vec![s, t],
                        vec![e.id],
                        format!(
                            "Ein Sequenzfluss verbindet nur Ereignisse, Aktivitäten und Gateways („{}“ → „{}“). Für Daten und Anmerkungen ist die Assoziation gedacht.",
                            name(s),
                            name(t)
                        ),
                        format!(
                            "A sequence flow only connects events, activities and gateways (\"{}\" → \"{}\"). Use an association for data and annotations.",
                            name(s),
                            name(t)
                        ),
                    );
                    continue;
                }
                let (ps, pt) = (pool_of(sheet, sizes, s), pool_of(sheet, sizes, t));
                if ps != pt {
                    add(
                        "bpmn.sequence_flow_crosses_pool",
                        vec![s, t],
                        vec![e.id],
                        format!(
                            "Der Sequenzfluss „{}“ → „{}“ überschreitet eine Pool-Grenze. Zwischen Pools gehört ein Nachrichtenfluss.",
                            name(s),
                            name(t)
                        ),
                        format!(
                            "The sequence flow \"{}\" → \"{}\" crosses a pool boundary. Use a message flow between pools.",
                            name(s),
                            name(t)
                        ),
                    );
                }
                if is(kind(t), "bpmn.start") {
                    add(
                        "bpmn.start_event_incoming",
                        vec![t],
                        vec![e.id],
                        format!(
                            "Das Startereignis „{}“ hat einen eingehenden Sequenzfluss. Ein Startereignis hat keinen Vorgänger.",
                            name(t)
                        ),
                        format!(
                            "The start event \"{}\" has an incoming sequence flow. A start event has no predecessor.",
                            name(t)
                        ),
                    );
                }
                if is(kind(s), "bpmn.end") {
                    add(
                        "bpmn.end_event_outgoing",
                        vec![s],
                        vec![e.id],
                        format!(
                            "Das Endereignis „{}“ hat einen ausgehenden Sequenzfluss. Nach einem Endereignis geht es nicht weiter.",
                            name(s)
                        ),
                        format!(
                            "The end event \"{}\" has an outgoing sequence flow. Nothing follows an end event.",
                            name(s)
                        ),
                    );
                }
            }
            Some("bpmn.message_flow") => {
                let (ps, pt) = (pool_of(sheet, sizes, s), pool_of(sheet, sizes, t));
                if ps.is_none() || pt.is_none() || ps == pt {
                    add(
                        "bpmn.message_flow_same_pool",
                        vec![s, t],
                        vec![e.id],
                        format!(
                            "Der Nachrichtenfluss „{}“ → „{}“ verbindet nicht zwei verschiedene Pools. Innerhalb eines Pools gehört ein Sequenzfluss.",
                            name(s),
                            name(t)
                        ),
                        format!(
                            "The message flow \"{}\" → \"{}\" does not connect two different pools. Use a sequence flow inside a pool.",
                            name(s),
                            name(t)
                        ),
                    );
                }
            }
            Some("archimate.Specialization") => {
                let (ks, kt) = (kind(s), kind(t));
                if ks.is_some() && kt.is_some() && ks != kt {
                    add(
                        "archimate.specialization_types",
                        vec![s, t],
                        vec![e.id],
                        format!(
                            "Die Spezialisierung „{}“ → „{}“ verbindet verschiedene Elementtypen. Eine Spezialisierung besteht zwischen Elementen desselben Typs.",
                            name(s),
                            name(t)
                        ),
                        format!(
                            "The specialization \"{}\" → \"{}\" connects different element types. A specialization holds between elements of the same type.",
                            name(s),
                            name(t)
                        ),
                    );
                }
            }
            _ => {}
        }
    }
    crate::etvx::check(sheet, &mut out);
    out
}
