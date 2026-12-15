//! Document templates offered when creating a new document.

use mindmap_core::{
    Document, Edge, EdgeId, Node, NodeId, Person, PersonId, Point, Sheet, SheetId, SheetKind,
    Style, Task, TaskStatus, validate_document,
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

pub const KINDS: [(&str, &str, &str); 9] = [
    ("blank", "Leere Mindmap", "Blank mind map"),
    ("brainstorming", "Brainstorming", "Brainstorming"),
    ("project_plan", "Projektplan", "Project plan"),
    ("meeting_notes", "Besprechungsnotiz", "Meeting notes"),
    ("swot", "SWOT-Analyse", "SWOT analysis"),
    ("kanban", "Kanban-Board", "Kanban board"),
    ("bpmn_process", "BPMN-Prozess", "BPMN process"),
    (
        "archimate_layers",
        "ArchiMate-Schichtensicht",
        "ArchiMate layered view",
    ),
    (
        "sipoc_etvx",
        "Prozess-Template SIPOC-R / ETVX",
        "Process template SIPOC-R / ETVX",
    ),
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

/// A diagram sheet under construction: elements by notation type, placed by hand.
struct Diagram {
    sheet: Sheet,
}

impl Diagram {
    /// Diagram sheets are plain white with a dot grid to align to.
    fn new(name: &str, kind: SheetKind) -> Self {
        let mut sheet = Sheet::new(SheetId::new(), name, kind);
        sheet.style = Style {
            fill: Some(mindmap_core::Fill::Solid {
                color: mindmap_core::Color::hex("#ffffffff"),
            }),
            grid: Some(mindmap_core::GridKind::Dots),
            grid_spacing: Some(10.0),
            snap_to_grid: Some(true),
            ..Style::default()
        };
        Self { sheet }
    }

    /// Adds an element in its standard size, or in `size` (pools, lanes, groups).
    fn el(&mut self, kind: &str, text: &str, x: f64, y: f64, size: Option<(f64, f64)>) -> NodeId {
        let info = mindmap_notation::element(kind).expect("template uses catalog types");
        let id = NodeId::new();
        let mut node = Node::new(id, None, text, Point::new(x, y));
        node.kind = Some(kind.into());
        let (w, h) = size.unwrap_or((info.width, info.height));
        node.size = Some(Point::new(w, h));
        self.sheet.nodes.insert(id, node);
        self.sheet.roots.push(id);
        id
    }

    fn link(&mut self, kind: &str, source: NodeId, target: NodeId, label: &str) {
        let id = EdgeId::new();
        let mut edge = Edge::new(id, source, target, label);
        edge.kind = Some(kind.into());
        self.sheet.edges.insert(id, edge);
    }
}

/// A small order process in one pool with two lanes: enough to show how
/// events, tasks, a gateway and sequence flows go together.
fn bpmn_process(name: &str, de: bool) -> Sheet {
    let t = |d: &'static str, e: &'static str| if de { d } else { e };
    let mut d = Diagram::new(name, SheetKind::Bpmn);
    // Containers first: they are drawn behind the flow elements.
    d.el(
        "bpmn.pool",
        t("Unternehmen", "Company"),
        0.0,
        0.0,
        Some((900.0, 360.0)),
    );
    d.el(
        "bpmn.lane",
        t("Vertrieb", "Sales"),
        15.0,
        -90.0,
        Some((870.0, 180.0)),
    );
    d.el(
        "bpmn.lane",
        t("Lager", "Warehouse"),
        15.0,
        90.0,
        Some((870.0, 180.0)),
    );
    let start = d.el(
        "bpmn.start",
        t("Bestellung\neingegangen", "Order\nreceived"),
        -340.0,
        -90.0,
        None,
    );
    let check = d.el(
        "bpmn.task.user",
        t("Bestellung prüfen", "Check order"),
        -220.0,
        -90.0,
        None,
    );
    let ok = d.el(
        "bpmn.gateway.exclusive",
        t("Lieferbar?", "In stock?"),
        -90.0,
        -90.0,
        None,
    );
    let pick = d.el(
        "bpmn.task.manual",
        t("Ware kommissionieren", "Pick goods"),
        40.0,
        90.0,
        None,
    );
    let ship = d.el(
        "bpmn.task.service",
        t("Versand anstoßen", "Start shipping"),
        190.0,
        90.0,
        None,
    );
    let done = d.el(
        "bpmn.end",
        t("Bestellung erledigt", "Order completed"),
        330.0,
        90.0,
        None,
    );
    let refuse = d.el(
        "bpmn.task.send",
        t("Absage senden", "Send refusal"),
        40.0,
        -90.0,
        None,
    );
    let refused = d.el(
        "bpmn.end",
        t("Bestellung abgelehnt", "Order refused"),
        190.0,
        -90.0,
        None,
    );
    let flow = "bpmn.sequence_flow";
    d.link(flow, start, check, "");
    d.link(flow, check, ok, "");
    d.link(flow, ok, pick, t("ja", "yes"));
    d.link(flow, pick, ship, "");
    d.link(flow, ship, done, "");
    d.link(flow, ok, refuse, t("nein", "no"));
    d.link(flow, refuse, refused, "");
    d.sheet
}

/// Business, application and technology layer below each other, with the
/// relationships that carry a layered view: serving upwards, realization.
fn archimate_layers(name: &str, de: bool) -> Sheet {
    let t = |d: &'static str, e: &'static str| if de { d } else { e };
    let mut d = Diagram::new(name, SheetKind::Archimate);
    let group = Some((640.0, 150.0));
    d.el(
        "archimate.Grouping",
        t("Geschäft", "Business"),
        0.0,
        -190.0,
        group,
    );
    d.el(
        "archimate.Grouping",
        t("Anwendung", "Application"),
        0.0,
        0.0,
        group,
    );
    d.el(
        "archimate.Grouping",
        t("Technologie", "Technology"),
        0.0,
        190.0,
        group,
    );
    // Each row reads from right to left: what realizes, the service, who is served.
    let actor = d.el(
        "archimate.BusinessActor",
        t("Kunde", "Customer"),
        -200.0,
        -180.0,
        None,
    );
    let b_service = d.el(
        "archimate.BusinessService",
        t("Bestellservice", "Ordering service"),
        0.0,
        -180.0,
        None,
    );
    let process = d.el(
        "archimate.BusinessProcess",
        t("Auftrag abwickeln", "Handle order"),
        200.0,
        -180.0,
        None,
    );
    let data = d.el(
        "archimate.DataObject",
        t("Auftrag", "Order"),
        -200.0,
        10.0,
        None,
    );
    let component = d.el(
        "archimate.ApplicationComponent",
        t("Shop-System", "Shop system"),
        0.0,
        10.0,
        None,
    );
    let a_service = d.el(
        "archimate.ApplicationService",
        t("Auftragsverwaltung", "Order management"),
        200.0,
        10.0,
        None,
    );
    let t_service = d.el(
        "archimate.TechnologyService",
        t("Datenbankdienst", "Database service"),
        0.0,
        200.0,
        None,
    );
    let node = d.el(
        "archimate.Node",
        t("Anwendungsserver", "Application server"),
        200.0,
        200.0,
        None,
    );
    d.link("archimate.Serving", b_service, actor, "");
    d.link("archimate.Realization", process, b_service, "");
    d.link("archimate.Serving", a_service, process, "");
    d.link("archimate.Realization", component, a_service, "");
    d.link("archimate.Access", component, data, "");
    d.link("archimate.Serving", t_service, component, "");
    d.link("archimate.Realization", node, t_service, "");
    d.sheet
}

/// A new document of the given kind with texts in German (`de`) or English.
/// A sheet with the SIPOC-R / ETVX process template: the context to fill
/// in, an empty step, and below it a filled example of two chained steps
/// whose interface is complete (Exit A ≥ Entry B).
pub fn etvx_sheet(name: &str, de: bool) -> Sheet {
    use mindmap_core::{LayoutKind, Table};
    use mindmap_notation::etvx;
    let mut sheet = Sheet::new(SheetId::new(), name, SheetKind::Mindmap);
    sheet.layout = LayoutKind::Free;
    let t = |d: &str, e: &str| if de { d.to_string() } else { e.to_string() };
    let put = |sheet: &mut Sheet, mut n: Node| {
        let id = n.id;
        n.parent = None;
        sheet.roots.push(id);
        sheet.nodes.insert(id, n);
        id
    };
    // How to use it, and the context of the process.
    let mut intro = Node::new(
        NodeId::new(),
        None,
        t(
            "Prozess-Template SIPOC-R / ETVX\nJeder Schritt prüft seinen Input am Entry-Gate und seinen Output am Exit-Gate. Regel: Exit A ≥ Entry B – jedes Entry-Kriterium des Nachfolgers steht in „Deckt Entry“ eines Exit-Kriteriums. Lücken, fehlende Prüfmethoden, fehlende Maßnahmen und vage Begriffe zeigt die App als Hinweis (⚠). Neuer Schritt: ⌘K „ETVX-Prozessschritt“, verketteter Schritt: Rechtsklick auf ein Exit-Gate.",
            "Process template SIPOC-R / ETVX\nEvery step checks its input at the entry gate and its output at the exit gate. Rule: Exit A ≥ Entry B – every entry criterion of the successor is named in “covers entry” of an exit criterion. Gaps, missing check methods, missing measures and vague words show as hints (⚠). New step: ⌘K “ETVX process step”, chained step: right-click an exit gate.",
        ),
        Point::new(450.0, -330.0),
    );
    intro.style = Style {
        shape: Some(mindmap_core::ShapeKind::Plain),
        font_size: Some(15.0),
        max_text_width: Some(900.0),
        ..Style::default()
    };
    put(&mut sheet, intro);
    let mut context = Node::new(
        NodeId::new(),
        None,
        t("Kontext (bitte anpassen)", "Context (please adapt)"),
        Point::new(1500.0, -330.0),
    );
    context.table = Some(Table {
        header: true,
        rows: vec![
            vec![t("Feld", "Field"), t("Wert", "Value")],
            vec![
                t("Branche / Bereich", "Industry / area"),
                t(
                    "[z. B. Produktion, Verwaltung]",
                    "[e.g. production, administration]",
                ),
            ],
            vec![
                t("Prozesskette", "Process chain"),
                t(
                    "[z. B. Auftragsabwicklung von Bestellung bis Rechnung]",
                    "[e.g. order handling from order to invoice]",
                ),
            ],
            vec![
                t("Zielgruppe", "Users"),
                t(
                    "[z. B. Fachabteilungen, Auditoren]",
                    "[e.g. departments, auditors]",
                ),
            ],
            vec![
                t("Ausgabeformat", "Output format"),
                t(
                    "[z. B. Confluence, Excel, PDF]",
                    "[e.g. Confluence, Excel, PDF]",
                ),
            ],
            vec![
                t("Detailgrad", "Level of detail"),
                t(
                    "[schlank / auditfähig nach ISO 9001]",
                    "[lean / auditable to ISO 9001]",
                ),
            ],
        ],
    });
    put(&mut sheet, context);
    // The empty step.
    let (nodes, edges, frame, height) =
        etvx::step_nodes(&etvx::blank("P-01", de), Point::new(0.0, -200.0), de);
    for n in nodes {
        put(&mut sheet, n);
    }
    for e in edges {
        sheet.edges.insert(e.id, e);
    }
    sheet.frames.insert(frame.id, frame);
    // The filled example below.
    let top = -200.0 + height + 160.0;
    let mut title = Node::new(
        NodeId::new(),
        None,
        t(
            "Beispiel: Auftragsabwicklung – P-02 übergibt an P-03, die Schnittstelle ist vollständig",
            "Example: order handling – P-02 hands over to P-03, the interface is complete",
        ),
        Point::new(700.0, top),
    );
    title.style = Style {
        shape: Some(mindmap_core::ShapeKind::Plain),
        font_size: Some(22.0),
        font_weight: Some(650),
        max_text_width: Some(1400.0),
        ..Style::default()
    };
    put(&mut sheet, title);
    let (p2, p3) = etvx::example(de);
    let (n2, e2, f2, _) = etvx::step_nodes(&p2, Point::new(0.0, top + 60.0), de);
    let (n3, e3, f3, _) = etvx::step_nodes(&p3, Point::new(2100.0, top + 60.0), de);
    let handover = etvx::handover_edge(n2[3].id, n3[1].id, de);
    for n in n2.into_iter().chain(n3) {
        put(&mut sheet, n);
    }
    for e in e2.into_iter().chain(e3).chain([handover]) {
        sheet.edges.insert(e.id, e);
    }
    sheet.frames.insert(f2.id, f2);
    sheet.frames.insert(f3.id, f3);
    sheet
}

/// A task board: the columns are the main topics of a top-down tree, each
/// standing for a task status; the cards below a column are tasks with that
/// status. Returns the people the example cards are assigned to as well,
/// which belong to the document, not the sheet.
pub fn kanban_sheet(name: &str, de: bool) -> (Sheet, Vec<Person>) {
    const COLUMN_W: f64 = 220.0;
    const BAND: f64 = COLUMN_W + 24.0;
    let mut b = Builder::new(name, de);
    let person = |name: &str, role: &str, color: &str| Person {
        id: PersonId::new(),
        name: name.into(),
        email: String::new(),
        role: role.into(),
        color: color.into(),
    };
    let people = vec![
        person("Anna", b.t("Fachbereich", "Business"), "#1c7ed6"),
        person("Ben", b.t("Entwicklung", "Engineering"), "#f08c00"),
    ];
    let (anna, ben) = (people[0].id, people[1].id);
    let root = b.add(None, b.t("Kanban-Board", "Kanban board"), 0.0, 0.0);
    // (title, status, colour, cards as (text, tag, assignee))
    type Card<'a> = (&'a str, &'a str, Option<PersonId>);
    let columns: [(&str, TaskStatus, &str, Vec<Card>); 4] = [
        (
            b.t("Backlog", "Backlog"),
            TaskStatus::Open,
            "#868e96",
            vec![
                (
                    b.t("Anforderungen sammeln", "Collect requirements"),
                    b.t("konzept", "concept"),
                    Some(anna),
                ),
                (
                    b.t("Angebote einholen", "Get quotes"),
                    b.t("einkauf", "purchasing"),
                    None,
                ),
            ],
        ),
        (
            b.t("In Arbeit", "In progress"),
            TaskStatus::InProgress,
            "#1c7ed6",
            vec![(
                b.t("Entwurf schreiben", "Write the draft"),
                b.t("konzept", "concept"),
                Some(ben),
            )],
        ),
        (
            b.t("Blockiert", "Blocked"),
            TaskStatus::Blocked,
            "#e03131",
            vec![(
                b.t("Budget freigeben", "Approve the budget"),
                b.t("einkauf", "purchasing"),
                Some(anna),
            )],
        ),
        (
            b.t("Erledigt", "Done"),
            TaskStatus::Done,
            "#2f9e44",
            vec![(
                b.t("Auftakt abhalten", "Hold the kick-off"),
                b.t("termin", "meeting"),
                Some(ben),
            )],
        ),
    ];
    let left = -(columns.len() as f64) * BAND / 2.0;
    for (i, (title, status, color, cards)) in columns.into_iter().enumerate() {
        let x = left + i as f64 * BAND + 12.0 + COLUMN_W / 2.0;
        let column = b.add(Some(root), title, x, 90.0);
        let node = b.sheet.nodes.get_mut(&column).expect("just added");
        node.column_status = Some(status);
        node.style = Style {
            shape: Some(mindmap_core::ShapeKind::RoundedRectangle),
            min_width: Some(COLUMN_W),
            font_weight: Some(600),
            border_color: Some(mindmap_core::Color::hex(color)),
            line_color: Some(mindmap_core::Color::hex(color)),
            fill: Some(mindmap_core::Fill::Solid {
                color: mindmap_core::Color(format!("{color}22")),
            }),
            ..Style::default()
        };
        for (j, (text, tag, assignee)) in cards.into_iter().enumerate() {
            let card = b.add(Some(column), text, x + 11.0, 160.0 + j as f64 * 70.0);
            let node = b.sheet.nodes.get_mut(&card).expect("just added");
            node.tags = vec![tag.into()];
            node.task = Some(Task {
                status,
                progress: (status == TaskStatus::Done).then_some(100),
                assignees: assignee.into_iter().collect(),
                ..Task::default()
            });
            node.style = Style {
                shape: Some(mindmap_core::ShapeKind::RoundedRectangle),
                min_width: Some(COLUMN_W - 22.0),
                // No colour of its own: a card takes the colour of the
                // branch it is in, also after it moves to another column.
                ..Style::default()
            };
        }
    }
    let mut sheet = b.sheet;
    sheet.layout = mindmap_core::LayoutKind::TreeDown;
    (sheet, people)
}

/// The sheet without references to people, for a document that does not
/// have them.
pub fn strip_people(mut sheet: Sheet) -> Sheet {
    for node in sheet.nodes.values_mut() {
        node.people.clear();
        node.owners.clear();
        if let Some(task) = &mut node.task {
            task.assignees.clear();
        }
    }
    sheet
}

pub fn build(
    kind: &str,
    title: &str,
    sheet_name: &str,
    root_text: &str,
    de: bool,
) -> Option<Document> {
    // Diagram templates start with a notation sheet instead of a mind map.
    let diagram = match kind {
        "bpmn_process" => Some(bpmn_process(if de { "Prozess" } else { "Process" }, de)),
        "archimate_layers" => Some(archimate_layers(
            if de { "Schichtensicht" } else { "Layered view" },
            de,
        )),
        "sipoc_etvx" => Some(etvx_sheet(
            if de {
                "Prozess-Template"
            } else {
                "Process template"
            },
            de,
        )),
        _ => None,
    };
    if let Some(sheet) = diagram {
        let doc = Document::new(title, sheet);
        debug_assert!(validate_document(&doc).is_ok());
        return Some(doc);
    }
    if kind == "kanban" {
        let (sheet, people) = kanban_sheet(if de { "Kanban-Board" } else { "Kanban board" }, de);
        let mut doc = Document::new(title, sheet);
        doc.people = people.into_iter().map(|p| (p.id, p)).collect();
        debug_assert!(validate_document(&doc).is_ok());
        return Some(doc);
    }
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
    fn the_etvx_template_has_steps_an_example_and_no_hints() {
        for de in [true, false] {
            let doc = build("sipoc_etvx", "T", "B", "R", de).unwrap();
            let sheet = &doc.sheets[0];
            let headers = sheet
                .nodes
                .values()
                .filter(|n| n.kind.as_deref() == Some(mindmap_notation::etvx::HEADER))
                .count();
            assert_eq!(headers, 3, "blank step and two example steps");
            assert_eq!(sheet.frames.len(), 3);
            let problems = mindmap_notation::check(sheet, &Default::default());
            assert!(problems.is_empty(), "{problems:?}");
        }
    }

    #[test]
    fn the_kanban_template_is_a_board_whose_columns_set_the_status() {
        for de in [true, false] {
            let doc = build("kanban", "T", "B", "R", de).unwrap();
            let sheet = &doc.sheets[0];
            assert_eq!(sheet.layout, mindmap_core::LayoutKind::TreeDown);
            assert_eq!(sheet.roots.len(), 1);
            let columns = &sheet.nodes[&sheet.roots[0]].children;
            let statuses: Vec<_> = columns
                .iter()
                .map(|c| sheet.nodes[c].column_status.expect("a column"))
                .collect();
            assert_eq!(
                statuses,
                [
                    TaskStatus::Open,
                    TaskStatus::InProgress,
                    TaskStatus::Blocked,
                    TaskStatus::Done
                ]
            );
            let mut cards = 0;
            for column in columns {
                let column = &sheet.nodes[column];
                for card in &column.children {
                    let card = &sheet.nodes[card];
                    let task = card.task.as_ref().expect("every card is a task");
                    assert_eq!(Some(task.status), column.column_status, "{}", card.text);
                    assert!(
                        !card.tags.is_empty(),
                        "{} has a tag to filter by",
                        card.text
                    );
                    cards += 1;
                }
            }
            assert!(cards >= 5);
            // People to filter by, each on at least one card.
            assert_eq!(doc.people.len(), 2);
            for person in doc.people.keys() {
                assert!(sheet.nodes.values().any(|n| {
                    n.task
                        .as_ref()
                        .is_some_and(|t| t.assignees.contains(person))
                }));
            }
            // As a sheet in an existing document it brings no people along.
            let (sheet, people) = kanban_sheet("B", de);
            assert_eq!(people.len(), 2);
            let alone = Document::new("T", strip_people(sheet));
            validate_document(&alone).unwrap();
        }
    }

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

    #[test]
    fn diagram_templates_use_known_types_and_raise_no_rule_hints() {
        for kind in ["bpmn_process", "archimate_layers"] {
            let doc = build(kind, "", "S", "Root", true).expect(kind);
            let sheet = &doc.sheets[0];
            assert_ne!(sheet.kind, SheetKind::Mindmap);
            for edge in sheet.edges.values() {
                let relation = edge.kind.as_deref().expect("typed relationship");
                assert!(
                    mindmap_notation::catalog()
                        .relations
                        .iter()
                        .any(|r| r.kind == relation),
                    "{kind}: unknown relationship {relation}"
                );
            }
            let sizes: mindmap_notation::Sizes = sheet
                .nodes
                .values()
                .map(|n| {
                    let s = n.size.expect("diagram elements have a size");
                    (n.id, (s.x, s.y))
                })
                .collect();
            let problems = mindmap_notation::check(sheet, &sizes);
            assert!(problems.is_empty(), "{kind}: {problems:?}");
        }
    }
}
