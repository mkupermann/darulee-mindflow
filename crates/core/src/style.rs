//! Formatting model. Every property is optional so that styles can be
//! layered: theme role → template → per-object override. The most specific
//! layer that sets a property wins.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// A colour: `#rrggbb`, `#rrggbbaa`, `branch` (the colour of the main branch
/// the object belongs to) or `branch:NN` (branch colour at NN % opacity).
/// Resolved styles only contain `#rrggbbaa`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, as = "String")]
pub struct Color(pub String);

impl Color {
    pub fn hex(s: &str) -> Self {
        Self(s.to_owned())
    }

    pub fn is_valid(&self) -> bool {
        let s = self.0.as_str();
        if s == "branch" {
            return true;
        }
        if let Some(pct) = s.strip_prefix("branch:") {
            return pct.parse::<u8>().is_ok_and(|p| p <= 100);
        }
        parse_hex(s).is_some()
    }

    /// Concrete `#rrggbbaa` given the branch colour (itself a hex colour).
    pub fn resolve(&self, branch: &Color) -> Color {
        let s = self.0.as_str();
        let (base, alpha) = if s == "branch" {
            (branch.0.as_str(), None)
        } else if let Some(pct) = s.strip_prefix("branch:") {
            (branch.0.as_str(), pct.parse::<u8>().ok())
        } else {
            (s, None)
        };
        let Some([r, g, b, a]) = parse_hex(base) else {
            return Color::hex("#000000ff");
        };
        let a = alpha.map_or(a, |p| ((u16::from(p) * 255 + 50) / 100) as u8);
        Color(format!("#{r:02x}{g:02x}{b:02x}{a:02x}"))
    }
}

fn parse_hex(s: &str) -> Option<[u8; 4]> {
    let h = s.strip_prefix('#')?;
    if !(h.len() == 6 || h.len() == 8) || !h.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let byte = |i: usize| u8::from_str_radix(&h[i..i + 2], 16).ok();
    Some([
        byte(0)?,
        byte(2)?,
        byte(4)?,
        if h.len() == 8 { byte(6)? } else { 255 },
    ])
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum ShapeKind {
    Rectangle,
    RoundedRectangle,
    Ellipse,
    Diamond,
    Hexagon,
    Parallelogram,
    Cylinder,
    Document,
    Cloud,
    SpeechBubble,
    Star,
    Arrow,
    Note,
    /// Text with a line underneath, the classic mindmap subtopic.
    Underline,
    /// Text only.
    Plain,
}

impl ShapeKind {
    pub const ALL: [ShapeKind; 15] = [
        ShapeKind::Rectangle,
        ShapeKind::RoundedRectangle,
        ShapeKind::Ellipse,
        ShapeKind::Diamond,
        ShapeKind::Hexagon,
        ShapeKind::Parallelogram,
        ShapeKind::Cylinder,
        ShapeKind::Document,
        ShapeKind::Cloud,
        ShapeKind::SpeechBubble,
        ShapeKind::Star,
        ShapeKind::Arrow,
        ShapeKind::Note,
        ShapeKind::Underline,
        ShapeKind::Plain,
    ];

    pub fn key(self) -> &'static str {
        match self {
            ShapeKind::Rectangle => "rectangle",
            ShapeKind::RoundedRectangle => "rounded_rectangle",
            ShapeKind::Ellipse => "ellipse",
            ShapeKind::Diamond => "diamond",
            ShapeKind::Hexagon => "hexagon",
            ShapeKind::Parallelogram => "parallelogram",
            ShapeKind::Cylinder => "cylinder",
            ShapeKind::Document => "document",
            ShapeKind::Cloud => "cloud",
            ShapeKind::SpeechBubble => "speech_bubble",
            ShapeKind::Star => "star",
            ShapeKind::Arrow => "arrow",
            ShapeKind::Note => "note",
            ShapeKind::Underline => "underline",
            ShapeKind::Plain => "plain",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(tag = "type", rename_all = "snake_case")]
#[ts(export)]
pub enum Fill {
    None,
    Solid {
        color: Color,
    },
    /// Linear gradient; `angle` in degrees, 0 = left to right, 90 = top to bottom.
    Linear {
        from: Color,
        to: Color,
        angle: f64,
    },
    Radial {
        inner: Color,
        outer: Color,
    },
    Pattern {
        pattern: PatternKind,
        color: Color,
        background: Color,
    },
    /// An image from the document's assets.
    Image {
        asset: String,
        fit: ImageFit,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum PatternKind {
    Dots,
    Stripes,
    Grid,
    Crosshatch,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum ImageFit {
    Cover,
    Contain,
    Tile,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum Dash {
    Solid,
    Dashed,
    Dotted,
    DashDot,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum LineShape {
    Straight,
    Curved,
    Orthogonal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum ArrowHead {
    None,
    Triangle,
    TriangleOpen,
    Vee,
    Diamond,
    DiamondOpen,
    Circle,
    CircleOpen,
    Bar,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum TextAlign {
    Left,
    Center,
    Right,
}

/// Where a node's text sits relative to its shape.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum LabelPosition {
    Inside,
    Above,
    Below,
    Left,
    Right,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum GridKind {
    None,
    Dots,
    Lines,
}

macro_rules! style {
    ($( $(#[$doc:meta])* $field:ident : $ty:ty ),* $(,)?) => {
        /// A set of formatting properties; unset properties fall through to
        /// the next less specific layer. One type serves nodes, edges and
        /// sheets; properties that do not apply to an object are ignored.
        #[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize, TS)]
        #[serde(default)]
        #[ts(export)]
        pub struct Style {
            $(
                $(#[$doc])*
                #[serde(skip_serializing_if = "Option::is_none")]
                #[ts(optional)]
                pub $field: Option<$ty>,
            )*
        }

        impl Style {
            /// `self` with every property that `over` sets replaced.
            pub fn merged(&self, over: &Style) -> Style {
                Style {
                    $( $field: over.$field.clone().or_else(|| self.$field.clone()), )*
                }
            }

            /// Names of the properties this style sets.
            pub fn set_fields(&self) -> Vec<&'static str> {
                let mut out = Vec::new();
                $( if self.$field.is_some() { out.push(stringify!($field)); } )*
                out
            }

            /// Names of all properties.
            pub const FIELDS: &'static [&'static str] = &[$(stringify!($field)),*];
        }
    };
}

style! {
    // Shape (outside)
    shape: ShapeKind,
    /// Minimum outer width of the shape, in canvas units.
    min_width: f64,
    /// Text wraps at this width.
    max_text_width: f64,
    /// Space kept free around the node by automatic layouts.
    margin: f64,
    label_position: LabelPosition,
    border_color: Color,
    border_width: f64,
    border_dash: Dash,
    border_radius: f64,
    border_double: bool,
    shadow: bool,
    shadow_color: Color,
    shadow_blur: f64,
    shadow_offset_x: f64,
    shadow_offset_y: f64,
    glow: bool,
    glow_color: Color,
    glow_blur: f64,

    // Shape (inside)
    fill: Fill,
    /// 0..=1, applies to the fill only.
    fill_opacity: f64,
    padding_x: f64,
    padding_y: f64,
    /// A symbol (emoji or short text) shown before the text.
    icon: String,

    // Text
    font_family: String,
    font_size: f64,
    /// 100..=900
    font_weight: u16,
    italic: bool,
    underline: bool,
    strike: bool,
    text_color: Color,
    text_align: TextAlign,
    line_height: f64,
    text_background: Color,
    text_outline_color: Color,
    text_outline_width: f64,

    // Lines: the branch line to the parent (nodes) or the edge itself (edges)
    line_color: Color,
    line_width: f64,
    line_dash: Dash,
    line_shape: LineShape,
    /// Branch lines get thinner towards the child.
    line_taper: bool,
    arrow_start: ArrowHead,
    arrow_end: ArrowHead,
    arrow_size: f64,
    /// Small bridges where lines cross.
    line_jumps: bool,

    // Sheet background (fill is shared with shapes)
    grid: GridKind,
    grid_color: Color,
    grid_spacing: f64,
    snap_to_grid: bool,
}

impl Style {
    pub fn is_empty(&self) -> bool {
        self.set_fields().is_empty()
    }

    /// Replaces symbolic colours (`branch`, `branch:NN`) with concrete ones.
    pub fn resolve_colors(&mut self, branch: &Color) {
        for c in [
            &mut self.border_color,
            &mut self.shadow_color,
            &mut self.glow_color,
            &mut self.text_color,
            &mut self.text_background,
            &mut self.text_outline_color,
            &mut self.line_color,
            &mut self.grid_color,
        ]
        .into_iter()
        .flatten()
        {
            *c = c.resolve(branch);
        }
        if let Some(fill) = &mut self.fill {
            for c in fill.colors_mut() {
                *c = c.resolve(branch);
            }
        }
    }

    /// Checks value ranges and colour syntax. Returns the first problem.
    pub fn validate(&self) -> Result<(), &'static str> {
        let colors = [
            &self.border_color,
            &self.shadow_color,
            &self.glow_color,
            &self.text_color,
            &self.text_background,
            &self.text_outline_color,
            &self.line_color,
            &self.grid_color,
        ];
        if colors.into_iter().flatten().any(|c| !c.is_valid()) {
            return Err("invalid colour");
        }
        if let Some(fill) = &self.fill {
            if fill.colors().any(|c| !c.is_valid()) {
                return Err("invalid fill colour");
            }
            if let Fill::Linear { angle, .. } = fill
                && !angle.is_finite()
            {
                return Err("gradient angle must be finite");
            }
        }
        let non_negative = [
            ("min_width", self.min_width),
            ("max_text_width", self.max_text_width),
            ("margin", self.margin),
            ("border_width", self.border_width),
            ("border_radius", self.border_radius),
            ("shadow_blur", self.shadow_blur),
            ("glow_blur", self.glow_blur),
            ("padding_x", self.padding_x),
            ("padding_y", self.padding_y),
            ("text_outline_width", self.text_outline_width),
            ("line_width", self.line_width),
            ("arrow_size", self.arrow_size),
        ];
        for (_, v) in non_negative {
            if v.is_some_and(|v| !v.is_finite() || !(0.0..=10_000.0).contains(&v)) {
                return Err("sizes must be between 0 and 10000");
            }
        }
        for v in [self.shadow_offset_x, self.shadow_offset_y]
            .into_iter()
            .flatten()
        {
            if !v.is_finite() || v.abs() > 10_000.0 {
                return Err("offsets must be between -10000 and 10000");
            }
        }
        if self.font_size.is_some_and(|v| !(1.0..=1000.0).contains(&v)) {
            return Err("font size must be between 1 and 1000");
        }
        if self.font_weight.is_some_and(|w| !(100..=900).contains(&w)) {
            return Err("font weight must be between 100 and 900");
        }
        if self.line_height.is_some_and(|v| !(0.5..=5.0).contains(&v)) {
            return Err("line height must be between 0.5 and 5");
        }
        if self.fill_opacity.is_some_and(|v| !(0.0..=1.0).contains(&v)) {
            return Err("opacity must be between 0 and 1");
        }
        if self
            .grid_spacing
            .is_some_and(|v| !(2.0..=1000.0).contains(&v))
        {
            return Err("grid spacing must be between 2 and 1000");
        }
        Ok(())
    }
}

impl Fill {
    fn colors(&self) -> impl Iterator<Item = &Color> {
        let v: Vec<&Color> = match self {
            Fill::None | Fill::Image { .. } => vec![],
            Fill::Solid { color } => vec![color],
            Fill::Linear { from, to, .. } => vec![from, to],
            Fill::Radial { inner, outer } => vec![inner, outer],
            Fill::Pattern {
                color, background, ..
            } => vec![color, background],
        };
        v.into_iter()
    }

    fn colors_mut(&mut self) -> Vec<&mut Color> {
        match self {
            Fill::None | Fill::Image { .. } => vec![],
            Fill::Solid { color } => vec![color],
            Fill::Linear { from, to, .. } => vec![from, to],
            Fill::Radial { inner, outer } => vec![inner, outer],
            Fill::Pattern {
                color, background, ..
            } => vec![color, background],
        }
    }

    /// Asset referenced by an image fill.
    pub fn asset(&self) -> Option<&str> {
        match self {
            Fill::Image { asset, .. } => Some(asset),
            _ => None,
        }
    }
}

/// Formatting for part of a node's text.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize, TS)]
#[serde(default)]
#[ts(export)]
pub struct SpanStyle {
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub bold: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub italic: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub underline: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub strike: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub color: Option<Color>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub highlight: Option<Color>,
}

impl SpanStyle {
    pub fn merged(&self, over: &SpanStyle) -> SpanStyle {
        SpanStyle {
            bold: over.bold.or(self.bold),
            italic: over.italic.or(self.italic),
            underline: over.underline.or(self.underline),
            strike: over.strike.or(self.strike),
            color: over.color.clone().or_else(|| self.color.clone()),
            highlight: over.highlight.clone().or_else(|| self.highlight.clone()),
        }
    }

    pub fn is_empty(&self) -> bool {
        *self == SpanStyle::default()
    }
}

/// `style` applies to characters `start..end` (Unicode scalar values, not bytes or UTF-16 units).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TextSpan {
    pub start: u32,
    pub end: u32,
    pub style: SpanStyle,
}
