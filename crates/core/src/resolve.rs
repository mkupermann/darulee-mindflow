//! Turns the style cascade into complete, concrete styles for drawing.
//!
//! Node:  base → theme role → default template for the shape → node template → node override
//! Edge:  base → theme link → edge template → edge override
//! Sheet: base → theme sheet → sheet override
//!
//! Each layer only replaces the properties it sets. `branch` colours are then
//! replaced by the colour of the main branch the object belongs to.

use std::collections::BTreeMap;

use serde::Serialize;
use ts_rs::TS;

use crate::model::{Document, EdgeId, FrameId, NodeId, Sheet, SheetKind};
use crate::style::{Color, Style};
use crate::theme::{self, BUILTIN_PREFIX, Theme, base_style, builtin_templates};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum Role {
    Central,
    Main,
    Sub,
    Floating,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ResolvedNode {
    pub role: Role,
    pub depth: u32,
    pub branch_color: Color,
    /// Every property is set; colours are `#rrggbbaa`.
    pub style: Style,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ResolvedSheet {
    pub sheet: Style,
    pub nodes: BTreeMap<NodeId, ResolvedNode>,
    pub edges: BTreeMap<EdgeId, Style>,
    pub frames: BTreeMap<FrameId, Style>,
}

/// The theme of `doc`, falling back to the default theme for unknown ids.
pub fn doc_theme(doc: &Document) -> &'static Theme {
    theme::theme(&doc.theme)
        .or_else(|| theme::theme(theme::DEFAULT_THEME))
        .expect("default theme exists")
}

/// Style of a template id, whether user-defined or built-in.
pub fn template_style<'a>(doc: &'a Document, id: &str) -> Option<&'a Style> {
    if id.starts_with(BUILTIN_PREFIX) {
        builtin_templates().get(id).map(|t| &t.style)
    } else {
        doc.templates.get(id).map(|t| &t.style)
    }
}

pub fn template_exists(doc: &Document, id: &str) -> bool {
    template_style(doc, id).is_some()
}

/// Default style of a notation element (`edge` false) or relationship (`edge` true) by kind.
pub type KindStyle<'a> = &'a dyn Fn(&str, bool) -> Option<Style>;

pub fn resolve_sheet(doc: &Document, sheet: &Sheet) -> ResolvedSheet {
    resolve_sheet_with(doc, sheet, &|_, _| None)
}

/// Like [`resolve_sheet`]; objects with a notation kind start from the
/// notation's standard look instead of the mind map role, and can still be
/// overridden by templates and their own style.
pub fn resolve_sheet_with(doc: &Document, sheet: &Sheet, kind_style: KindStyle) -> ResolvedSheet {
    let theme = doc_theme(doc);
    let base = base_style();
    let neutral = theme.neutral_color.clone();

    let mut sheet_style = base.merged(&theme.sheet).merged(&sheet.style);
    sheet_style.resolve_colors(&neutral);

    let mut nodes = BTreeMap::new();
    let mut stack: Vec<(NodeId, u32, Role, Color)> = Vec::new();
    for (i, root) in sheet.roots.iter().enumerate().rev() {
        let role = if i == 0 {
            Role::Central
        } else {
            Role::Floating
        };
        let color = if i == 0 {
            theme.branch_colors[0].clone()
        } else {
            neutral.clone()
        };
        stack.push((*root, 0, role, color));
    }
    while let Some((id, depth, role, color)) = stack.pop() {
        let Some(node) = sheet.nodes.get(&id) else {
            continue;
        };
        let role_style = match role {
            Role::Central => &theme.central,
            Role::Main => &theme.main,
            Role::Sub => &theme.sub,
            Role::Floating => &theme.floating,
        };
        let explicit = node
            .template
            .as_deref()
            .and_then(|t| template_style(doc, t));
        let notation = node.kind.as_deref().and_then(|k| kind_style(k, false));
        // On diagram sheets elements are neutral; in a mind map an element is
        // a topic of its branch and keeps the branch colour for its line.
        let color = if notation.is_some() && sheet.kind != SheetKind::Mindmap {
            neutral.clone()
        } else {
            color
        };
        let mut style = match &notation {
            Some(k) => base.merged(&theme.floating).merged(k),
            None => base.merged(role_style),
        };
        let shape = node
            .style
            .shape
            .or_else(|| explicit.and_then(|t| t.shape))
            .or(style.shape);
        if explicit.is_none()
            && let Some(default) = shape
                .and_then(|s| doc.default_templates.get(&s))
                .and_then(|t| template_style(doc, t))
        {
            style = style.merged(default);
        }
        if let Some(t) = explicit {
            style = style.merged(t);
        }
        style = style.merged(&node.style);
        style.resolve_colors(&color);

        for (i, child) in node.children.iter().enumerate().rev() {
            let (child_role, child_color) = match role {
                Role::Central => (
                    Role::Main,
                    theme.branch_colors[i % theme.branch_colors.len()].clone(),
                ),
                _ => (Role::Sub, color.clone()),
            };
            stack.push((*child, depth + 1, child_role, child_color));
        }
        nodes.insert(
            id,
            ResolvedNode {
                role,
                depth,
                branch_color: color.resolve(&color),
                style,
            },
        );
    }

    let link_base = base.merged(&theme.link);
    let edges = sheet
        .edges
        .values()
        .map(|e| {
            let mut style = link_base.clone();
            if let Some(k) = e.kind.as_deref().and_then(|k| kind_style(k, true)) {
                style = style.merged(&k);
            }
            if let Some(t) = e.template.as_deref().and_then(|t| template_style(doc, t)) {
                style = style.merged(t);
            }
            style = style.merged(&e.style);
            let color = nodes
                .get(&e.source)
                .map_or_else(|| neutral.clone(), |n| n.branch_color.clone());
            style.resolve_colors(&color);
            (e.id, style)
        })
        .collect();

    let frame_base = base.merged(&theme.frame);
    let frames = sheet
        .frames
        .values()
        .map(|f| {
            let mut style = frame_base.merged(&f.style);
            style.resolve_colors(&neutral);
            (f.id, style)
        })
        .collect();

    ResolvedSheet {
        sheet: sheet_style,
        nodes,
        edges,
        frames,
    }
}

pub fn resolve_document(doc: &Document) -> BTreeMap<crate::model::SheetId, ResolvedSheet> {
    resolve_document_with(doc, &|_, _| None)
}

pub fn resolve_document_with(
    doc: &Document,
    kind_style: KindStyle,
) -> BTreeMap<crate::model::SheetId, ResolvedSheet> {
    doc.sheets
        .iter()
        .map(|s| (s.id, resolve_sheet_with(doc, s, kind_style)))
        .collect()
}
