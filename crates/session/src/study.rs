//! Learning material derived from a map: which cards exist, what they ask,
//! and how well each topic is known.

use std::collections::BTreeMap;

use mindmap_core::learn::{Mastery, Review, day_number, mastery};
use mindmap_core::{Card, Document, Node, NodeId, Sheet, SheetId};
use serde::Serialize;
use ts_rs::TS;

use crate::vault::Vault;

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct StudyCard {
    pub sheet: SheetId,
    pub node: NodeId,
    /// Key of the repetition state on the topic: `topic`, `children`, `gap:<n>` or `own:<id>`.
    pub card: String,
    /// `topic` (what do you know), `children` (which subtopics, in order), `gap`, `own`.
    pub kind: String,
    /// Where the topic sits: `Root › Main › Topic`.
    pub path: String,
    pub front: String,
    pub back: String,
    pub review: Option<Review>,
    /// `new`, `due` or `later`.
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ProposedCard {
    pub sheet: SheetId,
    pub node: NodeId,
    pub topic: String,
    pub card: Card,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Study {
    pub cards: Vec<StudyCard>,
    /// Weakest state of the cards of each topic that has cards.
    pub mastery: BTreeMap<NodeId, Mastery>,
    /// Cards suggested by an assistant, waiting to be accepted.
    pub proposed: Vec<ProposedCard>,
}

struct Words {
    know: &'static str,
    children: &'static str,
    gap: &'static str,
}

const DE: Words = Words {
    know: "Was weißt du über „{}“?",
    children: "Welche Unterthemen hat „{}“, in dieser Reihenfolge?",
    gap: "Was fehlt?",
};
const EN: Words = Words {
    know: "What do you know about \"{}\"?",
    children: "Which subtopics does \"{}\" have, in this order?",
    gap: "What is missing?",
};

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The `==marked==` parts of a text: (start, end) byte ranges of the inner text.
pub fn gaps(text: &str) -> Vec<(usize, usize)> {
    let mut out = Vec::new();
    let mut from = 0;
    while let Some(i) = text[from..].find("==") {
        let start = from + i + 2;
        let Some(len) = text[start..].find("==") else {
            break;
        };
        let inner = &text[start..start + len];
        if !inner.trim().is_empty() && !inner.contains('\n') {
            out.push((start, start + len));
        }
        from = start + len + 2;
    }
    out
}

/// `text` with the marks removed and the gap number `hide` (all if `None`) replaced by `[ … ]`.
pub fn blank(text: &str, hide: Option<usize>) -> String {
    let mut out = String::new();
    let mut at = 0;
    for (i, (s, e)) in gaps(text).into_iter().enumerate() {
        out.push_str(&text[at..s - 2]);
        if hide.is_none_or(|h| h == i) {
            out.push_str("[ … ]");
        } else {
            out.push_str(&text[s..e]);
        }
        at = e + 2;
    }
    out.push_str(&text[at..]);
    out
}

/// The paragraph (lines without a blank line between) around a byte position.
fn paragraph(text: &str, pos: usize) -> (usize, usize) {
    let start = text[..pos].rfind("\n\n").map_or(0, |i| i + 2);
    let end = text[pos..].find("\n\n").map_or(text.len(), |i| pos + i);
    (start, end)
}

fn path(sheet: &Sheet, id: NodeId) -> String {
    let mut parts = Vec::new();
    let mut cur = Some(id);
    while let Some(c) = cur {
        let Some(n) = sheet.nodes.get(&c) else { break };
        parts.push(one_line(&n.text));
        cur = n.parent;
    }
    parts.reverse();
    parts.join(" › ")
}

/// The whole note of a topic: its own note and its note file.
pub fn note_text(n: &Node, vault: Option<&Vault>) -> String {
    let file = n
        .note_ref
        .as_deref()
        .and_then(|r| vault.and_then(|v| v.read(r).ok()))
        .unwrap_or_default();
    match (n.note.trim().is_empty(), file.trim().is_empty()) {
        (true, _) => file.trim().to_string(),
        (false, true) => n.note.trim().to_string(),
        (false, false) => format!("{}\n\n{}", n.note.trim(), file.trim()),
    }
}

/// All cards of the document (or one sheet, or one branch), with their state on `today`.
pub fn study(
    doc: &Document,
    vault: Option<&Vault>,
    today: &str,
    locale: &str,
    only_sheet: Option<SheetId>,
    branch: Option<NodeId>,
) -> Study {
    let w = if locale.starts_with("de") { &DE } else { &EN };
    let now = day_number(today).unwrap_or(0);
    let mut out = Study {
        cards: Vec::new(),
        mastery: BTreeMap::new(),
        proposed: Vec::new(),
    };
    for sheet in doc
        .sheets
        .iter()
        .filter(|s| only_sheet.is_none_or(|o| o == s.id))
    {
        // Walk top-down; `studied` is inherited from the ancestors.
        let mut stack: Vec<(NodeId, bool, bool)> = sheet
            .roots
            .iter()
            .rev()
            .map(|r| (*r, false, branch.is_none()))
            .collect();
        while let Some((id, inherited, in_branch)) = stack.pop() {
            let Some(n) = sheet.nodes.get(&id) else {
                continue;
            };
            let studied = inherited || n.study;
            let in_branch = in_branch || branch == Some(id);
            for c in n.children.iter().rev() {
                stack.push((*c, studied, in_branch));
            }
            if !in_branch {
                continue;
            }
            let topic = one_line(&n.text);
            for c in n.cards.iter().filter(|c| c.proposed) {
                out.proposed.push(ProposedCard {
                    sheet: sheet.id,
                    node: id,
                    topic: topic.clone(),
                    card: c.clone(),
                });
            }
            if !studied {
                continue;
            }
            let p = path(sheet, id);
            let mut add = |card: String, kind: &str, front: String, back: String| {
                let review = n.reviews.get(&card).cloned();
                let status = match &review {
                    None => "new",
                    Some(r) if day_number(&r.due).is_none_or(|d| d <= now) => "due",
                    Some(_) => "later",
                };
                let m = mastery(review.as_ref());
                out.mastery
                    .entry(id)
                    .and_modify(|x| *x = (*x).min(m))
                    .or_insert(m);
                out.cards.push(StudyCard {
                    sheet: sheet.id,
                    node: id,
                    card,
                    kind: kind.into(),
                    path: p.clone(),
                    front,
                    back,
                    review,
                    status: status.into(),
                });
            };
            let note = note_text(n, vault);
            if !note.is_empty() {
                add(
                    "topic".into(),
                    "topic",
                    w.know.replace("{}", &topic),
                    blank_none(&note),
                );
                for (i, (s, e)) in gaps(&note).into_iter().enumerate() {
                    let (ps, pe) = paragraph(&note, s);
                    // Number of this gap within its paragraph.
                    let local = gaps(&note[ps..pe])
                        .iter()
                        .position(|(ls, _)| ps + ls == s)
                        .unwrap_or(0);
                    add(
                        format!("gap:{i}"),
                        "gap",
                        format!("{}\n\n{}", w.gap, blank(&note[ps..pe], Some(local))),
                        note[s..e].to_string(),
                    );
                }
            }
            if n.children.len() >= 2 {
                let list: Vec<String> = n
                    .children
                    .iter()
                    .filter_map(|c| sheet.nodes.get(c))
                    .enumerate()
                    .map(|(i, c)| format!("{}. {}", i + 1, one_line(&c.text)))
                    .collect();
                add(
                    "children".into(),
                    "children",
                    w.children.replace("{}", &topic),
                    list.join("\n"),
                );
            }
            for c in n.cards.iter().filter(|c| !c.proposed) {
                let found = gaps(&c.front);
                if c.back.trim().is_empty() && !found.is_empty() {
                    let answers: Vec<&str> = found.iter().map(|(s, e)| &c.front[*s..*e]).collect();
                    add(
                        format!("own:{}", c.id),
                        "own",
                        blank(&c.front, None),
                        answers.join(" · "),
                    );
                } else {
                    add(
                        format!("own:{}", c.id),
                        "own",
                        c.front.clone(),
                        c.back.clone(),
                    );
                }
            }
        }
    }
    out
}

/// A text with its gap marks removed (answers shown).
fn blank_none(text: &str) -> String {
    blank(text, Some(usize::MAX))
}

/// Tab-separated text that Anki imports (File → Import): front, back, tags.
pub fn anki(cards: &[StudyCard], deck: &str) -> String {
    let cell = |s: &str| {
        s.replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
            .replace('\t', " ")
            .replace("\r\n", "\n")
            .replace('\n', "<br>")
    };
    let mut out = String::from("#separator:tab\n#html:true\n#notetype:Basic\n");
    out.push_str(&format!(
        "#deck:{}\n#tags column:3\n",
        deck.replace(['\n', '\t'], " ")
    ));
    for c in cards {
        let front = format!("<small>{}</small><br>{}", cell(&c.path), cell(&c.front));
        out.push_str(&format!("{front}\t{}\t{}\n", cell(&c.back), c.kind));
    }
    out
}
