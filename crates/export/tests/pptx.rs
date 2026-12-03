//! PowerPoint export: the package is complete and well formed, slides follow
//! the branches, notes become speaker notes.

use std::collections::BTreeMap;
use std::io::{Cursor, Read};

use mindmap_core::*;
use mindmap_export::ExportContent;
use mindmap_export::pptx::{Picture, pptx};

fn content() -> ExportContent {
    ExportContent {
        notes: true,
        attachments: true,
        tasks: true,
        people: true,
        links: true,
        tags: true,
        collapsed: true,
    }
}

/// Central topic with two branches; the first has two subtopics and a note.
fn doc() -> (Document, SheetId, NodeId, NodeId) {
    let mut sheet = Sheet::new(SheetId::new(), "Blatt", SheetKind::Mindmap);
    let add = |sheet: &mut Sheet, parent: Option<NodeId>, text: &str, note: &str| {
        let id = NodeId::new();
        let mut n = Node::new(id, parent, text, Point::default());
        n.note = note.into();
        sheet.nodes.insert(id, n);
        match parent {
            Some(p) => sheet.nodes.get_mut(&p).unwrap().children.push(id),
            None => sheet.roots.push(id),
        }
        id
    };
    let root = add(&mut sheet, None, "Strategie 2027", "Begrüßung");
    let a = add(
        &mut sheet,
        Some(root),
        "Märkte & Kunden",
        "Zahlen aus Q3 nennen",
    );
    add(&mut sheet, Some(a), "Bestandskunden <halten>", "");
    let a2 = add(&mut sheet, Some(a), "Neue Regionen", "Erst DACH");
    add(&mut sheet, Some(a2), "Österreich", "");
    let b = add(&mut sheet, Some(root), "Team", "");
    let id = sheet.id;
    (Document::new("Plan", sheet), id, a, b)
}

fn unzip(bytes: &[u8]) -> BTreeMap<String, Vec<u8>> {
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
    let mut out = BTreeMap::new();
    for i in 0..zip.len() {
        let mut f = zip.by_index(i).unwrap();
        let mut v = Vec::new();
        f.read_to_end(&mut v).unwrap();
        out.insert(f.name().unwrap().to_string(), v);
    }
    out
}

fn texts(xml: &str) -> Vec<String> {
    let d = roxmltree::Document::parse(xml).unwrap();
    d.descendants()
        .filter(|n| n.tag_name().name() == "t")
        .map(|n| n.text().unwrap_or("").to_string())
        .collect()
}

fn tiny_png() -> Picture {
    let mut png = Vec::new();
    image::RgbaImage::from_pixel(40, 20, image::Rgba([10, 20, 30, 255]))
        .write_to(&mut Cursor::new(&mut png), image::ImageFormat::Png)
        .unwrap();
    Picture {
        png,
        width: 40,
        height: 20,
    }
}

#[test]
fn every_part_is_well_formed_and_every_relationship_resolves() {
    let (d, sheet, _, _) = doc();
    let bytes = pptx(&d, &[sheet], None, &content(), &[Some(tiny_png())], "de").unwrap();
    let parts = unzip(&bytes);
    for (name, body) in &parts {
        if name.ends_with(".xml") || name.ends_with(".rels") {
            let text = std::str::from_utf8(body).unwrap();
            roxmltree::Document::parse(text).unwrap_or_else(|e| panic!("{name}: {e}"));
        }
    }
    // Each relationship points at a part that exists.
    for (name, body) in parts.iter().filter(|(n, _)| n.ends_with(".rels")) {
        let base = name.replace("_rels/", "").replace(".rels", "");
        let dir = base.rsplit_once('/').map(|x| x.0).unwrap_or("");
        let d = roxmltree::Document::parse(std::str::from_utf8(body).unwrap()).unwrap();
        for r in d.descendants().filter(|n| n.has_attribute("Target")) {
            let target = r.attribute("Target").unwrap();
            let mut path: Vec<&str> = if dir.is_empty() {
                vec![]
            } else {
                dir.split('/').collect()
            };
            for seg in target.split('/') {
                if seg == ".." {
                    path.pop();
                } else {
                    path.push(seg);
                }
            }
            let full = path.join("/");
            assert!(parts.contains_key(&full), "{name} points to missing {full}");
        }
    }
    // Every part has a content type.
    let types = std::str::from_utf8(&parts["[Content_Types].xml"]).unwrap();
    for name in parts
        .keys()
        .filter(|n| n.starts_with("ppt/") && n.ends_with(".xml"))
    {
        assert!(
            types.contains(&format!("/{name}")),
            "no content type for {name}"
        );
    }
    assert!(parts.contains_key("ppt/media/map1.png"));
}

#[test]
fn a_title_slide_then_one_slide_per_main_branch_with_notes() {
    let (d, sheet, _, _) = doc();
    let bytes = pptx(&d, &[sheet], None, &content(), &[Some(tiny_png())], "de").unwrap();
    let parts = unzip(&bytes);
    let slide =
        |k: usize| String::from_utf8(parts[&format!("ppt/slides/slide{k}.xml")].clone()).unwrap();
    let notes = |k: usize| {
        texts(std::str::from_utf8(&parts[&format!("ppt/notesSlides/notesSlide{k}.xml")]).unwrap())
            .join("\n")
    };
    assert!(
        !parts.contains_key("ppt/slides/slide4.xml"),
        "title + two branches"
    );
    assert_eq!(texts(&slide(1)), ["Strategie 2027"]);
    assert!(
        slide(1).contains("<p:pic>"),
        "the map is on the title slide"
    );
    assert_eq!(notes(1), "Begrüßung");
    // Characters that need escaping survive.
    assert_eq!(
        texts(&slide(2)),
        [
            "Märkte & Kunden",
            "Bestandskunden <halten>",
            "Neue Regionen",
            "Österreich"
        ]
    );
    assert!(
        slide(2).contains(r#"lvl="1""#),
        "Österreich is one level deeper"
    );
    assert!(notes(2).starts_with("Zahlen aus Q3 nennen"));
    assert!(notes(2).contains("Neue Regionen:\nErst DACH"));
    assert_eq!(texts(&slide(3)), ["Team"]);
    // The branch colour bar is there.
    assert!(slide(2).contains("Branch colour"));
}

#[test]
fn notes_can_be_left_out_and_a_branch_alone_can_be_exported() {
    let (d, sheet, a, _) = doc();
    let mut c = content();
    c.notes = false;
    let parts = unzip(&pptx(&d, &[sheet], Some(a), &c, &[None], "en").unwrap());
    let all: Vec<_> = parts
        .keys()
        .filter(|k| k.starts_with("ppt/slides/slide"))
        .collect();
    // The branch as title, then its two subtopics as slides.
    assert_eq!(all.len(), 3, "{all:?}");
    assert_eq!(
        texts(std::str::from_utf8(&parts["ppt/slides/slide1.xml"]).unwrap()),
        ["Märkte & Kunden"]
    );
    let n2 = texts(std::str::from_utf8(&parts["ppt/notesSlides/notesSlide3.xml"]).unwrap());
    assert!(n2.iter().all(|t| t.is_empty()), "{n2:?}");
    assert!(!parts.keys().any(|k| k.starts_with("ppt/media/")));
}

#[test]
fn long_branches_continue_on_the_next_slide() {
    let (mut d, sheet, _, b) = doc();
    let s = &mut d.sheets[0];
    for i in 0..20 {
        let id = NodeId::new();
        s.nodes.insert(
            id,
            Node::new(id, Some(b), format!("Punkt {i}"), Point::default()),
        );
        s.nodes.get_mut(&b).unwrap().children.push(id);
    }
    let parts = unzip(&pptx(&d, &[sheet], None, &content(), &[None], "de").unwrap());
    let t4 = texts(std::str::from_utf8(&parts["ppt/slides/slide4.xml"]).unwrap());
    assert_eq!(t4[0], "Team (Fortsetzung)");
    assert_eq!(t4.len(), 1 + 8);
}

#[test]
fn a_bpmn_sheet_is_one_picture_slide() {
    let (mut d, _, _, _) = doc();
    let bpmn = Sheet::new(SheetId::new(), "Prozess", SheetKind::Bpmn);
    let id = bpmn.id;
    d.sheets.push(bpmn);
    let parts = unzip(&pptx(&d, &[id], None, &content(), &[Some(tiny_png())], "de").unwrap());
    let slides: Vec<_> = parts
        .keys()
        .filter(|k| k.starts_with("ppt/slides/slide"))
        .collect();
    assert_eq!(slides.len(), 1);
    assert_eq!(
        texts(std::str::from_utf8(&parts["ppt/slides/slide1.xml"]).unwrap()),
        ["Prozess"]
    );
}
