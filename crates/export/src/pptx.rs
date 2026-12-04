//! A presentation (PowerPoint, `.pptx`) from a mind map: per sheet a title
//! slide with the map as a picture, then one slide per main branch with its
//! subtopics as bullets and the notes as speaker notes.
//!
//! Written directly as Office Open XML (ECMA-376, PresentationML): one slide
//! master with one layout ("title and content"), one theme, a notes master,
//! and the slides. Slide titles and bullets sit in the layout's placeholders,
//! so the outline view of PowerPoint and Keynote shows the structure.

use std::fmt::Write as _;
use std::io::{Cursor, Write};

use mindmap_core::{Document, Node, NodeId, Sheet, SheetId, SheetKind};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::ExportContent;

/// A picture of a sheet: PNG bytes and their size in pixels.
#[derive(Debug, Clone)]
pub struct Picture {
    pub png: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

/// Slide size 16:9 in EMU (English Metric Units, 914400 per inch).
const W: i64 = 12_192_000;
const H: i64 = 6_858_000;
/// Bullet lines per slide before the branch continues on the next one.
const LINES_PER_SLIDE: usize = 12;
/// Deepest subtopic level shown as a bullet (1 = children of the branch).
const DEPTH: usize = 3;

struct Slide {
    title: String,
    /// (level from 0, text)
    bullets: Vec<(usize, String)>,
    notes: String,
    picture: Option<usize>,
    /// The branch colour as `rrggbb`, drawn as a bar beside the title.
    accent: Option<String>,
    /// A title slide: big title, picture below.
    cover: bool,
}

fn esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            // Control characters are not allowed in XML 1.0.
            c if (c as u32) < 0x20 && c != '\t' && c != '\n' && c != '\r' => {}
            c => out.push(c),
        }
    }
    out
}

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn words(lang: &str) -> (&'static str, &'static str) {
    if lang.starts_with("de") {
        ("Fortsetzung", "Überblick")
    } else {
        ("continued", "Overview")
    }
}

fn hex(c: &mindmap_core::Color) -> Option<String> {
    let s = c.0.strip_prefix('#')?;
    (s.len() >= 6 && s[..6].chars().all(|c| c.is_ascii_hexdigit())).then(|| s[..6].to_uppercase())
}

fn visible_children<'a>(sheet: &'a Sheet, n: &'a Node, content: &ExportContent) -> Vec<&'a Node> {
    if n.collapsed && !content.collapsed {
        return Vec::new();
    }
    n.children
        .iter()
        .filter_map(|id| sheet.nodes.get(id))
        .collect()
}

fn bullets(
    sheet: &Sheet,
    n: &Node,
    level: usize,
    content: &ExportContent,
    out: &mut Vec<(usize, String)>,
    notes: &mut String,
) {
    for c in visible_children(sheet, n, content) {
        let text = one_line(&c.text);
        let mut line = text.clone();
        if content.tasks
            && let Some(t) = &c.task
            && t.status == mindmap_core::TaskStatus::Done
        {
            line = format!("✓ {line}");
        }
        out.push((level, line));
        if content.notes && !c.note.trim().is_empty() {
            let _ = write!(notes, "\n\n{text}:\n{}", c.note.trim());
        }
        if level + 1 < DEPTH {
            bullets(sheet, c, level + 1, content, out, notes);
        }
    }
}

fn slides_for(
    doc: &Document,
    sheet: &Sheet,
    branch: Option<NodeId>,
    content: &ExportContent,
    picture: Option<usize>,
    lang: &str,
) -> Vec<Slide> {
    let (cont, overview) = words(lang);
    let resolved = mindmap_core::resolve_sheet(doc, sheet);
    let tops: Vec<&Node> = match branch.and_then(|b| sheet.nodes.get(&b)) {
        Some(b) => vec![b],
        None => sheet
            .roots
            .iter()
            .filter_map(|id| sheet.nodes.get(id))
            .collect(),
    };
    let cover_title = tops
        .first()
        .map(|n| one_line(&n.text))
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| sheet.name.clone());
    let mut out = vec![Slide {
        title: cover_title,
        bullets: Vec::new(),
        notes: tops
            .first()
            .filter(|_| content.notes)
            .map(|n| n.note.trim().to_string())
            .unwrap_or_default(),
        picture,
        accent: None,
        cover: true,
    }];
    if sheet.kind != SheetKind::Mindmap {
        // A process or an architecture view is its picture.
        return out;
    }
    // Main branches: children of the central topic(s), and free topics.
    let mut mains: Vec<&Node> = Vec::new();
    for (i, t) in tops.iter().enumerate() {
        let kids = visible_children(sheet, t, content);
        if i == 0 || kids.is_empty() {
            mains.extend(kids);
        }
        if i > 0 {
            mains.push(t);
        }
    }
    if mains.is_empty() && out[0].picture.is_none() {
        out[0].title = format!("{} – {overview}", out[0].title);
    }
    for m in mains {
        let mut list = Vec::new();
        let mut notes = if content.notes {
            m.note.trim().to_string()
        } else {
            String::new()
        };
        bullets(sheet, m, 0, content, &mut list, &mut notes);
        let title = one_line(&m.text);
        let accent = resolved.nodes.get(&m.id).and_then(|r| hex(&r.branch_color));
        let chunks: Vec<Vec<(usize, String)>> = if list.is_empty() {
            vec![Vec::new()]
        } else {
            list.chunks(LINES_PER_SLIDE).map(<[_]>::to_vec).collect()
        };
        for (k, chunk) in chunks.into_iter().enumerate() {
            out.push(Slide {
                title: if k == 0 {
                    title.clone()
                } else {
                    format!("{title} ({cont})")
                },
                bullets: chunk,
                notes: if k == 0 {
                    notes.trim().to_string()
                } else {
                    String::new()
                },
                picture: None,
                accent: accent.clone(),
                cover: false,
            });
        }
    }
    out
}

/// Writes the presentation. `pictures[i]` belongs to `sheet_ids[i]` (may be
/// missing); `branch` limits the export to one branch of the first sheet.
pub fn pptx(
    doc: &Document,
    sheet_ids: &[SheetId],
    branch: Option<NodeId>,
    content: &ExportContent,
    pictures: &[Option<Picture>],
    lang: &str,
) -> Result<Vec<u8>, zip::result::ZipError> {
    let mut slides = Vec::new();
    for (i, id) in sheet_ids.iter().enumerate() {
        let Some(sheet) = doc.sheets.iter().find(|s| s.id == *id) else {
            continue;
        };
        let pic = pictures.get(i).and_then(|p| p.as_ref()).map(|_| i);
        slides.extend(slides_for(
            doc,
            sheet,
            if i == 0 { branch } else { None },
            content,
            pic,
            lang,
        ));
    }
    if slides.is_empty() {
        slides.push(Slide {
            title: doc.title.clone(),
            bullets: Vec::new(),
            notes: String::new(),
            picture: None,
            accent: None,
            cover: true,
        });
    }

    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let deflate = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    let stored = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
    let put = |zip: &mut ZipWriter<Cursor<Vec<u8>>>,
               name: &str,
               body: &str|
     -> Result<(), zip::result::ZipError> {
        zip.start_file(name, deflate)?;
        zip.write_all(body.as_bytes())?;
        Ok(())
    };
    let n = slides.len();
    put(
        &mut zip,
        "[Content_Types].xml",
        &content_types(n, pictures.iter().any(Option::is_some)),
    )?;
    put(&mut zip, "_rels/.rels", ROOT_RELS)?;
    put(&mut zip, "docProps/core.xml", &core(&doc.title))?;
    put(&mut zip, "docProps/app.xml", &app(n))?;
    put(&mut zip, "ppt/presentation.xml", &presentation(n))?;
    put(
        &mut zip,
        "ppt/_rels/presentation.xml.rels",
        &presentation_rels(n),
    )?;
    put(&mut zip, "ppt/presProps.xml", PRES_PROPS)?;
    put(&mut zip, "ppt/viewProps.xml", VIEW_PROPS)?;
    put(&mut zip, "ppt/tableStyles.xml", TABLE_STYLES)?;
    put(&mut zip, "ppt/theme/theme1.xml", &theme("Darulee"))?;
    put(&mut zip, "ppt/theme/theme2.xml", &theme("Darulee Notes"))?;
    put(&mut zip, "ppt/slideMasters/slideMaster1.xml", SLIDE_MASTER)?;
    put(
        &mut zip,
        "ppt/slideMasters/_rels/slideMaster1.xml.rels",
        MASTER_RELS,
    )?;
    put(&mut zip, "ppt/slideLayouts/slideLayout1.xml", SLIDE_LAYOUT)?;
    put(
        &mut zip,
        "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
        LAYOUT_RELS,
    )?;
    put(&mut zip, "ppt/notesMasters/notesMaster1.xml", NOTES_MASTER)?;
    put(
        &mut zip,
        "ppt/notesMasters/_rels/notesMaster1.xml.rels",
        NOTES_MASTER_RELS,
    )?;
    for (i, p) in pictures.iter().enumerate() {
        if let Some(p) = p {
            zip.start_file(format!("ppt/media/map{}.png", i + 1), stored)?;
            zip.write_all(&p.png)?;
        }
    }
    for (i, s) in slides.iter().enumerate() {
        let k = i + 1;
        let pic = s
            .picture
            .and_then(|p| pictures.get(p).and_then(|x| x.as_ref()).map(|x| (p, x)));
        put(
            &mut zip,
            &format!("ppt/slides/slide{k}.xml"),
            &slide_xml(s, pic.map(|(_, x)| x)),
        )?;
        put(
            &mut zip,
            &format!("ppt/slides/_rels/slide{k}.xml.rels"),
            &slide_rels(k, pic.map(|(p, _)| p)),
        )?;
        put(
            &mut zip,
            &format!("ppt/notesSlides/notesSlide{k}.xml"),
            &notes_xml(&s.notes),
        )?;
        put(
            &mut zip,
            &format!("ppt/notesSlides/_rels/notesSlide{k}.xml.rels"),
            &notes_rels(k),
        )?;
    }
    Ok(zip.finish()?.into_inner())
}

// ---------- package parts ----------

const NS: &str = r#"xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main""#;
const DECL: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
const REL_NS: &str = "http://schemas.openxmlformats.org/package/2006/relationships";
const R: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

fn content_types(slides: usize, png: bool) -> String {
    let mut s = format!(
        r#"{DECL}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>"#
    );
    if png {
        s.push_str(r#"<Default Extension="png" ContentType="image/png"/>"#);
    }
    s.push_str(r#"<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/><Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/><Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>"#);
    for k in 1..=slides {
        let _ = write!(
            s,
            r#"<Override PartName="/ppt/slides/slide{k}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/><Override PartName="/ppt/notesSlides/notesSlide{k}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>"#
        );
    }
    s.push_str("</Types>");
    s
}

const ROOT_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>"#;

fn core(title: &str) -> String {
    format!(
        r#"{DECL}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>{}</dc:title></cp:coreProperties>"#,
        esc(title)
    )
}

fn app(slides: usize) -> String {
    format!(
        r#"{DECL}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>D'arulee MindFlow</Application><Slides>{slides}</Slides><Notes>{slides}</Notes></Properties>"#
    )
}

fn presentation(slides: usize) -> String {
    let mut ids = String::new();
    for k in 1..=slides {
        let _ = write!(ids, r#"<p:sldId id="{}" r:id="rId{}"/>"#, 255 + k, k + 10);
    }
    format!(
        r#"{DECL}<p:presentation {NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>{ids}</p:sldIdLst><p:sldSz cx="{W}" cy="{H}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="de-DE"/></a:defPPr></p:defaultTextStyle></p:presentation>"#
    )
}

fn presentation_rels(slides: usize) -> String {
    let mut s = format!(
        r#"{DECL}<Relationships xmlns="{REL_NS}"><Relationship Id="rId1" Type="{R}/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId2" Type="{R}/notesMaster" Target="notesMasters/notesMaster1.xml"/><Relationship Id="rId3" Type="{R}/theme" Target="theme/theme1.xml"/><Relationship Id="rId4" Type="{R}/presProps" Target="presProps.xml"/><Relationship Id="rId5" Type="{R}/viewProps" Target="viewProps.xml"/><Relationship Id="rId6" Type="{R}/tableStyles" Target="tableStyles.xml"/>"#
    );
    for k in 1..=slides {
        let _ = write!(
            s,
            r#"<Relationship Id="rId{}" Type="{R}/slide" Target="slides/slide{k}.xml"/>"#,
            k + 10
        );
    }
    s.push_str("</Relationships>");
    s
}

const PRES_PROPS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentationPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>"#;
const VIEW_PROPS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:viewPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="80000"/></p:normalViewPr><p:gridSpacing cx="72008" cy="72008"/></p:viewPr>"#;
const TABLE_STYLES: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>"#;

fn theme(name: &str) -> String {
    let fill = r#"<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>"#;
    let ln = r#"<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>"#;
    let eff = "<a:effectStyle><a:effectLst/></a:effectStyle>";
    let font =
        |f: &str| format!(r#"<a:latin typeface="{f}"/><a:ea typeface=""/><a:cs typeface=""/>"#);
    format!(
        r#"{DECL}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="{name}"><a:themeElements><a:clrScheme name="Darulee"><a:dk1><a:srgbClr val="1F2328"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="273142"/></a:dk2><a:lt2><a:srgbClr val="F4F3EF"/></a:lt2><a:accent1><a:srgbClr val="E8590C"/></a:accent1><a:accent2><a:srgbClr val="1C7ED6"/></a:accent2><a:accent3><a:srgbClr val="2F9E44"/></a:accent3><a:accent4><a:srgbClr val="AE3EC9"/></a:accent4><a:accent5><a:srgbClr val="F08C00"/></a:accent5><a:accent6><a:srgbClr val="0C8599"/></a:accent6><a:hlink><a:srgbClr val="1C7ED6"/></a:hlink><a:folHlink><a:srgbClr val="7048E8"/></a:folHlink></a:clrScheme><a:fontScheme name="Darulee"><a:majorFont>{major}</a:majorFont><a:minorFont>{minor}</a:minorFont></a:fontScheme><a:fmtScheme name="Darulee"><a:fillStyleLst>{fill}{fill}{fill}</a:fillStyleLst><a:lnStyleLst>{ln}{ln}{ln}</a:lnStyleLst><a:effectStyleLst>{eff}{eff}{eff}</a:effectStyleLst><a:bgFillStyleLst>{fill}{fill}{fill}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>"#,
        major = font("Arial"),
        minor = font("Arial"),
    )
}

const SLIDE_MASTER: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="838200" y="457200"/><a:ext cx="10515600" cy="1005840"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr anchor="b"><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="de-DE"/><a:t>Title</a:t></a:r></a:p></p:txBody></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="838200" y="1690688"/><a:ext cx="10515600" cy="4617720"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="de-DE"/><a:t>Text</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/><a:defRPr sz="3600" b="1"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr marL="285750" indent="-285750"><a:spcBef><a:spcPts val="900"/></a:spcBef><a:buFont typeface="Arial"/><a:buChar char="•"/><a:defRPr sz="2200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr><a:lvl2pPr marL="742950" indent="-285750"><a:spcBef><a:spcPts val="400"/></a:spcBef><a:buFont typeface="Arial"/><a:buChar char="–"/><a:defRPr sz="1800"><a:solidFill><a:schemeClr val="tx1"><a:lumMod val="75000"/><a:lumOff val="25000"/></a:schemeClr></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl2pPr><a:lvl3pPr marL="1143000" indent="-228600"><a:spcBef><a:spcPts val="300"/></a:spcBef><a:buFont typeface="Arial"/><a:buChar char="·"/><a:defRPr sz="1600"><a:solidFill><a:schemeClr val="tx1"><a:lumMod val="65000"/><a:lumOff val="35000"/></a:schemeClr></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl3pPr></p:bodyStyle><p:otherStyle><a:defPPr><a:defRPr lang="de-DE"/></a:defPPr></p:otherStyle></p:txStyles></p:sldMaster>"#;

const MASTER_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>"#;

const SLIDE_LAYOUT: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="obj" preserve="1"><p:cSld name="Title and Content"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="de-DE"/></a:p></p:txBody></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="de-DE"/></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>"#;

const LAYOUT_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>"#;

const NOTES_MASTER: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notesMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="de-DE"/></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:notesStyle><a:lvl1pPr marL="0" algn="l"><a:defRPr sz="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>"#;

const NOTES_MASTER_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme2.xml"/></Relationships>"#;

fn group_start() -> &'static str {
    r#"<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>"#
}

fn paragraphs(lines: &[(usize, String)]) -> String {
    let mut s = String::new();
    for (lvl, text) in lines {
        let lvl_attr = if *lvl > 0 {
            format!(r#" lvl="{lvl}""#)
        } else {
            String::new()
        };
        let _ = write!(
            s,
            r#"<a:p><a:pPr{lvl_attr}/><a:r><a:rPr lang="de-DE" dirty="0"/><a:t>{}</a:t></a:r></a:p>"#,
            esc(text)
        );
    }
    s
}

fn slide_xml(s: &Slide, picture: Option<&Picture>) -> String {
    let mut tree = String::from(group_start());
    let title_xfrm = if s.cover {
        r#"<a:xfrm><a:off x="838200" y="320040"/><a:ext cx="10515600" cy="914400"/></a:xfrm>"#
    } else {
        ""
    };
    let size = if s.cover && s.title.chars().count() > 50 {
        r#" sz="3200""#
    } else if s.cover {
        r#" sz="4000""#
    } else {
        ""
    };
    let _ = write!(
        tree,
        r#"<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr>{title_xfrm}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="de-DE"{size} dirty="0"/><a:t>{}</a:t></a:r></a:p></p:txBody></p:sp>"#,
        esc(&s.title)
    );
    if let Some(color) = &s.accent {
        // A short bar in the branch colour under the title, as on the map.
        let _ = write!(
            tree,
            r#"<p:sp><p:nvSpPr><p:cNvPr id="4" name="Branch colour"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="838200" y="1508760"/><a:ext cx="1188720" cy="73152"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="{color}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>"#
        );
    }
    if !s.bullets.is_empty() {
        let _ = write!(
            tree,
            r#"<p:sp><p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr><a:normAutofit/></a:bodyPr><a:lstStyle/>{}</p:txBody></p:sp>"#,
            paragraphs(&s.bullets)
        );
    }
    if let Some(p) = picture {
        // Fit the picture into the area below the title, centred.
        let (bx, by, bw, bh) = (
            457_200i64,
            1_371_600i64,
            W - 914_400,
            H - 1_371_600 - 365_760,
        );
        let ratio = f64::from(p.width.max(1)) / f64::from(p.height.max(1));
        let (mut w, mut h) = (bw, (bw as f64 / ratio) as i64);
        if h > bh {
            h = bh;
            w = (bh as f64 * ratio) as i64;
        }
        let (x, y) = (bx + (bw - w) / 2, by + (bh - h) / 2);
        let _ = write!(
            tree,
            r#"<p:pic><p:nvPicPr><p:cNvPr id="5" name="Map" descr="{}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="{x}" y="{y}"/><a:ext cx="{w}" cy="{h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>"#,
            esc(&s.title)
        );
    }
    format!(
        r#"{DECL}<p:sld {NS}><p:cSld><p:spTree>{tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>"#
    )
}

fn slide_rels(k: usize, picture: Option<usize>) -> String {
    let mut s = format!(
        r#"{DECL}<Relationships xmlns="{REL_NS}"><Relationship Id="rId1" Type="{R}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId3" Type="{R}/notesSlide" Target="../notesSlides/notesSlide{k}.xml"/>"#
    );
    if let Some(p) = picture {
        let _ = write!(
            s,
            r#"<Relationship Id="rId2" Type="{R}/image" Target="../media/map{}.png"/>"#,
            p + 1
        );
    }
    s.push_str("</Relationships>");
    s
}

fn notes_xml(notes: &str) -> String {
    let lines: Vec<(usize, String)> = notes.lines().map(|l| (0, l.to_string())).collect();
    let body = if lines.is_empty() {
        r#"<a:p><a:endParaRPr lang="de-DE"/></a:p>"#.to_string()
    } else {
        paragraphs(&lines)
    };
    format!(
        r#"{DECL}<p:notes {NS}><p:cSld><p:spTree>{}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="3"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>{body}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>"#,
        group_start()
    )
}

fn notes_rels(k: usize) -> String {
    format!(
        r#"{DECL}<Relationships xmlns="{REL_NS}"><Relationship Id="rId1" Type="{R}/notesMaster" Target="../notesMasters/notesMaster1.xml"/><Relationship Id="rId2" Type="{R}/slide" Target="../slides/slide{k}.xml"/></Relationships>"#
    )
}
