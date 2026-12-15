//! Asks AI assistants that are installed on this machine: Claude Code, Codex,
//! OpenCode and Ollama. Each is started as its own program without a window,
//! gets the question on stdin and answers on stdout; nothing here links
//! against them or talks to a network itself.
//!
//! The assistants only answer with text. They get no tools: what an answer is
//! to change in a map or a note, the interface reads from the answer and
//! applies itself, so that the user's choice between "at once" and "after
//! approval" holds for every assistant alike.
//!
//! A question is a job: `ai_start` returns an id at once, `ai_poll` gives the
//! text so far, `ai_cancel` stops the program.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

/// How the output of an assistant is to be read.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// The answer as it is (Ollama).
    Plain,
    /// Claude Code with `--output-format stream-json`.
    ClaudeStream,
    /// OpenCode with `--format json`.
    OpencodeJson,
    /// Codex with `--json`.
    CodexJson,
}

/// Turns the bytes an assistant writes into the text of its answer.
pub struct Decoder {
    kind: Kind,
    /// Bytes not yet used: the start of a character or of a line.
    pending: Vec<u8>,
    text: String,
    error: Option<String>,
    /// Claude Code: whether text arrived piece by piece.
    streamed: bool,
}

impl Decoder {
    pub fn new(kind: Kind) -> Self {
        Self {
            kind,
            pending: Vec::new(),
            text: String::new(),
            error: None,
            streamed: false,
        }
    }

    pub fn text(&self) -> &str {
        &self.text
    }

    pub fn error(&self) -> Option<&str> {
        self.error.as_deref()
    }

    pub fn push(&mut self, bytes: &[u8]) {
        self.pending.extend_from_slice(bytes);
        if self.kind == Kind::Plain {
            // Everything up to the last whole character.
            let valid = match std::str::from_utf8(&self.pending) {
                Ok(_) => self.pending.len(),
                Err(e) if e.error_len().is_none() => e.valid_up_to(),
                // Bytes that are no text at all are shown as such, not kept forever.
                Err(_) => self.pending.len(),
            };
            let rest = self.pending.split_off(valid);
            self.text.push_str(&String::from_utf8_lossy(&self.pending));
            self.pending = rest;
            return;
        }
        while let Some(end) = self.pending.iter().position(|&b| b == b'\n') {
            let line: Vec<u8> = self.pending.drain(..=end).collect();
            self.line(&String::from_utf8_lossy(&line));
        }
    }

    /// The output has ended: what is left counts as a last line.
    pub fn finish(&mut self) {
        let rest = std::mem::take(&mut self.pending);
        if rest.is_empty() {
            return;
        }
        let rest = String::from_utf8_lossy(&rest).into_owned();
        if self.kind == Kind::Plain {
            self.text.push_str(&rest);
        } else {
            self.line(&rest);
        }
    }

    fn line(&mut self, line: &str) {
        let Ok(v) = serde_json::from_str::<Value>(line.trim()) else {
            return;
        };
        let kind = v["type"].as_str().unwrap_or_default();
        match self.kind {
            Kind::Plain => {}
            Kind::ClaudeStream => match kind {
                "stream_event" => {
                    let delta = &v["event"]["delta"];
                    if v["event"]["type"] == "content_block_delta" && delta["type"] == "text_delta"
                    {
                        self.text
                            .push_str(delta["text"].as_str().unwrap_or_default());
                        self.streamed = true;
                    }
                }
                "result" => {
                    let result = v["result"].as_str().unwrap_or_default();
                    if v["is_error"] == true {
                        self.error = Some(if result.is_empty() {
                            v["subtype"].as_str().unwrap_or("error").to_string()
                        } else {
                            result.to_string()
                        });
                    } else if !self.streamed {
                        self.text.push_str(result);
                    }
                }
                _ => {}
            },
            Kind::OpencodeJson => match kind {
                "text" => self
                    .text
                    .push_str(v["part"]["text"].as_str().unwrap_or_default()),
                "error" => self.error = Some(message_of(&v["error"])),
                _ => {}
            },
            Kind::CodexJson => match kind {
                "item.completed" if v["item"]["type"] == "agent_message" => {
                    if !self.text.is_empty() {
                        self.text.push_str("\n\n");
                    }
                    self.text
                        .push_str(v["item"]["text"].as_str().unwrap_or_default());
                }
                "turn.failed" => self.error = Some(message_of(&v["error"])),
                "error" => self.error = Some(message_of(&v)),
                _ => {}
            },
        }
    }
}

/// The `message` of an error object, or the object itself as text.
fn message_of(v: &Value) -> String {
    match v["message"].as_str() {
        Some(m) if !m.is_empty() => m.to_string(),
        _ => v.to_string(),
    }
}

/// A program to start for one question.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommandLine {
    pub program: String,
    pub args: Vec<String>,
    pub kind: Kind,
    /// Whether the instructions go in front of the question on stdin; false
    /// when the program takes them as an argument of its own.
    pub system_in_stdin: bool,
    /// Arguments to try once more with when the first ones are refused
    /// because of an option about thinking (Ollama).
    pub fallback_args: Option<Vec<String>>,
}

/// What the user allows and asks of an assistant for one question.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Options {
    /// May read files of this machine and fetch from the web and the network.
    pub access: bool,
    /// How hard to think: empty for the usual, or `low`, `medium`, `high`.
    pub effort: String,
}

/// The tools Claude Code gets with access: they read and fetch, none writes
/// a file or runs a command.
const CLAUDE_READ_TOOLS: &str = "Read,Glob,Grep,WebFetch,WebSearch";

/// How an assistant is called for one question. None of them may write
/// files or run commands; what an answer is to change, the app carries out.
///
/// - Claude Code runs without the user's hooks and saved sessions, and
///   without tools unless access is allowed; then with tools that only read.
/// - Codex runs in its read-only sandbox, which lets it read files either way.
/// - OpenCode runs as its read-only agent `plan`. On its own it writes files
///   and runs commands unasked, and no setting tried kept it from reading
///   files and the web, so it does that either way.
/// - Ollama models have no tools.
pub fn command_line(
    provider: &str,
    model: &str,
    system: &str,
    options: &Options,
) -> Result<CommandLine, String> {
    let effort = options.effort.as_str();
    if !["", "low", "medium", "high"].contains(&effort) {
        return Err(format!("not an effort: {effort}"));
    }
    let model = model.trim();
    if model.starts_with('-') || model.chars().any(char::is_control) {
        return Err(format!("not a model name: {model}"));
    }
    let s = |x: &str| x.to_string();
    let mut args: Vec<String>;
    let mut fallback_args = None;
    let (kind, system_in_stdin) = match provider {
        "claude" => {
            args = [
                "-p",
                "--output-format",
                "stream-json",
                "--verbose",
                "--include-partial-messages",
                "--tools",
                if options.access {
                    CLAUDE_READ_TOOLS
                } else {
                    ""
                },
                "--no-session-persistence",
                "--setting-sources",
                "",
                "--strict-mcp-config",
                "--system-prompt",
                system,
            ]
            .map(s)
            .to_vec();
            if options.access {
                // Allowed up front: there is nobody to ask while it runs.
                args.extend(["--allowedTools", CLAUDE_READ_TOOLS].map(s));
            }
            if !effort.is_empty() {
                args.extend(["--effort", effort].map(s));
            }
            if !model.is_empty() {
                args.extend(["--model", model].map(s));
            }
            (Kind::ClaudeStream, false)
        }
        "codex" => {
            args = [
                "exec",
                "--json",
                "--skip-git-repo-check",
                "--ephemeral",
                "--sandbox",
                "read-only",
            ]
            .map(s)
            .to_vec();
            if !effort.is_empty() {
                args.extend([
                    "-c".to_string(),
                    format!("model_reasoning_effort=\"{effort}\""),
                ]);
            }
            if !model.is_empty() {
                args.extend(["-m", model].map(s));
            }
            args.push(s("-"));
            (Kind::CodexJson, true)
        }
        "opencode" => {
            args = ["run", "--format", "json", "--archived", "--agent", "plan"]
                .map(s)
                .to_vec();
            if !model.is_empty() {
                args.extend(["-m", model].map(s));
            }
            (Kind::OpencodeJson, true)
        }
        "ollama" => {
            if model.is_empty() {
                return Err("Ollama needs a model".to_string());
            }
            // Without the thinking phase unless more effort is asked for: it
            // takes minutes on a local model.
            let think = format!(
                "--think={}",
                if effort.is_empty() { "false" } else { effort }
            );
            args = [
                "run",
                model,
                think.as_str(),
                "--hidethinking",
                "--nowordwrap",
            ]
            .map(s)
            .to_vec();
            fallback_args = Some(["run", model, "--nowordwrap"].map(s).to_vec());
            (Kind::Plain, true)
        }
        other => return Err(format!("unknown assistant: {other}")),
    };
    Ok(CommandLine {
        program: provider.to_string(),
        args,
        kind,
        system_in_stdin,
        fallback_args,
    })
}

/// Folders programs are installed to that an app started from the Finder
/// does not have on its `PATH`.
fn usual_folders() -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"]
        .iter()
        .map(PathBuf::from)
        .collect();
    if let Some(home) = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")) {
        let home = PathBuf::from(home);
        for sub in [
            ".local/bin",
            ".npm-global/bin",
            ".bun/bin",
            ".opencode/bin",
            ".cargo/bin",
            "bin",
            "AppData/Roaming/npm",
        ] {
            out.push(home.join(sub));
        }
    }
    out
}

fn path_folders() -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).collect())
        .unwrap_or_default();
    for f in usual_folders() {
        if !out.contains(&f) {
            out.push(f);
        }
    }
    out
}

/// Where a program lies: in one of `extra`, on the `PATH`, or in a folder
/// such tools are usually installed to.
pub fn find_binary(name: &str, extra: &[PathBuf]) -> Option<PathBuf> {
    let names: Vec<String> = if cfg!(windows) {
        ["exe", "cmd", "bat"]
            .iter()
            .map(|e| format!("{name}.{e}"))
            .collect()
    } else {
        vec![name.to_string()]
    };
    extra
        .iter()
        .cloned()
        .chain(path_folders())
        .flat_map(|dir| names.iter().map(move |n| dir.join(n)).collect::<Vec<_>>())
        .find(|p| p.is_file())
}

/// A program with the search path the assistants need (they start `node`
/// and the like themselves), in an empty folder of its own.
fn prepared(program: &Path) -> Command {
    let mut c = Command::new(program);
    // A group of its own, so stopping reaches the programs it starts as well.
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        c.process_group(0);
    }
    if let Ok(path) = std::env::join_paths(path_folders()) {
        c.env("PATH", path);
    }
    let dir = std::env::temp_dir().join("mindflow-assist");
    if std::fs::create_dir_all(&dir).is_ok() {
        c.current_dir(dir);
    }
    c
}

/// An assistant as offered to the user.
#[derive(Debug, Clone, Serialize)]
pub struct Provider {
    pub id: String,
    pub name: String,
    /// Whether its program was found on this machine.
    pub installed: bool,
    /// Whether questions stay on this machine (true only for Ollama, and
    /// there not for its cloud models).
    pub local: bool,
    /// Reading files and the web: `switch` (as the user allows), `always`
    /// (cannot be kept from it), `files` (reads files either way, no web),
    /// `never` (has no tools).
    pub access: String,
    /// Whether an effort can be asked for.
    pub effort: bool,
}

#[derive(Default)]
struct Job {
    text: String,
    error: Option<String>,
    done: bool,
    cancelled: bool,
    child: Option<Child>,
}

/// The questions that are running.
#[derive(Clone, Default)]
pub struct Jobs {
    jobs: Arc<Mutex<HashMap<String, Arc<Mutex<Job>>>>>,
    next: Arc<AtomicU64>,
    /// For tests of the interface: a file whose content is the answer of an
    /// assistant named `mock`.
    mock: Option<PathBuf>,
}

fn locked<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

impl Jobs {
    /// The mock assistant is on when the environment names its answer file
    /// in `MINDMAP_AI_MOCK`.
    pub fn new() -> Self {
        Self::with_mock(std::env::var_os("MINDMAP_AI_MOCK").map(PathBuf::from))
    }

    pub fn with_mock(mock: Option<PathBuf>) -> Self {
        Self {
            mock,
            ..Self::default()
        }
    }

    fn add(&self) -> (String, Arc<Mutex<Job>>) {
        let id = format!("job-{}", self.next.fetch_add(1, Ordering::Relaxed) + 1);
        let job = Arc::new(Mutex::new(Job::default()));
        locked(&self.jobs).insert(id.clone(), job.clone());
        (id, job)
    }

    pub fn providers(&self) -> Vec<Provider> {
        let mut out: Vec<Provider> = [
            ("claude", "Claude Code"),
            ("codex", "Codex"),
            ("opencode", "OpenCode"),
            ("ollama", "Ollama"),
        ]
        .iter()
        .map(|(id, name)| Provider {
            id: id.to_string(),
            name: name.to_string(),
            installed: find_binary(id, &[]).is_some(),
            local: *id == "ollama",
            access: match *id {
                "claude" => "switch",
                "opencode" => "always",
                "codex" => "files",
                _ => "never",
            }
            .to_string(),
            effort: *id != "opencode",
        })
        .collect();
        if self.mock.is_some() {
            out.push(Provider {
                id: "mock".into(),
                name: "Mock".into(),
                installed: true,
                local: true,
                access: "switch".into(),
                effort: true,
            });
        }
        out
    }

    /// The models an assistant offers, as far as it can list them; an empty
    /// name stands for the assistant's own default.
    pub fn models(&self, provider: &str) -> Vec<String> {
        let listed = |args: &[&str]| -> Vec<String> {
            let Some(bin) = find_binary(provider, &[]) else {
                return vec![];
            };
            let out = prepared(&bin)
                .args(args)
                .stdin(Stdio::null())
                .stderr(Stdio::null())
                .output();
            match out {
                Ok(o) => String::from_utf8_lossy(&o.stdout)
                    .lines()
                    .map(str::to_string)
                    .collect(),
                Err(_) => vec![],
            }
        };
        match provider {
            "claude" => ["", "sonnet", "opus", "haiku"].map(str::to_string).to_vec(),
            "codex" => vec![String::new()],
            "opencode" => std::iter::once(String::new())
                .chain(
                    listed(&["models"])
                        .into_iter()
                        .map(|l| l.trim().to_string())
                        .filter(|l| l.contains('/') && !l.contains(' ')),
                )
                .collect(),
            // "NAME ID SIZE MODIFIED": the first column, without the head and
            // without models that only make embeddings.
            "ollama" => listed(&["list"])
                .into_iter()
                .skip(1)
                .filter_map(|l| l.split_whitespace().next().map(str::to_string))
                .filter(|n| !n.contains("embed"))
                .collect(),
            _ => vec![String::new()],
        }
    }

    /// Starts a question to an assistant and returns the id of its job.
    pub fn start(
        &self,
        provider: &str,
        model: &str,
        system: &str,
        prompt: &str,
        options: &Options,
    ) -> Result<String, String> {
        if provider == "mock" {
            let Some(file) = self.mock.clone() else {
                return Err("unknown assistant: mock".to_string());
            };
            // What was allowed and asked for is written down with the question.
            let system = format!(
                "[access={} effort={}]\n{system}",
                options.access, options.effort
            );
            return Ok(self.run_mock(file, &system, prompt));
        }
        let mut line = command_line(provider, model, system, options)?;
        let bin =
            find_binary(provider, &[]).ok_or_else(|| format!("{provider} is not installed"))?;
        line.program = bin.to_string_lossy().into_owned();
        self.run(line, system, prompt)
    }

    fn run_mock(&self, file: PathBuf, system: &str, prompt: &str) -> String {
        let (id, job) = self.add();
        let sent = format!("{system}\n\n{prompt}");
        std::thread::spawn(move || {
            let mut asked = file.clone().into_os_string();
            asked.push(".prompt");
            let _ = std::fs::write(asked, sent);
            let reply = std::fs::read_to_string(&file);
            match reply {
                Ok(text) => {
                    // In pieces, as a real answer arrives.
                    let chars: Vec<char> = text.chars().collect();
                    for piece in chars.chunks(chars.len().div_ceil(3).max(1)) {
                        if locked(&job).cancelled {
                            break;
                        }
                        locked(&job).text.extend(piece);
                        std::thread::sleep(std::time::Duration::from_millis(40));
                    }
                }
                Err(e) => locked(&job).error = Some(e.to_string()),
            }
            locked(&job).done = true;
        });
        id
    }

    /// Runs a program with the question on stdin; its output is read in the
    /// background.
    pub fn run(&self, line: CommandLine, system: &str, prompt: &str) -> Result<String, String> {
        let input = if line.system_in_stdin {
            format!("{system}\n\n{prompt}")
        } else {
            prompt.to_string()
        };
        let program =
            find_binary(&line.program, &[]).unwrap_or_else(|| PathBuf::from(&line.program));
        let spawn = move |args: &[String]| -> Result<Child, String> {
            let mut child = prepared(&program)
                .args(args)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
                .map_err(|e| format!("{}: {e}", program.display()))?;
            // The question goes in on a thread of its own, so a program that
            // answers before it has read everything cannot block.
            let mut stdin = child.stdin.take().expect("piped");
            let input = input.clone();
            std::thread::spawn(move || {
                let _ = stdin.write_all(input.as_bytes());
            });
            Ok(child)
        };
        let first = spawn(&line.args)?;
        let (id, job) = self.add();
        std::thread::spawn(move || {
            let mut next = Some(first);
            let mut fallback = line.fallback_args.clone();
            while let Some(mut child) = next.take() {
                let mut stdout = child.stdout.take().expect("piped");
                let mut stderr = child.stderr.take().expect("piped");
                locked(&job).child = Some(child);
                let errors = std::thread::spawn(move || {
                    let mut all = Vec::new();
                    let _ = stderr.read_to_end(&mut all);
                    all
                });
                let mut decoder = Decoder::new(line.kind);
                let mut buffer = [0u8; 4096];
                loop {
                    match stdout.read(&mut buffer) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => {
                            decoder.push(&buffer[..n]);
                            let mut j = locked(&job);
                            if j.cancelled {
                                break;
                            }
                            j.text = decoder.text().to_string();
                        }
                    }
                }
                decoder.finish();
                let child = locked(&job).child.take();
                let status = child.and_then(|mut c| c.wait().ok());
                let said =
                    strip_escapes(&String::from_utf8_lossy(&errors.join().unwrap_or_default()));
                let said = said.trim();
                let failed = status.is_none_or(|s| !s.success());
                let empty = decoder.text().trim().is_empty();
                let mut j = locked(&job);
                if j.cancelled {
                    break;
                }
                // An option the program or model does not know: once more without it.
                if failed
                    && empty
                    && said.to_lowercase().contains("think")
                    && let Some(args) = fallback.take()
                {
                    drop(j);
                    match spawn(&args) {
                        Ok(child) => next = Some(child),
                        Err(e) => locked(&job).error = Some(e),
                    }
                    continue;
                }
                j.text = decoder.text().to_string();
                // A program that failed without an answer: what it wrote to
                // stderr says why. Progress lines there are no error.
                j.error = decoder.error().map(str::to_string).or_else(|| {
                    (failed && empty).then(|| {
                        if said.is_empty() {
                            "the assistant ended without an answer".to_string()
                        } else {
                            let tail: Vec<char> = said.chars().rev().take(600).collect();
                            tail.into_iter().rev().collect()
                        }
                    })
                });
            }
            locked(&job).done = true;
        });
        Ok(id)
    }

    fn poll(&self, id: &str) -> Result<Value, String> {
        let job = locked(&self.jobs)
            .get(id)
            .cloned()
            .ok_or_else(|| format!("no such job: {id}"))?;
        let j = locked(&job);
        let state =
            json!({ "text": j.text, "done": j.done, "error": j.error, "cancelled": j.cancelled });
        if j.done {
            drop(j);
            locked(&self.jobs).remove(id);
        }
        Ok(state)
    }

    fn cancel(&self, id: &str) {
        if let Some(job) = locked(&self.jobs).get(id).cloned() {
            let mut j = locked(&job);
            j.cancelled = true;
            // Stopped counts at once: a program started by the assistant may
            // keep the output open for a while yet.
            j.done = true;
            if let Some(child) = j.child.as_mut() {
                #[cfg(unix)]
                let _ = Command::new("kill")
                    .args(["-TERM", &format!("-{}", child.id())])
                    .stdin(Stdio::null())
                    .stderr(Stdio::null())
                    .status();
                let _ = child.kill();
            }
        }
    }
}

/// Text without the escape sequences programs draw their progress with.
fn strip_escapes(text: &str) -> String {
    let mut out = String::new();
    let mut chars = text.chars();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' {
            // ESC [ … letter
            for d in chars.by_ref() {
                if d.is_ascii_alphabetic() {
                    break;
                }
            }
        } else if c == '\r' || (c.is_control() && c != '\n' && c != '\t') {
            continue;
        } else {
            out.push(c);
        }
    }
    out
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Params {
    id: String,
    provider: String,
    model: String,
    system: String,
    prompt: String,
    access: bool,
    effort: String,
    path: String,
}

/// Most of a text file that is put into a question.
const MAX_ATTACHED_TEXT: u64 = 200_000;

/// A file the user adds to a question: its name and size, and its text when
/// it is text of a size that fits; otherwise the assistant can only be told
/// where it lies.
fn read_file(path: &str) -> Result<Value, String> {
    let path = Path::new(path);
    let meta = std::fs::metadata(path).map_err(|e| format!("{}: {e}", path.display()))?;
    if !meta.is_file() {
        return Err(format!("{}: not a file", path.display()));
    }
    let text = (meta.len() <= MAX_ATTACHED_TEXT)
        .then(|| std::fs::read(path).ok())
        .flatten()
        .and_then(|bytes| String::from_utf8(bytes).ok())
        .filter(|t| !t.contains('\0'));
    Ok(json!({
        "name": path.file_name().map(|n| n.to_string_lossy().into_owned()),
        "size": meta.len(),
        "text": text,
    }))
}

/// The calls of the interface:
///
/// | Method | Answer |
/// |---|---|
/// | `ai_providers` | the assistants, each with `installed`, `local`, `access` and `effort` |
/// | `ai_models` `{ provider }` | model names; an empty one is the assistant's default |
/// | `ai_start` `{ provider, model, system, prompt, access, effort }` | `{ id }` |
/// | `ai_read_file` `{ path }` | `{ name, size, text }`; `text` is null for what is no text or too long |
/// | `ai_poll` `{ id }` | `{ text, done, error, cancelled }`; a finished job is forgotten |
/// | `ai_cancel` `{ id }` | stops the program |
pub fn dispatch(jobs: &Jobs, method: &str, params: Value) -> Result<Value, String> {
    let p: Params = if params.is_null() {
        Params::default()
    } else {
        serde_json::from_value(params).map_err(|e| e.to_string())?
    };
    match method {
        "ai_providers" => Ok(json!(jobs.providers())),
        "ai_models" => Ok(json!(jobs.models(&p.provider))),
        "ai_start" => jobs
            .start(
                &p.provider,
                &p.model,
                &p.system,
                &p.prompt,
                &Options {
                    access: p.access,
                    effort: p.effort.clone(),
                },
            )
            .map(|id| json!({ "id": id })),
        "ai_read_file" => read_file(&p.path),
        "ai_poll" => jobs.poll(&p.id),
        "ai_cancel" => {
            jobs.cancel(&p.id);
            Ok(Value::Null)
        }
        other => Err(format!("unknown method: {other}")),
    }
}
