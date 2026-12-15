use mindmap_core::*;
use mindmap_export::*;

fn sample() -> (Document, SheetId, NodeId) {
    let sid = SheetId::new();
    let mut sheet = Sheet::new(sid, "Blatt", SheetKind::Mindmap);
    let root = NodeId::new();
    let a = NodeId::new();
    let b = NodeId::new();
    let leaf = NodeId::new();
    sheet.roots.push(root);
    let mut r = Node::new(root, None, "Projekt *X*", Point::default());
    r.children = vec![a];
    let mut na = Node::new(a, Some(root), "Ziele", Point::default());
    na.children = vec![b];
    na.note = "Erste Zeile\n\n- Punkt".into();
    na.tags = vec!["wichtig".into()];
    let mut nb = Node::new(b, Some(a), "Umsatz", Point::default());
    nb.children = vec![leaf];
    let pid = PersonId::new();
    nb.task = Some(Task {
        status: TaskStatus::Done,
        priority: Some(1),
        progress: None,
        start: None,
        due: Some("2027-01-31".into()),
        completed: None,
        assignees: vec![pid],
        ..Task::default()
    });
    let mut nl = Node::new(leaf, Some(b), "Detail", Point::default());
    nl.links.push(Link {
        id: LinkId::new(),
        target: LinkTarget::Url {
            url: "https://example.org".into(),
        },
        title: "Quelle".into(),
    });
    nl.attachments.push(Attachment {
        id: AttachmentId::new(),
        kind: AttachmentKind::Image,
        asset: "abc.png".into(),
        file_name: "skizze.png".into(),
        mime_type: "image/png".into(),
        size: 3,
        duration_ms: None,
        width: None,
        height: None,
    });
    for n in [r, na, nb, nl] {
        sheet.nodes.insert(n.id, n);
    }
    let mut doc = Document::new("Titel", sheet);
    doc.people.insert(
        pid,
        Person {
            id: pid,
            name: "Anna".into(),
            email: String::new(),
            role: "PM".into(),
            color: String::new(),
        },
    );
    (doc, sid, a)
}

#[test]
fn markdown_outline_with_details() {
    let (doc, sid, _) = sample();
    let content = ExportContent::default();
    let (md, assets) = markdown(
        &doc,
        &MarkdownOptions {
            sheets: &[sid],
            branch: None,
            content: &content,
            asset_dir: "Titel-assets",
            locale: "de",
        },
    );
    println!("{md}");
    assert!(md.starts_with("# Projekt \\*X\\*\n"));
    assert!(md.contains("## Ziele\n"));
    assert!(md.contains("`#wichtig`"));
    assert!(md.contains("Erste Zeile\n\n- Punkt"));
    assert!(md.contains("### [x] Umsatz"));
    assert!(
        md.contains("*erledigt · Fällig: 2027-01-31 · Priorität: 1 · Verantwortlich: Anna (PM)*")
    );
    assert!(md.contains("- Detail\n"));
    assert!(md.contains("  ![skizze.png](<Titel-assets/abc.png>)"));
    assert!(md.contains("  Links: [Quelle](<https://example.org>)"));
    assert_eq!(
        assets.into_iter().collect::<Vec<_>>(),
        vec!["abc.png".to_string()]
    );

    // Nothing but the outline.
    let none = ExportContent {
        notes: false,
        attachments: false,
        tasks: false,
        people: false,
        links: false,
        tags: false,
        collapsed: true,
    };
    let (md, assets) = markdown(
        &doc,
        &MarkdownOptions {
            sheets: &[sid],
            branch: None,
            content: &none,
            asset_dir: "x",
            locale: "de",
        },
    );
    assert_eq!(
        md,
        "# Projekt \\*X\\*\n\n## Ziele\n\n### Umsatz\n\n- Detail\n"
    );
    assert!(assets.is_empty());
}

#[test]
fn markdown_shows_a_table_as_a_table() {
    let (mut doc, sid, a) = sample();
    doc.sheets[0].nodes.get_mut(&a).unwrap().table = Some(Table {
        header: true,
        rows: vec![
            vec!["Posten".into(), "Betrag".into()],
            vec!["Personal | fest".into(), "120.000 €".into()],
        ],
    });
    let content = ExportContent::default();
    let export = |doc: &Document| {
        markdown(
            doc,
            &MarkdownOptions {
                sheets: &[sid],
                branch: Some(a),
                content: &content,
                asset_dir: "x",
                locale: "de",
            },
        )
        .0
    };
    let md = export(&doc);
    println!("{md}");
    assert!(md.contains("| Posten | Betrag |\n| --- | --- |\n| Personal \\| fest | 120.000 € |"));

    // Without a heading row the table still needs a (blank) header line to be a table.
    doc.sheets[0]
        .nodes
        .get_mut(&a)
        .unwrap()
        .table
        .as_mut()
        .unwrap()
        .header = false;
    let md = export(&doc);
    assert!(md.contains("|  |  |\n| --- | --- |\n| Posten | Betrag |\n| Personal"));
}

#[test]
fn markdown_of_one_branch() {
    let (doc, sid, a) = sample();
    let content = ExportContent::default();
    let (md, _) = markdown(
        &doc,
        &MarkdownOptions {
            sheets: &[sid],
            branch: Some(a),
            content: &content,
            asset_dir: "x",
            locale: "en",
        },
    );
    assert!(md.starts_with("# Ziele\n"));
    assert!(!md.contains("Projekt"));
    assert!(md.contains("*done · Due: 2027-01-31"));
}

const SVG: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
<rect width="200" height="100" fill="#fafafa"/>
<text x="10" y="50" font-family="&quot;Inter Variable&quot;, Inter, system-ui, sans-serif" font-size="20" font-weight="600">Hallo Welt</text>
<image href="asset:pic.png" x="150" y="10" width="40" height="40"/>
</svg>"##;

fn png_1px() -> Vec<u8> {
    let mut pm = resvg_pixmap();
    pm.fill(resvg::tiny_skia::Color::from_rgba8(255, 0, 0, 255));
    pm.encode_png().unwrap()
}

fn resvg_pixmap() -> resvg::tiny_skia::Pixmap {
    resvg::tiny_skia::Pixmap::new(4, 4).unwrap()
}

#[test]
fn rasters_and_pdf() {
    let r = Renderer::new();
    let pic = png_1px();
    let assets = move |name: &str| (name == "pic.png").then(|| pic.clone());
    let png = r.raster(SVG, &assets, 2.0, Raster::Png).unwrap();
    assert!(png.starts_with(&[0x89, b'P', b'N', b'G']));
    let img = image::load_from_memory(&png).unwrap().to_rgba8();
    assert_eq!((img.width(), img.height()), (400, 200));
    // The asset image is drawn (red), and text is drawn (dark pixels).
    assert_eq!(img.get_pixel(340, 60).0, [255, 0, 0, 255]);
    assert!(
        img.pixels().any(|p| p.0[0] < 80 && p.0[3] == 255),
        "text drawn"
    );
    let jpg = r
        .raster(SVG, &assets, 1.0, Raster::Jpeg { quality: 85 })
        .unwrap();
    assert!(jpg.starts_with(&[0xFF, 0xD8]));
    let pdf = r.pdf(&[SVG.to_string(), SVG.to_string()], &assets).unwrap();
    let parsed = lopdf::Document::load_mem(&pdf).unwrap();
    assert_eq!(parsed.get_pages().len(), 2, "two pages");
    let text = parsed.extract_text(&[1]).unwrap().replace('\n', "");
    assert!(text.contains("Hallo Welt"), "text stays text: {text:?}");
    let fonts = format!("{:?}", parsed.objects);
    assert!(fonts.contains("Inter"), "bundled font embedded");
    assert!(
        r.raster(
            "<svg xmlns='http://www.w3.org/2000/svg' width='0' height='10'/>",
            &assets,
            1.0,
            Raster::Png
        )
        .is_err()
    );
}
