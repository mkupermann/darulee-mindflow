//! Style cascade, themes, templates and rich text.

use mindmap_core::theme::{base_style, builtin_templates, theme, themes};
use mindmap_core::uuid::Uuid;
use mindmap_core::*;
use proptest::prelude::*;
use serde_json::Value;

const S: u128 = 1;
fn sid() -> SheetId {
    SheetId(Uuid::from_u128(S))
}
fn nid(n: u128) -> NodeId {
    NodeId(Uuid::from_u128(100 + n))
}

/// central(0) -> [main1(1) -> [sub(3)], main2(2)], floating(4) -> [fsub(5)]
fn doc() -> Document {
    let mut d = Document::new("T", Sheet::new(sid(), "S", SheetKind::Mindmap));
    let add = |node: u128, parent: Option<u128>, index: usize| Command::AddNode {
        sheet: sid(),
        node: nid(node),
        parent: parent.map(nid),
        index,
        text: format!("n{node}"),
        position: Point::default(),
    };
    for c in [
        add(0, None, 0),
        add(1, Some(0), 0),
        add(2, Some(0), 1),
        add(3, Some(1), 0),
        add(4, None, 1),
        add(5, Some(4), 0),
    ] {
        apply(&mut d, c).unwrap();
    }
    d
}

fn resolved(d: &Document, n: u128) -> ResolvedNode {
    resolve_sheet(d, &d.sheets[0]).nodes[&nid(n)].clone()
}

fn target(n: u128) -> StyleTarget {
    StyleTarget::Node {
        sheet: sid(),
        node: nid(n),
    }
}

fn as_map(style: &Style) -> serde_json::Map<String, Value> {
    match serde_json::to_value(style).unwrap() {
        Value::Object(m) => m,
        _ => unreachable!(),
    }
}

#[test]
fn roles_and_branch_colors() {
    let d = doc();
    let classic = theme("classic").unwrap();
    let r = |n| resolved(&d, n);
    assert_eq!(
        (r(0).role, r(1).role, r(3).role, r(4).role, r(5).role),
        (
            Role::Central,
            Role::Main,
            Role::Sub,
            Role::Floating,
            Role::Sub
        )
    );
    assert_eq!(r(1).depth, 1);
    assert_eq!(r(3).depth, 2);

    let hex8 = |c: &Color| Color(format!("{}ff", c.0));
    assert_eq!(r(1).branch_color, hex8(&classic.branch_colors[0]));
    assert_eq!(r(2).branch_color, hex8(&classic.branch_colors[1]));
    assert_eq!(
        r(3).branch_color,
        r(1).branch_color,
        "subtopics inherit the branch colour"
    );
    assert_eq!(r(5).branch_color, hex8(&classic.neutral_color));

    // Main topics: branch colour at 13 % as fill.
    let Some(Fill::Solid { color }) = r(1).style.fill else {
        panic!("solid fill")
    };
    assert_eq!(
        color.0,
        format!("{}21", classic.branch_colors[0].0),
        "13 % of 255 = 33 = 0x21"
    );
    assert_eq!(r(3).style.shape, Some(ShapeKind::Underline));
}

#[test]
fn resolved_styles_are_complete_and_concrete() {
    let d = doc();
    let sheet = resolve_sheet(&d, &d.sheets[0]);
    let all = std::iter::once(&sheet.sheet).chain(sheet.nodes.values().map(|n| &n.style));
    for style in all {
        assert_eq!(style.set_fields().len(), Style::FIELDS.len());
        for (k, v) in as_map(style) {
            if let Value::String(s) = &v
                && s.starts_with('#')
            {
                assert_eq!(s.len(), 9, "{k} must be #rrggbbaa");
            }
            assert!(!v.to_string().contains("branch"), "{k} still symbolic: {v}");
        }
    }
}

fn arb_style() -> impl Strategy<Value = Style> {
    (
        proptest::option::of(prop_oneof![
            Just(ShapeKind::Ellipse),
            Just(ShapeKind::Star),
            Just(ShapeKind::Note)
        ]),
        proptest::option::of(0.0..20.0f64),
        proptest::option::of(
            prop_oneof![Just("#112233"), Just("#abcdef80"), Just("branch:40")].prop_map(Color::hex),
        ),
        proptest::option::of(8.0..40.0f64),
        proptest::option::of(any::<bool>()),
        proptest::option::of(prop_oneof![Just(Dash::Dashed), Just(Dash::Dotted)]),
    )
        .prop_map(
            |(shape, border_width, text_color, font_size, italic, line_dash)| Style {
                shape,
                border_width,
                text_color,
                font_size,
                italic,
                line_dash,
                ..Style::default()
            },
        )
}

proptest! {
    /// Each layer replaces exactly the properties it sets.
    #[test]
    fn cascade_layers_only_override_what_they_set(template in arb_style(), over in arb_style()) {
        let mut d = doc();
        let tid = "t1".to_string();
        apply(&mut d, Command::AddTemplate { template: Template { id: tid.clone(), name: "T".into(), style: template.clone() } }).unwrap();
        apply(&mut d, Command::SetTemplate { target: target(1), template: Some(tid) }).unwrap();
        apply(&mut d, Command::SetStyle { target: target(1), style: over.clone() }).unwrap();

        let node = resolved(&d, 1);
        let branch = node.branch_color.clone();
        let theme_layer = base_style().merged(&theme("classic").unwrap().main);
        let expect = |layer: &Style| {
            let mut s = layer.clone();
            s.resolve_colors(&branch);
            as_map(&s)
        };
        let (t, o, th, got) = (as_map(&template), as_map(&over), expect(&theme_layer), as_map(&node.style));
        let (t_res, o_res) = (expect(&template), expect(&over));
        for field in Style::FIELDS {
            let want = if o.contains_key(*field) { &o_res[*field] } else if t.contains_key(*field) { &t_res[*field] } else { &th[*field] };
            prop_assert_eq!(&got[*field], want, "field {}", field);
        }
    }
}

#[test]
fn default_template_applies_only_without_explicit_template() {
    let mut d = doc();
    let star_filled = "builtin:star:filled".to_string();
    apply(
        &mut d,
        Command::SetStyle {
            target: target(2),
            style: Style {
                shape: Some(ShapeKind::Star),
                ..Style::default()
            },
        },
    )
    .unwrap();
    apply(
        &mut d,
        Command::SetDefaultTemplate {
            shape: ShapeKind::Star,
            template: Some(star_filled.clone()),
        },
    )
    .unwrap();
    let r = resolved(&d, 2);
    assert!(
        matches!(r.style.fill, Some(Fill::Solid { ref color }) if color.0 == r.branch_color.0),
        "default template fills with branch colour"
    );

    apply(
        &mut d,
        Command::SetTemplate {
            target: target(2),
            template: Some("builtin:star:outline".into()),
        },
    )
    .unwrap();
    assert_eq!(
        resolved(&d, 2).style.fill,
        Some(Fill::None),
        "explicit template wins over the shape default"
    );
}

#[test]
fn theme_switch_keeps_overrides_and_reset_keeps_template() {
    let mut d = doc();
    let red = Style {
        text_color: Some(Color::hex("#ff0000")),
        ..Style::default()
    };
    apply(
        &mut d,
        Command::SetTemplate {
            target: target(1),
            template: Some("builtin:ellipse:soft".into()),
        },
    )
    .unwrap();
    apply(
        &mut d,
        Command::SetStyle {
            target: target(1),
            style: red,
        },
    )
    .unwrap();
    let before = resolved(&d, 1);

    let inv = apply(
        &mut d,
        Command::SetTheme {
            theme: "night".into(),
        },
    )
    .unwrap();
    let night = resolved(&d, 1);
    assert_eq!(
        night.style.text_color,
        Some(Color::hex("#ff0000ff")),
        "override survives the theme switch"
    );
    assert_ne!(
        night.branch_color, before.branch_color,
        "branch colours follow the theme"
    );
    assert_eq!(night.style.shape, Some(ShapeKind::Ellipse));
    apply(&mut d, inv).unwrap();
    assert_eq!(resolved(&d, 1), before);

    apply(
        &mut d,
        Command::SetStyle {
            target: target(1),
            style: Style::default(),
        },
    )
    .unwrap();
    let reset = resolved(&d, 1);
    assert_eq!(
        reset.style.shape,
        Some(ShapeKind::Ellipse),
        "reset keeps the template"
    );
    assert_ne!(reset.style.text_color, Some(Color::hex("#ff0000ff")));
    assert!(
        apply(
            &mut d,
            Command::SetTheme {
                theme: "nope".into()
            }
        )
        .is_err()
    );
}

#[test]
fn template_lifecycle() {
    let mut d = doc();
    let t = Template {
        id: "mine".into(),
        name: "Meine".into(),
        style: Style {
            italic: Some(true),
            ..Style::default()
        },
    };
    apply(
        &mut d,
        Command::AddTemplate {
            template: t.clone(),
        },
    )
    .unwrap();
    assert!(matches!(
        apply(
            &mut d,
            Command::AddTemplate {
                template: t.clone()
            }
        ),
        Err(CommandError::TemplateExists(_))
    ));
    let builtin = Template {
        id: "builtin:x".into(),
        ..t.clone()
    };
    assert!(
        apply(&mut d, Command::AddTemplate { template: builtin }).is_err(),
        "built-in ids are reserved"
    );

    apply(
        &mut d,
        Command::SetTemplate {
            target: target(3),
            template: Some("mine".into()),
        },
    )
    .unwrap();
    assert_eq!(resolved(&d, 3).style.italic, Some(true));
    let changed = Template {
        style: Style {
            italic: Some(false),
            ..Style::default()
        },
        ..t.clone()
    };
    apply(&mut d, Command::UpdateTemplate { template: changed }).unwrap();
    assert_eq!(
        resolved(&d, 3).style.italic,
        Some(false),
        "updating a template restyles its users"
    );

    assert!(matches!(
        apply(
            &mut d,
            Command::RemoveTemplate {
                template: "mine".into()
            }
        ),
        Err(CommandError::TemplateInUse(_))
    ));
    let before = d.clone();
    let inv = apply(
        &mut d,
        Command::Batch {
            commands: vec![
                Command::SetTemplate {
                    target: target(3),
                    template: None,
                },
                Command::RemoveTemplate {
                    template: "mine".into(),
                },
            ],
        },
    )
    .unwrap();
    assert!(d.templates.is_empty());
    apply(&mut d, inv).unwrap();
    assert_eq!(d, before);
    assert!(matches!(
        apply(
            &mut d,
            Command::SetTemplate {
                target: target(1),
                template: Some("ghost".into())
            }
        ),
        Err(CommandError::TemplateNotFound(_))
    ));
}

#[test]
fn invalid_styles_are_rejected() {
    let mut d = doc();
    let before = d.clone();
    for bad in [
        Style {
            text_color: Some(Color::hex("red")),
            ..Style::default()
        },
        Style {
            border_width: Some(-1.0),
            ..Style::default()
        },
        Style {
            font_size: Some(f64::NAN),
            ..Style::default()
        },
        Style {
            font_weight: Some(50),
            ..Style::default()
        },
        Style {
            fill_opacity: Some(1.5),
            ..Style::default()
        },
        Style {
            fill: Some(Fill::Linear {
                from: Color::hex("#fff"),
                to: Color::hex("#000000"),
                angle: 0.0,
            }),
            ..Style::default()
        },
    ] {
        assert!(
            apply(
                &mut d,
                Command::SetStyle {
                    target: target(1),
                    style: bad.clone()
                }
            )
            .is_err(),
            "{bad:?}"
        );
    }
    assert_eq!(d, before);
}

#[test]
fn edges_and_sheet_have_styles() {
    let mut d = doc();
    let e = EdgeId(Uuid::from_u128(900));
    apply(
        &mut d,
        Command::AddEdge {
            sheet: sid(),
            edge: Edge::new(e, nid(3), nid(2), ""),
        },
    )
    .unwrap();
    let edge_target = StyleTarget::Edge {
        sheet: sid(),
        edge: e,
    };
    apply(
        &mut d,
        Command::SetStyle {
            target: edge_target,
            style: Style {
                arrow_start: Some(ArrowHead::Diamond),
                ..Style::default()
            },
        },
    )
    .unwrap();
    let r = resolve_sheet(&d, &d.sheets[0]);
    assert_eq!(r.edges[&e].arrow_start, Some(ArrowHead::Diamond));
    assert_eq!(
        r.edges[&e].arrow_end,
        Some(ArrowHead::Triangle),
        "theme default stays"
    );

    apply(
        &mut d,
        Command::SetStyle {
            target: StyleTarget::Sheet { sheet: sid() },
            style: Style {
                grid: Some(GridKind::Lines),
                ..Style::default()
            },
        },
    )
    .unwrap();
    let r = resolve_sheet(&d, &d.sheets[0]);
    assert_eq!(r.sheet.grid, Some(GridKind::Lines));
    assert!(matches!(r.sheet.fill, Some(Fill::Solid { .. })));
    assert!(
        apply(
            &mut d,
            Command::SetTemplate {
                target: StyleTarget::Sheet { sheet: sid() },
                template: Some("builtin:star:filled".into())
            }
        )
        .is_err()
    );
}

#[test]
fn rich_text_follows_edits_and_undo_restores_it() {
    let mut ed = Editor::new(doc());
    let bold = SpanStyle {
        bold: Some(true),
        ..SpanStyle::default()
    };
    ed.execute(Command::SetNodeText {
        sheet: sid(),
        node: nid(1),
        text: "Hallo Welt".into(),
    })
    .unwrap();
    ed.execute(Command::FormatText {
        sheet: sid(),
        node: nid(1),
        start: 6,
        end: 10,
        style: bold.clone(),
    })
    .unwrap();
    let formatted = ed.document().clone();

    ed.execute(Command::SetNodeText {
        sheet: sid(),
        node: nid(1),
        text: "Hallo schöne Welt".into(),
    })
    .unwrap();
    let node = &ed.document().sheets[0].nodes[&nid(1)];
    assert_eq!(
        node.spans,
        vec![TextSpan {
            start: 13,
            end: 17,
            style: bold.clone()
        }]
    );

    ed.execute(Command::SetNodeText {
        sheet: sid(),
        node: nid(1),
        text: "x".into(),
    })
    .unwrap();
    assert!(
        ed.document().sheets[0].nodes[&nid(1)].spans.is_empty(),
        "deleting the bold word drops its span"
    );
    ed.undo().unwrap().unwrap();
    ed.undo().unwrap().unwrap();
    assert_eq!(
        ed.document(),
        &formatted,
        "undo restores text and spans exactly"
    );

    for (start, end) in [(3, 3), (5, 2), (0, 11)] {
        assert!(
            ed.execute(Command::FormatText {
                sheet: sid(),
                node: nid(1),
                start,
                end,
                style: bold.clone()
            })
            .is_err()
        );
    }
    let not_normal = vec![
        TextSpan {
            start: 0,
            end: 2,
            style: bold.clone(),
        },
        TextSpan {
            start: 2,
            end: 4,
            style: bold,
        },
    ];
    assert!(
        ed.execute(Command::SetTextSpans {
            sheet: sid(),
            node: nid(1),
            spans: not_normal
        })
        .is_err()
    );
}

#[test]
fn every_theme_resolves_cleanly() {
    let mut d = doc();
    for t in themes() {
        apply(
            &mut d,
            Command::SetTheme {
                theme: t.id.clone(),
            },
        )
        .unwrap();
        let r = resolve_sheet(&d, &d.sheets[0]);
        assert_eq!(r.nodes.len(), 6, "{}", t.id);
        for n in r.nodes.values() {
            assert!(n.style.validate().is_ok(), "{}", t.id);
        }
    }
    assert_eq!(builtin_templates().len(), 39);
}
