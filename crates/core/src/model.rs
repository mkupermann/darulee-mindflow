use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use ts_rs::TS;
use uuid::Uuid;

use crate::style::{Color, ShapeKind, Style, TextSpan};
use crate::theme::DEFAULT_THEME;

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
id_type!(
    /// Identifies a person within a document.
    PersonId
);
id_type!(
    /// Identifies a link within a node.
    LinkId
);
id_type!(
    /// Identifies an attachment within a node.
    AttachmentId
);
id_type!(
    /// Identifies a frame (visual group) within a sheet.
    FrameId
);
id_type!(
    /// Identifies a freehand stroke within a sheet.
    StrokeId
);
id_type!(
    /// Identifies a layer within a sheet.
    LayerId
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

/// Where a line meets a shape: the middle of a side (12, 3, 6, 9 o'clock)
/// or `Center`, which points at the middle and ends at the border.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum Anchor {
    Center,
    Top,
    Right,
    Bottom,
    Left,
}

/// How topics on a sheet are arranged. Every kind except `Free` re-arranges
/// the sheet automatically after each change.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum LayoutKind {
    #[default]
    Free,
    /// Main branches split left and right of the central topic.
    Mindmap,
    Radial,
    TreeRight,
    TreeDown,
    OrgChart,
    Fishbone,
    Timeline,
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
    /// People that nodes and tasks can refer to, shared by all sheets.
    pub people: BTreeMap<PersonId, Person>,
    /// Id of a built-in colour theme.
    pub theme: String,
    /// User templates by id (built-in templates live in the catalogue).
    pub templates: BTreeMap<String, Template>,
    /// Template applied to nodes of a shape that have no explicit template.
    pub default_templates: BTreeMap<ShapeKind, String>,
}

/// A named, reusable style.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Template {
    pub id: String,
    pub name: String,
    pub style: Style,
}

impl Document {
    /// A new document with one empty mindmap sheet.
    pub fn new(title: impl Into<String>, first_sheet: Sheet) -> Self {
        Self {
            title: title.into(),
            sheets: vec![first_sheet],
            people: BTreeMap::new(),
            theme: DEFAULT_THEME.into(),
            templates: BTreeMap::new(),
            default_templates: BTreeMap::new(),
        }
    }

    /// Asset names referenced by attachments anywhere in the document.
    pub fn referenced_assets(&self) -> std::collections::BTreeSet<&str> {
        let mut out: std::collections::BTreeSet<&str> = self
            .sheets
            .iter()
            .flat_map(|s| s.nodes.values())
            .flat_map(|n| n.attachments.iter())
            .map(|a| a.asset.as_str())
            .collect();
        let styles = self
            .sheets
            .iter()
            .flat_map(|s| {
                std::iter::once(&s.style)
                    .chain(s.frames.values().map(|f| &f.style))
                    .chain(s.nodes.values().map(|n| &n.style))
                    .chain(s.edges.values().map(|e| &e.style))
            })
            .chain(self.templates.values().map(|t| &t.style));
        out.extend(styles.filter_map(|st| st.fill.as_ref().and_then(|f| f.asset())));
        out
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
    /// Background and grid overrides.
    #[serde(default)]
    pub style: Style,
    #[serde(default)]
    pub layout: LayoutKind,
    /// Visual groups drawn behind topics.
    #[serde(default)]
    pub frames: BTreeMap<FrameId, Frame>,
    /// Freehand drawing, in drawing order (later strokes lie on top).
    #[serde(default)]
    pub strokes: Vec<Stroke>,
    /// Layers from the bottom up. Empty means the two a sheet starts with:
    /// the content below, one drawing layer above it.
    #[serde(default)]
    pub layers: Vec<Layer>,
}

/// A layer of a sheet. One layer holds the content (topics, lines, frames);
/// every other layer holds freehand strokes. Layers can be hidden, faded,
/// locked and stacked in any order.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Layer {
    pub id: LayerId,
    pub name: String,
    pub visible: bool,
    /// What is on a locked layer cannot be changed with the pointer.
    pub locked: bool,
    /// 0 to 1, applied to the layer as a whole.
    pub opacity: f64,
    /// True for the one layer of topics, lines and frames.
    pub content: bool,
}

impl Layer {
    /// Most layers a sheet may have.
    pub const MAX: usize = 64;

    /// `Err` names what is wrong with a list of layers.
    pub fn validate(layers: &[Layer]) -> Result<(), &'static str> {
        if layers.is_empty() {
            return Ok(());
        }
        if layers.len() > Self::MAX {
            return Err("too many layers");
        }
        if layers.iter().filter(|l| l.content).count() != 1 {
            return Err("exactly one layer holds the content");
        }
        for (i, l) in layers.iter().enumerate() {
            if layers[..i].iter().any(|o| o.id == l.id) {
                return Err("layer listed twice");
            }
            if l.name.trim().is_empty() || l.name.trim() != l.name || l.name.chars().count() > 80 {
                return Err("invalid layer name");
            }
            if !(l.opacity.is_finite() && (0.0..=1.0).contains(&l.opacity)) {
                return Err("layer opacity out of range");
            }
        }
        Ok(())
    }
}

/// The drawing tools. A tool decides how a stroke reacts to pressure and how
/// it is drawn (grain, soft edge, how colours mix).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum StrokeTool {
    Pencil,
    Crayon,
    /// Fountain pen: the line swells with pressure.
    Pen,
    Fineliner,
    Airbrush,
    Brush,
    /// Alcohol marker: translucent, overlapping strokes darken.
    Marker,
}

/// One freehand stroke. A vector object like everything else on a sheet, so
/// it scales and exports without loss.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Stroke {
    pub id: StrokeId,
    pub tool: StrokeTool,
    /// A concrete colour (`#rrggbb` or `#rrggbbaa`).
    pub color: Color,
    /// Nominal width of the tip in sheet units.
    pub width: f64,
    /// 0 to 1, on top of what the tool itself brings.
    pub opacity: f64,
    /// The drawing layer the stroke is on. `None`, or a layer that no longer
    /// exists, stands for the lowest drawing layer.
    #[serde(default)]
    pub layer: Option<LayerId>,
    /// Where the stroke lies; moving a stroke changes only this.
    pub origin: Point,
    /// The path as flat triples `dx, dy, pressure`: offsets from `origin`
    /// and the pressure from 0 to 1 (0.5 where the device reports none).
    pub points: Vec<f64>,
    /// Start and end were cut by the eraser: they end bluntly instead of in
    /// the tool's own tip.
    #[serde(default)]
    pub cut_ends: [bool; 2],
    /// The shape of the tip: a flat or oval nib at an angle makes the line
    /// broad or thin depending on its direction (fountain pen, chisel marker).
    /// `None`: the tool's round tip.
    #[serde(default)]
    pub nib: Option<Nib>,
}

/// An oval tip: `roundness` 1 is round, small values are a flat edge;
/// `angle` in degrees (0 = the broad side runs left to right, 0 to 180).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Nib {
    pub angle: f64,
    pub roundness: f64,
}

impl Nib {
    pub fn is_valid(&self) -> bool {
        self.angle.is_finite()
            && (0.0..=180.0).contains(&self.angle)
            && self.roundness.is_finite()
            && (0.05..=1.0).contains(&self.roundness)
    }
}

impl Stroke {
    /// Most points one stroke may have.
    pub const MAX_POINTS: usize = 20_000;

    /// `Err` names what is wrong with the stroke.
    pub fn validate(&self) -> Result<(), &'static str> {
        if !(self.color.is_valid() && self.color.0.starts_with('#')) {
            return Err("a stroke needs a concrete colour");
        }
        if !(self.width.is_finite() && self.width > 0.0 && self.width <= 500.0) {
            return Err("stroke width out of range");
        }
        if !(self.opacity.is_finite() && (0.0..=1.0).contains(&self.opacity)) {
            return Err("stroke opacity out of range");
        }
        if !(self.origin.x.is_finite() && self.origin.y.is_finite()) {
            return Err("position must be finite");
        }
        if self.nib.is_some_and(|n| !n.is_valid()) {
            return Err("nib angle or roundness out of range");
        }
        let n = self.points.len();
        if n == 0 || !n.is_multiple_of(3) || n / 3 > Self::MAX_POINTS {
            return Err("a stroke needs between 1 and 20000 points");
        }
        for [x, y, pressure] in self.points.as_chunks::<3>().0 {
            if !(x.is_finite() && y.is_finite() && (0.0..=1.0).contains(pressure)) {
                return Err("invalid stroke point");
            }
        }
        Ok(())
    }
}

/// A titled box around some topics and their subtrees. Members that no
/// longer exist are ignored, so deleting a topic never changes a frame.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Frame {
    pub id: FrameId,
    pub title: String,
    pub members: Vec<NodeId>,
    #[serde(default)]
    pub style: Style,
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
            style: Style::default(),
            layout: LayoutKind::Free,
            frames: BTreeMap::new(),
            strokes: Vec::new(),
            layers: Vec::new(),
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
    /// Position on the unbounded canvas, in canvas units. Any finite value is valid.
    pub position: Point,
    pub collapsed: bool,
    /// Placed by hand: automatic layouts keep its position and arrange
    /// only its subtree around it.
    #[serde(default)]
    pub pinned: bool,
    /// Notation element type (e.g. `bpmn.task.user`, `archimate.business_actor`),
    /// kept apart from the appearance. `None` for ordinary topics.
    #[serde(default)]
    pub kind: Option<String>,
    /// Name of the note file in the note folder that is this topic's note
    /// (`Projekte/Angebot`); the text then lives in that file, not in `note`.
    #[serde(default)]
    pub note_ref: Option<String>,
    /// This topic and everything below it is learning material.
    #[serde(default)]
    pub study: bool,
    /// Cards written for this topic (questions, gap texts).
    #[serde(default)]
    pub cards: Vec<crate::learn::Card>,
    /// Repetition state by card id (own cards and the derived ones:
    /// `topic`, `children`, `gap:<n>`).
    #[serde(default)]
    pub reviews: BTreeMap<String, crate::learn::Review>,
    /// Fixed outer size (width, height) for diagram elements and containers;
    /// `None` sizes the node by its content.
    #[serde(default)]
    pub size: Option<Point>,
    /// Present when the node is a task.
    pub task: Option<Task>,
    /// Present when the topic is a column of a task board: topics placed
    /// directly below it are tasks with this status. Callers keep the two
    /// in step (see `kanban`); the model only stores the mark.
    #[serde(default)]
    pub column_status: Option<TaskStatus>,
    /// People involved with this node (stakeholders, mentions). Task
    /// responsibility is expressed separately in [`Task::assignees`].
    pub people: Vec<PersonId>,
    /// People responsible for this topic and, unless a subtopic names its
    /// own, for the whole branch below it.
    #[serde(default)]
    pub owners: Vec<PersonId>,
    pub links: Vec<Link>,
    pub attachments: Vec<Attachment>,
    /// Formatting of parts of `text`.
    #[serde(default)]
    pub spans: Vec<TextSpan>,
    /// Longer notes in Markdown.
    #[serde(default)]
    pub note: String,
    /// A table shown in the node, below its text (which serves as the title).
    #[serde(default)]
    pub table: Option<Table>,
    /// Keywords, trimmed, without duplicates.
    #[serde(default)]
    pub tags: Vec<String>,
    /// Named values of the element, as modelling tools exchange them
    /// (ArchiMate "properties"). Order is kept; names are not empty.
    #[serde(default)]
    pub properties: Vec<Property>,
    #[serde(default)]
    pub template: Option<String>,
    /// Per-node overrides, the most specific style layer.
    #[serde(default)]
    pub style: Style,
    /// Handwriting on the topic. Stroke origins are relative to the topic's
    /// centre (`position`), so the writing moves with the topic.
    #[serde(default)]
    pub ink: Vec<Stroke>,
    /// Present when the topic is a page to write on (ruled, squared, ...).
    #[serde(default)]
    pub page: Option<Page>,
    /// A handwritten note, the counterpart of `note` written with a pen.
    /// Coordinates are those of a note pad [`Page::NOTE_WIDTH`] units wide.
    #[serde(default)]
    pub note_ink: Vec<Stroke>,
}

/// The lines printed on a page.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum PageLines {
    Blank,
    #[default]
    Ruled,
    Squared,
    Dotted,
}

/// A topic used as a sheet of paper: fixed size, printed lines, handwriting.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Page {
    pub lines: PageLines,
    /// Distance between lines (or grid cells) in sheet units.
    pub spacing: f64,
}

impl Page {
    pub const MIN_SPACING: f64 = 4.0;
    pub const MAX_SPACING: f64 = 200.0;
    /// Most strokes one topic may carry.
    pub const MAX_INK: usize = 5000;

    /// Width of the pad a handwritten note is written on, in its own units.
    pub const NOTE_WIDTH: f64 = 600.0;
    /// Size of a new page: A4 upright, one unit per point.
    pub const A4: Point = Point { x: 595.0, y: 842.0 };

    pub fn is_valid(&self) -> bool {
        self.spacing.is_finite() && (Self::MIN_SPACING..=Self::MAX_SPACING).contains(&self.spacing)
    }

    /// The usual distance between lines for a kind of page.
    pub fn standard(lines: PageLines) -> Self {
        Page {
            lines,
            spacing: if lines == PageLines::Ruled {
                32.0
            } else {
                24.0
            },
        }
    }

    /// A new page to write on, centred on `position`: white paper with a soft shadow.
    pub fn node(id: NodeId, position: Point, lines: PageLines) -> Node {
        let mut n = Node::new(id, None, "", position);
        n.size = Some(Self::A4);
        n.page = Some(Self::standard(lines));
        n.style = Style {
            shape: Some(crate::style::ShapeKind::Rectangle),
            fill: Some(crate::style::Fill::Solid {
                color: Color::hex("#ffffffff"),
            }),
            fill_opacity: Some(1.0),
            border_color: Some(Color::hex("#d9d5cbff")),
            border_width: Some(1.0),
            border_radius: Some(2.0),
            shadow: Some(true),
            font_size: Some(11.0),
            text_color: Some(Color::hex("#8a8a8aff")),
            ..Style::default()
        };
        n
    }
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
            pinned: false,
            kind: None,
            note_ref: None,
            study: false,
            cards: Vec::new(),
            reviews: BTreeMap::new(),
            size: None,
            task: None,
            column_status: None,
            people: Vec::new(),
            owners: Vec::new(),
            links: Vec::new(),
            attachments: Vec::new(),
            spans: Vec::new(),
            note: String::new(),
            table: None,
            tags: Vec::new(),
            properties: Vec::new(),
            template: None,
            style: Style::default(),
            ink: Vec::new(),
            page: None,
            note_ink: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Person {
    pub id: PersonId,
    pub name: String,
    pub email: String,
    pub role: String,
    /// Avatar colour as `#rrggbb`; empty means automatic.
    pub color: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum TaskStatus {
    #[default]
    Open,
    InProgress,
    Blocked,
    Done,
    Cancelled,
}

/// A small table of plain text cells. Every row has the same number of cells.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Table {
    /// The first row holds the column titles.
    pub header: bool,
    pub rows: Vec<Vec<String>>,
}

impl Table {
    pub const MAX_ROWS: usize = 100;
    pub const MAX_COLUMNS: usize = 20;
    pub const MAX_CELL_CHARS: usize = 2000;

    /// An empty table of the given size, at least 1 × 1.
    pub fn new(rows: usize, columns: usize, header: bool) -> Self {
        Self {
            header,
            rows: vec![vec![String::new(); columns.max(1)]; rows.max(1)],
        }
    }

    pub fn columns(&self) -> usize {
        self.rows.first().map_or(0, Vec::len)
    }
}

/// A named value on a topic.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Property {
    pub name: String,
    pub value: String,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Task {
    pub status: TaskStatus,
    /// 1 (highest) to 9; `None` means no priority.
    pub priority: Option<u8>,
    /// Percent complete, 0 to 100.
    pub progress: Option<u8>,
    /// Calendar dates as `YYYY-MM-DD`.
    pub start: Option<String>,
    pub due: Option<String>,
    /// The day the task was completed; set when it is marked done.
    #[serde(default)]
    pub completed: Option<String>,
    pub assignees: Vec<PersonId>,
    /// The project the task belongs to, a free name; empty for none.
    #[serde(default)]
    pub project: String,
    /// The subject area of the task, a free name; empty for none.
    #[serde(default)]
    pub subject: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Link {
    pub id: LinkId,
    pub target: LinkTarget,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(tag = "type", rename_all = "snake_case")]
#[ts(export)]
pub enum LinkTarget {
    /// Web address, `mailto:` or `file:` URL.
    Url {
        url: String,
    },
    /// A node, possibly on another sheet.
    Node {
        sheet: SheetId,
        node: NodeId,
    },
    Sheet {
        sheet: SheetId,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum AttachmentKind {
    Image,
    Audio,
    Video,
    File,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Attachment {
    pub id: AttachmentId,
    pub kind: AttachmentKind,
    /// Content-addressed name of the bytes in the file's `assets/` folder.
    pub asset: String,
    /// Original file name shown to the user.
    pub file_name: String,
    pub mime_type: String,
    #[ts(type = "number")]
    pub size: u64,
    /// Length of audio and video recordings.
    #[ts(type = "number | null")]
    pub duration_ms: Option<u64>,
    /// Pixel size of images and videos, for layout before the file is loaded.
    #[serde(default)]
    pub width: Option<u32>,
    #[serde(default)]
    pub height: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Edge {
    pub id: EdgeId,
    pub source: NodeId,
    pub target: NodeId,
    pub label: String,
    /// Where the line meets source and target; `None` picks the best facing sides.
    #[serde(default)]
    pub source_anchor: Option<Anchor>,
    #[serde(default)]
    pub target_anchor: Option<Anchor>,
    /// Notation relationship type (e.g. `bpmn.sequence_flow`, `archimate.serving`).
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub template: Option<String>,
    #[serde(default)]
    pub style: Style,
}

impl Edge {
    pub fn new(id: EdgeId, source: NodeId, target: NodeId, label: impl Into<String>) -> Self {
        Self {
            id,
            source,
            target,
            label: label.into(),
            source_anchor: None,
            target_anchor: None,
            kind: None,
            template: None,
            style: Style::default(),
        }
    }
}
