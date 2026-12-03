//! Outline exchange formats: OPML, FreeMind, plain text, a standalone HTML
//! page; and import of Markdown, OPML and FreeMind into a new document.

use std::fmt::Write;

use mindmap_core::{
    AttachmentKind, Document, LayoutKind, Link, LinkId, LinkTarget, Node, NodeId, Point, Sheet,
    SheetId, SheetKind, Task, TaskStatus,
};

use crate::ExportContent;

#[derive(Debug, thiserror::Error)]
pub enum ImportError {
    #[error("not valid XML: {0}")]
    Xml(#[from] roxmltree::Error),
    #[error("{0}")]
    Format(&'static str),
    #[error("not a readable archive: {0}")]
    Archive(String),
    #[error("not valid JSON: {0}")]
    Json(#[from] serde_json::Error),
}

pub fn xml_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\n' => out.push_str("&#10;"),
            // Control characters are not allowed in XML 1.0.
            c if (c as u32) < 0x20 && c != '\t' => {}
            c => out.push(c),
        }
    }
    out
}

fn sheets<'a>(doc: &'a Document, ids: &[SheetId]) -> Vec<&'a Sheet> {
    ids.iter()
        .filter_map(|id| doc.sheets.iter().find(|s| s.id == *id))
        .collect()
}

fn roots(sheet: &Sheet, branch: Option<NodeId>) -> Vec<NodeId> {
    match branch.filter(|b| sheet.nodes.contains_key(b)) {
        Some(b) => vec![b],
        None => sheet.roots.clone(),
    }
}

fn first_url(n: &Node) -> Option<&str> {
    n.links.iter().find_map(|l| match &l.target {
        LinkTarget::Url { url } => Some(url.as_str()),
        _ => None,
    })
}

// ---------- export ----------

/// The note of a topic for formats that only know plain text: the note itself
/// and, below it, the table with its cells separated by " | ".
fn note_text(n: &Node, notes: bool) -> String {
    let mut out = if notes {
        n.note.trim().to_string()
    } else {
        String::new()
    };
    if let Some(t) = &n.table {
        if !out.is_empty() {
            out.push_str("\n\n");
        }
        let rows: Vec<String> = t
            .rows
            .iter()
            .map(|r| {
                r.iter()
                    .map(|c| c.replace('\n', " "))
                    .collect::<Vec<_>>()
                    .join(" | ")
            })
            .collect();
        out.push_str(&rows.join("\n"));
    }
    out
}

/// OPML 2.0; notes in `_note` (the convention OmniOutliner, Workflowy and others read).
pub fn opml(
    doc: &Document,
    sheet_ids: &[SheetId],
    branch: Option<NodeId>,
    content: &ExportContent,
) -> String {
    fn node(out: &mut String, sheet: &Sheet, id: NodeId, depth: usize, c: &ExportContent) {
        let Some(n) = sheet.nodes.get(&id) else {
            return;
        };
        let pad = "  ".repeat(depth);
        let _ = write!(out, "{pad}<outline text=\"{}\"", xml_escape(&n.text));
        let note = note_text(n, c.notes);
        if !note.is_empty() {
            let _ = write!(out, " _note=\"{}\"", xml_escape(&note));
        }
        if c.tasks
            && let Some(t) = &n.task
        {
            let _ = write!(
                out,
                " _status=\"{}\"",
                if t.status == TaskStatus::Done {
                    "checked"
                } else {
                    "unchecked"
                }
            );
        }
        if c.links
            && let Some(url) = first_url(n)
        {
            let _ = write!(out, " type=\"link\" url=\"{}\"", xml_escape(url));
        }
        if c.tags && !n.tags.is_empty() {
            let _ = write!(out, " category=\"{}\"", xml_escape(&n.tags.join(",")));
        }
        let kids: &[NodeId] = if c.collapsed || !n.collapsed {
            &n.children
        } else {
            &[]
        };
        if kids.is_empty() {
            out.push_str("/>\n");
        } else {
            out.push_str(">\n");
            for &k in kids {
                node(out, sheet, k, depth + 1, c);
            }
            let _ = writeln!(out, "{pad}</outline>");
        }
    }
    let mut out =
        String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<opml version=\"2.0\">\n");
    let _ = writeln!(
        out,
        "  <head>\n    <title>{}</title>\n  </head>\n  <body>",
        xml_escape(&doc.title)
    );
    for sheet in sheets(doc, sheet_ids) {
        for r in roots(sheet, branch) {
            node(&mut out, sheet, r, 2, content);
        }
    }
    out.push_str("  </body>\n</opml>\n");
    out
}

/// Tab-indented text, one topic per line.
pub fn text(
    doc: &Document,
    sheet_ids: &[SheetId],
    branch: Option<NodeId>,
    content: &ExportContent,
) -> String {
    fn node(out: &mut String, sheet: &Sheet, id: NodeId, depth: usize, c: &ExportContent) {
        let Some(n) = sheet.nodes.get(&id) else {
            return;
        };
        let _ = writeln!(out, "{}{}", "\t".repeat(depth), n.text.replace('\n', " "));
        for l in note_text(n, c.notes)
            .lines()
            .filter(|l| !l.trim().is_empty())
        {
            let _ = writeln!(out, "{}  {}", "\t".repeat(depth), l.trim());
        }
        if c.collapsed || !n.collapsed {
            for &k in &n.children {
                node(out, sheet, k, depth + 1, c);
            }
        }
    }
    let mut out = String::new();
    for sheet in sheets(doc, sheet_ids) {
        for r in roots(sheet, branch) {
            node(&mut out, sheet, r, 0, content);
        }
    }
    out
}

/// FreeMind 1.0 (`.mm`), one sheet. Further root topics become main topics.
pub fn freemind(
    doc: &Document,
    sheet_id: SheetId,
    branch: Option<NodeId>,
    content: &ExportContent,
) -> String {
    fn node(
        out: &mut String,
        sheet: &Sheet,
        id: NodeId,
        depth: usize,
        c: &ExportContent,
        extra: &[NodeId],
        center_x: f64,
    ) {
        let Some(n) = sheet.nodes.get(&id) else {
            return;
        };
        let pad = "  ".repeat(depth);
        let _ = write!(
            out,
            "{pad}<node ID=\"ID_{}\" TEXT=\"{}\"",
            n.id.0.simple(),
            xml_escape(&n.text)
        );
        if depth == 2 {
            let _ = write!(
                out,
                " POSITION=\"{}\"",
                if n.position.x < center_x {
                    "left"
                } else {
                    "right"
                }
            );
        }
        if n.collapsed && !n.children.is_empty() {
            out.push_str(" FOLDED=\"true\"");
        }
        if c.links
            && let Some(url) = first_url(n)
        {
            let _ = write!(out, " LINK=\"{}\"", xml_escape(url));
        }
        out.push_str(">\n");
        let note = note_text(n, c.notes);
        if !note.is_empty() {
            let _ = writeln!(out, "{pad}  <richcontent TYPE=\"NOTE\"><html><head/><body>");
            for l in note.lines() {
                let _ = writeln!(out, "{pad}    <p>{}</p>", xml_escape(l));
            }
            let _ = writeln!(out, "{pad}  </body></html></richcontent>");
        }
        if c.tasks
            && let Some(t) = &n.task
        {
            let icon = if t.status == TaskStatus::Done {
                "button_ok"
            } else {
                "unchecked"
            };
            let _ = writeln!(out, "{pad}  <icon BUILTIN=\"{icon}\"/>");
        }
        if c.collapsed || !n.collapsed {
            for &k in n.children.iter().chain(extra) {
                node(out, sheet, k, depth + 1, c, &[], center_x);
            }
        }
        let _ = writeln!(out, "{pad}</node>");
    }
    let mut out = String::from("<map version=\"1.0.1\">\n");
    if let Some(sheet) = doc.sheets.iter().find(|s| s.id == sheet_id) {
        let rs = roots(sheet, branch);
        if let Some((&first, rest)) = rs.split_first() {
            let cx = sheet
                .nodes
                .get(&first)
                .map(|n| n.position.x)
                .unwrap_or_default();
            node(&mut out, sheet, first, 1, content, rest, cx);
        }
    }
    out.push_str("</map>\n");
    out
}

/// A small, safe subset of Markdown as HTML (everything escaped first).
fn note_html(note: &str) -> String {
    fn inline(s: &str) -> String {
        let e = xml_escape(s);
        let mut out = String::new();
        let mut bold = false;
        let mut parts = e.split("**").peekable();
        while let Some(p) = parts.next() {
            out.push_str(p);
            if parts.peek().is_some() {
                out.push_str(if bold { "</strong>" } else { "<strong>" });
                bold = !bold;
            }
        }
        if bold {
            out.push_str("</strong>");
        }
        out
    }
    let mut out = String::new();
    let mut in_list = false;
    for line in note.lines() {
        let t = line.trim();
        let item = t.strip_prefix("- ").or_else(|| t.strip_prefix("* "));
        if item.is_none() && in_list {
            out.push_str("</ul>");
            in_list = false;
        }
        if let Some(i) = item {
            if !in_list {
                out.push_str("<ul>");
                in_list = true;
            }
            let i = match (
                i.strip_prefix("[x] ").or_else(|| i.strip_prefix("[X] ")),
                i.strip_prefix("[ ] "),
            ) {
                (Some(r), _) => format!("☑ {}", inline(r)),
                (_, Some(r)) => format!("☐ {}", inline(r)),
                _ => inline(i),
            };
            let _ = write!(out, "<li>{i}</li>");
        } else if let Some(h) = t.strip_prefix('#') {
            let _ = write!(
                out,
                "<p><strong>{}</strong></p>",
                inline(h.trim_start_matches('#').trim())
            );
        } else if !t.is_empty() {
            let _ = write!(out, "<p>{}</p>", inline(t));
        }
    }
    if in_list {
        out.push_str("</ul>");
    }
    out
}

/// A standalone HTML page: the map picture (if given), then the outline with
/// details; images, sound and video are embedded as data URLs.
#[allow(clippy::too_many_arguments)]
pub fn html(
    doc: &Document,
    sheet_ids: &[SheetId],
    branch: Option<NodeId>,
    content: &ExportContent,
    map_svgs: &[String],
    assets: &dyn Fn(&str) -> Option<Vec<u8>>,
    lang: &str,
) -> String {
    use base64::Engine;
    fn node(
        out: &mut String,
        doc: &Document,
        sheet: &Sheet,
        id: NodeId,
        c: &ExportContent,
        assets: &dyn Fn(&str) -> Option<Vec<u8>>,
    ) {
        let Some(n) = sheet.nodes.get(&id) else {
            return;
        };
        let kids: &[NodeId] = if c.collapsed || !n.collapsed {
            &n.children
        } else {
            &[]
        };
        let check = match &n.task {
            Some(t) if c.tasks => {
                if t.status == TaskStatus::Done {
                    "☑ "
                } else {
                    "☐ "
                }
            }
            _ => "",
        };
        let title = format!("{check}{}", xml_escape(&n.text).replace("&#10;", " "));
        let mut body = String::new();
        if c.tags && !n.tags.is_empty() {
            let _ = write!(
                body,
                "<p class=\"meta\">{}</p>",
                n.tags
                    .iter()
                    .map(|t| format!("#{}", xml_escape(t)))
                    .collect::<Vec<_>>()
                    .join(" ")
            );
        }
        if c.tasks
            && let Some(Task { due: Some(due), .. }) = &n.task
        {
            let _ = write!(body, "<p class=\"meta\">⏱ {}</p>", xml_escape(due));
        }
        if c.people && !n.owners.is_empty() {
            let names: Vec<String> = n
                .owners
                .iter()
                .filter_map(|p| doc.people.get(p))
                .map(|p| xml_escape(&p.name))
                .collect();
            let _ = write!(body, "<p class=\"meta\">★ {}</p>", names.join(", "));
        }
        if c.people && !n.people.is_empty() {
            let names: Vec<String> = n
                .people
                .iter()
                .filter_map(|p| doc.people.get(p))
                .map(|p| xml_escape(&p.name))
                .collect();
            let _ = write!(body, "<p class=\"meta\">👤 {}</p>", names.join(", "));
        }
        if let Some(t) = &n.table {
            body.push_str("<table class=\"cells\">");
            for (i, row) in t.rows.iter().enumerate() {
                let tag = if t.header && i == 0 { "th" } else { "td" };
                body.push_str("<tr>");
                for cell in row {
                    let _ = write!(body, "<{tag}>{}</{tag}>", xml_escape(cell));
                }
                body.push_str("</tr>");
            }
            body.push_str("</table>");
        }
        if c.notes && !n.note.trim().is_empty() {
            let _ = write!(
                body,
                "<div class=\"note\">{}</div>",
                note_html(n.note.trim())
            );
        }
        if c.links {
            for l in &n.links {
                if let LinkTarget::Url { url } = &l.target
                    && (url.starts_with("http://")
                        || url.starts_with("https://")
                        || url.starts_with("mailto:"))
                {
                    let t = if l.title.is_empty() { url } else { &l.title };
                    let _ = write!(
                        body,
                        "<p><a href=\"{}\">{}</a></p>",
                        xml_escape(url),
                        xml_escape(t)
                    );
                }
            }
        }
        if c.attachments {
            for a in &n.attachments {
                let Some(bytes) = assets(&a.asset) else {
                    continue;
                };
                let url = format!(
                    "data:{};base64,{}",
                    xml_escape(&a.mime_type),
                    base64::engine::general_purpose::STANDARD.encode(bytes)
                );
                let name = xml_escape(&a.file_name);
                let _ = match a.kind {
                    AttachmentKind::Image => write!(
                        body,
                        "<figure><img src=\"{url}\" alt=\"{name}\"><figcaption>{name}</figcaption></figure>"
                    ),
                    AttachmentKind::Audio => write!(
                        body,
                        "<figure><audio controls src=\"{url}\"></audio><figcaption>{name}</figcaption></figure>"
                    ),
                    AttachmentKind::Video => write!(
                        body,
                        "<figure><video controls src=\"{url}\"></video><figcaption>{name}</figcaption></figure>"
                    ),
                    AttachmentKind::File => write!(
                        body,
                        "<p><a download=\"{name}\" href=\"{url}\">📎 {name}</a></p>"
                    ),
                };
            }
        }
        if kids.is_empty() {
            let _ = write!(out, "<li><span class=\"t\">{title}</span>{body}</li>");
        } else {
            let _ = write!(
                out,
                "<li><details open><summary class=\"t\">{title}</summary>{body}<ul>"
            );
            for &k in kids {
                node(out, doc, sheet, k, c, assets);
            }
            out.push_str("</ul></details></li>");
        }
    }
    let title = if doc.title.trim().is_empty() {
        "Mindmap"
    } else {
        doc.title.trim()
    };
    let mut out = format!(
        "<!doctype html>\n<html lang=\"{}\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>{}</title><style>{}</style></head><body><main><h1>{}</h1>",
        xml_escape(lang),
        xml_escape(title),
        HTML_CSS,
        xml_escape(title)
    );
    let list = sheets(doc, sheet_ids);
    for (i, sheet) in list.iter().enumerate() {
        if list.len() > 1 {
            let _ = write!(out, "<h2>{}</h2>", xml_escape(&sheet.name));
        }
        if let Some(svg) = map_svgs.get(i).filter(|s| !s.is_empty()) {
            let _ = write!(out, "<div class=\"map\">{svg}</div>");
        }
        out.push_str("<ul class=\"outline\">");
        for r in roots(sheet, branch) {
            node(&mut out, doc, sheet, r, content, assets);
        }
        out.push_str("</ul>");
    }
    out.push_str("</main></body></html>\n");
    out
}

const HTML_CSS: &str = "body{font:15px/1.5 system-ui,sans-serif;color:#1f2328;background:#fff;margin:0}main{max-width:980px;margin:0 auto;padding:24px}\
.map{overflow:auto;border:1px solid #d0d7de;border-radius:8px;margin:12px 0 20px}.map svg{display:block;max-width:100%;height:auto}\
ul{list-style:none;padding-left:20px;margin:4px 0}ul.outline{padding-left:0}.t{font-weight:600}summary{cursor:pointer}\
.cells{border-collapse:collapse;margin:6px 0 10px}.cells td,.cells th{border:1px solid #d0d7de;padding:3px 8px;text-align:left}.cells th{background:#f1f3f5}\
.note{margin:4px 0 8px;padding:6px 10px;border-left:3px solid #d0d7de;color:#3d444d}.note p{margin:4px 0}.note ul{list-style:disc}\
.meta{margin:2px 0;color:#57606a;font-size:13px}figure{margin:8px 0}img,video{max-width:100%;max-height:420px;border-radius:6px}figcaption{font-size:12px;color:#57606a}\
@media(prefers-color-scheme:dark){body{background:#0d1117;color:#e6edf3}.note{color:#c9d1d9;border-color:#30363d}.map{background:#fff}}";

// ---------- import ----------

/// A topic read from a file.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct Outline {
    pub text: String,
    pub note: String,
    pub done: Option<bool>,
    pub url: Option<String>,
    pub tags: Vec<String>,
    pub collapsed: bool,
    /// Task details some formats carry; any of them makes the topic a task.
    pub progress: Option<u8>,
    pub priority: Option<u8>,
    /// Calendar dates as `YYYY-MM-DD`.
    pub start: Option<String>,
    pub due: Option<String>,
    pub children: Vec<Outline>,
}

impl Outline {
    fn new(text: impl Into<String>) -> Self {
        Self {
            text: text.into(),
            ..Self::default()
        }
    }
}

/// A new document from outlines: the first is the central topic of a mind
/// map; several top-level outlines get a common central topic named `title`.
pub fn document_from(title: &str, sheet_name: &str, tops: Vec<Outline>) -> Document {
    Document::new(title, sheet_from(title, sheet_name, tops))
}

/// A mind map sheet from outlines, see [`document_from`].
pub fn sheet_from(title: &str, sheet_name: &str, mut tops: Vec<Outline>) -> Sheet {
    let root = if tops.len() == 1 {
        tops.remove(0)
    } else {
        Outline {
            text: if title.is_empty() {
                sheet_name.to_string()
            } else {
                title.to_string()
            },
            children: tops,
            ..Outline::default()
        }
    };
    let mut sheet = Sheet::new(SheetId::new(), sheet_name, SheetKind::Mindmap);
    sheet.layout = LayoutKind::Mindmap;
    fn add(sheet: &mut Sheet, o: Outline, parent: Option<NodeId>) -> NodeId {
        let id = NodeId::new();
        let mut n = Node::new(id, parent, o.text, Point::default());
        n.note = o.note.trim().to_string();
        n.collapsed = o.collapsed && !o.children.is_empty();
        let done = o.done.or(o.progress.map(|p| p >= 100));
        let priority = o.priority.filter(|p| (1..=9).contains(p));
        if done.is_some() || priority.is_some() || o.start.is_some() || o.due.is_some() {
            let progress = o.progress.map(|p| p.min(100));
            n.task = Some(Task {
                status: match (done, progress) {
                    (Some(true), _) => TaskStatus::Done,
                    (_, Some(p)) if p > 0 => TaskStatus::InProgress,
                    _ => TaskStatus::Open,
                },
                priority,
                progress,
                start: o.start,
                due: o.due,
                ..Task::default()
            });
        }
        if let Some(url) = o.url.filter(|u| !u.trim().is_empty()) {
            n.links.push(Link {
                id: LinkId::new(),
                target: LinkTarget::Url { url },
                title: String::new(),
            });
        }
        for t in o.tags {
            let t = t.trim().to_string();
            if !t.is_empty() && !n.tags.contains(&t) {
                n.tags.push(t);
            }
        }
        sheet.nodes.insert(id, n);
        let kids: Vec<NodeId> = o
            .children
            .into_iter()
            .map(|c| add(sheet, c, Some(id)))
            .collect();
        sheet.nodes.get_mut(&id).expect("inserted").children = kids;
        id
    }
    let id = add(&mut sheet, root, None);
    sheet.roots.push(id);
    sheet
}

/// Returns the document title (if the file has one) and the top-level outlines.
pub fn import_opml(xml: &str) -> Result<(String, Vec<Outline>), ImportError> {
    let doc = roxmltree::Document::parse(xml)?;
    let body = doc
        .descendants()
        .find(|n| n.has_tag_name("body"))
        .ok_or(ImportError::Format("no <body> in the OPML file"))?;
    fn read(n: roxmltree::Node) -> Outline {
        Outline {
            text: n
                .attribute("text")
                .or_else(|| n.attribute("title"))
                .unwrap_or_default()
                .to_string(),
            note: n.attribute("_note").unwrap_or_default().to_string(),
            done: n.attribute("_status").map(|s| s == "checked"),
            url: n
                .attribute("url")
                .or_else(|| n.attribute("htmlUrl"))
                .or_else(|| n.attribute("xmlUrl"))
                .map(str::to_owned),
            tags: n
                .attribute("category")
                .map(|c| c.split(',').map(str::to_owned).collect())
                .unwrap_or_default(),
            collapsed: false,
            children: n
                .children()
                .filter(|c| c.has_tag_name("outline"))
                .map(read)
                .collect(),
            ..Outline::default()
        }
    }
    let title = doc
        .descendants()
        .find(|n| n.has_tag_name("title"))
        .and_then(|n| n.text())
        .unwrap_or_default()
        .trim()
        .to_string();
    Ok((
        title,
        body.children()
            .filter(|c| c.has_tag_name("outline"))
            .map(read)
            .collect(),
    ))
}

/// Text of rich content: paragraphs as lines.
pub(crate) fn rich_text(n: roxmltree::Node) -> String {
    let mut out = String::new();
    fn walk(n: roxmltree::Node, out: &mut String) {
        for c in n.children() {
            if c.is_text() {
                // Runs of white space count as one blank; the blanks around
                // inline elements ("some <b>bold</b> text") must survive.
                let text = c.text().unwrap_or_default();
                let words = text.split_whitespace().collect::<Vec<_>>().join(" ");
                let open = !out.is_empty() && !out.ends_with([' ', '\n']);
                if open && text.starts_with(char::is_whitespace) {
                    out.push(' ');
                }
                out.push_str(&words);
                if !words.is_empty() && text.ends_with(char::is_whitespace) {
                    out.push(' ');
                }
            } else if c.is_element() {
                let block = matches!(
                    c.tag_name().name(),
                    "p" | "div" | "li" | "br" | "h1" | "h2" | "h3"
                );
                if c.has_tag_name("li") {
                    out.push_str("- ");
                }
                walk(c, out);
                if block {
                    out.truncate(out.trim_end_matches(' ').len());
                    if !out.ends_with('\n') {
                        out.push('\n');
                    }
                }
            }
        }
    }
    walk(n, &mut out);
    out.trim().to_string()
}

/// FreeMind and Freeplane maps. Freeplane adds details below a topic (kept
/// with the note) and may hold the text of a topic in rich content only.
pub fn import_freemind(xml: &str) -> Result<Vec<Outline>, ImportError> {
    let doc = roxmltree::Document::parse(xml)?;
    let map = doc.root_element();
    if !map.has_tag_name("map") {
        return Err(ImportError::Format("not a FreeMind file (no <map>)"));
    }
    fn read(n: roxmltree::Node) -> Outline {
        let rc = |kind: &str| {
            n.children()
                .find(|c| c.has_tag_name("richcontent") && c.attribute("TYPE") == Some(kind))
                .map(rich_text)
        };
        let icons: Vec<&str> = n
            .children()
            .filter(|c| c.has_tag_name("icon"))
            .filter_map(|c| c.attribute("BUILTIN"))
            .collect();
        Outline {
            text: n
                .attribute("TEXT")
                .map(str::to_owned)
                .or_else(|| rc("NODE"))
                .unwrap_or_default(),
            note: [rc("DETAILS"), rc("NOTE")]
                .into_iter()
                .flatten()
                .filter(|t| !t.is_empty())
                .collect::<Vec<_>>()
                .join("\n\n"),
            done: if icons.contains(&"button_ok") || icons.contains(&"checked") {
                Some(true)
            } else if icons.contains(&"unchecked") {
                Some(false)
            } else {
                None
            },
            url: n
                .attribute("LINK")
                .filter(|l| !l.starts_with('#'))
                .map(str::to_owned),
            tags: vec![],
            collapsed: n.attribute("FOLDED") == Some("true"),
            children: n
                .children()
                .filter(|c| c.has_tag_name("node"))
                .map(read)
                .collect(),
            ..Outline::default()
        }
    }
    let tops: Vec<Outline> = map
        .children()
        .filter(|c| c.has_tag_name("node"))
        .map(read)
        .collect();
    if tops.is_empty() {
        return Err(ImportError::Format("the FreeMind file has no topics"));
    }
    Ok(tops)
}

/// Markdown outline: headings are levels, list items below them deeper
/// levels (by indent), other text the note of the topic above.
pub fn import_markdown(md: &str) -> Vec<Outline> {
    // (level, outline) in document order; nested afterwards.
    let mut flat: Vec<(usize, Outline)> = Vec::new();
    let mut heading = 0usize;
    // Indents of open list levels below the current heading.
    let mut list: Vec<usize> = Vec::new();
    let mut fence = false;
    for raw in md.lines() {
        let line = raw.trim_end();
        let t = line.trim_start();
        if t.starts_with("```") {
            fence = !fence;
        }
        let indent = line.len() - t.len();
        let hashes = t.len() - t.trim_start_matches('#').len();
        if !fence && (1..=6).contains(&hashes) && t[hashes..].starts_with(' ') {
            heading = hashes;
            list.clear();
            let mut o = Outline::new(unescape(t[hashes..].trim()));
            task_prefix(&mut o);
            flat.push((heading, o));
            continue;
        }
        let bullet = ["- ", "* ", "+ "]
            .iter()
            .find_map(|b| t.strip_prefix(b))
            .or_else(|| {
                let digits = t.len() - t.trim_start_matches(|c: char| c.is_ascii_digit()).len();
                (digits > 0)
                    .then(|| {
                        t[digits..]
                            .strip_prefix(". ")
                            .or_else(|| t[digits..].strip_prefix(") "))
                    })
                    .flatten()
            });
        // A list directly under a topic's note text belongs to the note.
        let in_note = flat
            .last()
            .is_some_and(|(_, o)| !o.note.is_empty() && !o.note.ends_with("\n\n"))
            && list.is_empty();
        if let (false, Some(item), false) = (fence, bullet, in_note) {
            while list.last().is_some_and(|&i| i > indent) {
                list.pop();
            }
            if list.last() != Some(&indent) {
                list.push(indent);
            }
            let mut o = Outline::new(unescape(item.trim()));
            task_prefix(&mut o);
            flat.push((heading + list.len(), o));
            continue;
        }
        match flat.last_mut() {
            Some((_, o)) => {
                if t.is_empty() {
                    if !o.note.is_empty() && !o.note.ends_with("\n\n") {
                        o.note.push('\n');
                    }
                } else {
                    o.note.push_str(if fence || t.starts_with("```") {
                        line
                    } else {
                        t
                    });
                    o.note.push('\n');
                }
            }
            // Text before the first heading: a topic beside the top-level headings.
            None if !t.is_empty() => flat.push((1, Outline::new(unescape(t)))),
            None => {}
        }
    }
    // Nest by level.
    let mut tops: Vec<Outline> = Vec::new();
    let mut stack: Vec<(usize, Outline)> = Vec::new();
    fn close(stack: &mut Vec<(usize, Outline)>, tops: &mut Vec<Outline>) {
        let (_, done) = stack.pop().expect("non-empty");
        match stack.last_mut() {
            Some((_, parent)) => parent.children.push(done),
            None => tops.push(done),
        }
    }
    for (level, o) in flat {
        while stack.last().is_some_and(|(l, _)| *l >= level) {
            close(&mut stack, &mut tops);
        }
        stack.push((level, o));
    }
    while !stack.is_empty() {
        close(&mut stack, &mut tops);
    }
    tops
}

fn task_prefix(o: &mut Outline) {
    for (p, done) in [("[x] ", true), ("[X] ", true), ("[ ] ", false)] {
        if let Some(rest) = o.text.strip_prefix(p) {
            o.text = rest.to_string();
            o.done = Some(done);
        }
    }
}

/// Removes the backslashes our Markdown export puts before syntax characters.
fn unescape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\\' && chars.peek().is_some_and(|n| n.is_ascii_punctuation()) {
            continue;
        }
        out.push(c);
    }
    out
}
