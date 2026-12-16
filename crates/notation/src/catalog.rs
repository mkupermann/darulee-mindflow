//! What can be placed on BPMN and ArchiMate sheets, and how it looks by default.

use std::sync::OnceLock;

use mindmap_core::{ArrowHead, Color, Dash, Fill, LabelPosition, LineShape, ShapeKind, Style};
use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct ElementInfo {
    /// Stored in `Node.kind`.
    pub kind: String,
    /// `bpmn` or `archimate`.
    pub notation: String,
    /// Palette group id; the UI localizes it.
    pub group: String,
    pub label_de: String,
    pub label_en: String,
    /// Standard size when placed.
    pub width: f64,
    pub height: f64,
    /// Drawn behind other elements and takes them along when moved.
    pub container: bool,
    /// Standard look; templates and the element's own style override it.
    pub style: Style,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct RelationInfo {
    /// Stored in `Edge.kind`.
    pub kind: String,
    pub notation: String,
    pub label_de: String,
    pub label_en: String,
    pub style: Style,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct NotationCatalog {
    pub elements: Vec<ElementInfo>,
    pub relations: Vec<RelationInfo>,
}

const INK: &str = "#22272eff";
const PAPER: &str = "#ffffffff";

fn c(s: &str) -> Color {
    Color::hex(s)
}

fn base(shape: ShapeKind, fill: &str) -> Style {
    Style {
        shape: Some(shape),
        fill: Some(Fill::Solid { color: c(fill) }),
        fill_opacity: Some(1.0),
        border_color: Some(c(INK)),
        border_width: Some(1.5),
        border_dash: Some(Dash::Solid),
        border_double: Some(false),
        border_radius: Some(0.0),
        text_color: Some(c(INK)),
        font_size: Some(13.0),
        font_weight: Some(450),
        padding_x: Some(8.0),
        padding_y: Some(6.0),
        max_text_width: Some(160.0),
        // A label stands in the middle of its shape, as the notations draw it.
        text_align: Some(mindmap_core::TextAlign::Center),
        shadow: Some(false),
        label_position: Some(LabelPosition::Inside),
        ..Style::default()
    }
}

struct B {
    elements: Vec<ElementInfo>,
    relations: Vec<RelationInfo>,
}

impl B {
    #[allow(clippy::too_many_arguments)]
    fn el(
        &mut self,
        notation: &str,
        kind: &str,
        group: &str,
        de: &str,
        en: &str,
        size: (f64, f64),
        container: bool,
        style: Style,
    ) {
        self.elements.push(ElementInfo {
            kind: kind.into(),
            notation: notation.into(),
            group: group.into(),
            label_de: de.into(),
            label_en: en.into(),
            width: size.0,
            height: size.1,
            container,
            style,
        });
    }

    fn rel(&mut self, notation: &str, kind: &str, de: &str, en: &str, style: Style) {
        self.relations.push(RelationInfo {
            kind: kind.into(),
            notation: notation.into(),
            label_de: de.into(),
            label_en: en.into(),
            style,
        });
    }
}

fn line(dash: Dash, start: ArrowHead, end: ArrowHead) -> Style {
    Style {
        line_color: Some(c(INK)),
        line_width: Some(1.5),
        line_dash: Some(dash),
        line_shape: Some(LineShape::Orthogonal),
        line_taper: Some(false),
        arrow_start: Some(start),
        arrow_end: Some(end),
        arrow_size: Some(9.0),
        font_size: Some(12.0),
        text_color: Some(c(INK)),
        ..Style::default()
    }
}

fn bpmn(b: &mut B) {
    let event = |border: f64, double: bool| Style {
        border_width: Some(border),
        border_double: Some(double),
        label_position: Some(LabelPosition::Below),
        ..base(ShapeKind::Ellipse, PAPER)
    };
    let triggers = [
        ("none", "", ""),
        ("message", "Nachricht", "Message"),
        ("timer", "Timer", "Timer"),
        ("error", "Fehler", "Error"),
        ("signal", "Signal", "Signal"),
        ("conditional", "Bedingung", "Conditional"),
        ("escalation", "Eskalation", "Escalation"),
        ("terminate", "Terminierung", "Terminate"),
    ];
    let name = |t: &str| {
        triggers
            .iter()
            .find(|x| x.0 == t)
            .map(|x| (x.1, x.2))
            .expect("known trigger")
    };
    let events = |b: &mut B, kind: &str, de: &str, en: &str, allowed: &[&str], style: Style| {
        for t in allowed {
            let (tde, ten) = name(t);
            let (k, lde, len) = if *t == "none" {
                (format!("bpmn.{kind}"), de.to_string(), en.to_string())
            } else {
                (
                    format!("bpmn.{kind}.{t}"),
                    format!("{de}: {tde}"),
                    format!("{en}: {ten}"),
                )
            };
            b.el(
                "bpmn",
                &k,
                "events",
                &lde,
                &len,
                (36.0, 36.0),
                false,
                style.clone(),
            );
        }
    };
    events(
        b,
        "start",
        "Startereignis",
        "Start event",
        &["none", "message", "timer", "conditional", "signal"],
        event(1.5, false),
    );
    events(
        b,
        "intermediate_catch",
        "Zwischenereignis (eintretend)",
        "Intermediate event (catching)",
        &["message", "timer", "conditional", "signal"],
        event(1.2, true),
    );
    events(
        b,
        "intermediate_throw",
        "Zwischenereignis (auslösend)",
        "Intermediate event (throwing)",
        &["none", "message", "signal", "escalation"],
        event(1.2, true),
    );
    events(
        b,
        "boundary",
        "Angeheftetes Ereignis",
        "Boundary event",
        &[
            "message",
            "timer",
            "error",
            "signal",
            "conditional",
            "escalation",
        ],
        event(1.2, true),
    );
    events(
        b,
        "end",
        "Endereignis",
        "End event",
        &[
            "none",
            "message",
            "error",
            "signal",
            "escalation",
            "terminate",
        ],
        event(3.5, false),
    );

    let task = Style {
        border_radius: Some(10.0),
        max_text_width: Some(94.0),
        ..base(ShapeKind::RoundedRectangle, PAPER)
    };
    for (k, de, en) in [
        ("task", "Aufgabe", "Task"),
        ("task.user", "Benutzeraufgabe", "User task"),
        ("task.service", "Service-Aufgabe", "Service task"),
        ("task.script", "Skript-Aufgabe", "Script task"),
        ("task.send", "Sende-Aufgabe", "Send task"),
        ("task.receive", "Empfangs-Aufgabe", "Receive task"),
        ("task.manual", "Manuelle Aufgabe", "Manual task"),
        (
            "task.business_rule",
            "Geschäftsregel-Aufgabe",
            "Business rule task",
        ),
        (
            "subprocess",
            "Teilprozess (zugeklappt)",
            "Sub-process (collapsed)",
        ),
    ] {
        b.el(
            "bpmn",
            &format!("bpmn.{k}"),
            "activities",
            de,
            en,
            (110.0, 76.0),
            false,
            task.clone(),
        );
    }
    b.el(
        "bpmn",
        "bpmn.call_activity",
        "activities",
        "Aufruf-Aktivität",
        "Call activity",
        (110.0, 76.0),
        false,
        Style {
            border_width: Some(3.5),
            ..task.clone()
        },
    );
    b.el(
        "bpmn",
        "bpmn.subprocess_expanded",
        "activities",
        "Teilprozess (aufgeklappt)",
        "Sub-process (expanded)",
        (360.0, 200.0),
        true,
        Style {
            label_position: Some(LabelPosition::Above),
            max_text_width: Some(320.0),
            fill_opacity: Some(0.0),
            ..task.clone()
        },
    );
    let gateway = Style {
        label_position: Some(LabelPosition::Below),
        ..base(ShapeKind::Diamond, PAPER)
    };
    for (k, de, en) in [
        ("exclusive", "Exklusives Gateway", "Exclusive gateway"),
        ("parallel", "Paralleles Gateway", "Parallel gateway"),
        ("inclusive", "Inklusives Gateway", "Inclusive gateway"),
        (
            "event_based",
            "Ereignisbasiertes Gateway",
            "Event-based gateway",
        ),
        ("complex", "Komplexes Gateway", "Complex gateway"),
    ] {
        b.el(
            "bpmn",
            &format!("bpmn.gateway.{k}"),
            "gateways",
            de,
            en,
            (50.0, 50.0),
            false,
            gateway.clone(),
        );
    }
    // Containers are see-through: lines are drawn below shapes and must stay visible on them.
    let band = Style {
        font_weight: Some(600),
        max_text_width: Some(600.0),
        fill_opacity: Some(0.0),
        ..base(ShapeKind::Rectangle, PAPER)
    };
    b.el(
        "bpmn",
        "bpmn.pool",
        "swimlanes",
        "Pool",
        "Pool",
        (760.0, 240.0),
        true,
        band.clone(),
    );
    b.el(
        "bpmn",
        "bpmn.lane",
        "swimlanes",
        "Lane",
        "Lane",
        (730.0, 120.0),
        true,
        Style {
            font_weight: Some(450),
            ..band
        },
    );
    let below = |shape| Style {
        label_position: Some(LabelPosition::Below),
        ..base(shape, PAPER)
    };
    b.el(
        "bpmn",
        "bpmn.data_object",
        "data",
        "Datenobjekt",
        "Data object",
        (36.0, 48.0),
        false,
        below(ShapeKind::Note),
    );
    b.el(
        "bpmn",
        "bpmn.data_store",
        "data",
        "Datenspeicher",
        "Data store",
        (52.0, 48.0),
        false,
        below(ShapeKind::Cylinder),
    );
    b.el(
        "bpmn",
        "bpmn.annotation",
        "data",
        "Anmerkung",
        "Text annotation",
        (140.0, 44.0),
        false,
        Style {
            border_width: Some(0.0),
            fill_opacity: Some(0.0),
            text_align: Some(mindmap_core::TextAlign::Left),
            max_text_width: Some(124.0),
            ..base(ShapeKind::Rectangle, PAPER)
        },
    );

    b.rel(
        "bpmn",
        "bpmn.sequence_flow",
        "Sequenzfluss",
        "Sequence flow",
        line(Dash::Solid, ArrowHead::None, ArrowHead::Triangle),
    );
    b.rel(
        "bpmn",
        "bpmn.message_flow",
        "Nachrichtenfluss",
        "Message flow",
        line(Dash::Dashed, ArrowHead::CircleOpen, ArrowHead::TriangleOpen),
    );
    b.rel(
        "bpmn",
        "bpmn.association",
        "Assoziation",
        "Association",
        Style {
            line_shape: Some(LineShape::Straight),
            ..line(Dash::Dotted, ArrowHead::None, ArrowHead::None)
        },
    );
    b.rel(
        "bpmn",
        "bpmn.data_association",
        "Datenassoziation",
        "Data association",
        Style {
            line_shape: Some(LineShape::Straight),
            ..line(Dash::Dotted, ArrowHead::None, ArrowHead::Vee)
        },
    );
}

/// Palette group, fill colour and the element types with their aspect.
type Layer = (&'static str, &'static str, &'static [(&'static str, char)]);

/// ArchiMate element types use the names of the exchange format (`BusinessActor`).
fn archimate(b: &mut B) {
    // (group, fill, [(type, aspect)]); aspect: a active structure, b behaviour, p passive, m motivation, o other
    let layers: [Layer; 8] = [
        (
            "strategy",
            "#f5deaaff",
            &[
                ("Resource", 'a'),
                ("Capability", 'b'),
                ("ValueStream", 'b'),
                ("CourseOfAction", 'b'),
            ],
        ),
        (
            "business",
            "#ffffb5ff",
            &[
                ("BusinessActor", 'a'),
                ("BusinessRole", 'a'),
                ("BusinessCollaboration", 'a'),
                ("BusinessInterface", 'a'),
                ("BusinessProcess", 'b'),
                ("BusinessFunction", 'b'),
                ("BusinessInteraction", 'b'),
                ("BusinessEvent", 'b'),
                ("BusinessService", 'b'),
                ("BusinessObject", 'p'),
                ("Contract", 'p'),
                ("Representation", 'p'),
                ("Product", 'p'),
            ],
        ),
        (
            "application",
            "#b5ffffff",
            &[
                ("ApplicationComponent", 'a'),
                ("ApplicationCollaboration", 'a'),
                ("ApplicationInterface", 'a'),
                ("ApplicationFunction", 'b'),
                ("ApplicationInteraction", 'b'),
                ("ApplicationProcess", 'b'),
                ("ApplicationEvent", 'b'),
                ("ApplicationService", 'b'),
                ("DataObject", 'p'),
            ],
        ),
        (
            "technology",
            "#c9e7b7ff",
            &[
                ("Node", 'a'),
                ("Device", 'a'),
                ("SystemSoftware", 'a'),
                ("TechnologyCollaboration", 'a'),
                ("TechnologyInterface", 'a'),
                ("Path", 'a'),
                ("CommunicationNetwork", 'a'),
                ("TechnologyFunction", 'b'),
                ("TechnologyProcess", 'b'),
                ("TechnologyInteraction", 'b'),
                ("TechnologyEvent", 'b'),
                ("TechnologyService", 'b'),
                ("Artifact", 'p'),
            ],
        ),
        (
            "physical",
            "#c9e7b7ff",
            &[
                ("Equipment", 'a'),
                ("Facility", 'a'),
                ("DistributionNetwork", 'a'),
                ("Material", 'p'),
            ],
        ),
        (
            "motivation",
            "#ccccffff",
            &[
                ("Stakeholder", 'm'),
                ("Driver", 'm'),
                ("Assessment", 'm'),
                ("Goal", 'm'),
                ("Outcome", 'm'),
                ("Principle", 'm'),
                ("Requirement", 'm'),
                ("Constraint", 'm'),
                ("Meaning", 'm'),
                ("Value", 'm'),
            ],
        ),
        (
            "implementation",
            "#ffe0e0ff",
            &[
                ("WorkPackage", 'b'),
                ("Deliverable", 'p'),
                ("ImplementationEvent", 'b'),
                ("Plateau", 'a'),
                ("Gap", 'p'),
            ],
        ),
        ("other", "#fbb875ff", &[("Location", 'o')]),
    ];
    for (group, fill, types) in layers {
        for (ty, aspect) in types {
            // The usual convention: behaviour rounded, motivation with cut-looking (small) corners, structure square.
            let radius = match aspect {
                'b' => 12.0,
                'm' => 6.0,
                _ => 0.0,
            };
            let fill = match *ty {
                "Deliverable" | "Plateau" | "Gap" => "#e0ffe0ff",
                _ => fill,
            };
            let style = Style {
                border_radius: Some(radius),
                border_width: Some(1.0),
                padding_x: Some(10.0),
                max_text_width: Some(104.0),
                ..base(
                    if radius > 0.0 {
                        ShapeKind::RoundedRectangle
                    } else {
                        ShapeKind::Rectangle
                    },
                    fill,
                )
            };
            let label = spaced(ty);
            b.el(
                "archimate",
                &format!("archimate.{ty}"),
                group,
                &german(ty),
                &label,
                (130.0, 60.0),
                false,
                style,
            );
        }
    }
    b.el(
        "archimate",
        "archimate.Grouping",
        "other",
        "Grouping",
        "Grouping",
        (320.0, 200.0),
        true,
        Style {
            border_dash: Some(Dash::Dashed),
            border_width: Some(1.0),
            fill_opacity: Some(0.0),
            label_position: Some(LabelPosition::Above),
            max_text_width: Some(300.0),
            ..base(ShapeKind::Rectangle, PAPER)
        },
    );
    for (ty, fill, label) in [
        ("AndJunction", INK, "Junction (and)"),
        ("OrJunction", PAPER, "Junction (or)"),
    ] {
        b.el(
            "archimate",
            &format!("archimate.{ty}"),
            "other",
            label,
            label,
            (16.0, 16.0),
            false,
            Style {
                label_position: Some(LabelPosition::Below),
                ..base(ShapeKind::Ellipse, fill)
            },
        );
    }

    use ArrowHead as A;
    let straight = |s: Style| Style {
        line_width: Some(1.2),
        ..s
    };
    for (ty, de, en, style) in [
        (
            "Composition",
            "Komposition",
            "Composition",
            line(Dash::Solid, A::Diamond, A::None),
        ),
        (
            "Aggregation",
            "Aggregation",
            "Aggregation",
            line(Dash::Solid, A::DiamondOpen, A::None),
        ),
        (
            "Assignment",
            "Zuweisung",
            "Assignment",
            line(Dash::Solid, A::Circle, A::Triangle),
        ),
        (
            "Realization",
            "Realisierung",
            "Realization",
            line(Dash::Dashed, A::None, A::TriangleOpen),
        ),
        (
            "Serving",
            "Dient",
            "Serving",
            line(Dash::Solid, A::None, A::Vee),
        ),
        (
            "Access",
            "Zugriff",
            "Access",
            line(Dash::Dotted, A::None, A::Vee),
        ),
        (
            "Influence",
            "Einfluss",
            "Influence",
            line(Dash::Dashed, A::None, A::Vee),
        ),
        (
            "Triggering",
            "Auslösung",
            "Triggering",
            line(Dash::Solid, A::None, A::Triangle),
        ),
        (
            "Flow",
            "Fluss",
            "Flow",
            line(Dash::Dashed, A::None, A::Triangle),
        ),
        (
            "Specialization",
            "Spezialisierung",
            "Specialization",
            line(Dash::Solid, A::None, A::TriangleOpen),
        ),
        (
            "Association",
            "Assoziation",
            "Association",
            line(Dash::Solid, A::None, A::None),
        ),
    ] {
        b.rel(
            "archimate",
            &format!("archimate.{ty}"),
            de,
            en,
            straight(style),
        );
    }
}

/// German name of an ArchiMate element type. The Open Group publishes the
/// standard in English; these are the terms German-speaking architects
/// commonly use, built from the layer and the kind of element. The palette
/// search still finds every element by its English name.
fn german(ty: &str) -> String {
    let fixed = match ty {
        "Resource" => "Ressource",
        "Capability" => "Fähigkeit",
        "ValueStream" => "Wertstrom",
        "CourseOfAction" => "Handlungsoption",
        "Contract" => "Vertrag",
        "Representation" => "Repräsentation",
        "Product" => "Produkt",
        "DataObject" => "Datenobjekt",
        "Node" => "Knoten",
        "Device" => "Gerät",
        "SystemSoftware" => "Systemsoftware",
        "Path" => "Pfad",
        "CommunicationNetwork" => "Kommunikationsnetz",
        "Artifact" => "Artefakt",
        "Equipment" => "Ausrüstung",
        "Facility" => "Einrichtung",
        "DistributionNetwork" => "Verteilnetz",
        "Material" => "Material",
        "Stakeholder" => "Stakeholder",
        "Driver" => "Treiber",
        "Assessment" => "Bewertung",
        "Goal" => "Ziel",
        "Outcome" => "Ergebnis",
        "Principle" => "Prinzip",
        "Requirement" => "Anforderung",
        "Constraint" => "Randbedingung",
        "Meaning" => "Bedeutung",
        "Value" => "Wert",
        "WorkPackage" => "Arbeitspaket",
        "Deliverable" => "Liefergegenstand",
        "ImplementationEvent" => "Umsetzungsereignis",
        "Plateau" => "Plateau",
        "Gap" => "Lücke",
        "Location" => "Standort",
        _ => "",
    };
    if !fixed.is_empty() {
        return fixed.to_string();
    }
    for (layer, de) in [
        ("Business", "Geschäfts"),
        ("Application", "Anwendungs"),
        ("Technology", "Technologie"),
    ] {
        if let Some(rest) = ty.strip_prefix(layer) {
            let kind = match rest {
                "Actor" => "akteur",
                "Role" => "rolle",
                "Collaboration" => "kollaboration",
                "Interface" => "schnittstelle",
                "Process" => "prozess",
                "Function" => "funktion",
                "Interaction" => "interaktion",
                "Event" => "ereignis",
                "Service" => "service",
                "Object" => "objekt",
                "Component" => "komponente",
                _ => return spaced(ty),
            };
            return format!("{de}{kind}");
        }
    }
    spaced(ty)
}

/// `BusinessActor` → `Business Actor`
fn spaced(s: &str) -> String {
    let mut out = String::new();
    for (i, ch) in s.chars().enumerate() {
        if i > 0 && ch.is_uppercase() {
            out.push(' ');
        }
        out.push(ch);
    }
    out.replace(" Of ", " of ")
}

pub fn catalog() -> &'static NotationCatalog {
    static C: OnceLock<NotationCatalog> = OnceLock::new();
    C.get_or_init(|| {
        let mut b = B {
            elements: Vec::new(),
            relations: Vec::new(),
        };
        bpmn(&mut b);
        archimate(&mut b);
        NotationCatalog {
            elements: b.elements,
            relations: b.relations,
        }
    })
}

pub fn element(kind: &str) -> Option<&'static ElementInfo> {
    catalog().elements.iter().find(|e| e.kind == kind)
}

pub fn node_style(kind: &str) -> Option<Style> {
    element(kind).map(|e| e.style.clone())
}

pub fn edge_style(kind: &str) -> Option<Style> {
    catalog()
        .relations
        .iter()
        .find(|r| r.kind == kind)
        .map(|r| r.style.clone())
}

/// For `mindmap_core::resolve::resolve_document_with`.
pub fn kind_style(kind: &str, edge: bool) -> Option<Style> {
    if edge {
        edge_style(kind)
    } else {
        node_style(kind)
    }
}
