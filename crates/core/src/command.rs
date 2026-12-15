use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use thiserror::Error;
use ts_rs::TS;

use crate::model::{
    Anchor, Attachment, AttachmentId, Document, Edge, EdgeId, Frame, FrameId, Layer, LayerId,
    LayoutKind, Link, LinkId, Node, NodeId, Person, PersonId, Point, Sheet, SheetId, Stroke,
    StrokeId, StrokeTool, Table, Task, Template,
};
use crate::spans;
use crate::style::{Color, ShapeKind, SpanStyle, Style, TextSpan};
use crate::theme::{BUILTIN_PREFIX, builtin_templates, theme};

type People = BTreeMap<PersonId, Person>;
type Templates = BTreeMap<String, Template>;

/// Document-level data that node and edge contents refer to.
struct Refs<'a> {
    people: &'a People,
    templates: &'a Templates,
}

impl Refs<'_> {
    fn of(doc: &Document) -> Refs<'_> {
        Refs {
            people: &doc.people,
            templates: &doc.templates,
        }
    }

    fn template(&self, id: &str) -> CommandResult<()> {
        let exists = if id.starts_with(BUILTIN_PREFIX) {
            builtin_templates().contains_key(id)
        } else {
            self.templates.contains_key(id)
        };
        if exists {
            Ok(())
        } else {
            Err(CommandError::TemplateNotFound(id.to_owned()))
        }
    }
}

/// An object that can carry a style.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[serde(tag = "type", rename_all = "snake_case")]
#[ts(export)]
pub enum StyleTarget {
    Node { sheet: SheetId, node: NodeId },
    Edge { sheet: SheetId, edge: EdgeId },
    Sheet { sheet: SheetId },
    Frame { sheet: SheetId, frame: FrameId },
}

impl StyleTarget {
    pub fn sheet(&self) -> SheetId {
        match self {
            StyleTarget::Node { sheet, .. }
            | StyleTarget::Edge { sheet, .. }
            | StyleTarget::Sheet { sheet }
            | StyleTarget::Frame { sheet, .. } => *sheet,
        }
    }
}

/// Every change to a document is a command. Applying a command returns its
/// inverse, which is again a command. Commands either apply completely or
/// leave the document untouched.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(tag = "type", rename_all = "snake_case")]
#[ts(export)]
pub enum Command {
    SetDocumentTitle {
        title: String,
    },
    AddSheet {
        sheet: Sheet,
        index: usize,
    },
    RemoveSheet {
        sheet: SheetId,
    },
    RenameSheet {
        sheet: SheetId,
        name: String,
    },
    MoveSheet {
        sheet: SheetId,
        index: usize,
    },
    /// Adds a single new leaf node. `index` is its position among its siblings.
    AddNode {
        sheet: SheetId,
        node: NodeId,
        parent: Option<NodeId>,
        index: usize,
        text: String,
        position: Point,
    },
    /// Removes a node, its whole subtree and every edge touching the subtree.
    RemoveNode {
        sheet: SheetId,
        node: NodeId,
    },
    /// Re-inserts a removed subtree. `nodes[0]` is the subtree root.
    /// Every edge must touch the subtree.
    InsertSubtree {
        sheet: SheetId,
        index: usize,
        nodes: Vec<Node>,
        edges: Vec<Edge>,
    },
    SetNodeText {
        sheet: SheetId,
        node: NodeId,
        text: String,
    },
    MoveNodes {
        sheet: SheetId,
        moves: Vec<NodeMove>,
    },
    /// Moves a node (with its subtree) to a new parent. `index` is the
    /// position among the new siblings after the node has been detached.
    ReparentNode {
        sheet: SheetId,
        node: NodeId,
        parent: Option<NodeId>,
        index: usize,
    },
    SetCollapsed {
        sheet: SheetId,
        node: NodeId,
        collapsed: bool,
    },
    AddEdge {
        sheet: SheetId,
        edge: Edge,
    },
    RemoveEdge {
        sheet: SheetId,
        edge: EdgeId,
    },
    SetEdgeLabel {
        sheet: SheetId,
        edge: EdgeId,
        label: String,
    },
    AddPerson {
        person: Person,
    },
    /// Replaces the person with the same id.
    UpdatePerson {
        person: Person,
    },
    /// Fails while any node or task still refers to the person; remove those
    /// references first (in the same batch).
    RemovePerson {
        person: PersonId,
    },
    /// Makes the node a task, changes its task data, or (`None`) removes it.
    SetTask {
        sheet: SheetId,
        node: NodeId,
        task: Option<Task>,
    },
    SetNodePeople {
        sheet: SheetId,
        node: NodeId,
        people: Vec<PersonId>,
    },
    /// Sets who is responsible for the topic (and the branch below it).
    SetNodeOwners {
        sheet: SheetId,
        node: NodeId,
        owners: Vec<PersonId>,
    },
    AddLink {
        sheet: SheetId,
        node: NodeId,
        index: usize,
        link: Link,
    },
    /// Replaces the link with the same id.
    UpdateLink {
        sheet: SheetId,
        node: NodeId,
        link: Link,
    },
    RemoveLink {
        sheet: SheetId,
        node: NodeId,
        link: LinkId,
    },
    /// The asset bytes must already be stored by the caller.
    AddAttachment {
        sheet: SheetId,
        node: NodeId,
        index: usize,
        attachment: Attachment,
    },
    /// Replaces the attachment with the same id.
    UpdateAttachment {
        sheet: SheetId,
        node: NodeId,
        attachment: Attachment,
    },
    RemoveAttachment {
        sheet: SheetId,
        node: NodeId,
        attachment: AttachmentId,
    },
    /// Replaces the per-object style overrides. An empty style resets the formatting.
    SetStyle {
        target: StyleTarget,
        style: Style,
    },
    /// Assigns a template (user or built-in) to a node or edge, or removes it.
    SetTemplate {
        target: StyleTarget,
        template: Option<String>,
    },
    AddTemplate {
        template: Template,
    },
    /// Replaces the user template with the same id.
    UpdateTemplate {
        template: Template,
    },
    /// Fails while any object or shape default still uses the template.
    RemoveTemplate {
        template: String,
    },
    SetTheme {
        theme: String,
    },
    /// Template used for nodes of `shape` that have no explicit template.
    SetDefaultTemplate {
        shape: ShapeKind,
        template: Option<String>,
    },
    /// Replaces the formatting of parts of a node's text (must be in normal form).
    SetTextSpans {
        sheet: SheetId,
        node: NodeId,
        spans: Vec<TextSpan>,
    },
    /// Applies `style` to characters `start..end` of a node's text.
    FormatText {
        sheet: SheetId,
        node: NodeId,
        start: u32,
        end: u32,
        style: SpanStyle,
    },
    SetLayout {
        sheet: SheetId,
        layout: LayoutKind,
    },
    /// Marks a node as placed by hand (or hands it back to the automatic layout).
    SetPinned {
        sheet: SheetId,
        node: NodeId,
        pinned: bool,
    },
    /// Sets or clears the notation type of a node.
    SetNodeKind {
        sheet: SheetId,
        node: NodeId,
        kind: Option<String>,
    },
    /// Links the topic to a note file (or removes the link).
    SetNoteRef {
        sheet: SheetId,
        node: NodeId,
        note_ref: Option<String>,
    },
    /// Marks a topic as a board column that stands for a task status, or
    /// takes the mark away.
    SetColumnStatus {
        sheet: SheetId,
        node: NodeId,
        status: Option<crate::model::TaskStatus>,
    },
    /// Replaces the named values of a topic; every name must be non-empty.
    SetProperties {
        sheet: SheetId,
        node: NodeId,
        properties: Vec<crate::model::Property>,
    },
    /// Marks a topic (with its subtree) as learning material, or not.
    SetStudy {
        sheet: SheetId,
        node: NodeId,
        study: bool,
    },
    /// Replaces the cards written for a topic; ids must be unique and non-empty.
    SetCards {
        sheet: SheetId,
        node: NodeId,
        cards: Vec<crate::learn::Card>,
    },
    /// Sets or clears the repetition state of one card of a topic.
    SetReview {
        sheet: SheetId,
        node: NodeId,
        card: String,
        review: Option<crate::learn::Review>,
    },
    /// Sets or clears the notation type of an edge.
    SetEdgeKind {
        sheet: SheetId,
        edge: EdgeId,
        kind: Option<String>,
    },
    /// Replaces the handwriting of a topic (origins relative to its centre).
    SetNodeInk {
        sheet: SheetId,
        node: NodeId,
        ink: Vec<Stroke>,
    },
    /// Replaces the handwritten note of a topic.
    SetNoteInk {
        sheet: SheetId,
        node: NodeId,
        ink: Vec<Stroke>,
    },
    /// Makes a topic a page to write on, changes its lines, or (`None`) makes it an ordinary topic.
    SetPage {
        sheet: SheetId,
        node: NodeId,
        page: Option<crate::model::Page>,
    },
    /// Fixed outer size (both at least 1), or `None` to size by content.
    SetNodeSize {
        sheet: SheetId,
        node: NodeId,
        size: Option<Point>,
    },
    /// Re-connects an edge: new ends and anchors.
    SetEdgeEnds {
        sheet: SheetId,
        edge: EdgeId,
        source: NodeId,
        target: NodeId,
        source_anchor: Option<Anchor>,
        target_anchor: Option<Anchor>,
    },
    SetNote {
        sheet: SheetId,
        node: NodeId,
        note: String,
    },
    /// Gives the node a table, replaces it, or (`None`) removes it.
    SetTable {
        sheet: SheetId,
        node: NodeId,
        table: Option<Table>,
    },
    /// Replaces the keywords; they are trimmed and must be unique and non-empty.
    SetTags {
        sheet: SheetId,
        node: NodeId,
        tags: Vec<String>,
    },
    AddFrame {
        sheet: SheetId,
        frame: Frame,
    },
    /// Replaces title and members of the frame with the same id (style stays).
    UpdateFrame {
        sheet: SheetId,
        frame: FrameId,
        title: String,
        members: Vec<NodeId>,
    },
    RemoveFrame {
        sheet: SheetId,
        frame: FrameId,
    },
    /// Adds a freehand stroke at `index` of the drawing order.
    AddStroke {
        sheet: SheetId,
        stroke: Stroke,
        index: usize,
    },
    RemoveStroke {
        sheet: SheetId,
        stroke: StrokeId,
    },
    /// Sets where strokes lie.
    MoveStrokes {
        sheet: SheetId,
        moves: Vec<StrokeMove>,
    },
    /// Changes how a stroke is drawn; its path stays.
    SetStrokeStyle {
        sheet: SheetId,
        stroke: StrokeId,
        tool: StrokeTool,
        color: Color,
        width: f64,
        opacity: f64,
        /// The tip; left out (older callers) keeps the round tip.
        #[serde(default)]
        nib: Option<crate::model::Nib>,
    },
    /// Puts strokes on other layers.
    SetStrokeLayers {
        sheet: SheetId,
        moves: Vec<StrokeLayer>,
    },
    /// Replaces the layers of a sheet: adding, removing, renaming, hiding,
    /// fading, locking and re-ordering are all a new list.
    SetLayers {
        sheet: SheetId,
        layers: Vec<Layer>,
    },
    /// Gives strokes a new shape: scaled, rotated or moved (place, path and tip width).
    ReshapeStrokes {
        sheet: SheetId,
        shapes: Vec<StrokeShape>,
    },
    /// Replaces the whole document by an earlier state (time machine).
    RestoreDocument {
        document: Box<Document>,
    },
    /// Applies all commands in order, atomically.
    Batch {
        commands: Vec<Command>,
    },
}

/// The new shape of one stroke: where it lies, its path (flat triples
/// `dx, dy, pressure` relative to `origin`) and the width of the tip.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StrokeShape {
    pub stroke: StrokeId,
    pub origin: Point,
    pub points: Vec<f64>,
    pub width: f64,
    /// The tip after the change (turning a stroke turns its tip).
    #[serde(default)]
    pub nib: Option<crate::model::Nib>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StrokeLayer {
    pub stroke: StrokeId,
    pub layer: Option<LayerId>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StrokeMove {
    pub stroke: StrokeId,
    pub origin: Point,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct NodeMove {
    pub node: NodeId,
    pub position: Point,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum CommandError {
    #[error("sheet {0} does not exist")]
    SheetNotFound(SheetId),
    #[error("sheet {0} already exists")]
    SheetExists(SheetId),
    #[error("the last sheet of a document cannot be removed")]
    LastSheet,
    #[error("node {0} does not exist")]
    NodeNotFound(NodeId),
    #[error("node {0} already exists")]
    NodeExists(NodeId),
    #[error("edge {0} does not exist")]
    EdgeNotFound(EdgeId),
    #[error("edge {0} already exists")]
    EdgeExists(EdgeId),
    #[error("index {index} is out of range (max {max})")]
    IndexOutOfRange { index: usize, max: usize },
    #[error("node {0} cannot be moved into its own subtree")]
    Cycle(NodeId),
    #[error("an edge cannot connect a node to itself")]
    SelfLoop,
    #[error("invalid subtree: {0}")]
    InvalidSubtree(&'static str),
    #[error("person {0} does not exist")]
    PersonNotFound(PersonId),
    #[error("person {0} already exists")]
    PersonExists(PersonId),
    #[error("person {0} is still referenced by a node or task")]
    PersonInUse(PersonId),
    #[error("link {0} does not exist")]
    LinkNotFound(LinkId),
    #[error("link {0} already exists on this node")]
    LinkExists(LinkId),
    #[error("attachment {0} does not exist")]
    AttachmentNotFound(AttachmentId),
    #[error("attachment {0} already exists on this node")]
    AttachmentExists(AttachmentId),
    #[error("invalid value: {0}")]
    InvalidValue(&'static str),
    #[error("template {0} does not exist")]
    TemplateNotFound(String),
    #[error("template {0} already exists")]
    TemplateExists(String),
    #[error("template {0} is still in use")]
    TemplateInUse(String),
    #[error("theme {0} does not exist")]
    ThemeNotFound(String),
    #[error("frame {0} does not exist")]
    FrameNotFound(FrameId),
    #[error("stroke {0} does not exist")]
    StrokeNotFound(StrokeId),
    #[error("stroke {0} already exists")]
    StrokeExists(StrokeId),
    #[error("frame {0} already exists")]
    FrameExists(FrameId),
}

pub type CommandResult<T> = Result<T, CommandError>;

impl Command {
    /// Sheets whose content this command changes.
    pub fn touched_sheets(&self) -> BTreeSet<SheetId> {
        let mut out = BTreeSet::new();
        self.collect_sheets(&mut out);
        out
    }

    fn collect_sheets(&self, out: &mut BTreeSet<SheetId>) {
        use Command::*;
        match self {
            // Document-level data; callers refresh it after every change.
            SetDocumentTitle { .. }
            | AddPerson { .. }
            | UpdatePerson { .. }
            | RemovePerson { .. }
            | AddTemplate { .. }
            | UpdateTemplate { .. }
            | RemoveTemplate { .. }
            | SetTheme { .. }
            | SetDefaultTemplate { .. } => {}
            RestoreDocument { document } => out.extend(document.sheets.iter().map(|s| s.id)),
            SetStyle { target, .. } | SetTemplate { target, .. } => {
                out.insert(target.sheet());
            }
            AddSheet { sheet, .. } => {
                out.insert(sheet.id);
            }
            Batch { commands } => commands.iter().for_each(|c| c.collect_sheets(out)),
            RemoveSheet { sheet }
            | RenameSheet { sheet, .. }
            | MoveSheet { sheet, .. }
            | AddNode { sheet, .. }
            | RemoveNode { sheet, .. }
            | InsertSubtree { sheet, .. }
            | SetNodeText { sheet, .. }
            | MoveNodes { sheet, .. }
            | ReparentNode { sheet, .. }
            | SetCollapsed { sheet, .. }
            | AddEdge { sheet, .. }
            | RemoveEdge { sheet, .. }
            | SetEdgeLabel { sheet, .. }
            | SetTask { sheet, .. }
            | SetNodePeople { sheet, .. }
            | SetNodeOwners { sheet, .. }
            | AddLink { sheet, .. }
            | UpdateLink { sheet, .. }
            | RemoveLink { sheet, .. }
            | AddAttachment { sheet, .. }
            | UpdateAttachment { sheet, .. }
            | RemoveAttachment { sheet, .. }
            | SetTextSpans { sheet, .. }
            | FormatText { sheet, .. }
            | SetLayout { sheet, .. }
            | SetPinned { sheet, .. }
            | SetNodeKind { sheet, .. }
            | SetNoteRef { sheet, .. }
            | SetStudy { sheet, .. }
            | SetColumnStatus { sheet, .. }
            | SetProperties { sheet, .. }
            | SetCards { sheet, .. }
            | SetReview { sheet, .. }
            | SetEdgeKind { sheet, .. }
            | SetNodeSize { sheet, .. }
            | SetNodeInk { sheet, .. }
            | SetNoteInk { sheet, .. }
            | SetPage { sheet, .. }
            | SetEdgeEnds { sheet, .. }
            | SetNote { sheet, .. }
            | SetTable { sheet, .. }
            | SetTags { sheet, .. }
            | AddFrame { sheet, .. }
            | UpdateFrame { sheet, .. }
            | RemoveFrame { sheet, .. }
            | AddStroke { sheet, .. }
            | RemoveStroke { sheet, .. }
            | MoveStrokes { sheet, .. }
            | ReshapeStrokes { sheet, .. }
            | SetStrokeStyle { sheet, .. }
            | SetStrokeLayers { sheet, .. }
            | SetLayers { sheet, .. } => {
                out.insert(*sheet);
            }
        }
    }
}

/// Applies `cmd` to `doc` and returns the inverse command.
/// On error the document is unchanged.
pub fn apply(doc: &mut Document, cmd: Command) -> CommandResult<Command> {
    use Command::*;
    match cmd {
        SetDocumentTitle { title } => {
            let old = std::mem::replace(&mut doc.title, title);
            Ok(SetDocumentTitle { title: old })
        }
        RestoreDocument { document } => {
            validate_document(&document)?;
            let old = std::mem::replace(doc, *document);
            Ok(RestoreDocument {
                document: Box::new(old),
            })
        }
        AddSheet { sheet, index } => {
            if doc.sheet(sheet.id).is_some() {
                return Err(CommandError::SheetExists(sheet.id));
            }
            check_index(index, doc.sheets.len())?;
            validate_sheet(&sheet, &Refs::of(doc))?;
            let id = sheet.id;
            doc.sheets.insert(index, sheet);
            Ok(RemoveSheet { sheet: id })
        }
        RemoveSheet { sheet } => {
            let index = doc
                .sheet_index(sheet)
                .ok_or(CommandError::SheetNotFound(sheet))?;
            if doc.sheets.len() == 1 {
                return Err(CommandError::LastSheet);
            }
            let removed = doc.sheets.remove(index);
            Ok(AddSheet {
                sheet: removed,
                index,
            })
        }
        RenameSheet { sheet, name } => {
            let s = doc
                .sheet_mut(sheet)
                .ok_or(CommandError::SheetNotFound(sheet))?;
            let old = std::mem::replace(&mut s.name, name);
            Ok(RenameSheet { sheet, name: old })
        }
        MoveSheet { sheet, index } => {
            let old = doc
                .sheet_index(sheet)
                .ok_or(CommandError::SheetNotFound(sheet))?;
            check_index(index, doc.sheets.len() - 1)?;
            let s = doc.sheets.remove(old);
            doc.sheets.insert(index, s);
            Ok(MoveSheet { sheet, index: old })
        }
        AddPerson { person } => {
            if doc.people.contains_key(&person.id) {
                return Err(CommandError::PersonExists(person.id));
            }
            let id = person.id;
            doc.people.insert(id, person);
            Ok(RemovePerson { person: id })
        }
        UpdatePerson { person } => {
            let slot = doc
                .people
                .get_mut(&person.id)
                .ok_or(CommandError::PersonNotFound(person.id))?;
            Ok(UpdatePerson {
                person: std::mem::replace(slot, person),
            })
        }
        RemovePerson { person } => {
            if !doc.people.contains_key(&person) {
                return Err(CommandError::PersonNotFound(person));
            }
            let in_use = doc.sheets.iter().flat_map(|s| s.nodes.values()).any(|n| {
                n.people.contains(&person)
                    || n.owners.contains(&person)
                    || n.task
                        .as_ref()
                        .is_some_and(|t| t.assignees.contains(&person))
            });
            if in_use {
                return Err(CommandError::PersonInUse(person));
            }
            Ok(AddPerson {
                person: doc.people.remove(&person).expect("checked"),
            })
        }
        AddTemplate { template } => {
            if template.id.starts_with(BUILTIN_PREFIX) || doc.templates.contains_key(&template.id) {
                return Err(CommandError::TemplateExists(template.id));
            }
            validate_style(&template.style)?;
            let id = template.id.clone();
            doc.templates.insert(id.clone(), template);
            Ok(RemoveTemplate { template: id })
        }
        UpdateTemplate { template } => {
            validate_style(&template.style)?;
            let slot = doc
                .templates
                .get_mut(&template.id)
                .ok_or_else(|| CommandError::TemplateNotFound(template.id.clone()))?;
            Ok(UpdateTemplate {
                template: std::mem::replace(slot, template),
            })
        }
        RemoveTemplate { template } => {
            if !doc.templates.contains_key(&template) {
                return Err(CommandError::TemplateNotFound(template));
            }
            let used = |t: &Option<String>| t.as_deref() == Some(template.as_str());
            let in_use = doc.default_templates.values().any(|t| *t == template)
                || doc.sheets.iter().any(|s| {
                    s.nodes.values().any(|n| used(&n.template))
                        || s.edges.values().any(|e| used(&e.template))
                });
            if in_use {
                return Err(CommandError::TemplateInUse(template));
            }
            Ok(AddTemplate {
                template: doc.templates.remove(&template).expect("checked"),
            })
        }
        SetTheme { theme: id } => {
            if theme(&id).is_none() {
                return Err(CommandError::ThemeNotFound(id));
            }
            Ok(SetTheme {
                theme: std::mem::replace(&mut doc.theme, id),
            })
        }
        SetDefaultTemplate { shape, template } => {
            if let Some(t) = &template {
                Refs::of(doc).template(t)?;
            }
            let old = match template {
                Some(t) => doc.default_templates.insert(shape, t),
                None => doc.default_templates.remove(&shape),
            };
            Ok(SetDefaultTemplate {
                shape,
                template: old,
            })
        }
        Batch { commands } => apply_batch(doc, commands),
        other => {
            let sheet_id = *other
                .touched_sheets()
                .first()
                .expect("sheet commands touch exactly one sheet");
            let Document {
                sheets,
                people,
                templates,
                ..
            } = doc;
            let sheet = sheets
                .iter_mut()
                .find(|s| s.id == sheet_id)
                .ok_or(CommandError::SheetNotFound(sheet_id))?;
            apply_to_sheet(sheet, &Refs { people, templates }, other)
        }
    }
}

fn apply_batch(doc: &mut Document, commands: Vec<Command>) -> CommandResult<Command> {
    let mut inverses = Vec::with_capacity(commands.len());
    for cmd in commands {
        match apply(doc, cmd) {
            Ok(inv) => inverses.push(inv),
            Err(err) => {
                for inv in inverses.into_iter().rev() {
                    apply(doc, inv).expect("rolling back a batch must succeed");
                }
                return Err(err);
            }
        }
    }
    inverses.reverse();
    Ok(Command::Batch { commands: inverses })
}

fn apply_to_sheet(sheet: &mut Sheet, refs: &Refs, cmd: Command) -> CommandResult<Command> {
    let people = refs.people;
    use Command::*;
    let sheet_id = sheet.id;
    match cmd {
        AddNode {
            node,
            parent,
            index,
            text,
            position,
            ..
        } => {
            if sheet.nodes.contains_key(&node) {
                return Err(CommandError::NodeExists(node));
            }
            check_position(position)?;
            let siblings = sheet
                .siblings_mut(parent)
                .ok_or_else(|| CommandError::NodeNotFound(parent.expect("roots always exist")))?;
            check_index(index, siblings.len())?;
            siblings.insert(index, node);
            sheet
                .nodes
                .insert(node, Node::new(node, parent, text, position));
            Ok(RemoveNode {
                sheet: sheet_id,
                node,
            })
        }
        RemoveNode { node, .. } => {
            let parent = sheet
                .nodes
                .get(&node)
                .ok_or(CommandError::NodeNotFound(node))?
                .parent;
            let siblings = sheet.siblings_mut(parent).expect("tree is consistent");
            let index = siblings
                .iter()
                .position(|&n| n == node)
                .expect("tree is consistent");
            siblings.remove(index);

            let ids = sheet.subtree(node);
            let set: BTreeSet<NodeId> = ids.iter().copied().collect();
            let nodes = ids
                .iter()
                .map(|id| sheet.nodes.remove(id).expect("subtree nodes exist"))
                .collect();
            let edge_ids: Vec<EdgeId> = sheet
                .edges
                .values()
                .filter(|e| set.contains(&e.source) || set.contains(&e.target))
                .map(|e| e.id)
                .collect();
            let edges = edge_ids
                .iter()
                .map(|id| sheet.edges.remove(id).expect("edge exists"))
                .collect();
            Ok(InsertSubtree {
                sheet: sheet_id,
                index,
                nodes,
                edges,
            })
        }
        InsertSubtree {
            index,
            nodes,
            edges,
            ..
        } => {
            validate_subtree(sheet, index, &nodes, &edges)?;
            for n in &nodes {
                validate_node_content(n, refs)?;
            }
            for e in &edges {
                validate_edge_content(e, refs)?;
            }
            let root = &nodes[0];
            let (root_id, parent) = (root.id, root.parent);
            sheet
                .siblings_mut(parent)
                .expect("validated")
                .insert(index, root_id);
            for n in nodes {
                sheet.nodes.insert(n.id, n);
            }
            for e in edges {
                sheet.edges.insert(e.id, e);
            }
            Ok(RemoveNode {
                sheet: sheet_id,
                node: root_id,
            })
        }
        SetNodeText { node, text, .. } => {
            let n = node_mut(sheet, node)?;
            let old_spans = n.spans.clone();
            n.spans = spans::remap(&n.spans, &n.text, &text);
            let old = std::mem::replace(&mut n.text, text);
            Ok(Batch {
                commands: vec![
                    SetNodeText {
                        sheet: sheet_id,
                        node,
                        text: old,
                    },
                    SetTextSpans {
                        sheet: sheet_id,
                        node,
                        spans: old_spans,
                    },
                ],
            })
        }
        MoveNodes { moves, .. } => {
            for m in &moves {
                if !sheet.nodes.contains_key(&m.node) {
                    return Err(CommandError::NodeNotFound(m.node));
                }
                check_position(m.position)?;
            }
            // Undo in reverse order so repeated entries for one node restore correctly.
            let mut inverse = Vec::with_capacity(moves.len());
            for m in moves {
                let n = sheet.nodes.get_mut(&m.node).expect("checked");
                inverse.push(NodeMove {
                    node: m.node,
                    position: std::mem::replace(&mut n.position, m.position),
                });
            }
            inverse.reverse();
            Ok(MoveNodes {
                sheet: sheet_id,
                moves: inverse,
            })
        }
        ReparentNode {
            node,
            parent,
            index,
            ..
        } => {
            let old_parent = sheet
                .nodes
                .get(&node)
                .ok_or(CommandError::NodeNotFound(node))?
                .parent;
            if let Some(p) = parent {
                if !sheet.nodes.contains_key(&p) {
                    return Err(CommandError::NodeNotFound(p));
                }
                if sheet.subtree(node).contains(&p) {
                    return Err(CommandError::Cycle(node));
                }
            }
            let old_siblings = sheet.siblings(old_parent).expect("tree is consistent");
            let old_index = old_siblings
                .iter()
                .position(|&n| n == node)
                .expect("tree is consistent");
            let new_len =
                sheet.siblings(parent).expect("checked").len() - usize::from(parent == old_parent);
            check_index(index, new_len)?;

            sheet
                .siblings_mut(old_parent)
                .expect("checked")
                .remove(old_index);
            sheet
                .siblings_mut(parent)
                .expect("checked")
                .insert(index, node);
            node_mut(sheet, node)?.parent = parent;
            Ok(ReparentNode {
                sheet: sheet_id,
                node,
                parent: old_parent,
                index: old_index,
            })
        }
        SetCollapsed {
            node, collapsed, ..
        } => {
            let n = node_mut(sheet, node)?;
            let old = std::mem::replace(&mut n.collapsed, collapsed);
            Ok(SetCollapsed {
                sheet: sheet_id,
                node,
                collapsed: old,
            })
        }
        AddEdge { edge, .. } => {
            validate_edge(sheet, &edge)?;
            validate_edge_content(&edge, refs)?;
            let id = edge.id;
            sheet.edges.insert(id, edge);
            Ok(RemoveEdge {
                sheet: sheet_id,
                edge: id,
            })
        }
        RemoveEdge { edge, .. } => {
            let removed = sheet
                .edges
                .remove(&edge)
                .ok_or(CommandError::EdgeNotFound(edge))?;
            Ok(AddEdge {
                sheet: sheet_id,
                edge: removed,
            })
        }
        SetEdgeLabel { edge, label, .. } => {
            let e = sheet
                .edges
                .get_mut(&edge)
                .ok_or(CommandError::EdgeNotFound(edge))?;
            let old = std::mem::replace(&mut e.label, label);
            Ok(SetEdgeLabel {
                sheet: sheet_id,
                edge,
                label: old,
            })
        }
        SetTask { node, task, .. } => {
            if let Some(t) = &task {
                validate_task(t, people)?;
            }
            let n = node_mut(sheet, node)?;
            Ok(SetTask {
                sheet: sheet_id,
                node,
                task: std::mem::replace(&mut n.task, task),
            })
        }
        SetNodePeople {
            node, people: list, ..
        } => {
            validate_people(&list, people)?;
            let n = node_mut(sheet, node)?;
            Ok(SetNodePeople {
                sheet: sheet_id,
                node,
                people: std::mem::replace(&mut n.people, list),
            })
        }
        SetNodeOwners {
            node, owners: list, ..
        } => {
            validate_people(&list, people)?;
            let n = node_mut(sheet, node)?;
            Ok(SetNodeOwners {
                sheet: sheet_id,
                node,
                owners: std::mem::replace(&mut n.owners, list),
            })
        }
        AddLink {
            node, index, link, ..
        } => {
            let n = node_mut(sheet, node)?;
            if n.links.iter().any(|l| l.id == link.id) {
                return Err(CommandError::LinkExists(link.id));
            }
            check_index(index, n.links.len())?;
            let id = link.id;
            n.links.insert(index, link);
            Ok(RemoveLink {
                sheet: sheet_id,
                node,
                link: id,
            })
        }
        UpdateLink { node, link, .. } => {
            let n = node_mut(sheet, node)?;
            let slot = n
                .links
                .iter_mut()
                .find(|l| l.id == link.id)
                .ok_or(CommandError::LinkNotFound(link.id))?;
            Ok(UpdateLink {
                sheet: sheet_id,
                node,
                link: std::mem::replace(slot, link),
            })
        }
        RemoveLink { node, link, .. } => {
            let n = node_mut(sheet, node)?;
            let index = n
                .links
                .iter()
                .position(|l| l.id == link)
                .ok_or(CommandError::LinkNotFound(link))?;
            Ok(AddLink {
                sheet: sheet_id,
                node,
                index,
                link: n.links.remove(index),
            })
        }
        AddAttachment {
            node,
            index,
            attachment,
            ..
        } => {
            validate_attachment(&attachment)?;
            let n = node_mut(sheet, node)?;
            if n.attachments.iter().any(|a| a.id == attachment.id) {
                return Err(CommandError::AttachmentExists(attachment.id));
            }
            check_index(index, n.attachments.len())?;
            let id = attachment.id;
            n.attachments.insert(index, attachment);
            Ok(RemoveAttachment {
                sheet: sheet_id,
                node,
                attachment: id,
            })
        }
        UpdateAttachment {
            node, attachment, ..
        } => {
            validate_attachment(&attachment)?;
            let n = node_mut(sheet, node)?;
            let slot = n
                .attachments
                .iter_mut()
                .find(|a| a.id == attachment.id)
                .ok_or(CommandError::AttachmentNotFound(attachment.id))?;
            Ok(UpdateAttachment {
                sheet: sheet_id,
                node,
                attachment: std::mem::replace(slot, attachment),
            })
        }
        RemoveAttachment {
            node, attachment, ..
        } => {
            let n = node_mut(sheet, node)?;
            let index = n
                .attachments
                .iter()
                .position(|a| a.id == attachment)
                .ok_or(CommandError::AttachmentNotFound(attachment))?;
            Ok(AddAttachment {
                sheet: sheet_id,
                node,
                index,
                attachment: n.attachments.remove(index),
            })
        }
        SetStyle { target, style } => {
            validate_style(&style)?;
            let slot = style_slot(sheet, target)?;
            Ok(SetStyle {
                target,
                style: std::mem::replace(slot, style),
            })
        }
        SetLayout { layout, .. } => Ok(SetLayout {
            sheet: sheet_id,
            layout: std::mem::replace(&mut sheet.layout, layout),
        }),
        SetPinned { node, pinned, .. } => {
            let n = node_mut(sheet, node)?;
            Ok(SetPinned {
                sheet: sheet_id,
                node,
                pinned: std::mem::replace(&mut n.pinned, pinned),
            })
        }
        SetNodeKind { node, kind, .. } => {
            let n = node_mut(sheet, node)?;
            Ok(SetNodeKind {
                sheet: sheet_id,
                node,
                kind: std::mem::replace(&mut n.kind, kind),
            })
        }
        SetNoteRef { node, note_ref, .. } => {
            let n = node_mut(sheet, node)?;
            Ok(SetNoteRef {
                sheet: sheet_id,
                node,
                note_ref: std::mem::replace(
                    &mut n.note_ref,
                    note_ref.filter(|r| !r.trim().is_empty()),
                ),
            })
        }
        SetColumnStatus { node, status, .. } => {
            let n = node_mut(sheet, node)?;
            Ok(SetColumnStatus {
                sheet: sheet_id,
                node,
                status: std::mem::replace(&mut n.column_status, status),
            })
        }
        SetProperties {
            node, properties, ..
        } => {
            if properties.iter().any(|p| p.name.trim().is_empty()) {
                return Err(CommandError::InvalidValue("a property needs a name"));
            }
            let n = node_mut(sheet, node)?;
            Ok(SetProperties {
                sheet: sheet_id,
                node,
                properties: std::mem::replace(&mut n.properties, properties),
            })
        }
        SetStudy { node, study, .. } => {
            let n = node_mut(sheet, node)?;
            Ok(SetStudy {
                sheet: sheet_id,
                node,
                study: std::mem::replace(&mut n.study, study),
            })
        }
        SetCards { node, cards, .. } => {
            let unique = cards
                .iter()
                .enumerate()
                .all(|(i, c)| !c.id.trim().is_empty() && cards[..i].iter().all(|o| o.id != c.id));
            if !unique {
                return Err(CommandError::InvalidValue("cards"));
            }
            let n = node_mut(sheet, node)?;
            Ok(SetCards {
                sheet: sheet_id,
                node,
                cards: std::mem::replace(&mut n.cards, cards),
            })
        }
        SetReview {
            node, card, review, ..
        } => {
            if let Some(r) = &review
                && (crate::learn::day_number(&r.due).is_none()
                    || !r.interval.is_finite()
                    || !r.ease.is_finite())
            {
                return Err(CommandError::InvalidValue("review"));
            }
            let n = node_mut(sheet, node)?;
            let old = match review {
                Some(r) => n.reviews.insert(card.clone(), r),
                None => n.reviews.remove(&card),
            };
            Ok(SetReview {
                sheet: sheet_id,
                node,
                card,
                review: old,
            })
        }
        SetEdgeKind { edge, kind, .. } => {
            let e = sheet
                .edges
                .get_mut(&edge)
                .ok_or(CommandError::EdgeNotFound(edge))?;
            Ok(SetEdgeKind {
                sheet: sheet_id,
                edge,
                kind: std::mem::replace(&mut e.kind, kind),
            })
        }
        SetNodeInk { node, ink, .. } => {
            validate_ink(&ink)?;
            let n = node_mut(sheet, node)?;
            Ok(SetNodeInk {
                sheet: sheet_id,
                node,
                ink: std::mem::replace(&mut n.ink, ink),
            })
        }
        SetNoteInk { node, ink, .. } => {
            validate_ink(&ink)?;
            let n = node_mut(sheet, node)?;
            Ok(SetNoteInk {
                sheet: sheet_id,
                node,
                ink: std::mem::replace(&mut n.note_ink, ink),
            })
        }
        SetPage { node, page, .. } => {
            if page.is_some_and(|p| !p.is_valid()) {
                return Err(CommandError::InvalidValue("page spacing"));
            }
            let n = node_mut(sheet, node)?;
            Ok(SetPage {
                sheet: sheet_id,
                node,
                page: std::mem::replace(&mut n.page, page),
            })
        }
        SetNodeSize { node, size, .. } => {
            if let Some(s) = size
                && !(s.x.is_finite() && s.y.is_finite() && s.x >= 1.0 && s.y >= 1.0)
            {
                return Err(CommandError::InvalidValue("size"));
            }
            let n = node_mut(sheet, node)?;
            Ok(SetNodeSize {
                sheet: sheet_id,
                node,
                size: std::mem::replace(&mut n.size, size),
            })
        }
        SetEdgeEnds {
            edge,
            source,
            target,
            source_anchor,
            target_anchor,
            ..
        } => {
            for end in [source, target] {
                if !sheet.nodes.contains_key(&end) {
                    return Err(CommandError::NodeNotFound(end));
                }
            }
            if source == target {
                return Err(CommandError::SelfLoop);
            }
            let e = sheet
                .edges
                .get_mut(&edge)
                .ok_or(CommandError::EdgeNotFound(edge))?;
            let old = SetEdgeEnds {
                sheet: sheet_id,
                edge,
                source: e.source,
                target: e.target,
                source_anchor: e.source_anchor,
                target_anchor: e.target_anchor,
            };
            e.source = source;
            e.target = target;
            e.source_anchor = source_anchor;
            e.target_anchor = target_anchor;
            Ok(old)
        }
        SetNote { node, note, .. } => {
            let n = node_mut(sheet, node)?;
            Ok(SetNote {
                sheet: sheet_id,
                node,
                note: std::mem::replace(&mut n.note, note),
            })
        }
        SetTable { node, table, .. } => {
            if let Some(t) = &table {
                validate_table(t)?;
            }
            let n = node_mut(sheet, node)?;
            Ok(SetTable {
                sheet: sheet_id,
                node,
                table: std::mem::replace(&mut n.table, table),
            })
        }
        SetTags { node, tags, .. } => {
            validate_tags(&tags)?;
            let n = node_mut(sheet, node)?;
            Ok(SetTags {
                sheet: sheet_id,
                node,
                tags: std::mem::replace(&mut n.tags, tags),
            })
        }
        AddFrame { frame, .. } => {
            if sheet.frames.contains_key(&frame.id) {
                return Err(CommandError::FrameExists(frame.id));
            }
            validate_style(&frame.style)?;
            let id = frame.id;
            sheet.frames.insert(id, frame);
            Ok(RemoveFrame {
                sheet: sheet_id,
                frame: id,
            })
        }
        UpdateFrame {
            frame,
            title,
            members,
            ..
        } => {
            let f = sheet
                .frames
                .get_mut(&frame)
                .ok_or(CommandError::FrameNotFound(frame))?;
            Ok(UpdateFrame {
                sheet: sheet_id,
                frame,
                title: std::mem::replace(&mut f.title, title),
                members: std::mem::replace(&mut f.members, members),
            })
        }
        RemoveFrame { frame, .. } => {
            let removed = sheet
                .frames
                .remove(&frame)
                .ok_or(CommandError::FrameNotFound(frame))?;
            Ok(AddFrame {
                sheet: sheet_id,
                frame: removed,
            })
        }
        AddStroke { stroke, index, .. } => {
            if sheet.strokes.iter().any(|s| s.id == stroke.id) {
                return Err(CommandError::StrokeExists(stroke.id));
            }
            check_index(index, sheet.strokes.len())?;
            stroke.validate().map_err(CommandError::InvalidValue)?;
            let id = stroke.id;
            sheet.strokes.insert(index, stroke);
            Ok(RemoveStroke {
                sheet: sheet_id,
                stroke: id,
            })
        }
        RemoveStroke { stroke, .. } => {
            let index = stroke_index(sheet, stroke)?;
            Ok(AddStroke {
                sheet: sheet_id,
                stroke: sheet.strokes.remove(index),
                index,
            })
        }
        MoveStrokes { moves, .. } => {
            let mut seen = BTreeSet::new();
            for m in &moves {
                stroke_index(sheet, m.stroke)?;
                check_position(m.origin)?;
                if !seen.insert(m.stroke) {
                    return Err(CommandError::InvalidValue("stroke listed twice"));
                }
            }
            let mut old = Vec::with_capacity(moves.len());
            for m in moves {
                let index = stroke_index(sheet, m.stroke)?;
                let s = &mut sheet.strokes[index];
                old.push(StrokeMove {
                    stroke: m.stroke,
                    origin: std::mem::replace(&mut s.origin, m.origin),
                });
            }
            Ok(MoveStrokes {
                sheet: sheet_id,
                moves: old,
            })
        }
        ReshapeStrokes { shapes, .. } => {
            // Check everything first: the command changes all strokes or none.
            let mut seen = BTreeSet::new();
            for sh in &shapes {
                let index = stroke_index(sheet, sh.stroke)?;
                check_position(sh.origin)?;
                if !seen.insert(sh.stroke) {
                    return Err(CommandError::InvalidValue("stroke listed twice"));
                }
                let candidate = Stroke {
                    origin: sh.origin,
                    points: sh.points.clone(),
                    width: sh.width,
                    nib: sh.nib,
                    ..sheet.strokes[index].clone()
                };
                candidate.validate().map_err(CommandError::InvalidValue)?;
            }
            let mut old = Vec::with_capacity(shapes.len());
            for sh in shapes {
                let index = stroke_index(sheet, sh.stroke)?;
                let s = &mut sheet.strokes[index];
                old.push(StrokeShape {
                    stroke: sh.stroke,
                    origin: std::mem::replace(&mut s.origin, sh.origin),
                    points: std::mem::replace(&mut s.points, sh.points),
                    width: std::mem::replace(&mut s.width, sh.width),
                    nib: std::mem::replace(&mut s.nib, sh.nib),
                });
            }
            Ok(ReshapeStrokes {
                sheet: sheet_id,
                shapes: old,
            })
        }
        SetStrokeStyle {
            stroke,
            tool,
            color,
            width,
            opacity,
            nib,
            ..
        } => {
            let index = stroke_index(sheet, stroke)?;
            let mut changed = sheet.strokes[index].clone();
            let old = SetStrokeStyle {
                sheet: sheet_id,
                stroke,
                tool: std::mem::replace(&mut changed.tool, tool),
                color: std::mem::replace(&mut changed.color, color),
                width: std::mem::replace(&mut changed.width, width),
                opacity: std::mem::replace(&mut changed.opacity, opacity),
                nib: std::mem::replace(&mut changed.nib, nib),
            };
            changed.validate().map_err(CommandError::InvalidValue)?;
            sheet.strokes[index] = changed;
            Ok(old)
        }
        SetStrokeLayers { moves, .. } => {
            let mut seen = BTreeSet::new();
            for m in &moves {
                stroke_index(sheet, m.stroke)?;
                if !seen.insert(m.stroke) {
                    return Err(CommandError::InvalidValue("stroke listed twice"));
                }
                if let Some(layer) = m.layer
                    && !sheet.layers.iter().any(|l| l.id == layer && !l.content)
                {
                    return Err(CommandError::InvalidValue("not a drawing layer"));
                }
            }
            let mut old = Vec::with_capacity(moves.len());
            for m in moves {
                let index = stroke_index(sheet, m.stroke)?;
                old.push(StrokeLayer {
                    stroke: m.stroke,
                    layer: std::mem::replace(&mut sheet.strokes[index].layer, m.layer),
                });
            }
            Ok(SetStrokeLayers {
                sheet: sheet_id,
                moves: old,
            })
        }
        SetLayers { layers, .. } => {
            Layer::validate(&layers).map_err(CommandError::InvalidValue)?;
            Ok(SetLayers {
                sheet: sheet_id,
                layers: std::mem::replace(&mut sheet.layers, layers),
            })
        }
        SetTemplate { target, template } => {
            if let Some(t) = &template {
                refs.template(t)?;
            }
            let slot = match target {
                StyleTarget::Node { node, .. } => &mut node_mut(sheet, node)?.template,
                StyleTarget::Edge { edge, .. } => {
                    &mut sheet
                        .edges
                        .get_mut(&edge)
                        .ok_or(CommandError::EdgeNotFound(edge))?
                        .template
                }
                StyleTarget::Sheet { .. } | StyleTarget::Frame { .. } => {
                    return Err(CommandError::InvalidValue(
                        "sheets and frames have no template",
                    ));
                }
            };
            Ok(SetTemplate {
                target,
                template: std::mem::replace(slot, template),
            })
        }
        SetTextSpans {
            node, spans: list, ..
        } => {
            let n = node_mut(sheet, node)?;
            if !spans::is_normal(&list, spans::char_len(&n.text)) {
                return Err(CommandError::InvalidValue(
                    "text spans must be sorted, merged and within the text",
                ));
            }
            Ok(SetTextSpans {
                sheet: sheet_id,
                node,
                spans: std::mem::replace(&mut n.spans, list),
            })
        }
        FormatText {
            node,
            start,
            end,
            style,
            ..
        } => {
            let n = node_mut(sheet, node)?;
            let len = spans::char_len(&n.text);
            if start >= end || end > len {
                return Err(CommandError::InvalidValue(
                    "text range is empty or outside the text",
                ));
            }
            validate_span_style(&style)?;
            let new = spans::format_range(&n.spans, len, start, end, &style);
            Ok(SetTextSpans {
                sheet: sheet_id,
                node,
                spans: std::mem::replace(&mut n.spans, new),
            })
        }
        SetDocumentTitle { .. }
        | RestoreDocument { .. }
        | AddSheet { .. }
        | RemoveSheet { .. }
        | RenameSheet { .. }
        | MoveSheet { .. }
        | AddPerson { .. }
        | UpdatePerson { .. }
        | RemovePerson { .. }
        | AddTemplate { .. }
        | UpdateTemplate { .. }
        | RemoveTemplate { .. }
        | SetTheme { .. }
        | SetDefaultTemplate { .. }
        | Batch { .. } => unreachable!("document-level commands are handled in apply"),
    }
}

fn style_slot(sheet: &mut Sheet, target: StyleTarget) -> CommandResult<&mut Style> {
    Ok(match target {
        StyleTarget::Node { node, .. } => &mut node_mut(sheet, node)?.style,
        StyleTarget::Edge { edge, .. } => {
            &mut sheet
                .edges
                .get_mut(&edge)
                .ok_or(CommandError::EdgeNotFound(edge))?
                .style
        }
        StyleTarget::Sheet { .. } => &mut sheet.style,
        StyleTarget::Frame { frame, .. } => {
            &mut sheet
                .frames
                .get_mut(&frame)
                .ok_or(CommandError::FrameNotFound(frame))?
                .style
        }
    })
}

fn validate_tags(tags: &[String]) -> CommandResult<()> {
    for (i, t) in tags.iter().enumerate() {
        if t.trim() != t || t.is_empty() {
            return Err(CommandError::InvalidValue(
                "tags must be trimmed and non-empty",
            ));
        }
        if tags[..i].contains(t) {
            return Err(CommandError::InvalidValue("tag listed twice"));
        }
    }
    Ok(())
}

fn stroke_index(sheet: &Sheet, stroke: StrokeId) -> CommandResult<usize> {
    sheet
        .strokes
        .iter()
        .position(|s| s.id == stroke)
        .ok_or(CommandError::StrokeNotFound(stroke))
}

fn validate_style(style: &Style) -> CommandResult<()> {
    style.validate().map_err(CommandError::InvalidValue)
}

fn validate_span_style(style: &SpanStyle) -> CommandResult<()> {
    if [&style.color, &style.highlight]
        .into_iter()
        .flatten()
        .all(|c| c.is_valid())
    {
        Ok(())
    } else {
        Err(CommandError::InvalidValue("invalid colour"))
    }
}

fn validate_edge_content(edge: &Edge, refs: &Refs) -> CommandResult<()> {
    validate_style(&edge.style)?;
    if let Some(t) = &edge.template {
        refs.template(t)?;
    }
    Ok(())
}

/// The canvas is unbounded, but coordinates must be real numbers.
fn check_position(p: Point) -> CommandResult<()> {
    if p.x.is_finite() && p.y.is_finite() {
        Ok(())
    } else {
        Err(CommandError::InvalidValue("position must be finite"))
    }
}

fn validate_people(list: &[PersonId], people: &People) -> CommandResult<()> {
    for (i, p) in list.iter().enumerate() {
        if !people.contains_key(p) {
            return Err(CommandError::PersonNotFound(*p));
        }
        if list[..i].contains(p) {
            return Err(CommandError::InvalidValue("person listed twice"));
        }
    }
    Ok(())
}

fn validate_table(table: &Table) -> CommandResult<()> {
    let columns = table.columns();
    let sized = (1..=Table::MAX_ROWS).contains(&table.rows.len())
        && (1..=Table::MAX_COLUMNS).contains(&columns);
    if !sized {
        return Err(CommandError::InvalidValue(
            "a table has 1 to 100 rows and 1 to 20 columns",
        ));
    }
    if table.rows.iter().any(|r| r.len() != columns) {
        return Err(CommandError::InvalidValue(
            "every table row needs the same number of cells",
        ));
    }
    let too_long = |c: &String| c.chars().count() > Table::MAX_CELL_CHARS;
    if table.rows.iter().flatten().any(too_long) {
        return Err(CommandError::InvalidValue("a table cell is too long"));
    }
    Ok(())
}

fn validate_task(task: &Task, people: &People) -> CommandResult<()> {
    if task.priority.is_some_and(|p| !(1..=9).contains(&p)) {
        return Err(CommandError::InvalidValue("priority must be 1 to 9"));
    }
    if task.progress.is_some_and(|p| p > 100) {
        return Err(CommandError::InvalidValue("progress must be 0 to 100"));
    }
    for date in [&task.start, &task.due, &task.completed]
        .into_iter()
        .flatten()
    {
        if !is_iso_date(date) {
            return Err(CommandError::InvalidValue("dates must be YYYY-MM-DD"));
        }
    }
    if let (Some(start), Some(due)) = (&task.start, &task.due)
        && start > due
    {
        return Err(CommandError::InvalidValue("start must not be after due"));
    }
    for name in [&task.project, &task.subject] {
        if name.trim() != name || name.contains('\n') {
            return Err(CommandError::InvalidValue(
                "project and subject must be trimmed, on one line",
            ));
        }
    }
    validate_people(&task.assignees, people)
}

/// Accepts real calendar dates in `YYYY-MM-DD` form.
fn is_iso_date(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let num = |r: std::ops::Range<usize>| -> Option<u32> {
        s.get(r)
            .filter(|p| p.bytes().all(|c| c.is_ascii_digit()))?
            .parse()
            .ok()
    };
    let (Some(y), Some(m), Some(d)) = (num(0..4), num(5..7), num(8..10)) else {
        return false;
    };
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    let days = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return false,
    };
    (1..=days).contains(&d)
}

fn validate_attachment(a: &Attachment) -> CommandResult<()> {
    if a.asset.is_empty() {
        return Err(CommandError::InvalidValue("attachment needs an asset"));
    }
    Ok(())
}

/// Checks everything inside a node except its tree links.
fn validate_node_content(node: &Node, refs: &Refs) -> CommandResult<()> {
    let people = refs.people;
    check_position(node.position)?;
    validate_style(&node.style)?;
    if let Some(t) = &node.template {
        refs.template(t)?;
    }
    validate_tags(&node.tags)?;
    if !spans::is_normal(&node.spans, spans::char_len(&node.text)) {
        return Err(CommandError::InvalidValue(
            "text spans are not in normal form",
        ));
    }
    for s in &node.spans {
        validate_span_style(&s.style)?;
    }
    validate_people(&node.people, people)?;
    validate_people(&node.owners, people)?;
    if let Some(t) = &node.table {
        validate_table(t)?;
    }
    if let Some(t) = &node.task {
        validate_task(t, people)?;
    }
    let mut links = BTreeSet::new();
    for l in &node.links {
        if !links.insert(l.id) {
            return Err(CommandError::LinkExists(l.id));
        }
    }
    validate_ink(&node.ink)?;
    validate_ink(&node.note_ink)?;
    if node.page.is_some_and(|p| !p.is_valid()) {
        return Err(CommandError::InvalidValue("page spacing"));
    }
    let mut attachments = BTreeSet::new();
    for a in &node.attachments {
        validate_attachment(a)?;
        if !attachments.insert(a.id) {
            return Err(CommandError::AttachmentExists(a.id));
        }
    }
    Ok(())
}

/// Handwriting of a topic: valid strokes, unique ids, on no layer, not too many.
fn validate_ink(ink: &[Stroke]) -> CommandResult<()> {
    if ink.len() > crate::model::Page::MAX_INK {
        return Err(CommandError::InvalidValue("too many strokes on one topic"));
    }
    let mut ids = BTreeSet::new();
    for s in ink {
        s.validate().map_err(CommandError::InvalidValue)?;
        if s.layer.is_some() {
            return Err(CommandError::InvalidValue(
                "handwriting on a topic has no layer",
            ));
        }
        if !ids.insert(s.id) {
            return Err(CommandError::StrokeExists(s.id));
        }
    }
    Ok(())
}

fn node_mut(sheet: &mut Sheet, id: NodeId) -> CommandResult<&mut Node> {
    sheet
        .nodes
        .get_mut(&id)
        .ok_or(CommandError::NodeNotFound(id))
}

fn check_index(index: usize, max: usize) -> CommandResult<()> {
    if index > max {
        Err(CommandError::IndexOutOfRange { index, max })
    } else {
        Ok(())
    }
}

fn validate_edge(sheet: &Sheet, edge: &Edge) -> CommandResult<()> {
    if sheet.edges.contains_key(&edge.id) {
        return Err(CommandError::EdgeExists(edge.id));
    }
    for end in [edge.source, edge.target] {
        if !sheet.nodes.contains_key(&end) {
            return Err(CommandError::NodeNotFound(end));
        }
    }
    if edge.source == edge.target {
        return Err(CommandError::SelfLoop);
    }
    Ok(())
}

/// Checks that `nodes` form exactly one well-formed tree rooted at `nodes[0]`
/// that can be attached to the sheet without id clashes.
fn validate_subtree(
    sheet: &Sheet,
    index: usize,
    nodes: &[Node],
    edges: &[Edge],
) -> CommandResult<()> {
    let root = nodes
        .first()
        .ok_or(CommandError::InvalidSubtree("no nodes"))?;
    let sibling_count = match root.parent {
        Some(p) => sheet
            .nodes
            .get(&p)
            .ok_or(CommandError::NodeNotFound(p))?
            .children
            .len(),
        None => sheet.roots.len(),
    };
    check_index(index, sibling_count)?;
    check_tree(sheet, nodes, edges)
}

fn check_tree(sheet: &Sheet, nodes: &[Node], edges: &[Edge]) -> CommandResult<()> {
    let by_id: BTreeMap<NodeId, &Node> = nodes.iter().map(|n| (n.id, n)).collect();
    if by_id.len() != nodes.len() {
        return Err(CommandError::InvalidSubtree("duplicate node ids"));
    }
    if let Some(n) = nodes.iter().find(|n| sheet.nodes.contains_key(&n.id)) {
        return Err(CommandError::NodeExists(n.id));
    }
    let mut reached = 0;
    let mut stack = vec![nodes[0].id];
    while let Some(id) = stack.pop() {
        reached += 1;
        if reached > nodes.len() {
            return Err(CommandError::InvalidSubtree("children form a cycle"));
        }
        for child in &by_id[&id].children {
            match by_id.get(child) {
                Some(c) if c.parent == Some(id) => stack.push(*child),
                _ => return Err(CommandError::InvalidSubtree("inconsistent children")),
            }
        }
    }
    if reached != nodes.len() {
        return Err(CommandError::InvalidSubtree("unreachable nodes"));
    }

    let mut seen = BTreeSet::new();
    for e in edges {
        if sheet.edges.contains_key(&e.id) || !seen.insert(e.id) {
            return Err(CommandError::EdgeExists(e.id));
        }
        if e.source == e.target {
            return Err(CommandError::SelfLoop);
        }
        let inside = |n: &NodeId| by_id.contains_key(n);
        if !inside(&e.source) && !inside(&e.target) {
            return Err(CommandError::InvalidSubtree("edge does not touch subtree"));
        }
        for end in [e.source, e.target] {
            if !inside(&end) && !sheet.nodes.contains_key(&end) {
                return Err(CommandError::NodeNotFound(end));
            }
        }
    }
    Ok(())
}

/// Checks the structural invariants of a sheet. Used for loading files and in tests.
fn validate_sheet(sheet: &Sheet, refs: &Refs) -> CommandResult<()> {
    validate_style(&sheet.style)?;
    for (id, f) in &sheet.frames {
        if *id != f.id {
            return Err(CommandError::InvalidValue("frame key mismatch"));
        }
        validate_style(&f.style)?;
    }
    Layer::validate(&sheet.layers).map_err(CommandError::InvalidValue)?;
    let mut strokes = BTreeSet::new();
    for s in &sheet.strokes {
        s.validate().map_err(CommandError::InvalidValue)?;
        if !strokes.insert(s.id) {
            return Err(CommandError::StrokeExists(s.id));
        }
    }
    let mut seen = BTreeSet::new();
    let mut stack: Vec<(NodeId, Option<NodeId>)> = sheet.roots.iter().map(|&r| (r, None)).collect();
    while let Some((id, parent)) = stack.pop() {
        let node = sheet.nodes.get(&id).ok_or(CommandError::NodeNotFound(id))?;
        if node.id != id || node.parent != parent {
            return Err(CommandError::InvalidSubtree("inconsistent parent link"));
        }
        if !seen.insert(id) {
            return Err(CommandError::InvalidSubtree("node appears twice"));
        }
        validate_node_content(node, refs)?;
        stack.extend(node.children.iter().map(|&c| (c, Some(id))));
    }
    if seen.len() != sheet.nodes.len() {
        return Err(CommandError::InvalidSubtree("unreachable nodes"));
    }
    for (id, e) in &sheet.edges {
        if *id != e.id {
            return Err(CommandError::InvalidSubtree("edge key mismatch"));
        }
        if e.source == e.target {
            return Err(CommandError::SelfLoop);
        }
        for end in [e.source, e.target] {
            if !sheet.nodes.contains_key(&end) {
                return Err(CommandError::NodeNotFound(end));
            }
        }
        validate_edge_content(e, refs)?;
    }
    Ok(())
}

/// Checks the structural invariants of a whole document.
pub fn validate_document(doc: &Document) -> CommandResult<()> {
    if doc.sheets.is_empty() {
        return Err(CommandError::LastSheet);
    }
    for (id, p) in &doc.people {
        if *id != p.id {
            return Err(CommandError::InvalidValue("person key mismatch"));
        }
    }
    if theme(&doc.theme).is_none() {
        return Err(CommandError::ThemeNotFound(doc.theme.clone()));
    }
    for (id, t) in &doc.templates {
        if *id != t.id || id.starts_with(BUILTIN_PREFIX) {
            return Err(CommandError::InvalidValue("template key mismatch"));
        }
        validate_style(&t.style)?;
    }
    let refs = Refs::of(doc);
    for t in doc.default_templates.values() {
        refs.template(t)?;
    }
    let mut ids = BTreeSet::new();
    for s in &doc.sheets {
        if !ids.insert(s.id) {
            return Err(CommandError::SheetExists(s.id));
        }
        validate_sheet(s, &refs)?;
    }
    Ok(())
}
