use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use ts_rs::TS;
use uuid::Uuid;

macro_rules! id_type {
    ($(#[$meta:meta])* $name:ident) => {
        $(#[$meta])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
        #[ts(export, as = "String")]
        pub struct $name(pub Uuid);

        impl $name {
            pub fn new() -> Self {
                Self(Uuid::new_v4())
            }
        }

        impl Default for $name {
            fn default() -> Self {
                Self::new()
            }
        }

        impl std::fmt::Display for $name {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                self.0.fmt(f)
            }
        }
    };
}

id_type!(
    /// Identifies a sheet within a document.
    SheetId
);
id_type!(
    /// Identifies a node within a sheet.
    NodeId
);
id_type!(
    /// Identifies an edge within a sheet.
    EdgeId
);

#[derive(Debug, Clone, Copy, PartialEq, Default, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

impl Point {
    pub const fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum SheetKind {
    #[default]
    Mindmap,
    Bpmn,
    Archimate,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Document {
    pub title: String,
    /// Sheets in display order. A valid document has at least one sheet.
    pub sheets: Vec<Sheet>,
}

impl Document {
    /// A new document with one empty mindmap sheet.
    pub fn new(title: impl Into<String>, first_sheet: Sheet) -> Self {
        Self {
            title: title.into(),
            sheets: vec![first_sheet],
        }
    }

    pub fn sheet(&self, id: SheetId) -> Option<&Sheet> {
        self.sheets.iter().find(|s| s.id == id)
    }

    pub fn sheet_mut(&mut self, id: SheetId) -> Option<&mut Sheet> {
        self.sheets.iter_mut().find(|s| s.id == id)
    }

    pub fn sheet_index(&self, id: SheetId) -> Option<usize> {
        self.sheets.iter().position(|s| s.id == id)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Sheet {
    pub id: SheetId,
    pub name: String,
    pub kind: SheetKind,
    /// Top-level nodes in order. A mindmap usually has one central root,
    /// but floating topics and diagram elements are roots as well.
    pub roots: Vec<NodeId>,
    pub nodes: BTreeMap<NodeId, Node>,
    /// Cross-links and diagram connections. Parent/child links are implied
    /// by the node tree and are not stored here.
    pub edges: BTreeMap<EdgeId, Edge>,
}

impl Sheet {
    pub fn new(id: SheetId, name: impl Into<String>, kind: SheetKind) -> Self {
        Self {
            id,
            name: name.into(),
            kind,
            roots: Vec::new(),
            nodes: BTreeMap::new(),
            edges: BTreeMap::new(),
        }
    }

    /// The ordered child list a node lives in: its parent's children or the roots.
    pub(crate) fn siblings(&self, parent: Option<NodeId>) -> Option<&Vec<NodeId>> {
        match parent {
            None => Some(&self.roots),
            Some(p) => self.nodes.get(&p).map(|n| &n.children),
        }
    }

    pub(crate) fn siblings_mut(&mut self, parent: Option<NodeId>) -> Option<&mut Vec<NodeId>> {
        match parent {
            None => Some(&mut self.roots),
            Some(p) => self.nodes.get_mut(&p).map(|n| &mut n.children),
        }
    }

    /// The node and all its descendants, parents before children.
    pub fn subtree(&self, root: NodeId) -> Vec<NodeId> {
        let mut out = Vec::new();
        let mut stack = vec![root];
        while let Some(id) = stack.pop() {
            if let Some(node) = self.nodes.get(&id) {
                out.push(id);
                stack.extend(node.children.iter().rev());
            }
        }
        out
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Node {
    pub id: NodeId,
    pub parent: Option<NodeId>,
    pub children: Vec<NodeId>,
    pub text: String,
    pub position: Point,
    pub collapsed: bool,
}

impl Node {
    pub fn new(
        id: NodeId,
        parent: Option<NodeId>,
        text: impl Into<String>,
        position: Point,
    ) -> Self {
        Self {
            id,
            parent,
            children: Vec::new(),
            text: text.into(),
            position,
            collapsed: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Edge {
    pub id: EdgeId,
    pub source: NodeId,
    pub target: NodeId,
    pub label: String,
}
