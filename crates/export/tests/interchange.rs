use mindmap_core::*;
use mindmap_export::interchange::*;
use mindmap_export::{ExportContent, MarkdownOptions, markdown};

fn sample() -> Vec<Outline> {
    let leaf = |t: &str| Outline {
        text: t.into(),
        ..Outline::default()
    };
    vec![Outline {
        text: "Projekt <X> & \"Co\"".into(),
        children: vec![
            Outline {
                text: "Ziele".into(),
                note: "Erste Zeile\nZweite & dritte".into(),
                children: vec![
                    Outline {
                        text: "Umsatz".into(),
                        done: Some(true),
                        children: vec![leaf("Detail"), leaf("Noch eins")],
                        ..Outline::default()
                    },
                    Outline {
                        text: "Marge".into(),
                        done: Some(false),
                        url: Some("https://example.org/a?b=1&c=2".into()),
                        ..Outline::default()
                    },
                ],
                ..Outline::default()
            },
            leaf("Risiken"),
        ],
        ..Outline::default()
    }]
}

/// The outline a document holds, for comparing after a round trip.
fn outline_of(doc: &Document) -> Vec<Outline> {
    fn read(s: &Sheet, id: NodeId) -> Outline {
        let n = &s.nodes[&id];
        Outline {
            text: n.text.clone(),
            note: n.note.clone(),
            done: n.task.as_ref().map(|t| t.status == TaskStatus::Done),
            url: n.links.iter().find_map(|l| match &l.target {
                LinkTarget::Url { url } => Some(url.clone()),
                _ => None,
            }),
            tags: n.tags.clone(),
            collapsed: n.collapsed,
            children: n.children.iter().map(|&c| read(s, c)).collect(),
            ..Outline::default()
        }
    }
    let s = &doc.sheets[0];
    s.roots.iter().map(|&r| read(s, r)).collect()
}

#[test]
fn opml_and_freemind_round_trip() {
    let doc = document_from("Titel", "Blatt", sample());
    assert_eq!(outline_of(&doc), sample());
    let c = ExportContent::default();
    let ids = [doc.sheets[0].id];

    let (title, tops) = import_opml(&opml(&doc, &ids, None, &c)).unwrap();
    assert_eq!(title, "Titel");
    assert_eq!(tops, sample());

    let tops = import_freemind(&freemind(&doc, ids[0], None, &c)).unwrap();
    assert_eq!(tops, sample());
}

#[test]
fn markdown_round_trip_and_foreign_markdown() {
    let doc = document_from("Titel", "Blatt", sample());
    let c = ExportContent::default();
    let (md, _) = markdown(
        &doc,
        &MarkdownOptions {
            sheets: &[doc.sheets[0].id],
            branch: None,
            content: &c,
            asset_dir: "a",
            locale: "de",
        },
    );
    let back = import_markdown(&md);
    // Task details and links are written as prose; structure, texts, notes and checkboxes come back.
    type Row = (String, Option<bool>, usize);
    fn shape(o: &Outline) -> (String, Option<bool>, Vec<Row>) {
        (
            o.text.clone(),
            o.done,
            o.children
                .iter()
                .map(|c| (c.text.clone(), c.done, c.children.len()))
                .collect(),
        )
    }
    assert_eq!(back.len(), 1, "{md}");
    assert_eq!(shape(&back[0]), shape(&sample()[0]), "{md}");
    let ziele = &back[0].children[0];
    assert!(
        ziele.note.starts_with("Erste Zeile\nZweite & dritte"),
        "{:?}",
        ziele.note
    );
    assert_eq!(ziele.children[0].children.len(), 2);

    let tops = import_markdown(
        "Vorwort\n\n# A\nText zu A\n\n- eins\n  - tief\n- zwei\n\n## B\n1. erstens\n2. zweitens\n# C\n",
    );
    assert_eq!(
        tops.iter().map(|o| o.text.as_str()).collect::<Vec<_>>(),
        ["Vorwort", "A", "C"]
    );
    let a = &tops[1];
    assert_eq!(a.note.trim(), "Text zu A");
    assert_eq!(
        a.children
            .iter()
            .map(|o| o.text.as_str())
            .collect::<Vec<_>>(),
        ["eins", "zwei", "B"]
    );
    assert_eq!(a.children[0].children[0].text, "tief");
    assert_eq!(a.children[2].children.len(), 2);
    // Several top-level topics get a common centre.
    let doc = document_from("", "Import", tops);
    assert_eq!(
        doc.sheets[0].nodes[&doc.sheets[0].roots[0]].children.len(),
        3
    );
}

#[test]
fn broken_files_are_errors_not_panics() {
    assert!(import_opml("<opml><head/></opml>").is_err());
    assert!(import_opml("kein xml").is_err());
    assert!(import_freemind("<map version=\"1.0.1\"/>").is_err());
    assert!(import_freemind("<html/>").is_err());
    assert!(import_markdown("").is_empty());
}

#[test]
fn html_page_is_standalone_and_escapes() {
    let mut doc = document_from("T <1>", "Blatt", sample());
    let s = &mut doc.sheets[0];
    let root = s.roots[0];
    s.nodes
        .get_mut(&root)
        .unwrap()
        .attachments
        .push(Attachment {
            id: AttachmentId::new(),
            kind: AttachmentKind::Image,
            asset: "a.png".into(),
            file_name: "bild.png".into(),
            mime_type: "image/png".into(),
            size: 3,
            duration_ms: None,
            width: None,
            height: None,
        });
    s.nodes.get_mut(&root).unwrap().note = "<script>alert(1)</script> **fett**".into();
    let page = html(
        &doc,
        &[doc.sheets[0].id],
        None,
        &ExportContent::default(),
        &[],
        &|n| (n == "a.png").then(|| vec![1, 2, 3]),
        "de",
    );
    assert!(page.contains("<title>T &lt;1&gt;</title>"));
    assert!(page.contains("&lt;script&gt;alert(1)&lt;/script&gt; <strong>fett</strong>"));
    assert!(!page.contains("<script>"));
    assert!(page.contains("src=\"data:image/png;base64,AQID\""));
    assert!(
        text(&doc, &[doc.sheets[0].id], None, &ExportContent::default())
            .contains("\t\tUmsatz\n\t\t\tDetail\n")
    );
}
