use std::collections::HashMap;

use mindmap_core::uuid::Uuid;
use mindmap_core::*;
use mindmap_notation::*;

struct Builder {
    sheet: Sheet,
}

impl Builder {
    fn new(kind: SheetKind) -> Self {
        let mut sheet = Sheet::new(SheetId::new(), "Diagramm", kind);
        sheet.layout = LayoutKind::Free;
        Self { sheet }
    }

    fn node(&mut self, kind: &str, text: &str, x: f64, y: f64) -> NodeId {
        let info = element(kind).unwrap_or_else(|| panic!("unknown kind {kind}"));
        self.sized(kind, text, x, y, info.width, info.height)
    }

    fn sized(&mut self, kind: &str, text: &str, x: f64, y: f64, w: f64, h: f64) -> NodeId {
        let id = NodeId(Uuid::new_v4());
        let mut n = Node::new(id, None, text, Point::new(x, y));
        n.kind = Some(kind.into());
        n.size = Some(Point::new(w, h));
        self.sheet.nodes.insert(id, n);
        self.sheet.roots.push(id);
        id
    }

    fn edge(&mut self, kind: &str, s: NodeId, t: NodeId, label: &str) -> EdgeId {
        let mut e = Edge::new(EdgeId(Uuid::new_v4()), s, t, label);
        e.kind = Some(kind.into());
        let id = e.id;
        self.sheet.edges.insert(id, e);
        id
    }
}

/// What must survive an export and import: kinds, names, boxes and connections.
fn signature(sheet: &Sheet) -> (Vec<String>, Vec<String>) {
    let mut nodes: Vec<String> = sheet
        .nodes
        .values()
        .map(|n| {
            let s = n.size.unwrap();
            format!(
                "{} | {} | {:.0},{:.0} {:.0}x{:.0}",
                n.kind.as_deref().unwrap(),
                n.text,
                n.position.x,
                n.position.y,
                s.x,
                s.y
            )
        })
        .collect();
    nodes.sort();
    let name = |id: NodeId| sheet.nodes[&id].text.clone();
    let mut edges: Vec<String> = sheet
        .edges
        .values()
        .map(|e| {
            format!(
                "{} | {} -> {} | {}",
                e.kind.as_deref().unwrap(),
                name(e.source),
                name(e.target),
                e.label
            )
        })
        .collect();
    edges.sort();
    (nodes, edges)
}

#[test]
fn catalogue_is_complete_and_consistent() {
    let c = mindmap_notation::catalog();
    let mut kinds: Vec<&str> = c.elements.iter().map(|e| e.kind.as_str()).collect();
    let n = kinds.len();
    kinds.sort();
    kinds.dedup();
    assert_eq!(kinds.len(), n, "no duplicate kinds");
    for must in [
        "bpmn.start.timer",
        "bpmn.end.terminate",
        "bpmn.boundary.error",
        "bpmn.task.business_rule",
        "bpmn.gateway.event_based",
        "bpmn.pool",
        "bpmn.lane",
        "bpmn.data_store",
        "bpmn.annotation",
        "archimate.BusinessActor",
        "archimate.ApplicationComponent",
        "archimate.Node",
        "archimate.Goal",
        "archimate.WorkPackage",
        "archimate.CourseOfAction",
        "archimate.Equipment",
    ] {
        assert!(element(must).is_some(), "{must}");
    }
    assert_eq!(
        c.elements
            .iter()
            .filter(|e| e.notation == "archimate")
            .count(),
        62
    );
    assert_eq!(
        c.relations
            .iter()
            .filter(|r| r.notation == "archimate")
            .count(),
        11
    );
    assert_eq!(
        element("archimate.CourseOfAction").unwrap().label_en,
        "Course of Action"
    );
    // Every style is complete enough to draw: shape, fill, border.
    for e in &c.elements {
        assert!(
            e.style.shape.is_some() && e.style.fill.is_some() && e.style.border_width.is_some(),
            "{}",
            e.kind
        );
        assert!(e.width >= 16.0 && e.height >= 16.0);
    }
    assert_eq!(
        edge_style("archimate.Composition").unwrap().arrow_start,
        Some(ArrowHead::Diamond)
    );
    assert_eq!(
        edge_style("bpmn.message_flow").unwrap().line_dash,
        Some(Dash::Dashed)
    );
    assert!(kind_style("bpmn.task", false).is_some() && kind_style("bpmn.task", true).is_none());
}

fn two_pools() -> (Builder, HashMap<&'static str, NodeId>) {
    let mut b = Builder::new(SheetKind::Bpmn);
    let mut ids = HashMap::new();
    ids.insert(
        "kunde",
        b.sized("bpmn.pool", "Kunde", 400.0, 100.0, 800.0, 200.0),
    );
    ids.insert(
        "firma",
        b.sized("bpmn.pool", "Firma", 400.0, 400.0, 800.0, 300.0),
    );
    ids.insert(
        "vertrieb",
        b.sized("bpmn.lane", "Vertrieb", 415.0, 325.0, 770.0, 150.0),
    );
    ids.insert(
        "lager",
        b.sized("bpmn.lane", "Lager", 415.0, 475.0, 770.0, 150.0),
    );
    ids.insert(
        "start",
        b.node("bpmn.start.message", "Bestellung eingegangen", 120.0, 325.0),
    );
    ids.insert(
        "pruefen",
        b.node("bpmn.task.user", "Bestellung prüfen", 260.0, 325.0),
    );
    ids.insert(
        "gw",
        b.node("bpmn.gateway.exclusive", "Lieferbar?", 400.0, 325.0),
    );
    ids.insert(
        "packen",
        b.node("bpmn.task.manual", "Ware packen", 520.0, 475.0),
    );
    ids.insert("ende", b.node("bpmn.end", "Erledigt", 700.0, 475.0));
    ids.insert(
        "bestellen",
        b.node("bpmn.task.send", "Bestellen", 120.0, 100.0),
    );
    ids.insert(
        "timer",
        b.node("bpmn.boundary.timer", "2 Tage", 300.0, 363.0),
    );
    ids.insert(
        "daten",
        b.node("bpmn.data_object", "Lieferschein", 520.0, 560.0),
    );
    ids.insert(
        "notiz",
        b.node("bpmn.annotation", "Nur werktags <9-17>", 640.0, 300.0),
    );
    b.edge("bpmn.sequence_flow", ids["start"], ids["pruefen"], "");
    b.edge("bpmn.sequence_flow", ids["pruefen"], ids["gw"], "");
    b.edge(
        "bpmn.sequence_flow",
        ids["gw"],
        ids["packen"],
        "ja & sofort",
    );
    b.edge("bpmn.sequence_flow", ids["packen"], ids["ende"], "");
    b.edge(
        "bpmn.message_flow",
        ids["bestellen"],
        ids["start"],
        "Bestellung",
    );
    b.edge("bpmn.association", ids["packen"], ids["daten"], "");
    b.edge("bpmn.association", ids["notiz"], ids["gw"], "");
    (b, ids)
}

#[test]
fn bpmn_round_trip_with_pools_lanes_and_di() {
    let (b, ids) = two_pools();
    let xml = bpmn_xml::export(&b.sheet, &Sizes::new(), &HashMap::new());
    // Structure other tools rely on.
    for must in [
        "<collaboration id=\"Collaboration_1\">",
        "<participant id=",
        "<laneSet id=",
        "<flowNodeRef>",
        "<userTask id=",
        "<messageEventDefinition id=",
        "<boundaryEvent id=",
        &format!("attachedToRef=\"N_{}\"", ids["pruefen"].0.simple()),
        "<timerEventDefinition",
        "<messageFlow id=",
        "<textAnnotation id=",
        "<text>Nur werktags &lt;9-17&gt;</text>",
        "name=\"ja &amp; sofort\"",
        "<bpmndi:BPMNPlane id=\"BPMNPlane_1\" bpmnElement=\"Collaboration_1\">",
        "isHorizontal=\"true\"",
        "<di:waypoint",
    ] {
        assert!(xml.contains(must), "missing {must}\n{xml}");
    }
    // Every element and flow has DI.
    assert_eq!(
        xml.matches("<bpmndi:BPMNShape").count(),
        b.sheet.nodes.len()
    );
    assert_eq!(xml.matches("<bpmndi:BPMNEdge").count(), b.sheet.edges.len());

    let back = bpmn_xml::import(&xml, "Diagramm").unwrap();
    assert_eq!(signature(&back), signature(&b.sheet));
    assert_eq!(back.kind, SheetKind::Bpmn);
    // Containers are drawn first (behind).
    assert_eq!(
        back.nodes[&back.roots[0]].kind.as_deref(),
        Some("bpmn.pool")
    );
}

#[test]
fn bpmn_without_pools_and_with_subprocess() {
    let mut b = Builder::new(SheetKind::Bpmn);
    let sub = b.sized(
        "bpmn.subprocess_expanded",
        "Prüfung",
        300.0,
        100.0,
        360.0,
        200.0,
    );
    let a = b.node("bpmn.task.service", "Bonität", 220.0, 100.0);
    let c = b.node("bpmn.task.script", "Regeln", 380.0, 100.0);
    let s = b.node("bpmn.start", "", 40.0, 100.0);
    let closed = b.node("bpmn.subprocess", "Versand", 600.0, 100.0);
    b.edge("bpmn.sequence_flow", a, c, "");
    b.edge("bpmn.sequence_flow", s, sub, "");
    b.edge("bpmn.sequence_flow", sub, closed, "");
    let xml = bpmn_xml::export(&b.sheet, &Sizes::new(), &HashMap::new());
    assert!(xml.contains("bpmnElement=\"Process_1\""));
    assert!(!xml.contains("<collaboration"));
    // The inner tasks and their flow are nested in the sub-process.
    let open = xml.find("<subProcess id=").unwrap();
    let close = xml.find("</subProcess>").unwrap();
    let inner = &xml[open..close];
    assert!(
        inner.contains("<serviceTask")
            && inner.contains("<scriptTask")
            && inner.matches("<sequenceFlow").count() == 1,
        "{inner}"
    );
    assert!(xml.contains("isExpanded=\"true\"") && xml.contains("isExpanded=\"false\""));
    assert_eq!(
        signature(&bpmn_xml::import(&xml, "Diagramm").unwrap()),
        signature(&b.sheet)
    );
}

/// A file as bpmn.io writes it (prefixed elements, incoming/outgoing, data associations).
const BPMN_IO: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:collaboration id="Collaboration_0">
    <bpmn:participant id="Participant_1" name="Shop" processRef="Process_1" />
    <bpmn:participant id="Participant_2" name="Bank" />
    <bpmn:messageFlow id="Flow_m" sourceRef="Activity_1" targetRef="Participant_2" />
  </bpmn:collaboration>
  <bpmn:process id="Process_1" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" name="Start"><bpmn:outgoing>Flow_1</bpmn:outgoing></bpmn:startEvent>
    <bpmn:serviceTask id="Activity_1" name="Zahlung anfordern">
      <bpmn:incoming>Flow_1</bpmn:incoming>
      <bpmn:dataOutputAssociation id="DataOutputAssociation_1"><bpmn:targetRef>DataStoreReference_1</bpmn:targetRef></bpmn:dataOutputAssociation>
    </bpmn:serviceTask>
    <bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_1" targetRef="Activity_1" />
    <bpmn:dataStoreReference id="DataStoreReference_1" name="Zahlungen" />
    <bpmn:endEvent id="Event_end"><bpmn:terminateEventDefinition id="T1" /></bpmn:endEvent>
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Collaboration_0">
      <bpmndi:BPMNShape id="Participant_1_di" bpmnElement="Participant_1" isHorizontal="true"><dc:Bounds x="120" y="80" width="600" height="250" /></bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Participant_2_di" bpmnElement="Participant_2" isHorizontal="true"><dc:Bounds x="120" y="400" width="600" height="60" /></bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1"><dc:Bounds x="192" y="162" width="36" height="36" /></bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Activity_1_di" bpmnElement="Activity_1"><dc:Bounds x="280" y="140" width="100" height="80" /></bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="DataStoreReference_1_di" bpmnElement="DataStoreReference_1"><dc:Bounds x="305" y="255" width="50" height="50" /></bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_end_di" bpmnElement="Event_end"><dc:Bounds x="500" y="162" width="36" height="36" /></bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_1_di" bpmnElement="Flow_1"><di:waypoint x="228" y="180" /><di:waypoint x="280" y="180" /></bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>"#;

#[test]
fn reads_a_file_from_bpmn_io() {
    let sheet = bpmn_xml::import(BPMN_IO, "Import").unwrap();
    let (nodes, edges) = signature(&sheet);
    assert_eq!(
        nodes,
        [
            "bpmn.data_store | Zahlungen | 330,280 50x50",
            "bpmn.end.terminate |  | 518,180 36x36",
            "bpmn.pool | Bank | 420,430 600x60",
            "bpmn.pool | Shop | 420,205 600x250",
            "bpmn.start | Start | 210,180 36x36",
            "bpmn.task.service | Zahlung anfordern | 330,180 100x80",
        ]
    );
    assert_eq!(
        edges,
        [
            "bpmn.data_association | Zahlung anfordern -> Zahlungen | ",
            "bpmn.message_flow | Zahlung anfordern -> Bank | ",
            "bpmn.sequence_flow | Start -> Zahlung anfordern | "
        ]
    );
    assert!(check(&sheet, &Sizes::new()).is_empty());
    assert!(bpmn_xml::import("<html/>", "x").is_err());
    assert!(bpmn_xml::import("kaputt", "x").is_err());
}

#[test]
fn bpmn_rules_explain_what_is_wrong() {
    let (mut b, ids) = two_pools();
    assert_eq!(
        check(&b.sheet, &Sizes::new()),
        vec![],
        "the sample is clean"
    );
    b.edge("bpmn.sequence_flow", ids["bestellen"], ids["pruefen"], "");
    b.edge("bpmn.message_flow", ids["pruefen"], ids["packen"], "");
    b.edge("bpmn.sequence_flow", ids["gw"], ids["start"], "");
    b.edge("bpmn.sequence_flow", ids["ende"], ids["packen"], "");
    b.edge("bpmn.sequence_flow", ids["packen"], ids["daten"], "");
    let mut rules: Vec<String> = check(&b.sheet, &Sizes::new())
        .into_iter()
        .map(|p| p.rule)
        .collect();
    rules.sort();
    assert_eq!(
        rules,
        [
            "bpmn.end_event_outgoing",
            "bpmn.message_flow_same_pool",
            "bpmn.sequence_flow_crosses_pool",
            "bpmn.sequence_flow_ends",
            "bpmn.start_event_incoming"
        ]
    );
    let p = check(&b.sheet, &Sizes::new())
        .into_iter()
        .find(|p| p.rule == "bpmn.sequence_flow_crosses_pool")
        .unwrap();
    assert!(
        p.message_de.contains("„Bestellen“ → „Bestellung prüfen“")
            && p.message_de.contains("Nachrichtenfluss")
    );
    assert_eq!((p.nodes.len(), p.edges.len()), (2, 1));
}

#[test]
fn archimate_round_trip_and_rule() {
    let mut b = Builder::new(SheetKind::Archimate);
    let actor = b.node("archimate.BusinessActor", "Kunde", 100.0, 100.0);
    let process = b.node(
        "archimate.BusinessProcess",
        "Bestellung <abwickeln>",
        300.0,
        100.0,
    );
    let app = b.node("archimate.ApplicationComponent", "Shop & CRM", 300.0, 240.0);
    let node = b.node("archimate.Node", "Cluster", 300.0, 380.0);
    let group = b.sized("archimate.Grouping", "Vertrieb", 300.0, 170.0, 300.0, 260.0);
    b.sheet.nodes.get_mut(&app).unwrap().note = "Läuft in der Cloud".into();
    b.edge("archimate.Assignment", actor, process, "");
    b.edge("archimate.Serving", app, process, "unterstützt");
    b.edge("archimate.Realization", node, app, "");
    let _ = group;
    let sizes = Sizes::new();
    let xml = archimate_xml::export("Modell", &[(&b.sheet, &sizes)], "en");
    for must in [
        "<model xmlns=\"http://www.opengroup.org/xsd/archimate/3.0/\"",
        "xsi:type=\"BusinessActor\"",
        "<name xml:lang=\"en\">Shop &amp; CRM</name>",
        "<documentation xml:lang=\"en\">Läuft in der Cloud</documentation>",
        "xsi:type=\"Serving\"",
        "xsi:type=\"Diagram\"",
        "xsi:type=\"Element\" x=\"35\" y=\"70\" w=\"130\" h=\"60\"",
        "xsi:type=\"Relationship\"",
    ] {
        assert!(xml.contains(must), "missing {must}\n{xml}");
    }
    // Schema order: name, elements, relationships, views.
    let pos = |s: &str| xml.find(s).unwrap();
    assert!(pos("<elements>") < pos("<relationships>") && pos("<relationships>") < pos("<views>"));

    let (title, sheets) = archimate_xml::import(&xml, "Blatt").unwrap();
    assert_eq!(title, "Modell");
    assert_eq!(sheets.len(), 1);
    assert_eq!(signature(&sheets[0]), signature(&b.sheet));
    assert_eq!(
        sheets[0]
            .nodes
            .values()
            .find(|n| n.text == "Shop & CRM")
            .unwrap()
            .note,
        "Läuft in der Cloud"
    );
    assert_eq!(
        sheets[0].nodes[&sheets[0].roots[0]].kind.as_deref(),
        Some("archimate.Grouping")
    );

    assert!(check(&b.sheet, &sizes).is_empty());
    b.edge("archimate.Specialization", actor, app, "");
    let problems = check(&b.sheet, &sizes);
    assert_eq!(problems.len(), 1);
    assert_eq!(problems[0].rule, "archimate.specialization_types");

    // A model without views still shows its elements.
    let bare = r#"<model xmlns="http://www.opengroup.org/xsd/archimate/3.0/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" identifier="m"><name>M</name>
      <elements><element identifier="a" xsi:type="Goal"><name>Wachstum</name></element><element identifier="b" xsi:type="Principle"><name>Einfach</name></element></elements>
      <relationships><relationship identifier="r" source="b" target="a" xsi:type="Realization"/></relationships></model>"#;
    let (_, sheets) = archimate_xml::import(bare, "Blatt").unwrap();
    assert_eq!((sheets[0].nodes.len(), sheets[0].edges.len()), (2, 1));
    assert!(archimate_xml::import("<model/>", "x").is_err());
}

/// What issue 1 reports, with a file of our own: a property on both elements,
/// a free label, a container around elements and an empty one.
#[test]
fn archimate_properties_labels_and_containers_survive_the_exchange() {
    let sample = include_str!("data/archimate_properties.xml");
    let (title, sheets) = archimate_xml::import(sample, "Blatt").unwrap();
    assert_eq!(title, "Rechnungseingang");
    let sheet = &sheets[0];
    let by_text = |sheet: &Sheet, text: &str| {
        sheet
            .nodes
            .values()
            .find(|n| n.text == text)
            .unwrap_or_else(|| panic!("no node {text}"))
            .clone()
    };
    let props = |sheet: &Sheet, text: &str| -> Vec<(String, String)> {
        by_text(sheet, text)
            .properties
            .iter()
            .map(|p| (p.name.clone(), p.value.clone()))
            .collect()
    };
    // Properties carry the name of their definition.
    assert_eq!(
        props(sheet, "Rechnung prüfen"),
        [("Reifegrad".to_string(), "produktiv".to_string())]
    );
    assert_eq!(
        props(sheet, "Belegerkennung"),
        [("Reifegrad".to_string(), "geplant".to_string())]
    );
    // A label is a topic without a notation type, where the file has it.
    let label = by_text(sheet, "Überblick Rechnungseingang");
    assert_eq!(label.kind, None);
    assert_eq!(
        (label.position.x, label.position.y, label.size.unwrap().x),
        (150.0, 35.0, 240.0)
    );
    // A container is a frame around the elements it holds.
    assert_eq!(sheet.frames.len(), 1);
    let frame = sheet.frames.values().next().unwrap();
    assert_eq!(frame.title, "Buchhaltung");
    let mut members: Vec<String> = frame
        .members
        .iter()
        .map(|id| sheet.nodes[id].text.clone())
        .collect();
    members.sort();
    assert_eq!(members, ["Belegerkennung", "Rechnung prüfen"]);
    // An empty container has nothing to frame: a box of its size with its label.
    let legend = by_text(sheet, "Legende");
    assert_eq!(
        (legend.kind, legend.size.map(|s| (s.x, s.y))),
        (None, Some((180.0, 90.0)))
    );
    assert_eq!((sheet.nodes.len(), sheet.edges.len()), (4, 1));

    // Written back: definitions after the relationships and before the views,
    // properties on the elements, the frame as a container, the label as a
    // label, and the language that was asked for.
    let sizes = Sizes::new();
    let xml = archimate_xml::export(&title, &[(sheet, &sizes)], "de");
    for must in [
        "<propertyDefinitions>",
        "type=\"string\"",
        "<name xml:lang=\"de\">Reifegrad</name>",
        "<value xml:lang=\"de\">produktiv</value>",
        "<value xml:lang=\"de\">geplant</value>",
        "xsi:type=\"Container\"",
        "<label xml:lang=\"de\">Buchhaltung</label>",
        "xsi:type=\"Label\"",
        "<label xml:lang=\"de\">Überblick Rechnungseingang</label>",
        "<name xml:lang=\"de\">Rechnung prüfen</name>",
    ] {
        assert!(xml.contains(must), "missing {must}\n{xml}");
    }
    assert!(!xml.contains("xml:lang=\"en\""), "{xml}");
    // One definition for the two uses of "Reifegrad".
    assert_eq!(xml.matches("<propertyDefinition ").count(), 1);
    assert_eq!(xml.matches("propertyDefinitionRef=").count(), 2);
    let pos = |s: &str| xml.find(s).unwrap();
    assert!(
        pos("</relationships>") < pos("<propertyDefinitions>")
            && pos("</propertyDefinitions>") < pos("<views>")
    );
    // In an element: name, documentation, properties.
    let element = &xml[pos("<name xml:lang=\"de\">Rechnung prüfen</name>")..];
    let element = &element[..element.find("</element>").unwrap()];
    assert!(
        element.contains("<properties>") && element.contains("produktiv"),
        "{element}"
    );
    roxmltree::Document::parse(&xml).unwrap();

    // And read again it is the same model.
    let (_, again) = archimate_xml::import(&xml, "Blatt").unwrap();
    let again = &again[0];
    assert_eq!(
        props(again, "Rechnung prüfen"),
        props(sheet, "Rechnung prüfen")
    );
    assert_eq!(
        props(again, "Belegerkennung"),
        props(sheet, "Belegerkennung")
    );
    assert_eq!(by_text(again, "Überblick Rechnungseingang").kind, None);
    assert_eq!(again.frames.len(), 1);
    let frame = again.frames.values().next().unwrap();
    assert_eq!(
        (frame.title.as_str(), frame.members.len()),
        ("Buchhaltung", 2)
    );
    assert_eq!((again.nodes.len(), again.edges.len()), (4, 1));
    for text in [
        "Rechnung prüfen",
        "Belegerkennung",
        "Überblick Rechnungseingang",
        "Legende",
    ] {
        let (a, b) = (by_text(sheet, text), by_text(again, text));
        assert_eq!((a.position, a.size), (b.position, b.size), "{text}");
    }

    // A value without a known definition keeps the reference as its name;
    // a model without properties writes no definitions.
    let loose = sample
        .replace("<propertyDefinitions>", "<x>")
        .replace("</propertyDefinitions>", "</x>")
        .replace("<propertyDefinition ", "<y ")
        .replace("</propertyDefinition>", "</y>");
    let (_, s) = archimate_xml::import(&loose, "Blatt").unwrap();
    assert_eq!(props(&s[0], "Belegerkennung")[0].0, "pd-state");
    let mut plain = sheet.clone();
    for n in plain.nodes.values_mut() {
        n.properties.clear();
    }
    assert!(!archimate_xml::export("M", &[(&plain, &sizes)], "de").contains("propertyDefinition"));
}

/// The label of a diagram element stands in the middle of its shape; only
/// the text annotation is written from the left.
#[test]
fn labels_of_elements_are_centred() {
    use mindmap_core::TextAlign;
    use mindmap_notation::kind_style;
    for kind in [
        "archimate.Capability",
        "archimate.BusinessProcess",
        "bpmn.task",
        "bpmn.task.user",
        "bpmn.subprocess",
    ] {
        let style = kind_style(kind, false).unwrap_or_else(|| panic!("{kind} has a style"));
        assert_eq!(style.text_align, Some(TextAlign::Center), "{kind}");
    }
    assert_eq!(
        kind_style("bpmn.annotation", false).unwrap().text_align,
        Some(TextAlign::Left)
    );
}
