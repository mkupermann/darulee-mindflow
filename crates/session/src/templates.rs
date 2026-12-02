//! Document templates offered when creating a new document.

use mindmap_core::{
    Document, Node, NodeId, Point, Sheet, SheetId, SheetKind, Style, Task, TaskStatus,
    validate_document,
};
use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct DocumentTemplateInfo {
    pub id: String,
    pub name_de: String,
    pub name_en: String,
}

pub const KINDS: [(&str, &str, &str); 5] = [
    ("blank", "Leere Mindmap", "Blank mind map"),
    ("brainstorming", "Brainstorming", "Brainstorming"),
    ("project_plan", "Projektplan", "Project plan"),
    ("meeting_notes", "Besprechungsnotiz", "Meeting notes"),
    ("swot", "SWOT-Analyse", "SWOT analysis"),
];

pub fn list() -> Vec<DocumentTemplateInfo> {
    KINDS
        .iter()
        .map(|(id, de, en)| DocumentTemplateInfo {
            id: (*id).into(),
            name_de: (*de).into(),
            name_en: (*en).into(),
        })
        .collect()
}

struct Builder {
    sheet: Sheet,
    de: bool,
}

impl Builder {
    fn new(sheet_name: &str, de: bool) -> Self {
        Self {
            sheet: Sheet::new(SheetId::new(), sheet_name, SheetKind::Mindmap),
            de,
        }
    }

    fn t<'a>(&self, de: &'a str, en: &'a str) -> &'a str {
        if self.de { de } else { en }
    }

    fn add(&mut self, parent: Option<NodeId>, text: &str, x: f64, y: f64) -> NodeId {
        let id = NodeId::new();
        self.sheet
            .nodes
            .insert(id, Node::new(id, parent, text, Point::new(x, y)));
        match parent {
            Some(p) => self
                .sheet
                .nodes
                .get_mut(&p)
                .expect("parent exists")
                .children
                .push(id),
            None => self.sheet.roots.push(id),
        }
        id
    }

    /// Main branches split right and left, with subtopics further out.
    fn branches(&mut self, root: NodeId, items: &[(&str, &[&str])]) -> Vec<NodeId> {
        let right = items.len().div_ceil(2);
        let mut ids = Vec::new();
        for side in [1.0, -1.0] {
            let group: Vec<_> = if side > 0.0 {
                items[..right].iter().collect()
            } else {
                items[right..].iter().collect()
            };
            let heights: Vec<f64> = group
                .iter()
                .map(|(_, subs)| (subs.len().max(1) as f64) * 38.0 + 24.0)
                .collect();
            let total: f64 = heights.iter().sum();
            let mut y = -total / 2.0;
            for ((text, subs), h) in group.into_iter().zip(heights) {
                let cy = y + h / 2.0;
                let main = self.add(Some(root), text, side * 260.0, cy);
                let mut sy = cy - (subs.len() as f64 - 1.0) * 19.0;
                for sub in *subs {
                    self.add(Some(main), sub, side * 470.0, sy);
                    sy += 38.0;
                }
                ids.push(main);
                y += h;
            }
        }
        ids
    }

    fn task(&mut self, id: NodeId, status: TaskStatus, due: Option<&str>) {
        self.sheet.nodes.get_mut(&id).expect("node exists").task = Some(Task {
            status,
            due: due.map(String::from),
            ..Task::default()
        });
    }
}

/// A new document of the given kind with texts in German (`de`) or English.
pub fn build(
    kind: &str,
    title: &str,
    sheet_name: &str,
    root_text: &str,
    de: bool,
) -> Option<Document> {
    let mut b = Builder::new(sheet_name, de);
    let mut theme = "classic";
    match kind {
        "blank" => {
            b.add(None, root_text, 0.0, 0.0);
        }
        "brainstorming" => {
            theme = "pastel";
            let root = b.add(None, b.t("Unsere Idee", "Our idea"), 0.0, 0.0);
            let idea = b.t("Gedanke", "Thought");
            let items: Vec<(String, Vec<&str>)> =
                (1..=6).map(|i| (format!("{idea} {i}"), vec![])).collect();
            let refs: Vec<(&str, &[&str])> = items
                .iter()
                .map(|(t, s)| (t.as_str(), s.as_slice()))
                .collect();
            b.branches(root, &refs);
        }
        "project_plan" => {
            let root = b.add(None, b.t("Projekt", "Project"), 0.0, 0.0);
            let goals = [b.t("Ziel 1", "Goal 1"), b.t("Ziel 2", "Goal 2")];
            let milestones = [
                b.t("Konzept", "Concept"),
                b.t("Umsetzung", "Delivery"),
                b.t("Abnahme", "Acceptance"),
            ];
            let team = [
                b.t("Auftraggeber", "Sponsor"),
                b.t("Projektleitung", "Project lead"),
            ];
            let risks = [b.t("Risiko 1", "Risk 1")];
            let budget = [b.t("Personal", "Staff"), b.t("Sachkosten", "Materials")];
            let mains = b.branches(
                root,
                &[
                    (b.t("Ziele", "Goals"), &goals),
                    (b.t("Meilensteine", "Milestones"), &milestones),
                    (b.t("Team", "Team"), &team),
                    (b.t("Risiken", "Risks"), &risks),
                    (b.t("Budget", "Budget"), &budget),
                ],
            );
            let ms: Vec<NodeId> = b.sheet.nodes[&mains[1]].children.clone();
            for (id, due) in ms
                .into_iter()
                .zip(["2027-01-31", "2027-04-30", "2027-06-30"])
            {
                b.task(id, TaskStatus::Open, Some(due));
            }
        }
        "meeting_notes" => {
            let root = b.add(None, b.t("Besprechung", "Meeting"), 0.0, 0.0);
            let agenda = [b.t("Punkt 1", "Item 1"), b.t("Punkt 2", "Item 2")];
            let actions = [b.t("Aufgabe 1", "Action 1"), b.t("Aufgabe 2", "Action 2")];
            let mains = b.branches(
                root,
                &[
                    (b.t("Teilnehmende", "Attendees"), &[]),
                    (b.t("Agenda", "Agenda"), &agenda),
                    (b.t("Entscheidungen", "Decisions"), &[]),
                    (b.t("Aufgaben", "Action items"), &actions),
                ],
            );
            let todo: Vec<NodeId> = b.sheet.nodes[&mains[3]].children.clone();
            for id in todo {
                b.task(id, TaskStatus::Open, None);
            }
        }
        "swot" => {
            let root = b.add(None, b.t("SWOT-Analyse", "SWOT analysis"), 0.0, 0.0);
            let quadrants = [
                (b.t("Stärken", "Strengths"), 300.0, -120.0, "#2f9e44"),
                (b.t("Schwächen", "Weaknesses"), -300.0, -120.0, "#e03131"),
                (b.t("Chancen", "Opportunities"), 300.0, 120.0, "#1c7ed6"),
                (b.t("Risiken", "Threats"), -300.0, 120.0, "#f08c00"),
            ];
            for (text, x, y, color) in quadrants {
                let id = b.add(Some(root), text, x, y);
                let node = b.sheet.nodes.get_mut(&id).expect("just added");
                node.style = Style {
                    min_width: Some(180.0),
                    border_color: Some(mindmap_core::Color::hex(color)),
                    line_color: Some(mindmap_core::Color::hex(color)),
                    fill: Some(mindmap_core::Fill::Solid {
                        color: mindmap_core::Color(format!("{color}22")),
                    }),
                    ..Style::default()
                };
            }
        }
        _ => return None,
    }
    let mut sheet = b.sheet;
    sheet.layout = if kind == "swot" {
        mindmap_core::LayoutKind::Free
    } else {
        mindmap_core::LayoutKind::Mindmap
    };
    let mut doc = Document::new(title, sheet);
    doc.theme = theme.into();
    debug_assert!(validate_document(&doc).is_ok());
    Some(doc)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_template_builds_a_valid_document() {
        for (kind, _, _) in KINDS {
            for de in [true, false] {
                let doc = build(kind, "", "S", "Root", de).expect(kind);
                validate_document(&doc).unwrap_or_else(|e| panic!("{kind}: {e}"));
                assert!(!doc.sheets[0].nodes.is_empty());
            }
        }
        assert!(build("nope", "", "", "", true).is_none());
    }
}
