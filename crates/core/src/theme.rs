//! Built-in colour themes and shape templates.
//!
//! A theme gives every role (central topic, main topic, subtopic, floating
//! topic, cross-link, sheet) a base style. Colours may be `branch` tokens, so
//! one template looks right on every branch and in every theme.

use std::collections::BTreeMap;
use std::sync::OnceLock;

use serde::Serialize;
use ts_rs::TS;

use crate::style::*;

pub const DEFAULT_THEME: &str = "classic";
pub const BUILTIN_PREFIX: &str = "builtin:";

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct Theme {
    pub id: String,
    pub name_de: String,
    pub name_en: String,
    /// Colours of the main branches, used in order.
    pub branch_colors: Vec<Color>,
    /// Branch colour of floating topics and their subtopics.
    pub neutral_color: Color,
    pub sheet: Style,
    pub central: Style,
    pub main: Style,
    pub sub: Style,
    pub floating: Style,
    pub link: Style,
    pub frame: Style,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct BuiltinTemplate {
    pub id: String,
    pub shape: ShapeKind,
    /// `filled`, `outline` or `soft`; the UI localizes the name.
    pub variant: String,
    pub style: Style,
}

/// Everything the UI needs to offer formatting choices.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct Catalog {
    pub themes: Vec<Theme>,
    pub templates: Vec<BuiltinTemplate>,
    pub shapes: Vec<ShapeKind>,
    pub fonts: Vec<String>,
}

/// Font families bundled with the app (all SIL Open Font License).
pub const FONTS: [&str; 4] = ["Inter", "Source Serif 4", "JetBrains Mono", "Caveat"];

fn c(s: &str) -> Color {
    Color::hex(s)
}

fn solid(s: &str) -> Fill {
    Fill::Solid { color: c(s) }
}

/// Values for every property, so resolved styles are always complete.
pub fn base_style() -> Style {
    Style {
        shape: Some(ShapeKind::RoundedRectangle),
        min_width: Some(24.0),
        max_text_width: Some(240.0),
        margin: Some(12.0),
        label_position: Some(LabelPosition::Inside),
        border_color: Some(c("branch")),
        border_width: Some(1.5),
        border_dash: Some(Dash::Solid),
        border_radius: Some(8.0),
        border_double: Some(false),
        shadow: Some(false),
        shadow_color: Some(c("#0000002e")),
        shadow_blur: Some(8.0),
        shadow_offset_x: Some(0.0),
        shadow_offset_y: Some(3.0),
        glow: Some(false),
        glow_color: Some(c("branch:60")),
        glow_blur: Some(10.0),
        fill: Some(Fill::None),
        fill_opacity: Some(1.0),
        padding_x: Some(10.0),
        padding_y: Some(6.0),
        icon: Some(String::new()),
        font_family: Some("Inter".into()),
        font_size: Some(14.0),
        font_weight: Some(450),
        italic: Some(false),
        underline: Some(false),
        strike: Some(false),
        text_color: Some(c("#1d2025")),
        text_align: Some(TextAlign::Left),
        line_height: Some(1.35),
        text_background: Some(c("#00000000")),
        text_outline_color: Some(c("#ffffff")),
        text_outline_width: Some(0.0),
        line_color: Some(c("branch")),
        line_width: Some(2.0),
        line_dash: Some(Dash::Solid),
        line_shape: Some(LineShape::Curved),
        line_taper: Some(false),
        arrow_start: Some(ArrowHead::None),
        arrow_end: Some(ArrowHead::None),
        arrow_size: Some(8.0),
        line_jumps: Some(false),
        grid: Some(GridKind::Dots),
        grid_color: Some(c("#d3d3cd")),
        grid_spacing: Some(24.0),
        snap_to_grid: Some(false),
    }
}

struct Palette<'a> {
    id: &'a str,
    de: &'a str,
    en: &'a str,
    branches: &'a [&'a str],
    neutral: &'a str,
    background: &'a str,
    grid: &'a str,
    text: &'a str,
    central_fill: &'a str,
    central_text: &'a str,
    link: &'a str,
    main_tint: u8,
}

fn themed(p: &Palette) -> Theme {
    Theme {
        id: p.id.into(),
        name_de: p.de.into(),
        name_en: p.en.into(),
        branch_colors: p.branches.iter().map(|s| c(s)).collect(),
        neutral_color: c(p.neutral),
        sheet: Style {
            fill: Some(solid(p.background)),
            grid: Some(GridKind::Dots),
            grid_color: Some(c(p.grid)),
            ..Style::default()
        },
        central: Style {
            shape: Some(ShapeKind::RoundedRectangle),
            fill: Some(solid(p.central_fill)),
            border_width: Some(0.0),
            border_radius: Some(14.0),
            text_color: Some(c(p.central_text)),
            font_size: Some(20.0),
            font_weight: Some(650),
            padding_x: Some(24.0),
            padding_y: Some(15.0),
            max_text_width: Some(320.0),
            ..Style::default()
        },
        main: Style {
            shape: Some(ShapeKind::RoundedRectangle),
            fill: Some(Fill::Solid {
                color: Color(format!("branch:{}", p.main_tint)),
            }),
            border_width: Some(1.5),
            border_radius: Some(10.0),
            text_color: Some(c(p.text)),
            font_size: Some(16.0),
            font_weight: Some(560),
            padding_x: Some(16.0),
            padding_y: Some(10.0),
            max_text_width: Some(280.0),
            line_width: Some(3.0),
            line_taper: Some(true),
            ..Style::default()
        },
        sub: Style {
            shape: Some(ShapeKind::Underline),
            border_width: Some(2.0),
            border_radius: Some(6.0),
            text_color: Some(c(p.text)),
            padding_x: Some(8.0),
            padding_y: Some(6.0),
            line_width: Some(2.0),
            ..Style::default()
        },
        floating: Style {
            shape: Some(ShapeKind::RoundedRectangle),
            fill: Some(Fill::Solid {
                color: Color(format!("branch:{}", p.main_tint)),
            }),
            border_radius: Some(10.0),
            text_color: Some(c(p.text)),
            font_size: Some(16.0),
            font_weight: Some(560),
            padding_x: Some(16.0),
            padding_y: Some(10.0),
            max_text_width: Some(280.0),
            ..Style::default()
        },
        frame: Style {
            shape: Some(ShapeKind::RoundedRectangle),
            fill: Some(Fill::Solid {
                color: Color(format!("{}14", &p.link[..7])),
            }),
            border_color: Some(Color(format!("{}99", &p.link[..7]))),
            border_width: Some(1.5),
            border_dash: Some(Dash::Dashed),
            border_radius: Some(14.0),
            padding_x: Some(18.0),
            padding_y: Some(14.0),
            font_size: Some(13.0),
            font_weight: Some(600),
            text_color: Some(c(p.text)),
            ..Style::default()
        },
        link: Style {
            line_color: Some(c(p.link)),
            line_width: Some(1.6),
            line_dash: Some(Dash::Dashed),
            line_shape: Some(LineShape::Curved),
            arrow_end: Some(ArrowHead::Triangle),
            font_size: Some(12.0),
            text_color: Some(c(p.text)),
            text_background: Some(Color(format!("{}ff", &p.background[..7]))),
            ..Style::default()
        },
    }
}

pub fn themes() -> &'static [Theme] {
    static THEMES: OnceLock<Vec<Theme>> = OnceLock::new();
    THEMES.get_or_init(|| {
        let mut list: Vec<Theme> = [
            Palette {
                id: "classic",
                de: "Klassisch",
                en: "Classic",
                branches: &[
                    "#e8590c", "#1c7ed6", "#2f9e44", "#ae3ec9", "#f08c00", "#0c8599", "#e03131",
                    "#5f3dc4",
                ],
                neutral: "#868e96",
                background: "#f6f6f3",
                grid: "#d3d3cd",
                text: "#1d2025",
                central_fill: "#26303f",
                central_text: "#ffffff",
                link: "#7d8590",
                main_tint: 13,
            },
            Palette {
                id: "ocean",
                de: "Ozean",
                en: "Ocean",
                branches: &[
                    "#0077b6", "#00a6a6", "#3a86ff", "#2a9d8f", "#4361ee", "#0096c7",
                ],
                neutral: "#7891a8",
                background: "#f2f7fb",
                grid: "#cfdde9",
                text: "#10263b",
                central_fill: "#0b3954",
                central_text: "#ffffff",
                link: "#6c8aa3",
                main_tint: 14,
            },
            Palette {
                id: "forest",
                de: "Wald",
                en: "Forest",
                branches: &[
                    "#2d6a4f", "#8a5a44", "#588157", "#b08401", "#40916c", "#6b705c",
                ],
                neutral: "#8a8f80",
                background: "#f4f6f0",
                grid: "#d5dbcb",
                text: "#1f2a1c",
                central_fill: "#2d4a22",
                central_text: "#ffffff",
                link: "#7c8673",
                main_tint: 15,
            },
            Palette {
                id: "sunset",
                de: "Abendrot",
                en: "Sunset",
                branches: &[
                    "#d1495b", "#edae49", "#f26419", "#8e3b74", "#c0392b", "#e76f51",
                ],
                neutral: "#9a8c98",
                background: "#fff8f1",
                grid: "#f0dccb",
                text: "#2b1b24",
                central_fill: "#6a1b4d",
                central_text: "#ffffff",
                link: "#a08a90",
                main_tint: 15,
            },
            Palette {
                id: "pastel",
                de: "Pastell",
                en: "Pastel",
                branches: &[
                    "#f4978e", "#8ecae6", "#a7c957", "#cdb4db", "#ffcb77", "#90dbf4",
                ],
                neutral: "#b8b8c8",
                background: "#fbfaf8",
                grid: "#e6e3de",
                text: "#3a3440",
                central_fill: "#5c5470",
                central_text: "#ffffff",
                link: "#a39fb0",
                main_tint: 35,
            },
            Palette {
                id: "graphite",
                de: "Graphit",
                en: "Graphite",
                branches: &[
                    "#343a40", "#6c757d", "#495057", "#868e96", "#212529", "#adb5bd",
                ],
                neutral: "#adb5bd",
                background: "#f8f9fa",
                grid: "#dee2e6",
                text: "#212529",
                central_fill: "#212529",
                central_text: "#ffffff",
                link: "#868e96",
                main_tint: 10,
            },
            Palette {
                id: "night",
                de: "Nacht",
                en: "Night",
                branches: &[
                    "#ff922b", "#4dabf7", "#69db7c", "#da77f2", "#ffd43b", "#3bc9db", "#ff6b6b",
                    "#9775fa",
                ],
                neutral: "#868e96",
                background: "#16171a",
                grid: "#2c2e33",
                text: "#e7e8ea",
                central_fill: "#e7e8ea",
                central_text: "#16171a",
                link: "#8b929c",
                main_tint: 18,
            },
            Palette {
                id: "contrast",
                de: "Hoher Kontrast",
                en: "High contrast",
                branches: &[
                    "#0033cc", "#b30000", "#006b1f", "#7a00a3", "#8a4b00", "#005f73",
                ],
                neutral: "#000000",
                background: "#ffffff",
                grid: "#bfbfbf",
                text: "#000000",
                central_fill: "#000000",
                central_text: "#ffffff",
                link: "#000000",
                main_tint: 0,
            },
            Palette {
                id: "print",
                de: "Druckfreundlich",
                en: "Print friendly",
                branches: &["#333333"],
                neutral: "#333333",
                background: "#ffffff",
                grid: "#ffffff",
                text: "#000000",
                central_fill: "#ffffff",
                central_text: "#000000",
                link: "#555555",
                main_tint: 0,
            },
        ]
        .iter()
        .map(themed)
        .collect();

        // High contrast: heavier lines and type, no tints.
        let hc = list
            .iter_mut()
            .find(|t| t.id == "contrast")
            .expect("defined above");
        hc.main.fill = Some(solid("#ffffff"));
        hc.main.border_width = Some(2.5);
        hc.main.font_weight = Some(650);
        hc.main.line_width = Some(4.0);
        hc.sub.border_width = Some(2.5);
        hc.sub.font_weight = Some(550);
        hc.sub.line_width = Some(2.5);
        hc.link.line_width = Some(2.0);

        // Print: no fills, no grid, black outlines.
        let pr = list
            .iter_mut()
            .find(|t| t.id == "print")
            .expect("defined above");
        pr.sheet.grid = Some(GridKind::None);
        pr.central.border_width = Some(2.0);
        pr.central.border_color = Some(c("#000000"));
        pr.main.fill = Some(Fill::None);
        pr.main.border_color = Some(c("#000000"));
        pr.main.line_taper = Some(false);
        pr.main.line_width = Some(1.5);
        pr.sub.line_width = Some(1.2);
        pr.floating.fill = Some(Fill::None);
        pr.floating.border_color = Some(c("#000000"));
        list
    })
}

pub fn theme(id: &str) -> Option<&'static Theme> {
    themes().iter().find(|t| t.id == id)
}

/// Shapes that get built-in templates (all except underline and plain text).
pub const TEMPLATE_SHAPES: [ShapeKind; 13] = [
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
];

pub fn builtin_templates() -> &'static BTreeMap<String, BuiltinTemplate> {
    static TEMPLATES: OnceLock<BTreeMap<String, BuiltinTemplate>> = OnceLock::new();
    TEMPLATES.get_or_init(|| {
        let mut out = BTreeMap::new();
        for shape in TEMPLATE_SHAPES {
            let note = shape == ShapeKind::Note;
            let variants = [
                (
                    "filled",
                    Style {
                        fill: Some(Fill::Solid { color: c("branch") }),
                        border_width: Some(0.0),
                        text_color: Some(c("#ffffff")),
                        ..Style::default()
                    },
                ),
                (
                    "outline",
                    Style {
                        fill: Some(Fill::None),
                        border_width: Some(2.0),
                        border_color: Some(c("branch")),
                        ..Style::default()
                    },
                ),
                (
                    "soft",
                    Style {
                        fill: Some(if note {
                            solid("#fff3bf")
                        } else {
                            Fill::Solid {
                                color: c("branch:15"),
                            }
                        }),
                        border_width: Some(1.0),
                        border_color: Some(if note { c("#e8c547") } else { c("branch:60") }),
                        shadow: Some(true),
                        ..Style::default()
                    },
                ),
            ];
            for (variant, style) in variants {
                let id = format!("{BUILTIN_PREFIX}{}:{variant}", shape.key());
                let style = Style {
                    shape: Some(shape),
                    padding_x: Some(14.0),
                    padding_y: Some(10.0),
                    ..style
                };
                out.insert(
                    id.clone(),
                    BuiltinTemplate {
                        id,
                        shape,
                        variant: variant.into(),
                        style,
                    },
                );
            }
        }
        out
    })
}

pub fn catalog() -> Catalog {
    Catalog {
        themes: themes().to_vec(),
        templates: builtin_templates().values().cloned().collect(),
        shapes: ShapeKind::ALL.to_vec(),
        fonts: FONTS.iter().map(|f| f.to_string()).collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base_style_sets_every_property() {
        let base = base_style();
        assert_eq!(base.set_fields().len(), Style::FIELDS.len());
        assert!(base.validate().is_ok());
    }

    #[test]
    fn themes_are_valid_and_complete() {
        assert!(themes().len() >= 8);
        for id in ["classic", "contrast", "print", "night"] {
            assert!(theme(id).is_some(), "{id}");
        }
        for t in themes() {
            for s in [
                &t.sheet,
                &t.central,
                &t.main,
                &t.sub,
                &t.floating,
                &t.link,
                &t.frame,
            ] {
                assert!(s.validate().is_ok(), "{}", t.id);
            }
            assert!(!t.branch_colors.is_empty() && t.branch_colors.iter().all(Color::is_valid));
        }
    }

    #[test]
    fn three_templates_per_shape() {
        let t = builtin_templates();
        assert_eq!(t.len(), TEMPLATE_SHAPES.len() * 3);
        assert!(
            t.values()
                .all(|t| t.style.validate().is_ok() && t.style.shape == Some(t.shape))
        );
    }
}
