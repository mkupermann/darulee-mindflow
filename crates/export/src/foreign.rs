//! Mind maps of other applications: XMind, MindManager, SimpleMind and
//! iThoughts.
//!
//! None of these formats has a public specification that covers everything
//! read here. The structures follow files written by the applications and,
//! for MindManager, the published schema; `docs/DECISIONS.md` names the
//! sources and what could not be confirmed. Anything unknown in a file is
//! skipped, never guessed at.

use std::collections::HashMap;
use std::io::{Cursor, Read};

use roxmltree::Node;
use serde_json::Value;

use crate::interchange::{ImportError, Outline, rich_text};

/// One sheet of a foreign file: its name (may be empty) and central topic.
#[derive(Debug, Clone, PartialEq)]
pub struct ForeignSheet {
    pub name: String,
    pub root: Outline,
}

/// Upper bound for one unpacked archive entry, against zip bombs.
const MAX_ENTRY: u64 = 256 * 1024 * 1024;

const XLINK: &str = "http://www.w3.org/1999/xlink";

/// The first of `names` the archive holds, as text without a byte order mark.
fn entry(bytes: &[u8], names: &[&str]) -> Result<Option<String>, ImportError> {
    let archive = |e: &dyn std::fmt::Display| ImportError::Archive(e.to_string());
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).map_err(|e| archive(&e))?;
    for name in names {
        let Ok(file) = zip.by_name(name) else {
            continue;
        };
        let mut buf = Vec::new();
        file.take(MAX_ENTRY)
            .read_to_end(&mut buf)
            .map_err(|e| archive(&e))?;
        let text = String::from_utf8_lossy(&buf);
        return Ok(Some(text.trim_start_matches('\u{feff}').to_string()));
    }
    Ok(None)
}

/// Some applications write a document type declaration, which the XML reader
/// refuses unless told otherwise. Nothing is loaded from outside the file.
fn parse(xml: &str) -> Result<roxmltree::Document<'_>, ImportError> {
    let options = roxmltree::ParsingOptions {
        allow_dtd: true,
        ..roxmltree::ParsingOptions::default()
    };
    Ok(roxmltree::Document::parse_with_options(xml, options)?)
}

fn kids<'a, 'i>(n: Node<'a, 'i>, name: &'static str) -> impl Iterator<Item = Node<'a, 'i>> {
    n.children()
        .filter(move |c| c.is_element() && c.tag_name().name() == name)
}

fn kid<'a, 'i>(n: Node<'a, 'i>, name: &'static str) -> Option<Node<'a, 'i>> {
    kids(n, name).next()
}

/// All text below an element.
fn text_of(n: Node) -> String {
    n.descendants()
        .filter(Node::is_text)
        .filter_map(|t| t.text())
        .collect()
}

fn lines(s: &str) -> String {
    s.replace("\r\n", "\n").replace('\r', "\n")
}

/// The calendar day of a date or date-time (`2024-3-5T10:00:00` gives
/// `2024-03-05`); `None` when it is not one.
fn day(s: &str) -> Option<String> {
    let date = s.trim().split(['T', ' ']).next()?;
    let mut parts = date.split('-');
    let y: u16 = parts.next()?.parse().ok()?;
    let m: u8 = parts.next()?.parse().ok()?;
    let d: u8 = parts.next()?.parse().ok()?;
    (parts.next().is_none() && (1..=12).contains(&m) && (1..=31).contains(&d))
        .then(|| format!("{y:04}-{m:02}-{d:02}"))
}

/// The text of an HTML fragment kept as a string: block ends become line
/// breaks, tags go, the five common entities are resolved.
fn html_text(html: &str) -> String {
    let mut out = String::new();
    let mut rest = html;
    while let Some(open) = rest.find('<') {
        out.push_str(&rest[..open]);
        let Some(close) = rest[open..].find('>') else {
            rest = "";
            break;
        };
        let tag = rest[open + 1..open + close].to_ascii_lowercase();
        let name = tag.trim_start_matches('/');
        let name = name
            .split(|c: char| !c.is_ascii_alphanumeric())
            .next()
            .unwrap_or_default();
        let ends_block = name == "br"
            || (tag.starts_with('/') && matches!(name, "div" | "p" | "li" | "h1" | "h2" | "h3"));
        if ends_block {
            out.push('\n');
        }
        rest = &rest[open + close + 1..];
    }
    out.push_str(rest);
    out.replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&amp;", "&")
}

// ---------- XMind ----------

/// An XMind file: the newer generation keeps `content.json`, XMind 8 and
/// older `content.xml`. Newer files carry both, the XML then only says that
/// the file needs a newer XMind, so the JSON wins.
pub fn import_xmind(bytes: &[u8]) -> Result<Vec<ForeignSheet>, ImportError> {
    if let Some(json) = entry(bytes, &["content.json"])? {
        return xmind_json(&json);
    }
    if let Some(xml) = entry(bytes, &["content.xml", "/content.xml"])? {
        return xmind_xml(&xml);
    }
    Err(ImportError::Format(
        "not an XMind file (neither content.json nor content.xml inside)",
    ))
}

/// Links XMind keeps to its own objects and attachments are no web links.
fn xmind_link(href: &str) -> Option<String> {
    let href = href.trim();
    (!href.is_empty() && !href.starts_with("xmind:") && !href.starts_with("xap:"))
        .then(|| href.to_string())
}

/// Priority and task progress markers; other markers have no counterpart.
fn xmind_marker(o: &mut Outline, id: &str) {
    if let Some(p) = id.strip_prefix("priority-") {
        o.priority = p.parse().ok().or(o.priority);
        return;
    }
    // The progress pie has eight steps.
    let progress = match id {
        "task-start" => 0,
        "task-oct" => 12,
        "task-quarter" => 25,
        "task-3oct" => 37,
        "task-half" => 50,
        "task-5oct" => 62,
        "task-3quar" => 75,
        "task-7oct" => 87,
        "task-done" => 100,
        _ => return,
    };
    o.progress = Some(progress);
}

fn xmind_json(json: &str) -> Result<Vec<ForeignSheet>, ImportError> {
    fn topic(v: &Value) -> Outline {
        let s = |k: &str| v.get(k).and_then(Value::as_str);
        let mut o = Outline {
            text: s("title").unwrap_or_default().to_string(),
            collapsed: s("branch") == Some("folded"),
            url: s("href").and_then(xmind_link),
            ..Outline::default()
        };
        let plain = v.pointer("/notes/plain/content").and_then(Value::as_str);
        let html = v.pointer("/notes/realHTML/content").and_then(Value::as_str);
        o.note = match (plain, html) {
            (Some(p), _) => lines(p),
            (None, Some(h)) => html_text(h),
            (None, None) => String::new(),
        };
        match v.get("labels") {
            Some(Value::Array(labels)) => {
                o.tags = labels
                    .iter()
                    .filter_map(Value::as_str)
                    .map(str::to_owned)
                    .collect();
            }
            Some(Value::String(label)) => o.tags = vec![label.clone()],
            _ => {}
        }
        for m in v
            .get("markers")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            if let Some(id) = m.get("markerId").and_then(Value::as_str) {
                xmind_marker(&mut o, id);
            }
        }
        // Callouts, summaries and floating topics have no counterpart; they
        // come along as ordinary subtopics so that nothing is lost.
        for kind in ["attached", "callout", "summary", "detached"] {
            let list = v.get("children").and_then(|c| c.get(kind));
            for child in list.and_then(Value::as_array).into_iter().flatten() {
                o.children.push(topic(child));
            }
        }
        o
    }
    let content: Value = serde_json::from_str(json)?;
    let sheets: Vec<ForeignSheet> = content
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|sheet| {
            Some(ForeignSheet {
                name: sheet
                    .get("title")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string(),
                root: topic(sheet.get("rootTopic")?),
            })
        })
        .collect();
    if sheets.is_empty() {
        return Err(ImportError::Format("the XMind file has no sheets"));
    }
    Ok(sheets)
}

fn xmind_xml(xml: &str) -> Result<Vec<ForeignSheet>, ImportError> {
    fn topic(n: Node) -> Outline {
        let mut o = Outline {
            text: kid(n, "title").map(text_of).unwrap_or_default(),
            collapsed: n.attribute("branch") == Some("folded"),
            url: n.attribute((XLINK, "href")).and_then(xmind_link),
            ..Outline::default()
        };
        if let Some(notes) = kid(n, "notes") {
            o.note = match (kid(notes, "plain"), kid(notes, "html")) {
                (Some(p), _) => lines(&text_of(p)),
                (None, Some(h)) => rich_text(h),
                (None, None) => String::new(),
            };
        }
        o.tags = kid(n, "labels")
            .into_iter()
            .flat_map(|l| kids(l, "label"))
            .map(text_of)
            .collect();
        for m in kid(n, "marker-refs")
            .into_iter()
            .flat_map(|r| kids(r, "marker-ref"))
        {
            if let Some(id) = m.attribute("marker-id") {
                xmind_marker(&mut o, id);
            }
        }
        if let Some(children) = kid(n, "children") {
            let attached = |t: &Node| t.attribute("type") == Some("attached");
            let first = kids(children, "topics").filter(attached);
            let rest = kids(children, "topics").filter(|t| !attached(t));
            for group in first.chain(rest) {
                o.children.extend(kids(group, "topic").map(topic));
            }
        }
        o
    }
    let doc = parse(xml)?;
    let root = doc.root_element();
    if root.tag_name().name() != "xmap-content" {
        return Err(ImportError::Format(
            "not an XMind file (content.xml has no <xmap-content>)",
        ));
    }
    let sheets: Vec<ForeignSheet> = kids(root, "sheet")
        .filter_map(|sheet| {
            Some(ForeignSheet {
                name: kid(sheet, "title").map(text_of).unwrap_or_default(),
                root: topic(kid(sheet, "topic")?),
            })
        })
        .collect();
    if sheets.is_empty() {
        return Err(ImportError::Format("the XMind file has no sheets"));
    }
    Ok(sheets)
}

// ---------- MindManager ----------

/// A MindManager map: `.mmap` is an archive with `Document.xml`; the same
/// XML on its own is read as well.
pub fn import_mindmanager(bytes: &[u8]) -> Result<Vec<ForeignSheet>, ImportError> {
    fn topic(n: Node) -> Outline {
        let mut o = Outline {
            text: kid(n, "Text")
                .and_then(|t| t.attribute("PlainText"))
                .map(lines)
                .unwrap_or_default(),
            ..Outline::default()
        };
        if let Some(notes) = kid(n, "NotesGroup").and_then(|g| kid(g, "NotesXhtmlData")) {
            o.note = match kid(notes, "html") {
                Some(html) => rich_text(html),
                None => notes
                    .attribute("PreviewPlainText")
                    .map(lines)
                    .unwrap_or_default(),
            };
        }
        let links = kid(n, "Hyperlink").into_iter().chain(
            kid(n, "HyperlinkGroup")
                .into_iter()
                .flat_map(|g| kids(g, "IndexedHyperlink")),
        );
        o.url = links
            .filter_map(|l| l.attribute("Url"))
            .map(|u| u.trim().trim_matches('"'))
            // "#xpointer(…)" points at another topic of the map.
            .find(|u| !u.is_empty() && !u.starts_with('#'))
            .map(str::to_owned);
        if let Some(task) = kid(n, "Task") {
            o.progress = task
                .attribute("TaskPercentage")
                .and_then(|p| p.parse().ok());
            o.priority = task
                .attribute("TaskPriority")
                .and_then(|p| p.strip_prefix("urn:mindjet:Prio"))
                .and_then(|p| p.parse().ok());
            o.start = task.attribute("StartDate").and_then(day);
            o.due = task.attribute("DeadlineDate").and_then(day);
        }
        o.tags = kid(n, "TextLabels")
            .into_iter()
            .flat_map(|l| kids(l, "TextLabel"))
            .filter_map(|l| l.attribute("TextLabelName"))
            .map(str::to_owned)
            .collect();
        o.collapsed = kids(n, "TopicViewGroup")
            .filter_map(|g| kid(g, "Collapsed"))
            .filter_map(|c| c.attribute("Collapsed"))
            .next()
            == Some("true");
        let sub = kid(n, "SubTopics")
            .into_iter()
            .flat_map(|s| kids(s, "Topic"));
        // The topic that sums up a boundary, and floating topics, come along
        // as ordinary subtopics.
        let summary = kid(n, "OneBoundary")
            .and_then(|b| kid(b, "Boundary"))
            .and_then(|b| kid(b, "OneSummaryTopic"))
            .into_iter()
            .flat_map(|s| kids(s, "Topic"));
        let floating = kid(n, "FloatingTopics")
            .into_iter()
            .flat_map(|s| kids(s, "Topic"));
        o.children = sub.chain(summary).chain(floating).map(topic).collect();
        o
    }
    let xml = if bytes.starts_with(b"PK") {
        entry(bytes, &["Document.xml"])?.ok_or(ImportError::Format(
            "not a MindManager file (no Document.xml inside)",
        ))?
    } else {
        String::from_utf8_lossy(bytes)
            .trim_start_matches('\u{feff}')
            .to_string()
    };
    let doc = parse(&xml)?;
    let map = doc.root_element();
    let central = (map.tag_name().name() == "Map")
        .then(|| kid(map, "OneTopic").and_then(|o| kid(o, "Topic")))
        .flatten()
        .ok_or(ImportError::Format(
            "not a MindManager file (no central topic)",
        ))?;
    Ok(vec![ForeignSheet {
        name: String::new(),
        root: topic(central),
    }])
}

// ---------- SimpleMind ----------

/// Text of a SimpleMind attribute: `\N` is a line break, `\\` a backslash.
fn simplemind_attr(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        match (c, chars.peek()) {
            ('\\', Some('N')) => {
                chars.next();
                out.push('\n');
            }
            ('\\', Some('\\')) => {
                chars.next();
                out.push('\\');
            }
            _ => out.push(c),
        }
    }
    out
}

/// Removes the marks SimpleMind puts around bold, italic, underlined, struck,
/// raised and lowered text (`\*`, `\/`, `\_`, `\~`, `\^` and a backslash
/// with a backtick).
fn simplemind_plain(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\\'
            && chars
                .peek()
                .is_some_and(|n| matches!(n, '*' | '/' | '_' | '~' | '^' | '`'))
        {
            chars.next();
            continue;
        }
        out.push(c);
    }
    out
}

/// A SimpleMind file: an archive with `document/mindmap.xml`, which lists the
/// topics flat, each naming its parent.
pub fn import_simplemind(bytes: &[u8]) -> Result<Vec<ForeignSheet>, ImportError> {
    fn styled(text: String, n: Node) -> String {
        if n.attribute("textfmt") == Some("rtf1") {
            simplemind_plain(&text)
        } else {
            text
        }
    }
    fn topic(n: Node) -> Outline {
        let mut notes: Vec<String> = kids(n, "note")
            .chain(
                kid(n, "children")
                    .into_iter()
                    .flat_map(|c| kids(c, "text"))
                    .flat_map(|t| kids(t, "note")),
            )
            .map(|note| styled(lines(&text_of(note)), note).trim().to_string())
            .filter(|t| !t.is_empty())
            .collect();
        notes.dedup();
        Outline {
            text: styled(simplemind_attr(n.attribute("text").unwrap_or_default()), n),
            note: notes.join("\n\n"),
            done: (n.attribute("checkbox-mode") == Some("checkbox"))
                .then(|| n.attribute("checked") == Some("true")),
            url: kids(n, "link")
                .filter_map(|l| l.attribute("urllink"))
                // "cloud://" names a file of the SimpleMind store.
                .find(|u| !u.trim().is_empty() && !u.starts_with("cloud:"))
                .map(str::to_owned),
            ..Outline::default()
        }
    }
    /// The outline of topic `at` with everything below it.
    fn build(
        at: usize,
        all: &mut [Option<Outline>],
        below: &HashMap<usize, Vec<usize>>,
    ) -> Outline {
        let mut o = all[at].take().unwrap_or_default();
        for &child in below.get(&at).into_iter().flatten() {
            if all[child].is_some() {
                let c = build(child, all, below);
                o.children.push(c);
            }
        }
        o
    }
    let xml = entry(bytes, &["document/mindmap.xml"])?.ok_or(ImportError::Format(
        "not a SimpleMind file (no document/mindmap.xml inside)",
    ))?;
    let doc = parse(&xml)?;
    let root = doc.root_element();
    if root.tag_name().name() != "simplemind-mindmaps" {
        return Err(ImportError::Format(
            "not a SimpleMind file (no <simplemind-mindmaps>)",
        ));
    }
    let mut sheets = Vec::new();
    for map in kids(root, "mindmap") {
        let nodes: Vec<Node> = kid(map, "topics")
            .into_iter()
            .flat_map(|t| kids(t, "topic"))
            .collect();
        let index: HashMap<&str, usize> = nodes
            .iter()
            .enumerate()
            .filter_map(|(i, n)| Some((n.attribute("id")?, i)))
            .collect();
        let mut below: HashMap<usize, Vec<usize>> = HashMap::new();
        let mut tops = Vec::new();
        for (i, n) in nodes.iter().enumerate() {
            match n.attribute("parent").and_then(|p| index.get(p)) {
                Some(&p) if p != i => below.entry(p).or_default().push(i),
                _ => tops.push(i),
            }
        }
        let meta = kid(map, "meta");
        let central = meta
            .and_then(|m| kid(m, "main-centraltheme"))
            .and_then(|c| c.attribute("id"))
            .and_then(|id| index.get(id).copied())
            .filter(|c| tops.contains(c))
            .or(tops.first().copied());
        let Some(central) = central else {
            continue;
        };
        let mut all: Vec<Option<Outline>> = nodes.iter().map(|&n| Some(topic(n))).collect();
        let mut root = build(central, &mut all, &below);
        // Further topics without a parent stand free in SimpleMind; they come
        // along as subtopics of the central one.
        for top in tops {
            if all[top].is_some() {
                let free = build(top, &mut all, &below);
                root.children.push(free);
            }
        }
        sheets.push(ForeignSheet {
            name: meta
                .and_then(|m| kid(m, "title"))
                .and_then(|t| t.attribute("text"))
                .map(simplemind_attr)
                .unwrap_or_default(),
            root,
        });
    }
    if sheets.is_empty() {
        return Err(ImportError::Format("the SimpleMind file has no topics"));
    }
    Ok(sheets)
}

// ---------- iThoughts ----------

/// An iThoughts file: an archive with `mapdata.xml`; topics are nested and
/// keep everything in attributes.
pub fn import_ithoughts(bytes: &[u8]) -> Result<Vec<ForeignSheet>, ImportError> {
    fn topic(n: Node) -> Outline {
        Outline {
            text: lines(n.attribute("text").unwrap_or_default()),
            note: lines(n.attribute("note").unwrap_or_default()),
            url: n
                .attribute("link")
                .map(str::trim)
                .filter(|l| !l.is_empty())
                .map(str::to_owned),
            collapsed: n.attribute("folded") == Some("1"),
            // 0 to 100; 101 stands for "worked out from the subtopics".
            progress: n
                .attribute("task-progress")
                .and_then(|p| p.parse::<u8>().ok())
                .filter(|p| *p <= 100),
            priority: n.attribute("task-priority").and_then(|p| p.parse().ok()),
            start: n.attribute("task-start").and_then(day),
            due: n.attribute("task-due").and_then(day),
            children: kids(n, "topic").map(topic).collect(),
            ..Outline::default()
        }
    }
    let xml = entry(bytes, &["mapdata.xml"])?.ok_or(ImportError::Format(
        "not an iThoughts file (no mapdata.xml inside)",
    ))?;
    let doc = parse(&xml)?;
    let root = doc.root_element();
    if root.tag_name().name() != "iThoughts" {
        return Err(ImportError::Format(
            "not an iThoughts file (no <iThoughts>)",
        ));
    }
    let mut tops = kid(root, "topics")
        .into_iter()
        .flat_map(|t| kids(t, "topic"))
        .map(topic);
    let mut central = tops
        .next()
        .ok_or(ImportError::Format("the iThoughts file has no topics"))?;
    central.children.extend(tops);
    Ok(vec![ForeignSheet {
        name: String::new(),
        root: central,
    }])
}
