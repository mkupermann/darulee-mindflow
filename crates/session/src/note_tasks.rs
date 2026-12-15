//! Tasks written in notes: a Markdown checkbox line is a task, and what the
//! task needs to know stands in the line, readable in any editor:
//!
//! ```text
//! - [ ] Angebot einholen @Anna #einkauf !2 +Hausbau ~Finanzen 🛫 2026-12-10 📅 2026-12-18
//! ```
//!
//! The mark in the box is the status (` ` open, `/` in progress, `!` blocked,
//! `x` done, `-` cancelled). `@` names a responsible person, `#` a tag, `!1`
//! to `!9` the priority, `+` the project, `~` the subject, 🛫 the start, 📅
//! the due day and ✅ the day it was done. A name with spaces stands in
//! brackets: `+[Haus am See]`. The dates follow the convention of the
//! Obsidian Tasks plugin, so such notes read the same there.

use mindmap_core::TaskStatus;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// What a task line says.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize, TS)]
#[ts(export, rename = "NoteTaskFields")]
pub struct Fields {
    pub text: String,
    pub status: TaskStatus,
    /// 1 (highest) to 9.
    pub priority: Option<u8>,
    /// Calendar dates as `YYYY-MM-DD`.
    pub start: Option<String>,
    pub due: Option<String>,
    pub completed: Option<String>,
    /// Names of the responsible people, as written.
    pub people: Vec<String>,
    pub tags: Vec<String>,
    /// Empty for none.
    pub project: String,
    pub subject: String,
}

/// A task in a note of the folder.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct NoteTask {
    /// The note, as the folder names it.
    pub note: String,
    /// The line in the note, counted from 0.
    pub line: usize,
    /// The line as it stands, to tell whether the note changed since.
    pub raw: String,
    pub fields: Fields,
    /// The line of the task this one is a subtask of: the nearest task
    /// above it in the list with less indent.
    pub parent: Option<usize>,
}

fn mark_of(status: TaskStatus) -> char {
    match status {
        TaskStatus::Open => ' ',
        TaskStatus::InProgress => '/',
        TaskStatus::Blocked => '!',
        TaskStatus::Done => 'x',
        TaskStatus::Cancelled => '-',
    }
}

/// Splits a list item with a box into what stands before the box (indent and
/// bullet), the mark and the rest.
fn split(line: &str) -> Option<(&str, char, &str)> {
    let body = line.trim_start();
    let indent = line.len() - body.len();
    let bullet = if body.starts_with(['-', '*', '+']) {
        1
    } else {
        let digits = body.chars().take_while(char::is_ascii_digit).count();
        if digits == 0 || !body[digits..].starts_with(['.', ')']) {
            return None;
        }
        digits + 1
    };
    let after = &body[bullet..];
    let gap = after.len() - after.trim_start().len();
    if gap == 0 {
        return None;
    }
    let boxed = &after[gap..];
    let mut chars = boxed.chars();
    let (open, mark, close) = (chars.next()?, chars.next()?, chars.next()?);
    if open != '[' || close != ']' {
        return None;
    }
    let rest = chars.as_str();
    if !rest.is_empty() && !rest.starts_with(char::is_whitespace) {
        return None;
    }
    Some((&line[..indent + bullet + gap], mark, rest.trim()))
}

fn is_date(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let num = |r: std::ops::Range<usize>| s[r].parse::<u32>().ok();
    let (Some(y), Some(m), Some(d)) = (num(0..4), num(5..7), num(8..10)) else {
        return false;
    };
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    let days = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return false,
    };
    (1..=days).contains(&d)
}

/// The words of a line; a bracketed name after a sign (`+[Haus am See]`) is
/// one word.
fn words(rest: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut at = 0;
    while at < rest.len() {
        let tail = &rest[at..];
        let start = tail.len() - tail.trim_start().len();
        let tail = &tail[start..];
        if tail.is_empty() {
            break;
        }
        let bracketed = tail.starts_with("@[") || tail.starts_with("+[") || tail.starts_with("~[");
        let len = match (bracketed, tail.find(']')) {
            (true, Some(close))
                if !tail[..close].contains('\n')
                    && tail[close + 1..]
                        .chars()
                        .next()
                        .is_none_or(char::is_whitespace) =>
            {
                close + 1
            }
            _ => tail.find(char::is_whitespace).unwrap_or(tail.len()),
        };
        out.push(&tail[..len]);
        at += start + len;
    }
    out
}

/// The name a sign introduces: `+Hausbau` or `+[Haus am See]`. It begins
/// with a letter, so "+49" and a lone sign stay text.
fn name_after(word: &str, sign: char) -> Option<&str> {
    let name = word.strip_prefix(sign)?;
    let name = name
        .strip_prefix('[')
        .and_then(|n| n.strip_suffix(']'))
        .map_or(name, str::trim);
    name.chars()
        .next()
        .is_some_and(char::is_alphabetic)
        .then_some(name)
}

/// Reads a line as a task; `None` when it is no list item with a box and a text.
pub fn parse_line(line: &str) -> Option<Fields> {
    let (_, mark, rest) = split(line)?;
    let mut f = Fields {
        status: match mark {
            'x' | 'X' => TaskStatus::Done,
            '/' => TaskStatus::InProgress,
            '!' => TaskStatus::Blocked,
            '-' => TaskStatus::Cancelled,
            _ => TaskStatus::Open,
        },
        ..Fields::default()
    };
    let all = words(rest);
    let mut text: Vec<&str> = Vec::new();
    let mut i = 0;
    while i < all.len() {
        let w = all[i];
        let date = |f: &mut Option<String>| -> bool {
            match all.get(i + 1) {
                Some(d) if is_date(d) => {
                    *f = Some((*d).to_string());
                    true
                }
                _ => false,
            }
        };
        let taken = match w {
            "📅" => date(&mut f.due),
            "🛫" => date(&mut f.start),
            "✅" => date(&mut f.completed),
            _ => false,
        };
        if taken {
            i += 2;
            continue;
        }
        if let Some(name) = name_after(w, '@') {
            f.people.push(name.to_string());
        } else if let Some(name) = name_after(w, '+') {
            f.project = name.to_string();
        } else if let Some(name) = name_after(w, '~') {
            f.subject = name.to_string();
        } else if let Some(tag) = w
            .strip_prefix('#')
            .filter(|t| t.chars().next().is_some_and(char::is_alphanumeric) && !t.contains('#'))
        {
            if !f.tags.iter().any(|t| t == tag) {
                f.tags.push(tag.to_string());
            }
        } else if let Some(p) = w
            .strip_prefix('!')
            .filter(|p| p.len() == 1)
            .and_then(|p| p.parse::<u8>().ok())
            .filter(|p| (1..=9).contains(p))
        {
            f.priority = Some(p);
        } else {
            text.push(w);
        }
        i += 1;
    }
    f.text = text.join(" ");
    (!f.text.is_empty()).then_some(f)
}

fn named(sign: char, name: &str) -> String {
    if name.contains(char::is_whitespace) {
        format!("{sign}[{name}]")
    } else {
        format!("{sign}{name}")
    }
}

/// Writes the task as a line. Indent and bullet come from `old`; a line that
/// was no list item becomes one.
pub fn format_line(old: &str, f: &Fields) -> String {
    let lead = match split(old) {
        Some((lead, _, _)) => lead.to_string(),
        None => {
            let indent = &old[..old.len() - old.trim_start().len()];
            format!("{indent}- ")
        }
    };
    let mut out = format!("{lead}[{}] {}", mark_of(f.status), f.text.trim());
    for p in &f.people {
        out.push(' ');
        out.push_str(&named('@', p));
    }
    for t in &f.tags {
        out.push_str(&format!(" #{t}"));
    }
    if let Some(p) = f.priority {
        out.push_str(&format!(" !{p}"));
    }
    if !f.project.is_empty() {
        out.push(' ');
        out.push_str(&named('+', &f.project));
    }
    if !f.subject.is_empty() {
        out.push(' ');
        out.push_str(&named('~', &f.subject));
    }
    for (sign, date) in [("🛫", &f.start), ("📅", &f.due), ("✅", &f.completed)] {
        if let Some(d) = date {
            out.push_str(&format!(" {sign} {d}"));
        }
    }
    out
}

/// Why a task cannot be written as a line; `None` when it can.
pub fn problem(f: &Fields) -> Option<&'static str> {
    let one_word = |s: &str| !s.is_empty() && !s.contains(char::is_whitespace);
    let name = |s: &str| {
        s.trim() == s
            && !s.contains(['\n', '[', ']'])
            && s.chars().next().is_some_and(char::is_alphabetic)
    };
    if f.text.trim().is_empty() || f.text.contains('\n') {
        Some("a task needs a text on one line")
    } else if parse_line(&format!("- [ ] {}", f.text.trim()))
        .is_none_or(|p| p.text != f.text.trim())
    {
        Some("the text of a task must not contain marks such as @name, #tag or +project")
    } else if f.priority.is_some_and(|p| !(1..=9).contains(&p)) {
        Some("priority must be 1 to 9")
    } else if [&f.start, &f.due, &f.completed]
        .into_iter()
        .flatten()
        .any(|d| !is_date(d))
    {
        Some("dates must be YYYY-MM-DD")
    } else if !f.people.iter().all(|p| name(p)) {
        Some("a person needs a name that begins with a letter")
    } else if !f.tags.iter().all(|t| one_word(t) && !t.contains('#')) {
        Some("a tag is one word")
    } else if [&f.project, &f.subject]
        .into_iter()
        .any(|n| !n.is_empty() && !name(n))
    {
        Some("project and subject begin with a letter")
    } else {
        None
    }
}

/// How far a line is indented; a tab counts as four.
pub fn indent_of(line: &str) -> usize {
    line.chars()
        .take_while(|c| *c == ' ' || *c == '\t')
        .map(|c| if c == '\t' { 4 } else { 1 })
        .sum()
}

fn is_list_item(trimmed: &str) -> bool {
    let after_number = trimmed.trim_start_matches(|c: char| c.is_ascii_digit());
    ["- ", "* ", "+ "].iter().any(|b| trimmed.starts_with(b))
        || (after_number.len() < trimmed.len()
            && (after_number.starts_with(". ") || after_number.starts_with(") ")))
}

/// The tasks of a note's text with the line of the task each belongs to.
/// A task is a subtask of the nearest task above it in the same list with
/// less indent; a paragraph or heading ends the list.
pub fn tasks_with_parents(text: &str) -> Vec<(usize, Fields, Option<usize>)> {
    let mut out = Vec::new();
    let mut fenced = false;
    // The list items the current line lies under: indent and, for a task, its line.
    let mut above: Vec<(usize, Option<usize>)> = Vec::new();
    for (i, line) in text.lines().enumerate() {
        let t = line.trim_start();
        if t.starts_with("```") || t.starts_with("~~~") {
            fenced = !fenced;
            continue;
        }
        if fenced || t.is_empty() {
            continue;
        }
        let indent = indent_of(line);
        if !is_list_item(t) {
            // Text continuing an item stays inside the list; text at the margin ends it.
            if indent == 0 {
                above.clear();
            }
            continue;
        }
        while above.last().is_some_and(|(d, _)| *d >= indent) {
            above.pop();
        }
        let task = parse_line(line);
        if let Some(f) = task {
            let parent = above.iter().rev().find_map(|(_, l)| *l);
            out.push((i, f, parent));
            above.push((indent, Some(i)));
        } else {
            above.push((indent, None));
        }
    }
    out
}

/// The tasks of a note's text with their line numbers; lines in fenced code
/// are no tasks.
pub fn tasks_in(text: &str) -> Vec<(usize, Fields)> {
    let mut out = Vec::new();
    let mut fenced = false;
    for (i, line) in text.lines().enumerate() {
        let t = line.trim_start();
        if t.starts_with("```") || t.starts_with("~~~") {
            fenced = !fenced;
        } else if !fenced && let Some(f) = parse_line(line) {
            out.push((i, f));
        }
    }
    out
}
