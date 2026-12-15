use std::time::{Duration, Instant};

use mindmap_assist::{Decoder, Jobs, Kind, Options, command_line, dispatch, find_binary};
use serde_json::{Value, json};

fn feed(kind: Kind, chunks: &[&str]) -> (String, Option<String>) {
    let mut d = Decoder::new(kind);
    for c in chunks {
        d.push(c.as_bytes());
    }
    d.finish();
    (d.text().to_string(), d.error().map(str::to_string))
}

#[test]
fn plain_output_is_the_answer_also_when_a_character_is_cut_in_two() {
    let bytes = "Grüße aus Köln".as_bytes();
    let mut d = Decoder::new(Kind::Plain);
    // Cut inside the two bytes of "ü".
    d.push(&bytes[..3]);
    assert_eq!(d.text(), "Gr");
    d.push(&bytes[3..]);
    d.finish();
    assert_eq!(d.text(), "Grüße aus Köln");
    assert_eq!(d.error(), None);
}

#[test]
fn claude_code_streams_text_deltas_and_reports_errors() {
    let lines = [
        r#"{"type":"system","subtype":"init","session_id":"x"}"#,
        "\n",
        r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"Hal"}}}"#,
        "\n{\"type\":\"stream_event\",\"event\":{\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_del",
        "ta\",\"text\":\"lo\"}}}\n",
        r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"hm"}}}"#,
        "\n",
        r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Hallo"}]}}"#,
        "\n",
        r#"{"type":"result","subtype":"success","is_error":false,"result":"Hallo"}"#,
        "\n",
    ];
    assert_eq!(
        feed(Kind::ClaudeStream, &lines),
        ("Hallo".to_string(), None)
    );
    // Without deltas the final result is the answer.
    let only = [
        r#"{"type":"result","subtype":"success","is_error":false,"result":"Fertig"}"#,
        "\n",
    ];
    assert_eq!(feed(Kind::ClaudeStream, &only).0, "Fertig");
    let failed = [
        r#"{"type":"result","subtype":"error_during_execution","is_error":true,"result":"Not logged in"}"#,
        "\n",
    ];
    assert_eq!(
        feed(Kind::ClaudeStream, &failed),
        (String::new(), Some("Not logged in".to_string()))
    );
    // A line that is no JSON is skipped, not shown.
    assert_eq!(feed(Kind::ClaudeStream, &["warning: something\n"]).0, "");
}

#[test]
fn opencode_and_codex_events_give_text_and_errors() {
    let oc = [
        r#"{"type":"step_start","part":{"type":"step-start"}}"#,
        "\n",
        r#"{"type":"text","part":{"type":"text","text":"Erster Teil."}}"#,
        "\n",
        r#"{"type":"text","part":{"type":"text","text":" Zweiter Teil."}}"#,
        "\n",
    ];
    assert_eq!(
        feed(Kind::OpencodeJson, &oc).0,
        "Erster Teil. Zweiter Teil."
    );
    let oc_err = [
        r#"{"type":"error","error":{"type":"provider.invalid-request","message":"Model x has been deprecated.","status":410}}"#,
        "\n",
    ];
    assert_eq!(
        feed(Kind::OpencodeJson, &oc_err).1.as_deref(),
        Some("Model x has been deprecated.")
    );

    let cx = [
        r#"{"type":"thread.started","thread_id":"t"}"#,
        "\n",
        r#"{"type":"item.completed","item":{"id":"item_1","type":"reasoning","text":"denke"}}"#,
        "\n",
        r#"{"type":"item.completed","item":{"id":"item_3","type":"agent_message","text":"Antwort eins"}}"#,
        "\n",
        r#"{"type":"item.completed","item":{"id":"item_4","type":"agent_message","text":"Antwort zwei"}}"#,
        "\n",
    ];
    assert_eq!(feed(Kind::CodexJson, &cx).0, "Antwort eins\n\nAntwort zwei");
    let cx_err = [
        r#"{"type":"turn.failed","error":{"message":"stream disconnected"}}"#,
        "\n",
    ];
    assert_eq!(
        feed(Kind::CodexJson, &cx_err).1.as_deref(),
        Some("stream disconnected")
    );
    let cx_err2 = [r#"{"type":"error","message":"unauthorized"}"#, "\n"];
    assert_eq!(
        feed(Kind::CodexJson, &cx_err2).1.as_deref(),
        Some("unauthorized")
    );
}

#[test]
fn each_assistant_is_called_for_one_answer_and_reads_the_question_from_stdin() {
    let plain = Options::default();
    let args = |provider: &str, model: &str, o: &Options| {
        let line = command_line(provider, model, "SYSTEM", o).unwrap();
        (line.program, line.args, line.kind, line.system_in_stdin)
    };
    let strs = |a: &[&str]| a.iter().map(|x| x.to_string()).collect::<Vec<_>>();
    let (p, a, k, s) = args("claude", "sonnet", &plain);
    assert_eq!((p.as_str(), k, s), ("claude", Kind::ClaudeStream, false));
    assert_eq!(
        a,
        strs(&[
            "-p",
            "--output-format",
            "stream-json",
            "--verbose",
            "--include-partial-messages",
            "--tools",
            "",
            "--no-session-persistence",
            "--setting-sources",
            "",
            "--strict-mcp-config",
            "--system-prompt",
            "SYSTEM",
            "--model",
            "sonnet",
        ])
    );
    assert!(
        !args("claude", "", &plain)
            .1
            .contains(&"--model".to_string())
    );

    let (p, a, k, s) = args("codex", "", &plain);
    assert_eq!((p.as_str(), k, s), ("codex", Kind::CodexJson, true));
    assert_eq!(
        a,
        strs(&[
            "exec",
            "--json",
            "--skip-git-repo-check",
            "--ephemeral",
            "--sandbox",
            "read-only",
            "-"
        ])
    );
    assert_eq!(
        args("codex", "gpt-x", &plain).1[6..],
        strs(&["-m", "gpt-x", "-"])
    );

    // OpenCode would write files and run commands by itself; its read-only
    // agent is the only thing found to keep it from that.
    let (p, a, k, s) = args("opencode", "anthropic/claude-haiku-5-5", &plain);
    assert_eq!((p.as_str(), k, s), ("opencode", Kind::OpencodeJson, true));
    assert_eq!(
        a,
        strs(&[
            "run",
            "--format",
            "json",
            "--archived",
            "--agent",
            "plan",
            "-m",
            "anthropic/claude-haiku-5-5"
        ])
    );

    let (p, a, k, s) = args("ollama", "qwen3.6:27b", &plain);
    assert_eq!((p.as_str(), k, s), ("ollama", Kind::Plain, true));
    // Without the thinking phase, which takes minutes on a local model; a
    // model that does not know the option is asked again without it.
    assert_eq!(
        a,
        strs(&[
            "run",
            "qwen3.6:27b",
            "--think=false",
            "--hidethinking",
            "--nowordwrap"
        ])
    );
    assert_eq!(
        command_line("ollama", "qwen3.6:27b", "S", &plain)
            .unwrap()
            .fallback_args,
        Some(strs(&["run", "qwen3.6:27b", "--nowordwrap"]))
    );
    assert_eq!(
        command_line("claude", "", "S", &plain)
            .unwrap()
            .fallback_args,
        None
    );
    // Ollama cannot run without a model; nothing else is known.
    assert!(command_line("ollama", "", "S", &plain).is_err());
    assert!(command_line("unbekannt", "", "S", &plain).is_err());
    // A model name cannot smuggle in an option.
    assert!(command_line("claude", "--dangerously-skip-permissions", "S", &plain).is_err());
    assert!(command_line("ollama", "-x", "S", &plain).is_err());
}

#[test]
fn access_to_files_and_the_web_is_reading_only_and_effort_is_passed_on() {
    let open = Options {
        access: true,
        effort: "high".into(),
    };
    let args = |provider: &str, model: &str, o: &Options| {
        command_line(provider, model, "S", o).unwrap().args
    };
    let has =
        |a: &[String], pair: [&str; 2]| a.windows(2).any(|w| w[0] == pair[0] && w[1] == pair[1]);

    // Claude Code: tools that read and fetch, none that write or run.
    let a = args("claude", "", &open);
    let tools = "Read,Glob,Grep,WebFetch,WebSearch";
    assert!(
        has(&a, ["--tools", tools]) && has(&a, ["--allowedTools", tools]),
        "{a:?}"
    );
    assert!(has(&a, ["--effort", "high"]), "{a:?}");
    for forbidden in [
        "Write",
        "Edit",
        "Bash",
        "bypassPermissions",
        "--dangerously-skip-permissions",
    ] {
        assert!(
            !a.iter().any(|x| x.contains(forbidden)),
            "{forbidden} in {a:?}"
        );
    }
    let closed = args("claude", "", &Options::default());
    assert!(
        has(&closed, ["--tools", ""])
            && !closed.contains(&"--allowedTools".to_string())
            && !closed.contains(&"--effort".to_string())
    );

    // Codex stays in its read-only sandbox; effort is a setting of its own.
    let a = args("codex", "", &open);
    assert!(
        has(&a, ["--sandbox", "read-only"]) && has(&a, ["-c", "model_reasoning_effort=\"high\""]),
        "{a:?}"
    );
    assert_eq!(a.last().map(String::as_str), Some("-"));

    // OpenCode: the same read-only agent either way, never the automatic approval.
    let a = args("opencode", "", &open);
    assert!(
        has(&a, ["--agent", "plan"]) && !a.contains(&"--auto".to_string()),
        "{a:?}"
    );

    // Ollama: effort is how hard the model thinks; it has no tools to give access to.
    let a = args("ollama", "m", &open);
    assert!(
        a.contains(&"--think=high".to_string()) && !a.contains(&"--think=false".to_string()),
        "{a:?}"
    );

    // Effort is one of three words, nothing else gets through.
    assert!(
        command_line(
            "claude",
            "",
            "S",
            &Options {
                access: false,
                effort: "max; rm -rf".into()
            }
        )
        .is_err()
    );
}

#[test]
fn providers_say_what_they_can_and_text_files_can_be_read_for_the_chat() {
    let jobs = Jobs::with_mock(None);
    let listed = dispatch(&jobs, "ai_providers", Value::Null).unwrap();
    let by = |id: &str| {
        listed
            .as_array()
            .unwrap()
            .iter()
            .find(|p| p["id"] == id)
            .unwrap()
            .clone()
    };
    assert_eq!(
        (
            by("claude")["access"].as_str(),
            by("claude")["effort"].as_bool()
        ),
        (Some("switch"), Some(true))
    );
    assert_eq!(
        (
            by("opencode")["access"].as_str(),
            by("opencode")["effort"].as_bool()
        ),
        (Some("always"), Some(false))
    );
    assert_eq!(
        (
            by("codex")["access"].as_str(),
            by("codex")["effort"].as_bool()
        ),
        (Some("files"), Some(true))
    );
    assert_eq!(
        (
            by("ollama")["access"].as_str(),
            by("ollama")["effort"].as_bool()
        ),
        (Some("never"), Some(true))
    );

    let dir = tempfile::tempdir().unwrap();
    let text = dir.path().join("Brief.txt");
    std::fs::write(&text, "Grüße").unwrap();
    let got = dispatch(&jobs, "ai_read_file", json!({ "path": text })).unwrap();
    assert_eq!(
        (
            got["name"].as_str(),
            got["text"].as_str(),
            got["size"].as_u64()
        ),
        (Some("Brief.txt"), Some("Grüße"), Some(7))
    );
    // What is no text, or too long, is named but not read.
    let binary = dir.path().join("Bild.png");
    std::fs::write(&binary, [0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 0xff]).unwrap();
    assert_eq!(
        dispatch(&jobs, "ai_read_file", json!({ "path": binary })).unwrap()["text"],
        Value::Null
    );
    let long = dir.path().join("Lang.txt");
    std::fs::write(&long, "x".repeat(300_000)).unwrap();
    assert_eq!(
        dispatch(&jobs, "ai_read_file", json!({ "path": long })).unwrap()["text"],
        Value::Null
    );
    assert!(
        dispatch(
            &jobs,
            "ai_read_file",
            json!({ "path": dir.path().join("fehlt.txt") })
        )
        .is_err()
    );
    assert!(dispatch(&jobs, "ai_read_file", json!({ "path": dir.path() })).is_err());
}

#[test]
fn programs_are_found_beyond_the_path_of_an_app_started_from_the_finder() {
    let dir = tempfile::tempdir().unwrap();
    let bin = dir.path().join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let tool = bin.join("mytool");
    std::fs::write(&tool, "#!/bin/sh\n").unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&tool, std::fs::Permissions::from_mode(0o755)).unwrap();
    }
    assert_eq!(
        find_binary("mytool", std::slice::from_ref(&bin)),
        Some(tool)
    );
    assert_eq!(find_binary("gibt-es-nicht-xyz", &[bin]), None);
}

fn wait_done(jobs: &Jobs, id: &str) -> Value {
    let start = Instant::now();
    loop {
        let state = dispatch(jobs, "ai_poll", json!({ "id": id })).unwrap();
        if state["done"] == true {
            return state;
        }
        assert!(
            start.elapsed() < Duration::from_secs(20),
            "job did not finish: {state}"
        );
        std::thread::sleep(Duration::from_millis(20));
    }
}

#[test]
fn a_question_runs_as_a_job_that_is_polled() {
    let dir = tempfile::tempdir().unwrap();
    let reply = dir.path().join("reply.txt");
    std::fs::write(&reply, "Das ist die Antwort mit Ümlaut.").unwrap();
    let jobs = Jobs::with_mock(Some(reply.clone()));

    let listed = dispatch(&jobs, "ai_providers", Value::Null).unwrap();
    let ids: Vec<&str> = listed
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["id"].as_str().unwrap())
        .collect();
    assert_eq!(ids, ["claude", "codex", "opencode", "ollama", "mock"]);
    assert_eq!(listed[4]["installed"], true);
    assert_eq!(listed[3]["local"], true);
    assert_eq!(listed[0]["local"], false);

    let started = dispatch(
        &jobs,
        "ai_start",
        json!({ "provider": "mock", "model": "", "system": "SYS", "prompt": "Frage?" }),
    )
    .unwrap();
    let id = started["id"].as_str().unwrap().to_string();
    let done = wait_done(&jobs, &id);
    assert_eq!(done["text"], "Das ist die Antwort mit Ümlaut.");
    assert_eq!(done["error"], Value::Null);
    // What was sent can be looked at.
    assert_eq!(
        std::fs::read_to_string(dir.path().join("reply.txt.prompt")).unwrap(),
        "[access=false effort=]\nSYS\n\nFrage?"
    );
    // A finished job is forgotten once its end was reported.
    assert!(dispatch(&jobs, "ai_poll", json!({ "id": id })).is_err());

    // Without the mock it is not offered, and an unknown assistant is an error, not a panic.
    let plain = Jobs::with_mock(None);
    assert_eq!(
        dispatch(&plain, "ai_providers", Value::Null)
            .unwrap()
            .as_array()
            .unwrap()
            .len(),
        4
    );
    assert!(
        dispatch(
            &plain,
            "ai_start",
            json!({ "provider": "mock", "model": "", "system": "", "prompt": "x" })
        )
        .is_err()
    );
    assert!(dispatch(&plain, "ai_unknown", Value::Null).is_err());
}

#[cfg(unix)]
#[test]
fn a_program_is_run_with_the_question_on_stdin_and_can_be_stopped() {
    use mindmap_assist::CommandLine;
    let jobs = Jobs::with_mock(None);
    let cat = CommandLine {
        program: "cat".into(),
        args: vec![],
        kind: Kind::Plain,
        system_in_stdin: true,
        fallback_args: None,
    };
    let id = jobs.run(cat, "SYS", "Hallo Welt").unwrap();
    let done = wait_done(&jobs, &id);
    assert_eq!(done["text"], "SYS\n\nHallo Welt");

    // A program that fails says why.
    let sh = CommandLine {
        program: "sh".into(),
        args: vec!["-c".into(), "echo kaputt >&2; exit 3".into()],
        kind: Kind::Plain,
        system_in_stdin: true,
        fallback_args: None,
    };
    let id = jobs.run(sh, "", "x").unwrap();
    let done = wait_done(&jobs, &id);
    assert!(done["error"].as_str().unwrap().contains("kaputt"), "{done}");

    // Refused because of the thinking option: asked once more without it.
    let picky = CommandLine {
        program: "sh".into(),
        args: vec![
            "-c".into(),
            "echo 'Error: model does not support thinking' >&2; exit 1".into(),
        ],
        kind: Kind::Plain,
        system_in_stdin: true,
        fallback_args: Some(vec!["-c".into(), "cat".into()]),
    };
    let id = jobs.run(picky, "SYS", "Frage").unwrap();
    let done = wait_done(&jobs, &id);
    assert_eq!(done["text"], "SYS\n\nFrage");
    assert_eq!(done["error"], Value::Null);

    // A program that is not there is an error at once.
    let missing = CommandLine {
        program: "gibt-es-nicht-xyz".into(),
        args: vec![],
        kind: Kind::Plain,
        system_in_stdin: true,
        fallback_args: None,
    };
    assert!(jobs.run(missing, "", "x").is_err());

    // Stopping ends a long answer.
    let slow = CommandLine {
        program: "sh".into(),
        args: vec!["-c".into(), "echo Anfang; sleep 30; echo Ende".into()],
        kind: Kind::Plain,
        system_in_stdin: true,
        fallback_args: None,
    };
    let id = jobs.run(slow, "", "x").unwrap();
    let start = Instant::now();
    while dispatch(&jobs, "ai_poll", json!({ "id": id })).unwrap()["text"] != "Anfang\n" {
        assert!(start.elapsed() < Duration::from_secs(10));
        std::thread::sleep(Duration::from_millis(20));
    }
    dispatch(&jobs, "ai_cancel", json!({ "id": id })).unwrap();
    let done = wait_done(&jobs, &id);
    assert_eq!(done["text"], "Anfang\n");
    assert_eq!(done["cancelled"], true);
    assert!(start.elapsed() < Duration::from_secs(10));
}
