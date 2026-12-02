use mindmap_session::study::{blank, gaps};
use mindmap_session::{Session, dispatch};
use serde_json::{Value, json};

#[test]
fn gaps_in_marked_text() {
    let t = "Die ==Marge== ist ==12 %==, nicht mehr.";
    assert_eq!(gaps(t).len(), 2);
    assert_eq!(blank(t, Some(1)), "Die Marge ist [ … ], nicht mehr.");
    assert_eq!(blank(t, None), "Die [ … ] ist [ … ], nicht mehr.");
    assert_eq!(blank("ohne == Marken", None), "ohne == Marken");
    assert!(gaps("a ==  == b ==offen").is_empty());
}

fn rate(
    s: &mut Session,
    sheet: mindmap_core::SheetId,
    node: mindmap_core::NodeId,
    card: &str,
    grade: &str,
) {
    let p = json!({ "sheet": sheet, "node": node, "card": card, "grade": grade, "today": "2026-12-02" });
    dispatch(s, "rate", p).unwrap();
}

fn cards(s: &mut Session, today: &str) -> Value {
    dispatch(s, "study_cards", json!({ "today": today, "locale": "de" })).unwrap()
}

#[test]
fn cards_come_from_the_map_and_follow_the_plan() {
    let dir = tempfile::tempdir().unwrap();
    let mut s = Session::new_document("Lernstoff", "Blatt", "Vertrieb");
    let st = s.state();
    let sheet = st.document.sheets[0].id;
    let root = st.document.sheets[0].roots[0];
    let (a, b, c) = (
        mindmap_core::NodeId::new(),
        mindmap_core::NodeId::new(),
        mindmap_core::NodeId::new(),
    );
    let add = |n, parent, i: usize, text: &str| json!({ "type": "add_node", "sheet": sheet, "node": n, "parent": parent, "index": i, "text": text, "position": { "x": 0, "y": 0 } });
    dispatch(&mut s, "execute", json!({ "command": { "type": "batch", "commands": [
        add(a, root, 0, "Akquise"), add(b, root, 1, "Angebot"), add(c, root, 2, "Abschluss"),
        { "type": "set_note", "sheet": sheet, "node": a, "note": "Erstkontakt per ==Telefon==.\n\nZiel: ==3 Termine== je Woche." },
        { "type": "set_cards", "sheet": sheet, "node": b, "cards": [
            { "id": "1", "front": "Wie lange gilt ein Angebot?", "back": "30 Tage", "proposed": false },
            { "id": "2", "front": "Rabatt bis ==10 %== ohne Freigabe", "back": "", "proposed": false },
            { "id": "3", "front": "Vorschlag?", "back": "Ja", "proposed": true } ] },
    ] } })).unwrap();
    assert_eq!(
        cards(&mut s, "2026-12-02")["cards"],
        json!([]),
        "nothing is learning material yet"
    );
    assert_eq!(
        cards(&mut s, "2026-12-02")["proposed"]
            .as_array()
            .unwrap()
            .len(),
        1
    );

    dispatch(
        &mut s,
        "execute",
        json!({ "command": { "type": "set_study", "sheet": sheet, "node": root, "study": true } }),
    )
    .unwrap();
    let st = cards(&mut s, "2026-12-02");
    let list = st["cards"].as_array().unwrap();
    let key = |c: &Value| {
        format!(
            "{}/{}",
            c["path"].as_str().unwrap().rsplit(" › ").next().unwrap(),
            c["card"].as_str().unwrap()
        )
    };
    assert_eq!(
        list.iter().map(key).collect::<Vec<_>>(),
        [
            "Vertrieb/children",
            "Akquise/topic",
            "Akquise/gap:0",
            "Akquise/gap:1",
            "Angebot/own:1",
            "Angebot/own:2"
        ]
    );
    assert_eq!(
        list[0]["back"], "1. Akquise\n2. Angebot\n3. Abschluss",
        "a process is asked in order"
    );
    assert_eq!(
        list[1]["back"],
        "Erstkontakt per Telefon.\n\nZiel: 3 Termine je Woche."
    );
    assert_eq!(list[3]["front"], "Was fehlt?\n\nZiel: [ … ] je Woche.");
    assert_eq!(list[3]["back"], "3 Termine");
    assert_eq!(
        (
            list[5]["front"].as_str().unwrap(),
            list[5]["back"].as_str().unwrap()
        ),
        ("Rabatt bis [ … ] ohne Freigabe", "10 %")
    );
    assert!(list.iter().all(|c| c["status"] == "new"));
    assert_eq!(st["mastery"][a.0.to_string()], "new");

    // Rating schedules the card; it is due again on its day, and undo takes the rating back.
    rate(&mut s, sheet, a, "topic", "good");
    rate(&mut s, sheet, a, "gap:0", "again");
    let st = cards(&mut s, "2026-12-02");
    let status = |st: &Value, k: &str| {
        st["cards"]
            .as_array()
            .unwrap()
            .iter()
            .find(|c| key(c) == k)
            .unwrap()["status"]
            .clone()
    };
    assert_eq!(
        (status(&st, "Akquise/topic"), status(&st, "Akquise/gap:0")),
        (json!("later"), json!("due"))
    );
    assert_eq!(status(&cards(&mut s, "2026-12-03"), "Akquise/topic"), "due");
    assert_eq!(
        st["mastery"][a.0.to_string()],
        "new",
        "the weakest card counts: one gap was never asked"
    );
    dispatch(&mut s, "undo", json!(null)).unwrap();
    assert_eq!(status(&cards(&mut s, "2026-12-02"), "Akquise/gap:0"), "new");
    assert!(
        dispatch(
            &mut s,
            "rate",
            json!({ "sheet": sheet, "node": a, "card": "topic", "grade": "good", "today": "heute" })
        )
        .is_err()
    );

    // Only one branch.
    let st = dispatch(
        &mut s,
        "study_cards",
        json!({ "today": "2026-12-02", "locale": "en", "node": b }),
    )
    .unwrap();
    assert_eq!(st["cards"].as_array().unwrap().len(), 2);

    // Notes kept as files are learning material too.
    dispatch(&mut s, "vault_open", json!({ "path": dir.path() })).unwrap();
    dispatch(
        &mut s,
        "vault_write",
        json!({ "name": "Abschluss", "content": "Unterschrift durch ==zwei== Personen." }),
    )
    .unwrap();
    dispatch(&mut s, "execute", json!({ "command": { "type": "set_note_ref", "sheet": sheet, "node": c, "note_ref": "Abschluss" } })).unwrap();
    let st = cards(&mut s, "2026-12-02");
    assert!(
        st["cards"]
            .as_array()
            .unwrap()
            .iter()
            .any(|x| key(x) == "Abschluss/gap:0" && x["back"] == "zwei")
    );

    // Anki text import.
    let file = dir.path().join("karten.txt");
    let r = dispatch(
        &mut s,
        "study_export",
        json!({ "path": file, "today": "2026-12-02", "locale": "de" }),
    )
    .unwrap();
    assert_eq!(r["cards"], 8);
    let text = std::fs::read_to_string(&file).unwrap();
    assert!(text.starts_with("#separator:tab\n#html:true\n#notetype:Basic\n#deck:Lernstoff\n"));
    assert!(text.contains(
        "<small>Vertrieb › Angebot</small><br>Wie lange gilt ein Angebot?\t30 Tage\town\n"
    ));
    assert!(text.contains("1. Akquise<br>2. Angebot<br>3. Abschluss"));
}
