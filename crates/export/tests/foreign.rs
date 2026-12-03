//! Import of maps from XMind, MindManager, SimpleMind and iThoughts. The
//! files are built here in the shape those applications write (checked by
//! hand against files they wrote, see docs/DECISIONS.md).

use std::io::{Cursor, Write};

use mindmap_core::{LinkTarget, TaskStatus};
use mindmap_export::foreign::*;
use mindmap_export::interchange::{Outline, import_freemind, sheet_from};
use zip::write::SimpleFileOptions;

fn archive(entries: &[(&str, &str)]) -> Vec<u8> {
    let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
    for (name, content) in entries {
        zip.start_file(*name, SimpleFileOptions::default()).unwrap();
        zip.write_all(content.as_bytes()).unwrap();
    }
    zip.finish().unwrap().into_inner()
}

fn texts(o: &Outline) -> Vec<&str> {
    o.children.iter().map(|c| c.text.as_str()).collect()
}

const XMIND_JSON: &str = r##"[
 {"id":"s1","class":"sheet","title":"Plan","rootTopic":{"id":"r","class":"topic","title":"Ziel",
  "children":{
   "attached":[
    {"id":"a","title":"Erstes","notes":{"plain":{"content":"Zeile 1\r\nZeile 2"},"realHTML":{"content":"<div>x</div>"}},
     "labels":["wichtig","Q3"],"href":"https://example.org/a","markers":[{"markerId":"priority-2"},{"markerId":"task-half"}],
     "branch":"folded","children":{"attached":[{"id":"a1","title":"Tief"}]}},
    {"id":"b","title":"Fertig","markers":[{"markerId":"task-done"},{"markerId":"flag-orange"}],"href":"xmind:#a"},
    {"id":"c"},
    {"id":"d","title":"Nur HTML","notes":{"realHTML":{"content":"<div>eins<br>zwei &amp; drei</div>"}},
     "children":{"attached":[{"id":"d1","title":"Kind"}],"summary":[{"id":"d2","title":"Fazit"}],"callout":[{"id":"d3","title":"Hinweis"}]}}
   ],
   "detached":[{"id":"f","title":"Frei"}]}}},
 {"id":"s2","class":"sheet","title":"Zweites Blatt","rootTopic":{"id":"r2","title":"Anderes"}}
]"##;

#[test]
fn xmind_json_is_read_with_notes_labels_markers_and_sheets() {
    // A newer file also carries a content.xml that only says "use a newer
    // XMind"; it must not win.
    let placeholder = r#"<xmap-content xmlns="urn:xmind:xmap:xmlns:content:2.0"><sheet id="x"><topic id="y"><title>Warning</title></topic><title>Sheet 1</title></sheet></xmap-content>"#;
    let bytes = archive(&[("content.xml", placeholder), ("content.json", XMIND_JSON)]);
    let sheets = import_xmind(&bytes).unwrap();
    assert_eq!(sheets.len(), 2);
    assert_eq!(sheets[0].name, "Plan");
    assert_eq!(sheets[1].name, "Zweites Blatt");
    assert_eq!(sheets[1].root.text, "Anderes");
    let root = &sheets[0].root;
    assert_eq!(root.text, "Ziel");
    // Attached topics first, floating ones follow as ordinary subtopics.
    assert_eq!(texts(root), ["Erstes", "Fertig", "", "Nur HTML", "Frei"]);
    let first = &root.children[0];
    assert_eq!(first.note, "Zeile 1\nZeile 2");
    assert_eq!(first.tags, ["wichtig", "Q3"]);
    assert_eq!(first.url.as_deref(), Some("https://example.org/a"));
    assert_eq!((first.priority, first.progress), (Some(2), Some(50)));
    assert!(first.collapsed);
    assert_eq!(texts(first), ["Tief"]);
    let done = &root.children[1];
    assert_eq!(done.progress, Some(100));
    // A link to another topic of the map is no web link.
    assert_eq!(done.url, None);
    let html = &root.children[3];
    assert_eq!(html.note.trim(), "eins\nzwei & drei");
    assert_eq!(texts(html), ["Kind", "Hinweis", "Fazit"]);
}

#[test]
fn xmind_8_xml_is_read() {
    let xml = r#"<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<xmap-content xmlns="urn:xmind:xmap:xmlns:content:2.0" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink" version="2.0">
<sheet id="s"><topic id="r" structure-class="org.xmind.ui.map.unbalanced"><title>Mitte</title>
<children>
<topics type="detached"><topic id="f"><title>Frei</title></topic></topics>
<topics type="attached">
<topic id="a" branch="folded" xlink:href="http://test.com"><title>A &amp; B</title>
 <notes><plain>line1&#13;
line2</plain><html><xhtml:p>line1</xhtml:p><xhtml:p>line2</xhtml:p></html></notes>
 <labels><label>eins</label><label>zwei</label></labels>
 <marker-refs><marker-ref marker-id="task-done"/><marker-ref marker-id="priority-1"/></marker-refs>
 <children><topics type="attached"><topic id="a1"><title>Kind</title></topic></topics></children>
</topic>
<topic id="b" xlink:href="xap:attachments/abc.txt"><title/></topic>
</topics>
</children>
</topic><title>Sheet 1</title></sheet>
</xmap-content>"#;
    let sheets = import_xmind(&archive(&[("content.xml", xml)])).unwrap();
    assert_eq!(sheets.len(), 1);
    assert_eq!(sheets[0].name, "Sheet 1");
    let root = &sheets[0].root;
    assert_eq!(root.text, "Mitte");
    assert_eq!(texts(root), ["A & B", "", "Frei"]);
    let a = &root.children[0];
    assert_eq!(a.note, "line1\nline2");
    assert_eq!(a.tags, ["eins", "zwei"]);
    assert_eq!(a.url.as_deref(), Some("http://test.com"));
    assert_eq!((a.progress, a.priority), (Some(100), Some(1)));
    assert!(a.collapsed);
    assert_eq!(texts(a), ["Kind"]);
    assert_eq!(root.children[1].url, None);
}

#[test]
fn mindmanager_is_read_from_the_archive_and_from_plain_xml() {
    // Like MindManager writes it: subtopics before the text, further ap:Text
    // and ap:Task elements in style and rule groups that are no topics.
    let xml = r##"<?xml version="1.0" encoding="UTF-8" standalone="no"?><?xml-client name="MindManager" version="23.0.169" platform="MacOS"?><ap:Map xmlns:ap="http://schemas.mindjet.com/MindManager/Application/2003" xmlns:cor="http://schemas.mindjet.com/MindManager/Core/2003" xmlns:xhtml="http://www.w3.org/1999/xhtml"><ap:OneTopic><ap:Topic OId="a=="><ap:SubTopics><ap:Topic OId="b=="><ap:SubTopics><ap:Topic OId="c=="><ap:Text PlainText="Enkel"/></ap:Topic></ap:SubTopics><ap:TopicViewGroup ViewIndex="0"><ap:Collapsed Collapsed="true"/></ap:TopicViewGroup><ap:Text PlainText="Mit allem" ReadOnly="false"><ap:Font/></ap:Text><ap:NotesGroup><ap:NotesXhtmlData PreviewPlainText="Erste"><xhtml:html><xhtml:p>Erste Zeile</xhtml:p><xhtml:p>Zweite Zeile</xhtml:p></xhtml:html></ap:NotesXhtmlData></ap:NotesGroup><ap:Hyperlink Url="https://www.example.org" Title="Beispiel"/><ap:Task TaskPercentage="50" TaskPriority="urn:mindjet:Prio3" StartDate="2026-01-05T08:00:00" DeadlineDate="2026-02-10T17:00:00"/><ap:TextLabels><ap:TextLabel TextLabelName="Tag1"/><ap:TextLabel TextLabelName="Tag2"/></ap:TextLabels></ap:Topic><ap:Topic OId="d=="><ap:Text PlainText="Erledigt"/><ap:Task TaskPercentage="100"/><ap:Hyperlink Url="#xpointer(/descendant-or-self::ap:Topic[@OId='b=='])"/><ap:OneBoundary><ap:Boundary><ap:OneSummaryTopic><ap:Topic OId="s=="><ap:Text PlainText="Zusammenfassung"/></ap:Topic></ap:OneSummaryTopic></ap:Boundary></ap:OneBoundary></ap:Topic><ap:Topic OId="e=="/></ap:SubTopics><ap:FloatingTopics><ap:Topic OId="f=="><ap:Text PlainText="Frei"/></ap:Topic></ap:FloatingTopics><ap:Text PlainText="Zentrum"/></ap:Topic></ap:OneTopic><ap:StyleGroup><ap:RootTopicDefaultsGroup><ap:Text PlainText="Stil"/></ap:RootTopicDefaultsGroup></ap:StyleGroup><ap:Relationships/></ap:Map>"##;
    for bytes in [archive(&[("Document.xml", xml)]), xml.as_bytes().to_vec()] {
        let sheets = import_mindmanager(&bytes).unwrap();
        assert_eq!(sheets.len(), 1);
        let root = &sheets[0].root;
        assert_eq!(root.text, "Zentrum");
        assert_eq!(texts(root), ["Mit allem", "Erledigt", "", "Frei"]);
        let all = &root.children[0];
        assert_eq!(all.note, "Erste Zeile\nZweite Zeile");
        assert_eq!(all.url.as_deref(), Some("https://www.example.org"));
        assert_eq!((all.progress, all.priority), (Some(50), Some(3)));
        assert_eq!(all.start.as_deref(), Some("2026-01-05"));
        assert_eq!(all.due.as_deref(), Some("2026-02-10"));
        assert_eq!(all.tags, ["Tag1", "Tag2"]);
        assert!(all.collapsed);
        assert_eq!(texts(all), ["Enkel"]);
        let done = &root.children[1];
        assert_eq!(done.progress, Some(100));
        assert_eq!(done.url, None);
        assert_eq!(texts(done), ["Zusammenfassung"]);
        assert!(!done.collapsed);
    }
}

#[test]
fn simplemind_builds_the_tree_from_the_flat_list() {
    // With the document type declaration the desktop versions write.
    let xml = "\u{feff}<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE simplemind-mindmaps>\n"
        .to_string()
        + r#"<simplemind-mindmaps doc-version="3" generator="SimpleMindTouch"><mindmap><meta><title text="Sterne"></title><main-centraltheme id="0"></main-centraltheme></meta><topics>
<topic id="2" parent="1" text="Emission rate vs\Nrecombination rate" textfmt="plain"></topic>
<topic id="0" parent="-1" text="Nebel" textfmt="plain"></topic>
<topic id="1" parent="0" text="\\~\\_\\/\\*HII Regions\\*\\/\\_\\~" textfmt="rtf1"><note textfmt="rtf1">Hot \_class O6\_ star
second line</note><link urllink="https://example.org/hii"></link></topic>
<topic id="3" parent="0" text="Bild" textfmt="plain"><link urllink="cloud://./bild.png"></link><children><text x="1" y="2"><note textfmt="plain">Am Rand</note></text></children></topic>
<topic id="4" parent="0" text="Abgehakt" checkbox-mode="checkbox" checked="true"></topic>
<topic id="5" parent="0" text="Offen" checkbox-mode="checkbox" checked="false"></topic>
<topic id="6" parent="-1" text="Frei" textfmt="plain"></topic>
<topic id="7" parent="6" text="Unter frei" textfmt="plain"></topic>
</topics><relations><relation source="2" target="3"></relation></relations></mindmap></simplemind-mindmaps>"#;
    let sheets = import_simplemind(&archive(&[("document/mindmap.xml", &xml)])).unwrap();
    assert_eq!(sheets.len(), 1);
    assert_eq!(sheets[0].name, "Sterne");
    let root = &sheets[0].root;
    assert_eq!(root.text, "Nebel");
    assert_eq!(
        texts(root),
        ["HII Regions", "Bild", "Abgehakt", "Offen", "Frei"]
    );
    let hii = &root.children[0];
    assert_eq!(hii.note, "Hot class O6 star\nsecond line");
    assert_eq!(hii.url.as_deref(), Some("https://example.org/hii"));
    assert_eq!(texts(hii), ["Emission rate vs\nrecombination rate"]);
    assert_eq!(root.children[1].url, None);
    assert_eq!(root.children[1].note, "Am Rand");
    assert_eq!(root.children[2].done, Some(true));
    assert_eq!(root.children[3].done, Some(false));
    assert_eq!(root.children[0].done, None);
    assert_eq!(texts(&root.children[4]), ["Unter frei"]);
}

#[test]
fn ithoughts_is_read_with_tasks_and_folding() {
    let xml = r#"<iThoughts version="4.0" app="com.toketaware.ithoughtsx.mas"><topics>
<topic uuid="A" position="{0, 0}" text="iThoughts&#10;File Format" note="This is a **note**">
 <topic uuid="B" text="Done" task-progress="100"/>
 <topic uuid="C" text="Halb" task-progress="50" task-priority="1" task-start="2020-01-10T03:00:00" task-due="2020-01-12T00:00:00" folded="1"><topic uuid="C1" text="Kind"/></topic>
 <topic uuid="D" text="Aus Unterthemen" task-progress="101" link="https://github.com"/>
 <topic uuid="E" text="Frei" floating="1"/>
</topic>
<topic uuid="F" text="Zweites oben"/>
</topics><relationships/></iThoughts>"#;
    let sheets = import_ithoughts(&archive(&[("mapdata.xml", xml)])).unwrap();
    let root = &sheets[0].root;
    assert_eq!(root.text, "iThoughts\nFile Format");
    assert_eq!(root.note, "This is a **note**");
    assert_eq!(
        texts(root),
        ["Done", "Halb", "Aus Unterthemen", "Frei", "Zweites oben"]
    );
    assert_eq!(root.children[0].progress, Some(100));
    let half = &root.children[1];
    assert_eq!((half.progress, half.priority), (Some(50), Some(1)));
    assert_eq!(half.start.as_deref(), Some("2020-01-10"));
    assert_eq!(half.due.as_deref(), Some("2020-01-12"));
    assert!(half.collapsed);
    let rolled = &root.children[2];
    assert_eq!(rolled.progress, None);
    assert_eq!(rolled.url.as_deref(), Some("https://github.com"));
}

#[test]
fn task_details_arrive_in_the_document() {
    let sheets = import_xmind(&archive(&[("content.json", XMIND_JSON)])).unwrap();
    let sheet = sheet_from("Datei", "Plan", vec![sheets[0].root.clone()]);
    let by_text = |t: &str| sheet.nodes.values().find(|n| n.text == t).unwrap();
    assert_eq!(sheet.nodes.len(), 10);
    let first = by_text("Erstes");
    let task = first.task.as_ref().unwrap();
    assert_eq!(task.status, TaskStatus::InProgress);
    assert_eq!((task.priority, task.progress), (Some(2), Some(50)));
    assert!(first.collapsed);
    assert!(
        matches!(&first.links[0].target, LinkTarget::Url { url } if url == "https://example.org/a")
    );
    assert_eq!(
        by_text("Fertig").task.as_ref().unwrap().status,
        TaskStatus::Done
    );
    assert!(by_text("Tief").task.is_none());
}

#[test]
fn freeplane_details_and_text_in_rich_content() {
    let xml = r#"<map version="freeplane 1.12.1"><node ID="r" TEXT="Wurzel">
<node ID="a" FOLDED="true"><richcontent TYPE="NODE"><html><head/><body><p>Reicher <b>Text</b></p></body></html></richcontent>
<richcontent TYPE="DETAILS" HIDDEN="true"><html><head/><body><p>Einzelheit</p></body></html></richcontent>
<richcontent CONTENT-TYPE="plain/auto" TYPE="NOTE"><text>Schlichte Notiz</text></richcontent>
<icon BUILTIN="checked"/><attribute NAME="Kosten" VALUE="12"/><node ID="a1" TEXT="Kind"/></node>
</node></map>"#;
    let tops = import_freemind(xml).unwrap();
    let a = &tops[0].children[0];
    assert_eq!(a.text, "Reicher Text");
    assert_eq!(a.note, "Einzelheit\n\nSchlichte Notiz");
    assert_eq!(a.done, Some(true));
    assert!(a.collapsed);
}

#[test]
fn files_that_are_something_else_are_refused_with_a_reason() {
    let other = archive(&[("readme.txt", "hello")]);
    for read in [
        import_xmind,
        import_mindmanager,
        import_simplemind,
        import_ithoughts,
    ] {
        assert!(read(b"this is no archive").is_err());
        assert!(read(&other).is_err());
    }
    assert!(import_xmind(&archive(&[("content.json", "{not json")])).is_err());
    assert!(import_xmind(&archive(&[("content.json", "[]")])).is_err());
    assert!(import_mindmanager(&archive(&[("Document.xml", "<other/>")])).is_err());
    assert!(
        import_simplemind(&archive(&[(
            "document/mindmap.xml",
            "<simplemind-mindmaps/>"
        )]))
        .is_err()
    );
    assert!(
        import_ithoughts(&archive(&[(
            "mapdata.xml",
            "<iThoughts><topics/></iThoughts>"
        )]))
        .is_err()
    );
}
