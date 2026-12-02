//! Markdown outline of sheets or one branch, with the chosen topic details.

use std::collections::BTreeSet;

use mindmap_core::{Document, LinkTarget, Node, NodeId, Sheet, SheetId, TaskStatus};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// What goes into an export besides the topic texts. Shared by Markdown
/// (written here) and the PDF detail pages (laid out by the UI).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ExportContent {
    pub notes: bool,
    pub attachments: bool,
    pub tasks: bool,
    pub people: bool,
    pub links: bool,
    pub tags: bool,
    /// Also the topics inside collapsed branches.
    pub collapsed: bool,
}

impl Default for ExportContent {
    fn default() -> Self {
        Self {
            notes: true,
            attachments: true,
            tasks: true,
            people: true,
            links: true,
            tags: true,
            collapsed: true,
        }
    }
}

pub struct MarkdownOptions<'a> {
    pub sheets: &'a [SheetId],
    /// Only this topic and its subtree (on the first sheet).
    pub branch: Option<NodeId>,
    pub content: &'a ExportContent,
    /// Folder that attachments are linked from, relative to the Markdown file.
    pub asset_dir: &'a str,
    /// `de` or `en`, for the few fixed words.
    pub locale: &'a str,
}

struct Words {
    due: &'static str,
    start: &'static str,
    priority: &'static str,
    progress: &'static str,
    assignees: &'static str,
    people: &'static str,
    owners: &'static str,
    links: &'static str,
    floating: &'static str,
    status: [&'static str; 5],
}

const DE: Words = Words {
    due: "Fällig",
    start: "Beginn",
    priority: "Priorität",
    progress: "Fortschritt",
    assignees: "Verantwortlich",
    people: "Beteiligte",
    owners: "Verantwortlich",
    links: "Links",
    floating: "Weitere Themen",
    status: ["offen", "in Arbeit", "blockiert", "erledigt", "abgebrochen"],
};

const EN: Words = Words {
    due: "Due",
    start: "Start",
    priority: "Priority",
    progress: "Progress",
    assignees: "Assignees",
    people: "People",
    owners: "Responsible",
    links: "Links",
    floating: "Other topics",
    status: ["open", "in progress", "blocked", "done", "cancelled"],
};

/// Writes the Markdown and returns it with the attachment assets it links to.
pub fn markdown(doc: &Document, opt: &MarkdownOptions) -> (String, BTreeSet<String>) {
    let mut w = Writer {
        doc,
        opt,
        words: if opt.locale.starts_with("de") {
            &DE
        } else {
            &EN
        },
        out: String::new(),
        assets: BTreeSet::new(),
    };
    let sheets: Vec<&Sheet> = opt
        .sheets
        .iter()
        .filter_map(|id| doc.sheets.iter().find(|s| s.id == *id))
        .collect();
    if let (Some(branch), Some(sheet)) = (opt.branch, sheets.first())
        && sheet.nodes.contains_key(&branch)
    {
        w.topic(sheet, branch, 0);
    } else {
        let title = if doc.title.trim().is_empty() {
            None
        } else {
            Some(doc.title.trim())
        };
        let many = sheets.len() > 1;
        if let (Some(t), true) = (title, many) {
            w.line(&format!("# {}", inline(t)));
            w.blank();
        }
        for sheet in sheets {
            let base = if many && title.is_some() { 1 } else { 0 };
            if many {
                w.line(&format!("{} {}", "#".repeat(base + 1), inline(&sheet.name)));
                w.blank();
            }
            let level = if many { base + 1 } else { 0 };
            let (main, floating): (Vec<_>, Vec<_>) =
                sheet.roots.iter().enumerate().partition(|(i, _)| *i == 0);
            for (_, &r) in main {
                w.topic(sheet, r, level);
            }
            if !floating.is_empty() {
                w.line(&format!(
                    "{} {}",
                    "#".repeat((level + 2).min(6)),
                    w.words.floating
                ));
                w.blank();
                for (_, &r) in floating {
                    w.topic(sheet, r, 3.max(level + 3));
                }
            }
        }
    }
    let mut out = w.out.trim_end().to_string();
    out.push('\n');
    (out, w.assets)
}

struct Writer<'a> {
    doc: &'a Document,
    opt: &'a MarkdownOptions<'a>,
    words: &'static Words,
    out: String,
    assets: BTreeSet<String>,
}

/// Levels 0–2 become headings, deeper levels a nested list.
const HEADING_LEVELS: usize = 3;

impl Writer<'_> {
    fn line(&mut self, s: &str) {
        self.out.push_str(s);
        self.out.push('\n');
    }

    fn blank(&mut self) {
        if !self.out.ends_with("\n\n") && !self.out.is_empty() {
            self.out.push('\n');
        }
    }

    fn topic(&mut self, sheet: &Sheet, id: NodeId, level: usize) {
        let Some(n) = sheet.nodes.get(&id) else {
            return;
        };
        let text = inline(&n.text.replace('\n', " "));
        let check = match n.task.as_ref().map(|t| t.status) {
            Some(TaskStatus::Done) if self.opt.content.tasks => "[x] ",
            Some(_) if self.opt.content.tasks => "[ ] ",
            _ => "",
        };
        let indent = if level < HEADING_LEVELS {
            self.blank();
            self.line(&format!("{} {check}{text}", "#".repeat(level + 1)));
            self.blank();
            String::new()
        } else {
            let pad = "  ".repeat(level - HEADING_LEVELS);
            self.line(&format!("{pad}- {check}{text}"));
            format!("{pad}  ")
        };
        self.details(n, &indent, (level < HEADING_LEVELS).then_some(level));
        if self.opt.content.collapsed || !n.collapsed {
            for &c in &n.children {
                self.topic(sheet, c, level + 1);
            }
        }
        if level < HEADING_LEVELS {
            self.blank();
        }
    }

    fn details(&mut self, n: &Node, indent: &str, heading: Option<usize>) {
        let c = self.opt.content;
        let mut lines: Vec<String> = Vec::new();
        if c.tasks
            && let Some(t) = &n.task
        {
            let mut meta = vec![self.words.status[t.status as usize].to_string()];
            if let Some(d) = &t.start {
                meta.push(format!("{}: {d}", self.words.start));
            }
            if let Some(d) = &t.due {
                meta.push(format!("{}: {d}", self.words.due));
            }
            if let Some(p) = t.priority {
                meta.push(format!("{}: {p}", self.words.priority));
            }
            if let Some(p) = t.progress {
                meta.push(format!("{}: {p} %", self.words.progress));
            }
            if !t.assignees.is_empty() {
                meta.push(format!(
                    "{}: {}",
                    self.words.assignees,
                    self.names(&t.assignees)
                ));
            }
            lines.push(format!("*{}*", meta.join(" · ")));
        }
        if c.people && !n.owners.is_empty() {
            lines.push(format!("{}: {}", self.words.owners, self.names(&n.owners)));
        }
        if c.people && !n.people.is_empty() {
            lines.push(format!("{}: {}", self.words.people, self.names(&n.people)));
        }
        if c.tags && !n.tags.is_empty() {
            lines.push(
                n.tags
                    .iter()
                    .map(|t| format!("`#{t}`"))
                    .collect::<Vec<_>>()
                    .join(" "),
            );
        }
        if c.links && !n.links.is_empty() {
            let links: Vec<String> = n
                .links
                .iter()
                .map(|l| match &l.target {
                    LinkTarget::Url { url } => {
                        let title = if l.title.is_empty() { url } else { &l.title };
                        format!("[{}](<{url}>)", inline(title))
                    }
                    LinkTarget::Node { sheet: s, node } => {
                        let target = self
                            .doc
                            .sheets
                            .iter()
                            .find(|x| x.id == *s)
                            .and_then(|x| x.nodes.get(node));
                        let name = target
                            .map(|t| t.text.replace('\n', " "))
                            .unwrap_or_default();
                        format!(
                            "→ {}",
                            inline(if l.title.is_empty() { &name } else { &l.title })
                        )
                    }
                    LinkTarget::Sheet { sheet: s } => {
                        let name = self
                            .doc
                            .sheets
                            .iter()
                            .find(|x| x.id == *s)
                            .map(|x| x.name.clone())
                            .unwrap_or_default();
                        format!(
                            "→ {}",
                            inline(if l.title.is_empty() { &name } else { &l.title })
                        )
                    }
                })
                .collect();
            lines.push(format!("{}: {}", self.words.links, links.join(", ")));
        }
        if c.attachments && !n.attachments.is_empty() {
            for a in &n.attachments {
                self.assets.insert(a.asset.clone());
                let url = format!("{}/{}", self.opt.asset_dir, a.asset);
                let bang = if matches!(a.kind, mindmap_core::AttachmentKind::Image) {
                    "!"
                } else {
                    ""
                };
                lines.push(format!("{bang}[{}](<{url}>)", inline(&a.file_name)));
            }
        }
        // A table becomes a Markdown table. Its rows must follow each other
        // without blank lines, so it is written as one block after the details.
        let mut table_rows: Vec<String> = Vec::new();
        if let Some(t) = &n.table {
            // `inline` already escapes the pipe; a line break would end the row.
            let cell = |s: &String| inline(s).replace('\n', " ");
            let row = |cells: &[String]| {
                format!(
                    "| {} |",
                    cells.iter().map(cell).collect::<Vec<_>>().join(" | ")
                )
            };
            let columns = t.columns();
            // Markdown needs a header line; without a heading row it stays blank.
            let (head, body) = if t.header {
                (t.rows[0].clone(), &t.rows[1..])
            } else {
                (vec![String::new(); columns], &t.rows[..])
            };
            table_rows.push(row(&head));
            table_rows.push(format!("|{}", " --- |".repeat(columns)));
            table_rows.extend(body.iter().map(|r| row(r)));
        }
        let note = n.note.trim();
        let any = !lines.is_empty() || !table_rows.is_empty() || (c.notes && !note.is_empty());
        if !any {
            return;
        }
        if heading.is_none() {
            // A blank line, then indented paragraphs: they stay inside the list item.
            self.out.push('\n');
        }
        for l in lines {
            self.line(&format!("{indent}{l}"));
            self.out.push('\n');
        }
        if !table_rows.is_empty() {
            for r in &table_rows {
                self.line(&format!("{indent}{r}"));
            }
            self.out.push('\n');
        }
        if c.notes && !note.is_empty() {
            for l in note.lines() {
                let l = format!("{indent}{}", nest_heading(l, heading));
                self.line(l.trim_end());
            }
            self.blank();
        }
    }

    fn names(&self, ids: &[mindmap_core::PersonId]) -> String {
        ids.iter()
            .filter_map(|id| self.doc.people.get(id))
            .map(|p| {
                if p.role.is_empty() {
                    p.name.clone()
                } else {
                    format!("{} ({})", p.name, p.role)
                }
            })
            .collect::<Vec<_>>()
            .join(", ")
    }
}

/// Headings in a note sit below the topic's own heading; inside a list
/// (where headings are not allowed) they become bold lines.
fn nest_heading(line: &str, topic_level: Option<usize>) -> String {
    let hashes = line.len() - line.trim_start_matches('#').len();
    let rest = &line[hashes..];
    if hashes == 0 || hashes > 6 || !rest.starts_with(' ') {
        return line.to_string();
    }
    match topic_level {
        Some(level) => format!("{}{rest}", "#".repeat((hashes + level + 1).min(6))),
        None => format!("**{}**", rest.trim()),
    }
}

/// Escapes characters that would start Markdown syntax inside a line.
fn inline(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        if matches!(
            ch,
            '\\' | '*' | '_' | '[' | ']' | '`' | '<' | '>' | '#' | '|'
        ) {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn note_headings_are_nested_below_the_topic() {
        assert_eq!(nest_heading("# Ziele", Some(1)), "### Ziele");
        assert_eq!(nest_heading("## Ziele", Some(5)), "###### Ziele");
        assert_eq!(nest_heading("# Ziele", None), "**Ziele**");
        assert_eq!(nest_heading("#hashtag", Some(0)), "#hashtag");
    }

    #[test]
    fn escapes_markdown_syntax() {
        assert_eq!(inline("a*b_[c]"), "a\\*b\\_\\[c\\]");
    }
}
