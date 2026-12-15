use mindmap_core::TaskStatus;
use mindmap_session::note_tasks::{Fields, format_line, parse_line, tasks_in};
use mindmap_session::vault::Vault;
use mindmap_session::{Session, dispatch};
use serde_json::json;

fn fields(text: &str) -> Fields {
    Fields {
        text: text.into(),
        ..Fields::default()
    }
}

#[test]
fn a_checkbox_line_is_a_task_with_what_the_line_says() {
    let f = parse_line(
        "  - [ ] Angebot einholen @Anna @[Ben Kurz] #einkauf #q1 !2 +[Haus am See] ~Finanzen 🛫 2026-12-10 📅 2026-12-18",
    )
    .unwrap();
    assert_eq!(
        f,
        Fields {
            text: "Angebot einholen".into(),
            status: TaskStatus::Open,
            priority: Some(2),
            start: Some("2026-12-10".into()),
            due: Some("2026-12-18".into()),
            completed: None,
            people: vec!["Anna".into(), "Ben Kurz".into()],
            tags: vec!["einkauf".into(), "q1".into()],
            project: "Haus am See".into(),
            subject: "Finanzen".into(),
        }
    );
    // The mark in the box is the status.
    for (mark, status) in [
        (" ", TaskStatus::Open),
        ("x", TaskStatus::Done),
        ("X", TaskStatus::Done),
        ("/", TaskStatus::InProgress),
        ("!", TaskStatus::Blocked),
        ("-", TaskStatus::Cancelled),
    ] {
        assert_eq!(
            parse_line(&format!("* [{mark}] a")).unwrap().status,
            status,
            "{mark}"
        );
    }
    assert_eq!(
        parse_line("1. [x] Fertig ✅ 2026-12-01")
            .unwrap()
            .completed
            .as_deref(),
        Some("2026-12-01")
    );
    // What only looks like a mark stays text.
    let f = parse_line("- [ ] Ruf +49 30 123 an, a@b.de fragen! Preis ~ 5 € #").unwrap();
    assert_eq!(f.text, "Ruf +49 30 123 an, a@b.de fragen! Preis ~ 5 € #");
    assert!(
        f.people.is_empty() && f.tags.is_empty() && f.project.is_empty() && f.priority.is_none()
    );
    // No date, no due day: the words stay.
    assert_eq!(
        parse_line("- [ ] Termin 📅 bald").unwrap().text,
        "Termin 📅 bald"
    );
    assert_eq!(parse_line("- [ ] Termin 📅 2026-02-30").unwrap().due, None);
    // No tasks: plain list items, text, an empty box.
    for line in [
        "- offen",
        "[ ] ohne Punkt",
        "Text - [ ] mitten drin",
        "- [ ]",
        "- [ ]   ",
    ] {
        assert_eq!(parse_line(line), None, "{line}");
    }
}

#[test]
fn a_task_is_written_as_a_line_that_reads_back_the_same() {
    let f = Fields {
        text: "Angebot einholen".into(),
        status: TaskStatus::InProgress,
        priority: Some(2),
        start: Some("2026-12-10".into()),
        due: Some("2026-12-18".into()),
        completed: None,
        people: vec!["Anna".into(), "Ben Kurz".into()],
        tags: vec!["einkauf".into()],
        project: "Haus am See".into(),
        subject: "Finanzen".into(),
    };
    let line = format_line("  - [ ] alt", &f);
    assert_eq!(
        line,
        "  - [/] Angebot einholen @Anna @[Ben Kurz] #einkauf !2 +[Haus am See] ~Finanzen 🛫 2026-12-10 📅 2026-12-18"
    );
    assert_eq!(parse_line(&line).unwrap(), f);
    // Indent and bullet of the old line stay; a line that was none becomes a list item.
    assert_eq!(
        format_line("    3. [ ] alt", &fields("neu")),
        "    3. [ ] neu"
    );
    assert_eq!(format_line("  Text", &fields("neu")), "  - [ ] neu");
    let done = Fields {
        status: TaskStatus::Done,
        completed: Some("2026-12-15".into()),
        ..fields("neu")
    };
    assert_eq!(format_line("* [ ] alt", &done), "* [x] neu ✅ 2026-12-15");
}

#[test]
fn the_tasks_of_a_note_are_its_checkbox_lines_outside_code() {
    let text = "# Plan\n\n- [ ] Eins 📅 2026-12-18\nText\n  - [x] Zwei\n```\n- [ ] im Code\n```\n- [ ] Drei\n";
    let found: Vec<(usize, String)> = tasks_in(text)
        .into_iter()
        .map(|(line, f)| (line, f.text))
        .collect();
    assert_eq!(
        found,
        [
            (2, "Eins".to_string()),
            (4, "Zwei".to_string()),
            (8, "Drei".to_string())
        ]
    );
}

#[test]
fn the_folder_lists_its_tasks_and_changes_one_in_its_note() {
    let dir = tempfile::tempdir().unwrap();
    let v = Vault::open(dir.path()).unwrap();
    v.create(
        "Plan",
        "# Plan\n\n- [ ] Angebot einholen @Anna 📅 2026-12-18\n- [x] Auftakt\n",
    )
    .unwrap();
    v.create("Kunden/Nord", "Kein Kästchen\n").unwrap();
    v.create("Kunden/Süd", "- [ ] Besuch +Vertrieb\n").unwrap();
    let all = v.tasks();
    let brief: Vec<(&str, usize, &str)> = all
        .iter()
        .map(|t| (t.note.as_str(), t.line, t.fields.text.as_str()))
        .collect();
    assert_eq!(
        brief,
        [
            ("Kunden/Süd", 0, "Besuch"),
            ("Plan", 2, "Angebot einholen"),
            ("Plan", 3, "Auftakt")
        ]
    );
    assert_eq!(all[1].raw, "- [ ] Angebot einholen @Anna 📅 2026-12-18");

    // Moved to another day and taken on: the line in the note changes, the rest stays.
    let mut f = all[1].fields.clone();
    f.due = Some("2026-12-21".into());
    f.status = TaskStatus::InProgress;
    let changed = v.set_task("Plan", 2, &all[1].raw, &f).unwrap();
    assert_eq!(changed.fields, f);
    assert_eq!(
        v.read("Plan").unwrap(),
        "# Plan\n\n- [/] Angebot einholen @Anna 📅 2026-12-21\n- [x] Auftakt\n"
    );
    // The note changed since it was read: nothing is written.
    assert!(v.set_task("Plan", 2, &all[1].raw, &f).is_err());
    assert!(v.set_task("Plan", 9, "x", &f).is_err());
    assert!(v.set_task("Fehlt", 0, "x", &f).is_err());
    // A task needs a text, on one line.
    assert!(
        v.set_task("Plan", 3, "- [x] Auftakt", &fields(" "))
            .is_err()
    );
    assert!(
        v.set_task("Plan", 3, "- [x] Auftakt", &fields("a\nb"))
            .is_err()
    );

    // Through the session, as the interface calls it.
    let mut s = Session::new_document("", "Blatt", "Thema");
    dispatch(&mut s, "vault_open", json!({ "path": dir.path() })).unwrap();
    let listed = dispatch(&mut s, "vault_tasks", json!(null)).unwrap();
    assert_eq!(listed.as_array().unwrap().len(), 3);
    assert_eq!(listed[1]["fields"]["people"], json!(["Anna"]));
    let mut task = listed[2]["fields"].clone();
    task["status"] = json!("open");
    task["subject"] = json!("Projektstart");
    let set = dispatch(
        &mut s,
        "vault_task_set",
        json!({ "name": "Plan", "line": 3, "raw": listed[2]["raw"], "task": task }),
    )
    .unwrap();
    assert_eq!(set["raw"], "- [ ] Auftakt ~Projektstart");
    assert!(
        dispatch(
            &mut s,
            "vault_task_set",
            json!({ "name": "Plan", "line": 3, "raw": "veraltet", "task": task })
        )
        .is_err()
    );
}

#[test]
fn an_indented_check_box_is_a_subtask_and_one_can_be_added() {
    let dir = tempfile::tempdir().unwrap();
    let text = "# Plan\n\n- [ ] Umzug\n  - [x] Kartons\n  - Hinweis\n    - [ ] Etiketten\n  - [ ] Wagen\n- [ ] Feier\n\nText\n  - [ ] Für sich\n";
    std::fs::write(dir.path().join("Plan.md"), text).unwrap();
    let mut s = Session::new_document("", "Blatt", "Thema");
    dispatch(&mut s, "vault_open", json!({ "path": dir.path() })).unwrap();
    let tasks = dispatch(&mut s, "vault_tasks", json!(null)).unwrap();
    let parents: Vec<(String, Option<u64>)> = tasks
        .as_array()
        .unwrap()
        .iter()
        .map(|t| {
            (
                t["fields"]["text"].as_str().unwrap().to_string(),
                t["parent"].as_u64(),
            )
        })
        .collect();
    // The nearest task above with less indent; a plain item in between does not break the chain,
    // a paragraph does.
    assert_eq!(
        parents,
        [
            ("Umzug".to_string(), None),
            ("Kartons".to_string(), Some(2)),
            ("Etiketten".to_string(), Some(2)),
            ("Wagen".to_string(), Some(2)),
            ("Feier".to_string(), None),
            ("Für sich".to_string(), None),
        ]
    );

    // A new subtask goes below the task and what belongs to it, one step further in.
    let added = dispatch(
        &mut s,
        "vault_task_add",
        json!({ "name": "Plan", "line": 2, "raw": "- [ ] Umzug", "text": "  Schlüssel  abgeben " }),
    )
    .unwrap();
    assert_eq!(
        (
            added["line"].as_u64(),
            added["parent"].as_u64(),
            added["raw"].as_str()
        ),
        (Some(7), Some(2), Some("  - [ ] Schlüssel abgeben"))
    );
    assert_eq!(
        std::fs::read_to_string(dir.path().join("Plan.md")).unwrap(),
        text.replace("- [ ] Feier", "  - [ ] Schlüssel abgeben\n- [ ] Feier")
    );
    // Below a subtask it goes one step further.
    let deeper = dispatch(
        &mut s,
        "vault_task_add",
        json!({ "name": "Plan", "line": 3, "raw": "  - [x] Kartons", "text": "Zählen" }),
    )
    .unwrap();
    assert_eq!(
        (
            deeper["line"].as_u64(),
            deeper["parent"].as_u64(),
            deeper["raw"].as_str()
        ),
        (Some(4), Some(3), Some("    - [ ] Zählen"))
    );
    // A note that changed meanwhile, or an empty text, is refused.
    assert!(
        dispatch(
            &mut s,
            "vault_task_add",
            json!({ "name": "Plan", "line": 2, "raw": "- [ ] Anders", "text": "x" })
        )
        .is_err()
    );
    assert!(
        dispatch(
            &mut s,
            "vault_task_add",
            json!({ "name": "Plan", "line": 2, "raw": "- [ ] Umzug", "text": "  " })
        )
        .is_err()
    );
}

#[test]
fn a_typed_line_is_read_and_a_task_is_added_to_and_taken_from_a_note() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("Plan.md"), "# Plan\n\nText").unwrap();
    let mut s = Session::new_document("", "Blatt", "Thema");

    // What is typed for a new task is read like a line of a note; no folder is needed for that.
    let read = dispatch(
        &mut s,
        "vault_task_parse",
        json!({ "text": "Angebot prüfen +Haus @Anna !2 #einkauf" }),
    )
    .unwrap();
    assert_eq!(read["text"], "Angebot prüfen");
    assert_eq!(read["project"], "Haus");
    assert_eq!(read["people"], json!(["Anna"]));
    assert_eq!(read["priority"], 2);
    assert_eq!(read["tags"], json!(["einkauf"]));
    assert!(dispatch(&mut s, "vault_task_parse", json!({ "text": "  " })).is_err());

    dispatch(&mut s, "vault_open", json!({ "path": dir.path() })).unwrap();
    let mut task = read.clone();
    task["due"] = json!("2026-12-18");

    // Into a note that exists: a new line at its end.
    let made = dispatch(
        &mut s,
        "vault_task_new",
        json!({ "name": "Plan", "task": task }),
    )
    .unwrap();
    assert_eq!(made["line"], 3);
    assert_eq!(made["fields"]["due"], "2026-12-18");
    assert_eq!(
        std::fs::read_to_string(dir.path().join("Plan.md")).unwrap(),
        "# Plan\n\nText\n- [ ] Angebot prüfen @Anna #einkauf !2 +Haus 📅 2026-12-18\n"
    );

    // Into a note that does not exist yet: the note is made, with its name as heading.
    let first = dispatch(
        &mut s,
        "vault_task_new",
        json!({ "name": "Eingang", "task": task }),
    )
    .unwrap();
    assert_eq!(first["note"], "Eingang");
    let inbox = std::fs::read_to_string(dir.path().join("Eingang.md")).unwrap();
    assert!(
        inbox.starts_with("# Eingang\n\n- [ ] Angebot prüfen"),
        "{inbox}"
    );
    let listed = dispatch(&mut s, "vault_tasks", json!(null)).unwrap();
    assert_eq!(listed.as_array().unwrap().len(), 2);

    // Taking it back removes the line, as long as it still stands as it was written.
    assert!(
        dispatch(
            &mut s,
            "vault_task_remove",
            json!({ "name": "Plan", "line": 3, "raw": "- [ ] anders" })
        )
        .is_err()
    );
    dispatch(
        &mut s,
        "vault_task_remove",
        json!({ "name": "Plan", "line": 3, "raw": made["raw"] }),
    )
    .unwrap();
    assert_eq!(
        std::fs::read_to_string(dir.path().join("Plan.md")).unwrap(),
        "# Plan\n\nText\n"
    );
}
