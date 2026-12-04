//! Process steps after SIPOC-R combined with ETVX: every step checks its
//! input at an entry gate before work starts and its output at an exit gate
//! before handing it over, so the output of one step is a usable input for
//! the next.
//!
//! A step is a frame with five tables (header data, entry gate, task, exit
//! gate, handover check), each a topic of its own kind (`etvx.*`). Steps are
//! chained by a line from the exit gate of A to the entry gate of B. The
//! check makes the method's rules visible as hints, never as a block:
//! every entry criterion of B must be covered by an exit criterion of A
//! (Exit A ≥ Entry B, traced through the column "covers entry"), criteria
//! need a check method, both gates need a measure for failure, and vague
//! words are pointed out.

use mindmap_core::{
    Color, Edge, EdgeId, Fill, Frame, FrameId, Node, NodeId, Point, Sheet, Style, Table,
};

use crate::rules::Problem;

pub const HEADER: &str = "etvx.header";
pub const ENTRY: &str = "etvx.entry";
pub const TASK: &str = "etvx.task";
pub const EXIT: &str = "etvx.exit";
pub const HANDOVER: &str = "etvx.handover";

/// The contents of one step. Rows without the header row; the columns are
/// those of [`Labels`].
#[derive(Debug, Clone, Default)]
pub struct Step {
    pub id: String,
    pub name: String,
    pub goal: String,
    pub owner: String,
    pub supplier: String,
    pub customer: String,
    /// Nr, input, supplier, format/system, entry criterion, check method, responsible, if not met.
    pub entry: Vec<[String; 8]>,
    /// Nr, main step, resources/tools, roles (RACI), known risks.
    pub task: Vec<[String; 5]>,
    /// Nr, output, customer, format/target, exit criterion, check method, release evidence, if deviating, covers entry (successor).
    pub exit: Vec<[String; 9]>,
    /// Nr, check point, met (☐/☑), remark/evidence.
    pub handover: Vec<[String; 4]>,
}

/// Titles and column names in one language.
struct Labels {
    header: [&'static str; 2],
    header_rows: [&'static str; 6],
    entry_title: &'static str,
    entry: [&'static str; 8],
    task_title: &'static str,
    task: [&'static str; 5],
    exit_title: &'static str,
    exit: [&'static str; 9],
    handover_title: &'static str,
    handover: [&'static str; 4],
    checklist: [&'static str; 6],
    step: &'static str,
    handover_edge: &'static str,
}

fn labels(de: bool) -> Labels {
    if de {
        Labels {
            header: ["Feld", "Wert"],
            header_rows: [
                "Prozess-ID",
                "Name",
                "Ziel",
                "Process Owner",
                "Vorgänger (Supplier)",
                "Nachfolger (Customer)",
            ],
            entry_title: "Sektion 1 · Supplier, Input & Entry-Gate (Input-Verifikation)",
            entry: [
                "Nr",
                "Input-Objekt",
                "Lieferant",
                "Format / System",
                "Entry-Kriterium (Requirement)",
                "Prüfmethode / Nachweis",
                "Verantwortlich",
                "Bei Nichterfüllung (Rückweisung / Nacharbeit / Eskalation)",
            ],
            task_title: "Sektion 2 · Verarbeitung (Task)",
            task: [
                "Nr",
                "Hauptschritt",
                "Ressourcen / Tools",
                "Rollen (RACI)",
                "Bekannte Risiken",
            ],
            exit_title: "Sektion 3 · Output, Exit-Gate (Output-Verifikation) & Customer",
            exit: [
                "Nr",
                "Output-Objekt",
                "Abnehmer",
                "Format / Zielsystem",
                "Exit-Kriterium (Requirement)",
                "Prüfmethode / Validation",
                "Freigabenachweis",
                "Bei Abweichung",
                "Deckt Entry (Nachfolger)",
            ],
            handover_title: "Sektion 4 · Schnittstellen-Check (Handover-Abgleich)",
            handover: ["Nr", "Prüfpunkt", "Erfüllt (☐/☑)", "Bemerkung / Nachweis"],
            checklist: [
                "Jedes Entry-Kriterium des Nachfolgers steht in „Deckt Entry“ mindestens eines Exit-Kriteriums (Exit A ≥ Entry B).",
                "Output-Objekt (A) und Input-Objekt (B) heißen gleich und haben dasselbe Format / System.",
                "Abnehmer (Customer A) ist der Lieferant (Supplier B).",
                "Jedes Kriterium hat eine messbare Prüfmethode (Messgröße, Stichprobe, Systemnachweis); keine vagen Begriffe.",
                "Beide Gates legen die Maßnahme bei Nichterfüllung fest, mit Verantwortlichem und Frist.",
                "Der Freigabenachweis des Exit-Gates ist für den Nachfolger einsehbar (System, Ablage, Ticket).",
            ],
            step: "Prozessschritt",
            handover_edge: "Übergabe",
        }
    } else {
        Labels {
            header: ["Field", "Value"],
            header_rows: [
                "Process ID",
                "Name",
                "Goal",
                "Process owner",
                "Predecessor (supplier)",
                "Successor (customer)",
            ],
            entry_title: "Section 1 · Supplier, input & entry gate (input verification)",
            entry: [
                "No",
                "Input",
                "Supplier",
                "Format / system",
                "Entry criterion (requirement)",
                "Check method / evidence",
                "Responsible",
                "If not met (reject / rework / escalate)",
            ],
            task_title: "Section 2 · Processing (task)",
            task: [
                "No",
                "Main step",
                "Resources / tools",
                "Roles (RACI)",
                "Known risks",
            ],
            exit_title: "Section 3 · Output, exit gate (output verification) & customer",
            exit: [
                "No",
                "Output",
                "Customer",
                "Format / target system",
                "Exit criterion (requirement)",
                "Check method / validation",
                "Release evidence",
                "If deviating",
                "Covers entry (successor)",
            ],
            handover_title: "Section 4 · Interface check (handover)",
            handover: ["No", "Check point", "Met (☐/☑)", "Remark / evidence"],
            checklist: [
                "Every entry criterion of the successor is named in “covers entry” of at least one exit criterion (Exit A ≥ Entry B).",
                "Output (A) and input (B) have the same name and the same format / system.",
                "The customer of A is the supplier of B.",
                "Every criterion has a measurable check (metric, sample, system evidence); no vague words.",
                "Both gates define the measure if not met, with responsible person and deadline.",
                "The release evidence of the exit gate is visible to the successor (system, archive, ticket).",
            ],
            step: "Process step",
            handover_edge: "Handover",
        }
    }
}

fn s(v: &str) -> String {
    v.to_string()
}

/// An empty step to fill in: the rows carry numbers and nothing else.
pub fn blank(id: &str, de: bool) -> Step {
    let l = labels(de);
    let e = |n: &str| [s(n), s(""), s(""), s(""), s(""), s(""), s(""), s("")];
    let t = |n: &str| [s(n), s(""), s(""), s(""), s("")];
    let x = |n: &str| [s(n), s(""), s(""), s(""), s(""), s(""), s(""), s(""), s("")];
    Step {
        id: s(id),
        name: s(""),
        goal: s(""),
        owner: s(""),
        supplier: s(""),
        customer: s(""),
        entry: vec![e("E1"), e("E2"), e("E3")],
        task: vec![t("T1"), t("T2"), t("T3")],
        exit: vec![x("A1"), x("A2"), x("A3")],
        handover: checklist(&l),
    }
}

fn checklist(l: &Labels) -> Vec<[String; 4]> {
    l.checklist
        .iter()
        .enumerate()
        .map(|(i, c)| [format!("H{}", i + 1), s(c), s("☐"), s("")])
        .collect()
}

/// Rough height of a table on the sheet, so stacked tables do not overlap
/// before the UI has measured them (cells wrap at about 30 characters).
fn table_height(rows: &[Vec<String>]) -> f64 {
    rows.iter()
        .map(|r| {
            let lines = r
                .iter()
                .map(|c| (c.chars().count() as f64 / 34.0).ceil().max(1.0))
                .fold(1.0, f64::max);
            (lines * 14.5 + 9.0).max(24.0)
        })
        .sum::<f64>()
        + 34.0
}

fn table_width(columns: usize) -> f64 {
    // Wide text columns, a narrow number column.
    40.0 + (columns.saturating_sub(1)) as f64 * 200.0
}

fn color(hex: &str) -> Color {
    Color::hex(hex)
}

fn gate_style(border: &str, fill: &str) -> Style {
    Style {
        border_color: Some(color(border)),
        border_width: Some(2.0),
        fill: Some(Fill::Solid { color: color(fill) }),
        fill_opacity: Some(1.0),
        font_size: Some(14.0),
        font_weight: Some(650),
        max_text_width: Some(900.0),
        ..Style::default()
    }
}

/// The topics, lines and frame of one step with its top-left corner at `at`.
/// Returns the nodes (header, entry, task, exit, handover), the lines inside
/// the step and the frame around it, and the step's height.
pub fn step_nodes(step: &Step, at: Point, de: bool) -> (Vec<Node>, Vec<Edge>, Frame, f64) {
    let l = labels(de);
    let header_rows: Vec<Vec<String>> = std::iter::once(l.header.iter().map(|x| s(x)).collect())
        .chain(
            l.header_rows
                .iter()
                .zip([
                    &step.id,
                    &step.name,
                    &step.goal,
                    &step.owner,
                    &step.supplier,
                    &step.customer,
                ])
                .map(|(k, v)| vec![s(k), v.clone()]),
        )
        .collect();
    let with_head = |head: &[&str], rows: Vec<Vec<String>>| -> Vec<Vec<String>> {
        std::iter::once(head.iter().map(|x| s(x)).collect())
            .chain(rows)
            .collect()
    };
    let entry_rows = with_head(&l.entry, step.entry.iter().map(|r| r.to_vec()).collect());
    let task_rows = with_head(&l.task, step.task.iter().map(|r| r.to_vec()).collect());
    let exit_rows = with_head(&l.exit, step.exit.iter().map(|r| r.to_vec()).collect());
    let hand_rows = with_head(
        &l.handover,
        step.handover.iter().map(|r| r.to_vec()).collect(),
    );

    let title = if step.name.is_empty() {
        format!("{} {}", l.step, step.id)
    } else {
        format!("{} · {}", step.id, step.name)
    };
    let parts: [(&str, String, Vec<Vec<String>>, Style); 5] = [
        (
            HEADER,
            title.clone(),
            header_rows,
            gate_style("#495057", "#f1f3f5ff"),
        ),
        (
            ENTRY,
            s(l.entry_title),
            entry_rows,
            gate_style("#2f9e44", "#ebfbeeff"),
        ),
        (
            TASK,
            s(l.task_title),
            task_rows,
            gate_style("#868e96", "#f8f9faff"),
        ),
        (
            EXIT,
            s(l.exit_title),
            exit_rows,
            gate_style("#1c7ed6", "#e7f5ffff"),
        ),
        (
            HANDOVER,
            s(l.handover_title),
            hand_rows,
            gate_style("#f08c00", "#fff4e6ff"),
        ),
    ];
    let mut nodes = Vec::new();
    let mut y = at.y;
    // All tables share one middle line, so the step reads as one column.
    let middle = at.x
        + parts
            .iter()
            .map(|p| table_width(p.2[0].len()))
            .fold(0.0, f64::max)
            / 2.0;
    for (kind, text, rows, style) in parts {
        let h = table_height(&rows);
        let id = NodeId::new();
        let mut n = Node::new(id, None, text, Point::new(middle, y + h / 2.0));
        n.kind = Some(kind.to_string());
        n.table = Some(Table { header: true, rows });
        n.style = style;
        nodes.push(n);
        y += h + 48.0;
    }
    let line = |a: NodeId, b: NodeId| {
        let mut e = Edge::new(EdgeId::new(), a, b, "");
        e.style.line_color = Some(color("#868e96"));
        e.style.line_dash = Some(mindmap_core::Dash::Solid);
        e.style.line_shape = Some(mindmap_core::LineShape::Straight);
        e.style.line_width = Some(1.5);
        e
    };
    let edges = vec![
        line(nodes[1].id, nodes[2].id),
        line(nodes[2].id, nodes[3].id),
    ];
    let frame = Frame {
        id: FrameId::new(),
        title,
        members: nodes.iter().map(|n| n.id).collect(),
        style: Style {
            border_color: Some(color("#adb5bd")),
            fill: Some(Fill::Solid {
                color: color("#ffffff00"),
            }),
            ..Style::default()
        },
    };
    (nodes, edges, frame, y - at.y)
}

/// The line that hands the output of step A (its exit gate) to step B (its entry gate).
pub fn handover_edge(exit_a: NodeId, entry_b: NodeId, de: bool) -> Edge {
    let mut e = Edge::new(EdgeId::new(), exit_a, entry_b, labels(de).handover_edge);
    e.style.line_color = Some(color("#1c7ed6"));
    e.style.line_width = Some(2.5);
    e.style.line_dash = Some(mindmap_core::Dash::Solid);
    e.style.line_shape = Some(mindmap_core::LineShape::Orthogonal);
    e
}

/// The data rows of a table topic (without the header row).
fn data_rows(n: &Node) -> Vec<&Vec<String>> {
    n.table
        .as_ref()
        .map(|t| t.rows.iter().skip(usize::from(t.header)).collect())
        .unwrap_or_default()
}

/// Words that sound like a criterion but cannot be checked.
const VAGUE: [&str; 14] = [
    "gut",
    "gute",
    "guter",
    "ordentlich",
    "angemessen",
    "ausreichend",
    "zeitnah",
    "möglichst",
    "sauber",
    "good",
    "proper",
    "adequate",
    "timely",
    "sufficient",
];

fn vague_words(text: &str) -> Vec<String> {
    let lower = text.to_lowercase();
    let words: Vec<&str> = lower.split(|c: char| !c.is_alphanumeric()).collect();
    let mut out: Vec<String> = VAGUE
        .iter()
        .filter(|v| words.contains(v))
        .map(|v| v.to_string())
        .collect();
    if lower.contains("gute qualität") || lower.contains("good quality") {
        out.push("gute Qualität".into());
    }
    out.dedup();
    out
}

/// The method's rules as hints on a sheet with ETVX steps.
pub fn check(sheet: &Sheet, out: &mut Vec<Problem>) {
    let kind = |id: &NodeId| sheet.nodes.get(id).and_then(|n| n.kind.as_deref());
    let short = |n: &Node| n.text.lines().next().unwrap_or("").to_string();
    // Exit A ≥ Entry B along every handover line.
    for e in sheet.edges.values() {
        if kind(&e.source) != Some(EXIT) || kind(&e.target) != Some(ENTRY) {
            continue;
        }
        let (a, b) = (&sheet.nodes[&e.source], &sheet.nodes[&e.target]);
        let covered: Vec<String> = data_rows(a)
            .iter()
            .filter_map(|r| r.get(8))
            .flat_map(|c| {
                c.split(|ch: char| ch == ',' || ch == ';' || ch.is_whitespace())
                    .map(|x| x.trim().to_uppercase())
                    .collect::<Vec<_>>()
            })
            .filter(|x| !x.is_empty())
            .collect();
        let missing: Vec<String> = data_rows(b)
            .iter()
            .filter(|r| r.get(4).is_some_and(|c| !c.trim().is_empty()))
            .filter_map(|r| r.first())
            .map(|id| id.trim().to_string())
            .filter(|id| !id.is_empty() && !covered.contains(&id.to_uppercase()))
            .collect();
        if !missing.is_empty() {
            out.push(Problem {
                rule: "etvx.handover_gap".into(),
                nodes: vec![a.id, b.id],
                edges: vec![e.id],
                message_de: format!(
                    "Schnittstellenlücke: Kein Exit-Kriterium von „{}“ deckt die Entry-Kriterien {} des Nachfolgers ab (Regel Exit A ≥ Entry B). Trage sie in „Deckt Entry“ ein oder ergänze ein Exit-Kriterium.",
                    short(a),
                    missing.join(", ")
                ),
                message_en: format!(
                    "Interface gap: no exit criterion of “{}” covers the successor's entry criteria {} (rule Exit A ≥ Entry B). Name them in “covers entry” or add an exit criterion.",
                    short(a),
                    missing.join(", ")
                ),
            });
        }
    }
    // Every filled criterion needs a check method, a measure if not met, and checkable words.
    for n in sheet.nodes.values() {
        let (crit, method, measure) = match n.kind.as_deref() {
            Some(ENTRY) => (4, 5, 7),
            Some(EXIT) => (4, 5, 7),
            _ => continue,
        };
        for r in data_rows(n) {
            let id = r.first().map(|x| x.trim()).unwrap_or("");
            let Some(c) = r.get(crit).filter(|c| !c.trim().is_empty()) else {
                continue;
            };
            let mut lacks_de = Vec::new();
            let mut lacks_en = Vec::new();
            if r.get(method).is_none_or(|m| m.trim().is_empty()) {
                lacks_de.push("keine Prüfmethode".to_string());
                lacks_en.push("no check method".to_string());
            }
            if r.get(measure).is_none_or(|m| m.trim().is_empty()) {
                lacks_de.push("keine Maßnahme bei Nichterfüllung".to_string());
                lacks_en.push("no measure if not met".to_string());
            }
            let vague = vague_words(c);
            if !vague.is_empty() {
                lacks_de.push(format!("vage Begriffe ({})", vague.join(", ")));
                lacks_en.push(format!("vague words ({})", vague.join(", ")));
            }
            if !lacks_de.is_empty() {
                out.push(Problem {
                    rule: "etvx.criterion".into(),
                    nodes: vec![n.id],
                    edges: vec![],
                    message_de: format!(
                        "Kriterium {id} in „{}“ ist nicht prüfbar: {}.",
                        short(n),
                        lacks_de.join(", ")
                    ),
                    message_en: format!(
                        "Criterion {id} in “{}” cannot be checked: {}.",
                        short(n),
                        lacks_en.join(", ")
                    ),
                });
            }
        }
    }
}

/// The filled example: order handling from order to invoice, step P-02 and
/// the following step P-03, whose entry criteria P-02's exit fully covers.
pub fn example(de: bool) -> (Step, Step) {
    let l = labels(de);
    let r8 = |v: [&str; 8]| v.map(s);
    let r9 = |v: [&str; 9]| v.map(s);
    let r5 = |v: [&str; 5]| v.map(s);
    let hand = |met: [&str; 6], note: [&str; 6]| -> Vec<[String; 4]> {
        l.checklist
            .iter()
            .enumerate()
            .map(|(i, c)| [format!("H{}", i + 1), s(c), s(met[i]), s(note[i])])
            .collect()
    };
    if de {
        let p2 = Step {
            id: s("P-02"),
            name: s("Auftrag prüfen und erfassen"),
            goal: s(
                "Jede eingegangene Bestellung ist binnen 4 Arbeitsstunden geprüft und als freigegebener Kundenauftrag im ERP angelegt.",
            ),
            owner: s("Leitung Vertriebsinnendienst"),
            supplier: s("P-01 Bestellung empfangen (Webshop / E-Mail-Postfach)"),
            customer: s("P-03 Kommissionieren und versenden (Lager)"),
            entry: vec![
                r8([
                    "E1",
                    "Bestellung",
                    "Kunde über Webshop / E-Mail",
                    "PDF oder Webshop-Datensatz im Eingangskorb ERP",
                    "Kundennummer vorhanden und im ERP aktiv",
                    "Abfrage Debitorenstamm im ERP: Status = aktiv",
                    "Sachbearbeitung Innendienst",
                    "Rückweisung an Kunden mit Bitte um Neuanlage; Frist 1 Arbeitstag",
                ]),
                r8([
                    "E2",
                    "Bestellung",
                    "Kunde",
                    "wie E1",
                    "Jede Position hat Artikelnummer, Menge > 0 und Einheit",
                    "Pflichtfeldprüfung ERP-Import, 0 Fehler im Prüfprotokoll",
                    "Sachbearbeitung Innendienst",
                    "Nacharbeit: Rückfrage beim Kunden per E-Mail, Auftrag auf Status „Klärung“",
                ]),
                r8([
                    "E3",
                    "Bestellung",
                    "Kunde",
                    "wie E1",
                    "Liefertermin liegt mindestens 2 Arbeitstage in der Zukunft",
                    "Datumsvergleich im ERP gegen Kalender",
                    "Sachbearbeitung Innendienst",
                    "Eskalation an Teamleitung, Entscheidung binnen 2 Stunden",
                ]),
            ],
            task: vec![
                r5([
                    "T1",
                    "Bestellung im ERP als Kundenauftrag anlegen",
                    "ERP, Importfunktion Webshop",
                    "R: Sachbearbeitung, A: Teamleitung, I: Vertrieb",
                    "Tippfehler bei manueller Erfassung von E-Mail-Bestellungen",
                ]),
                r5([
                    "T2",
                    "Verfügbarkeit und Preise prüfen",
                    "ERP Verfügbarkeitsprüfung, Preisliste 2027",
                    "R: Sachbearbeitung, C: Einkauf",
                    "Veraltete Preise bei Sonderkonditionen",
                ]),
                r5([
                    "T3",
                    "Auftrag freigeben und Auftragsbestätigung senden",
                    "ERP, E-Mail-Vorlage AB",
                    "R: Sachbearbeitung, A: Teamleitung (ab 10.000 €)",
                    "Freigabe ohne Kreditlimitprüfung",
                ]),
            ],
            exit: vec![
                r9([
                    "A1",
                    "Freigegebener Kundenauftrag",
                    "Lager (P-03)",
                    "ERP-Auftrag Status „freigegeben“",
                    "Alle Positionen verfügbar oder mit bestätigtem Liefertermin",
                    "ERP-Verfügbarkeitsbericht ohne offene Position",
                    "ERP-Statusänderung mit Benutzer und Zeitstempel",
                    "Auftrag auf „Klärung“, Rückmeldung an Kunden binnen 4 Stunden",
                    "E1, E3",
                ]),
                r9([
                    "A2",
                    "Kommissionierliste",
                    "Lager (P-03)",
                    "ERP-Druckauftrag / Scanner-App",
                    "Liste enthält Lagerplatz je Position und Lieferadresse",
                    "Systemprüfung Pflichtfelder Kommissionierliste, 0 Fehler",
                    "Erzeugungsprotokoll ERP",
                    "Nacharbeit durch Innendienst vor Übergabe",
                    "E2",
                ]),
                r9([
                    "A3",
                    "Auftragsbestätigung",
                    "Kunde",
                    "PDF per E-Mail",
                    "Versendet binnen 4 Arbeitsstunden nach Eingang",
                    "Zeitstempel E-Mail-Ausgang gegen Eingang, Kennzahl ≥ 95 %",
                    "E-Mail-Archiv",
                    "Eskalation an Teamleitung, Kunde telefonisch informieren",
                    "",
                ]),
            ],
            handover: hand(
                ["☑", "☑", "☑", "☑", "☑", "☑"],
                [
                    "E1–E3 durch A1/A2 abgedeckt",
                    "„Freigegebener Kundenauftrag“ im ERP",
                    "Lager",
                    "Alle mit Systemnachweis",
                    "Beide Gates mit Frist",
                    "ERP-Statusprotokoll",
                ],
            ),
        };
        let p3 = Step {
            id: s("P-03"),
            name: s("Kommissionieren und versenden"),
            goal: s(
                "Freigegebene Aufträge verlassen das Lager am Tag der Freigabe (Freigabe bis 14 Uhr).",
            ),
            owner: s("Lagerleitung"),
            supplier: s("P-02 Auftrag prüfen und erfassen"),
            customer: s("P-04 Rechnung stellen (Buchhaltung)"),
            entry: vec![
                r8([
                    "E1",
                    "Freigegebener Kundenauftrag",
                    "P-02 Innendienst",
                    "ERP-Auftrag Status „freigegeben“",
                    "Status „freigegeben“ und gültige Lieferadresse",
                    "Scan des Auftrags in der Lager-App: Status grün",
                    "Schichtleitung Lager",
                    "Rückweisung an Innendienst über ERP-Status „Klärung“",
                ]),
                r8([
                    "E2",
                    "Kommissionierliste",
                    "P-02 Innendienst",
                    "Scanner-App",
                    "Lagerplatz je Position angegeben",
                    "Lager-App zeigt Lagerplatz für jede Position",
                    "Kommissionierer",
                    "Nacharbeit: Innendienst ergänzt binnen 1 Stunde",
                ]),
                r8([
                    "E3",
                    "Freigegebener Kundenauftrag",
                    "P-02 Innendienst",
                    "ERP",
                    "Liefertermin bestätigt",
                    "ERP-Feld „Liefertermin bestätigt“ gesetzt",
                    "Schichtleitung Lager",
                    "Eskalation an Innendienst-Teamleitung",
                ]),
            ],
            task: vec![
                r5([
                    "T1",
                    "Positionen kommissionieren",
                    "Scanner, Lager-App",
                    "R: Kommissionierer, A: Schichtleitung",
                    "Verwechslung ähnlicher Artikel",
                ]),
                r5([
                    "T2",
                    "Verpacken und Lieferschein drucken",
                    "Packplatz, Drucker",
                    "R: Packer",
                    "Falsche Verpackungsgröße",
                ]),
            ],
            exit: vec![r9([
                "A1",
                "Versandfertige Sendung mit Lieferschein",
                "P-04 Buchhaltung, Spedition",
                "ERP-Lieferung gebucht, Sendungsnummer",
                "Gescannte Menge = Auftragsmenge je Position",
                "Scan-Abgleich in der Lager-App, 0 Differenzen",
                "ERP-Warenausgangsbuchung",
                "Sendung zurückhalten, Nachkommissionierung",
                "",
            ])],
            handover: checklist(&l),
        };
        (p2, p3)
    } else {
        let p2 = Step {
            id: s("P-02"),
            name: s("Check and enter the order"),
            goal: s(
                "Every incoming order is checked within 4 working hours and created as a released sales order in the ERP.",
            ),
            owner: s("Head of inside sales"),
            supplier: s("P-01 Receive order (web shop / e-mail inbox)"),
            customer: s("P-03 Pick and ship (warehouse)"),
            entry: vec![
                r8([
                    "E1",
                    "Order",
                    "Customer via web shop / e-mail",
                    "PDF or web shop record in the ERP inbox",
                    "Customer number exists and is active in the ERP",
                    "Query customer master in ERP: status = active",
                    "Inside sales clerk",
                    "Reject to the customer asking for registration; deadline 1 working day",
                ]),
                r8([
                    "E2",
                    "Order",
                    "Customer",
                    "as E1",
                    "Every line has item number, quantity > 0 and unit",
                    "Mandatory field check of the ERP import, 0 errors in the log",
                    "Inside sales clerk",
                    "Rework: ask the customer by e-mail, order on status “clarification”",
                ]),
                r8([
                    "E3",
                    "Order",
                    "Customer",
                    "as E1",
                    "Delivery date at least 2 working days ahead",
                    "Date comparison in the ERP against the calendar",
                    "Inside sales clerk",
                    "Escalate to team lead, decision within 2 hours",
                ]),
            ],
            task: vec![
                r5([
                    "T1",
                    "Create the order as a sales order in the ERP",
                    "ERP, web shop import",
                    "R: clerk, A: team lead, I: sales",
                    "Typing errors when entering e-mail orders by hand",
                ]),
                r5([
                    "T2",
                    "Check availability and prices",
                    "ERP availability check, price list 2027",
                    "R: clerk, C: purchasing",
                    "Outdated prices for special terms",
                ]),
                r5([
                    "T3",
                    "Release the order and send the confirmation",
                    "ERP, e-mail template",
                    "R: clerk, A: team lead (from € 10,000)",
                    "Release without credit limit check",
                ]),
            ],
            exit: vec![
                r9([
                    "A1",
                    "Released sales order",
                    "Warehouse (P-03)",
                    "ERP order status “released”",
                    "All lines available or with confirmed delivery date",
                    "ERP availability report without open line",
                    "ERP status change with user and time stamp",
                    "Order on “clarification”, reply to the customer within 4 hours",
                    "E1, E3",
                ]),
                r9([
                    "A2",
                    "Pick list",
                    "Warehouse (P-03)",
                    "ERP print job / scanner app",
                    "List holds storage bin per line and delivery address",
                    "System check of mandatory fields, 0 errors",
                    "ERP creation log",
                    "Rework by inside sales before handover",
                    "E2",
                ]),
                r9([
                    "A3",
                    "Order confirmation",
                    "Customer",
                    "PDF by e-mail",
                    "Sent within 4 working hours after receipt",
                    "Time stamp of outgoing e-mail against receipt, KPI ≥ 95 %",
                    "E-mail archive",
                    "Escalate to team lead, call the customer",
                    "",
                ]),
            ],
            handover: hand(
                ["☑", "☑", "☑", "☑", "☑", "☑"],
                [
                    "E1–E3 covered by A1/A2",
                    "“Released sales order” in the ERP",
                    "Warehouse",
                    "All with system evidence",
                    "Both gates with deadline",
                    "ERP status log",
                ],
            ),
        };
        let p3 = Step {
            id: s("P-03"),
            name: s("Pick and ship"),
            goal: s("Released orders leave the warehouse on the day of release (release by 2 pm)."),
            owner: s("Warehouse manager"),
            supplier: s("P-02 Check and enter the order"),
            customer: s("P-04 Invoice (accounting)"),
            entry: vec![
                r8([
                    "E1",
                    "Released sales order",
                    "P-02 inside sales",
                    "ERP order status “released”",
                    "Status “released” and valid delivery address",
                    "Scan of the order in the warehouse app: status green",
                    "Shift lead warehouse",
                    "Reject to inside sales via ERP status “clarification”",
                ]),
                r8([
                    "E2",
                    "Pick list",
                    "P-02 inside sales",
                    "Scanner app",
                    "Storage bin given for every line",
                    "Warehouse app shows a bin for every line",
                    "Picker",
                    "Rework: inside sales adds it within 1 hour",
                ]),
                r8([
                    "E3",
                    "Released sales order",
                    "P-02 inside sales",
                    "ERP",
                    "Delivery date confirmed",
                    "ERP field “delivery date confirmed” set",
                    "Shift lead warehouse",
                    "Escalate to inside sales team lead",
                ]),
            ],
            task: vec![
                r5([
                    "T1",
                    "Pick the lines",
                    "Scanner, warehouse app",
                    "R: picker, A: shift lead",
                    "Mixing up similar items",
                ]),
                r5([
                    "T2",
                    "Pack and print the delivery note",
                    "Packing station, printer",
                    "R: packer",
                    "Wrong box size",
                ]),
            ],
            exit: vec![r9([
                "A1",
                "Shipment ready with delivery note",
                "P-04 accounting, carrier",
                "ERP delivery posted, tracking number",
                "Scanned quantity = ordered quantity per line",
                "Scan comparison in the warehouse app, 0 differences",
                "ERP goods issue posting",
                "Hold the shipment, pick again",
                "",
            ])],
            handover: checklist(&l),
        };
        (p2, p3)
    }
}
