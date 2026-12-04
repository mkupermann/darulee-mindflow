//! BPMN and ArchiMate: element catalogues with their standard look, rule
//! checks, and the exchange formats (BPMN 2.0 XML with DI, ArchiMate Model
//! Exchange File Format).

pub mod archimate_xml;
pub mod bpmn_xml;
mod catalog;
pub mod convert;
pub mod etvx;
mod rules;
pub mod sketch;

pub use catalog::{
    ElementInfo, NotationCatalog, RelationInfo, catalog, edge_style, element, kind_style,
    node_style,
};
pub use rules::{Problem, check};

#[derive(Debug, thiserror::Error)]
pub enum ExchangeError {
    #[error("not valid XML: {0}")]
    Xml(#[from] roxmltree::Error),
    #[error("{0}")]
    Format(&'static str),
}

/// Outer box of a node: centre and size.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Bounds {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Bounds {
    pub fn contains(&self, px: f64, py: f64) -> bool {
        px >= self.x && px <= self.x + self.w && py >= self.y && py <= self.y + self.h
    }

    pub fn center(&self) -> (f64, f64) {
        (self.x + self.w / 2.0, self.y + self.h / 2.0)
    }

    pub fn area(&self) -> f64 {
        self.w * self.h
    }
}

/// Sizes the UI measured for nodes without a fixed size.
pub type Sizes = std::collections::HashMap<mindmap_core::NodeId, (f64, f64)>;

/// Box of a node from its position (centre) and its fixed or measured size.
pub fn bounds(node: &mindmap_core::Node, sizes: &Sizes) -> Bounds {
    let (w, h) = node
        .size
        .map(|s| (s.x, s.y))
        .or_else(|| sizes.get(&node.id).copied())
        .or_else(|| {
            node.kind
                .as_deref()
                .and_then(element)
                .map(|e| (e.width, e.height))
        })
        .unwrap_or((100.0, 60.0));
    Bounds {
        x: node.position.x - w / 2.0,
        y: node.position.y - h / 2.0,
        w,
        h,
    }
}

pub fn xml_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\n' => out.push_str("&#10;"),
            c if (c as u32) < 0x20 && c != '\t' => {}
            c => out.push(c),
        }
    }
    out
}
