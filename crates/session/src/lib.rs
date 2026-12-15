//! An open document with its history and file location, plus a single
//! JSON dispatch entry point shared by the Tauri app and the browser dev server.

use std::path::{Path, PathBuf};

use std::collections::BTreeMap;

use mindmap_core::resolve::resolve_document_with;
use std::collections::HashMap;

use mindmap_core::{
    Command, Document, EdgeId, Editor, LayoutKind, LineShape, NodeId, Point, ResolvedSheet, SheetId,
};
use mindmap_io::Package;
use mindmap_layout::{NodeSize, Rect, route_orthogonal_anchored};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use ts_rs::TS;

/// Snapshot sent to the UI after every call.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct DocState {
    pub document: Document,
    pub can_undo: bool,
    pub can_redo: bool,
    #[ts(type = "number")]
    pub revision: u64,
    /// True when there are changes since the last save or open.
    pub dirty: bool,
    pub path: Option<String>,
    /// Complete, concrete styles of every object, ready to draw.
    pub resolved: BTreeMap<SheetId, ResolvedSheet>,
}

/// Everything static the UI needs once: themes, templates, fonts, document templates.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct AppCatalog {
    pub styles: mindmap_core::Catalog,
    pub document_templates: Vec<templates::DocumentTemplateInfo>,
    /// BPMN and ArchiMate elements and relationships.
    pub notation: mindmap_notation::NotationCatalog,
}

pub mod media;
pub mod note_tasks;
pub mod project;
pub mod study;
pub mod templates;
pub mod vault;

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ApiError {
    /// Stable machine-readable code for UI messages.
    pub code: String,
    /// English detail for logs and the "details" section of an error message.
    pub message: String,
}

impl ApiError {
    pub fn new(code: &str, message: impl ToString) -> Self {
        Self {
            code: code.into(),
            message: message.to_string(),
        }
    }
}

pub struct Session {
    editor: Editor,
    package: Package,
    path: Option<PathBuf>,
    saved_revision: u64,
    /// Recordings in progress: chunks go straight to a temporary file, so a
    /// long recording does not pile up in memory on the UI side.
    recordings: HashMap<String, Recording>,
    ui: UiContext,
    /// Names this session's crash-recovery snapshot.
    instance: String,
    snapshot_revision: Option<u64>,
    /// The open note folder; kept when another document is opened.
    vault: Option<vault::Vault>,
    /// The open project folder; its notes are the note folder.
    project: Option<PathBuf>,
}

/// Folder for crash-recovery snapshots, set once by the host (app or dev server).
static RECOVERY_DIR: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

pub fn set_recovery_dir(dir: PathBuf) {
    let _ = std::fs::create_dir_all(&dir);
    let _ = RECOVERY_DIR.set(dir);
}

/// An unsaved state left behind by a session that did not end normally.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct RecoveryEntry {
    /// Snapshot file name in the recovery folder.
    pub file: String,
    pub title: String,
    /// Where the document was saved before, if anywhere.
    pub path: Option<String>,
    /// Milliseconds since 1970.
    #[ts(type = "number")]
    pub saved_ms: u64,
}

/// What the user is looking at, reported by the UI (for assistants).
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UiContext {
    pub sheet: Option<SheetId>,
    #[serde(default)]
    pub selection: Vec<NodeId>,
}

struct Recording {
    file: std::fs::File,
    path: PathBuf,
    extension: String,
}

impl Drop for Recording {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

impl Session {
    /// A new document with one mindmap sheet and a central topic at the origin.
    pub fn new_document(title: &str, sheet_name: &str, root_text: &str) -> Self {
        let doc =
            templates::build("blank", title, sheet_name, root_text, true).expect("blank exists");
        Self::from_document(doc)
    }

    pub fn from_document(doc: Document) -> Self {
        Self::from_package(Package::new(doc), None)
    }

    fn from_package(mut package: Package, path: Option<PathBuf>) -> Self {
        let document = std::mem::take(&mut package.document);
        Self {
            editor: Editor::new(document),
            package,
            path,
            saved_revision: 0,
            recordings: HashMap::new(),
            ui: UiContext::default(),
            instance: mindmap_core::uuid::Uuid::new_v4().simple().to_string(),
            snapshot_revision: None,
            vault: None,
            project: None,
        }
    }

    pub fn open(path: &Path) -> Result<Self, ApiError> {
        let package = mindmap_io::open(path).map_err(|e| ApiError::new("open_failed", e))?;
        Ok(Self::from_package(package, Some(path.to_owned())))
    }

    /// A new, unsaved document from a file of another application: Markdown,
    /// OPML, FreeMind or Freeplane, XMind, MindManager, SimpleMind, iThoughts,
    /// BPMN or ArchiMate (chosen by the file extension). Topics still need arranging.
    pub fn import(path: &Path, sheet_name: &str) -> Result<Self, ApiError> {
        use mindmap_export::interchange as x;
        let fail = |e: &dyn std::fmt::Display| ApiError::new("import_failed", e);
        let bytes = std::fs::read(path).map_err(|e| fail(&e))?;
        let text = String::from_utf8_lossy(&bytes);
        let text = text.trim_start_matches('\u{feff}');
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_string();
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        let (title, tops) = match ext.as_str() {
            "opml" => {
                let (t, tops) = x::import_opml(text).map_err(|e| fail(&e))?;
                (if t.is_empty() { stem } else { t }, tops)
            }
            "mm" => (stem, x::import_freemind(text).map_err(|e| fail(&e))?),
            "md" | "markdown" | "txt" => (stem, x::import_markdown(text)),
            "xmind" | "mmap" | "xmmap" | "smmx" | "itmz" => {
                use mindmap_export::foreign as f;
                let read = match ext.as_str() {
                    "xmind" => f::import_xmind,
                    "smmx" => f::import_simplemind,
                    "itmz" => f::import_ithoughts,
                    _ => f::import_mindmanager,
                };
                let found = read(&bytes).map_err(|e| fail(&e))?;
                // The caller passes the name of a first sheet ("Sheet 1");
                // sheets without a name of their own are numbered on from it.
                let base = sheet_name
                    .trim_end_matches(|c: char| c.is_ascii_digit())
                    .trim_end();
                let base = if base.is_empty() { "Sheet" } else { base };
                let mut sheets = found.into_iter().enumerate().map(|(i, sheet)| {
                    let name = match sheet.name.trim() {
                        "" => format!("{base} {}", i + 1),
                        own => own.to_string(),
                    };
                    x::sheet_from(&stem, &name, vec![sheet.root])
                });
                let first = sheets.next().expect("the importers return a sheet");
                let mut doc = Document::new(stem.clone(), first);
                doc.sheets.extend(sheets);
                let mut s = Self::from_document(doc);
                s.saved_revision = u64::MAX;
                return Ok(s);
            }
            "bpmn" | "archimate" | "xml" => {
                // Told apart by content: both are XML.
                let name = if sheet_name.is_empty() {
                    "Sheet 1"
                } else {
                    sheet_name
                };
                let (title, sheets) = if text.contains("BPMN/20100524/MODEL") {
                    (
                        stem,
                        vec![mindmap_notation::bpmn_xml::import(text, name).map_err(|e| fail(&e))?],
                    )
                } else if text.contains("opengroup.org/xsd/archimate") {
                    let (t, sheets) = mindmap_notation::archimate_xml::import(text, name)
                        .map_err(|e| fail(&e))?;
                    (if t.is_empty() { stem } else { t }, sheets)
                } else {
                    return Err(ApiError::new(
                        "import_failed",
                        "neither a BPMN 2.0 nor an ArchiMate exchange file",
                    ));
                };
                let mut sheets = sheets.into_iter();
                let mut doc = Document::new(title, sheets.next().expect("at least one sheet"));
                doc.sheets.extend(sheets);
                let mut s = Self::from_document(doc);
                s.saved_revision = u64::MAX;
                return Ok(s);
            }
            _ => {
                return Err(ApiError::new(
                    "import_failed",
                    format!("unsupported file type .{ext}"),
                ));
            }
        };
        if tops.is_empty() {
            return Err(ApiError::new(
                "import_failed",
                "the file contains no topics",
            ));
        }
        let name = if sheet_name.is_empty() {
            "Sheet 1"
        } else {
            sheet_name
        };
        let mut s = Self::from_document(x::document_from(&title, name, tops));
        s.saved_revision = u64::MAX;
        Ok(s)
    }

    pub fn save(&mut self, path: Option<&Path>) -> Result<(), ApiError> {
        let path = path
            .map(Path::to_owned)
            .or_else(|| self.path.clone())
            .ok_or_else(|| ApiError::new("no_path", "the document has not been saved yet"))?;
        // Every save keeps the saved state for the time machine.
        let current = self.editor.document().clone();
        self.package.record_version(&current, now_utc());
        let package = Package {
            document: current,
            assets: std::mem::take(&mut self.package.assets),
            preview: self.package.preview.take(),
            versions: std::mem::take(&mut self.package.versions),
        };
        let to_write = package.without_unused_assets();
        // Keep every asset in memory so undoing a deletion finds its media.
        self.package.assets = package.assets;
        self.package.preview = package.preview;
        self.package.versions = package.versions;
        mindmap_io::save(&path, &to_write).map_err(|e| ApiError::new("save_failed", e))?;
        self.path = Some(path);
        self.saved_revision = self.editor.revision();
        self.drop_snapshot();
        Ok(())
    }

    pub fn document(&self) -> &Document {
        self.editor.document()
    }

    /// Changes with every edit, undo and redo.
    pub fn revision(&self) -> u64 {
        self.editor.revision()
    }

    pub fn state(&self) -> DocState {
        DocState {
            document: self.editor.document().clone(),
            can_undo: self.editor.can_undo(),
            can_redo: self.editor.can_redo(),
            revision: self.editor.revision(),
            dirty: self.editor.revision() != self.saved_revision,
            path: self.path.as_ref().map(|p| p.display().to_string()),
            resolved: resolve_document_with(self.editor.document(), &mindmap_notation::kind_style),
        }
    }

    pub fn execute(&mut self, command: Command, merge_key: Option<&str>) -> Result<(), ApiError> {
        let result = match merge_key {
            Some(key) => self.editor.execute_merging(command, key),
            None => self.editor.execute(command),
        };
        result
            .map(|_| ())
            .map_err(|e| ApiError::new("command_rejected", e))
    }

    /// Stores media bytes and returns their content-addressed asset name.
    /// Assets are not part of the undo history; unreferenced ones are dropped on save.
    pub fn add_asset(&mut self, bytes: Vec<u8>, extension: &str) -> String {
        self.package.add_asset(bytes, extension)
    }

    fn snapshot_paths(&self) -> Option<(PathBuf, PathBuf)> {
        let dir = RECOVERY_DIR.get()?;
        Some((
            dir.join(format!("{}.mindmap", self.instance)),
            dir.join(format!("{}.json", self.instance)),
        ))
    }

    /// Writes a crash-recovery snapshot when there are unsaved changes not yet
    /// in one; removes it when nothing is unsaved. Returns whether it wrote.
    pub fn autosave(&mut self) -> Result<bool, ApiError> {
        let Some((file, meta)) = self.snapshot_paths() else {
            return Ok(false);
        };
        let dirty = self.editor.revision() != self.saved_revision;
        if !dirty {
            self.drop_snapshot();
            return Ok(false);
        }
        if self.snapshot_revision == Some(self.editor.revision()) {
            return Ok(false);
        }
        let package = Package {
            document: self.editor.document().clone(),
            assets: self.package.assets.clone(),
            preview: None,
            versions: self.package.versions.clone(),
        }
        .without_unused_assets();
        mindmap_io::save(&file, &package).map_err(|e| ApiError::new("save_failed", e))?;
        let saved_ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or_default();
        let entry = RecoveryEntry {
            file: file
                .file_name()
                .map(|f| f.to_string_lossy().into_owned())
                .unwrap_or_default(),
            title: self.editor.document().title.clone(),
            path: self.path.as_ref().map(|p| p.display().to_string()),
            saved_ms,
        };
        std::fs::write(&meta, serde_json::to_vec(&entry).expect("serializes"))
            .map_err(|e| ApiError::new("save_failed", e))?;
        self.snapshot_revision = Some(self.editor.revision());
        Ok(true)
    }

    /// Removes this session's snapshot (after saving, or when the document is replaced).
    pub fn drop_snapshot(&mut self) {
        if let Some((file, meta)) = self.snapshot_paths() {
            let _ = std::fs::remove_file(file);
            let _ = std::fs::remove_file(meta);
        }
        self.snapshot_revision = None;
    }

    /// Snapshots of other sessions, newest first.
    pub fn recovery_list(&self) -> Vec<RecoveryEntry> {
        let Some(dir) = RECOVERY_DIR.get() else {
            return vec![];
        };
        let mut out: Vec<RecoveryEntry> = std::fs::read_dir(dir)
            .into_iter()
            .flatten()
            .flatten()
            .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
            .filter_map(|e| {
                serde_json::from_slice::<RecoveryEntry>(&std::fs::read(e.path()).ok()?).ok()
            })
            .filter(|e| !e.file.starts_with(&self.instance) && dir.join(&e.file).exists())
            .collect();
        out.sort_by_key(|e| std::cmp::Reverse(e.saved_ms));
        out
    }

    /// Opens a snapshot as an unsaved document (keeping its original path).
    pub fn recover(file: &str) -> Result<Self, ApiError> {
        let dir = RECOVERY_DIR
            .get()
            .ok_or_else(|| ApiError::new("open_failed", "no recovery folder"))?;
        if file.contains(['/', '\\']) {
            return Err(ApiError::new("bad_request", "bad snapshot name"));
        }
        let snap = dir.join(file);
        let meta = snap.with_extension("json");
        let entry: Option<RecoveryEntry> = std::fs::read(&meta)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok());
        let package = mindmap_io::open(&snap).map_err(|e| ApiError::new("open_failed", e))?;
        let mut s = Self::from_package(package, entry.and_then(|e| e.path).map(PathBuf::from));
        // Unsaved: differs from the file on disk.
        s.saved_revision = u64::MAX;
        let _ = std::fs::remove_file(&snap);
        let _ = std::fs::remove_file(&meta);
        Ok(s)
    }

    pub fn discard_recovery(file: &str) {
        if let Some(dir) = RECOVERY_DIR.get()
            && !file.contains(['/', '\\'])
        {
            let _ = std::fs::remove_file(dir.join(file));
            let _ = std::fs::remove_file(dir.join(file).with_extension("json"));
        }
    }

    pub fn vault(&self) -> Option<&vault::Vault> {
        self.vault.as_ref()
    }

    pub fn set_vault(&mut self, vault: Option<vault::Vault>) {
        self.vault = vault;
    }

    fn need_vault(&self) -> Result<&vault::Vault, ApiError> {
        self.vault
            .as_ref()
            .ok_or_else(|| ApiError::new("no_vault", "no note folder is open"))
    }

    /// Renames a note: the file, the links in other notes, and (as one undo
    /// step) the references and links in the open document.
    pub fn rename_note(&mut self, name: &str, to: &str) -> Result<(), ApiError> {
        let v = self.need_vault()?.clone();
        v.rename(name, to)
            .map_err(|e| ApiError::new("vault_failed", e))?;
        self.retarget_notes(&[(name.to_string(), to.to_string())])
    }

    /// Renames or moves a folder of the note folder; the notes in it keep
    /// their links from other notes and from the open document.
    pub fn rename_folder(&mut self, name: &str, to: &str) -> Result<(), ApiError> {
        let v = self.need_vault()?.clone();
        let moved = v
            .rename_folder(name, to)
            .map_err(|e| ApiError::new("vault_failed", e))?;
        self.retarget_notes(&moved)
    }

    /// The path of a file of the note folder that may be shown to the user.
    pub fn vault_file(&self, name: &str) -> Option<std::path::PathBuf> {
        self.vault()?.file_path(name)
    }

    /// Points the topics of the open document at notes that got a new name
    /// (old, new), as one undo step.
    fn retarget_notes(&mut self, moved: &[(String, String)]) -> Result<(), ApiError> {
        let mut commands = Vec::new();
        for sheet in &self.editor.document().sheets {
            for n in sheet.nodes.values() {
                let lower = n.note_ref.as_deref().map(str::to_lowercase);
                if let Some((_, to)) = moved
                    .iter()
                    .find(|(from, _)| lower.as_deref() == Some(from.to_lowercase().as_str()))
                {
                    commands.push(Command::SetNoteRef {
                        sheet: sheet.id,
                        node: n.id,
                        note_ref: Some(to.clone()),
                    });
                }
                let next = moved.iter().fold(n.note.clone(), |text, (from, to)| {
                    vault::retarget_links(&text, from, to)
                });
                if next != n.note {
                    commands.push(Command::SetNote {
                        sheet: sheet.id,
                        node: n.id,
                        note: next,
                    });
                }
            }
        }
        if !commands.is_empty() {
            self.execute(Command::Batch { commands }, None)?;
        }
        Ok(())
    }

    /// A new sheet that shows a note and the notes it links to (two levels) as a mind map.
    pub fn map_from_note(&mut self, name: &str) -> Result<SheetId, ApiError> {
        let v = self.need_vault()?.clone();
        let root_name = v.resolve(name).ok_or_else(|| {
            ApiError::new("vault_failed", format!("there is no note named {name}"))
        })?;
        let leaf = |n: &str| n.rsplit('/').next().unwrap_or(n).to_string();
        let mut sheet = mindmap_core::Sheet::new(
            SheetId::new(),
            leaf(&root_name),
            mindmap_core::SheetKind::Mindmap,
        );
        sheet.layout = LayoutKind::Mindmap;
        let mut seen = vec![root_name.to_lowercase()];
        let add = |sheet: &mut mindmap_core::Sheet, note: &str, parent: Option<NodeId>| {
            let id = NodeId::new();
            let mut n = mindmap_core::Node::new(id, parent, leaf(note), Point::default());
            n.note_ref = Some(note.to_string());
            sheet.nodes.insert(id, n);
            match parent {
                Some(p) => sheet
                    .nodes
                    .get_mut(&p)
                    .expect("parent exists")
                    .children
                    .push(id),
                None => sheet.roots.push(id),
            }
            id
        };
        let root = add(&mut sheet, &root_name, None);
        let mut level = vec![(root, root_name)];
        for _ in 0..2 {
            let mut next = Vec::new();
            for (parent, note) in level {
                let text = v.read(&note).unwrap_or_default();
                for target in vault::wikilinks(&text) {
                    let Some(linked) = v.resolve(&target) else {
                        continue;
                    };
                    if seen.contains(&linked.to_lowercase()) {
                        continue;
                    }
                    seen.push(linked.to_lowercase());
                    next.push((add(&mut sheet, &linked, Some(parent)), linked));
                }
            }
            level = next;
        }
        let id = sheet.id;
        let index = self.editor.document().sheets.len();
        self.execute(Command::AddSheet { sheet, index }, None)?;
        Ok(id)
    }

    /// Turns a branch into notes: one file per topic without a note file,
    /// holding the topic's note and links to its subtopics. One undo step
    /// for the map; the files stay.
    pub fn notes_from_branch(
        &mut self,
        sheet_id: SheetId,
        node: NodeId,
        folder: &str,
    ) -> Result<usize, ApiError> {
        let v = self.need_vault()?.clone();
        let doc = self.editor.document();
        let sheet = doc
            .sheets
            .iter()
            .find(|s| s.id == sheet_id)
            .ok_or_else(|| ApiError::new("bad_request", "unknown sheet"))?;
        // Names first (children are linked by name), top-down.
        let mut order = Vec::new();
        let mut stack = vec![node];
        while let Some(id) = stack.pop() {
            let Some(n) = sheet.nodes.get(&id) else {
                continue;
            };
            order.push(id);
            stack.extend(n.children.iter().rev());
        }
        let clean = |text: &str| -> String {
            let s: String = text
                .chars()
                .map(|c| {
                    if c.is_control() || "[]|#^:/\\".contains(c) {
                        ' '
                    } else {
                        c
                    }
                })
                .collect();
            let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
            let s = s.trim_matches('.').trim().to_string();
            if s.is_empty() {
                "Notiz".into()
            } else {
                s.chars().take(80).collect()
            }
        };
        let existing: Vec<String> = v
            .list()
            .into_iter()
            .map(|n| n.name.to_lowercase())
            .collect();
        let mut taken = existing.clone();
        let mut names: HashMap<NodeId, String> = HashMap::new();
        for id in &order {
            let n = &sheet.nodes[id];
            if let Some(r) = &n.note_ref {
                names.insert(*id, r.clone());
                continue;
            }
            let base = if folder.trim().is_empty() {
                clean(&n.text)
            } else {
                format!("{}/{}", folder.trim().trim_matches('/'), clean(&n.text))
            };
            let mut name = base.clone();
            let mut i = 2;
            while taken.contains(&name.to_lowercase()) {
                name = format!("{base} {i}");
                i += 1;
            }
            taken.push(name.to_lowercase());
            names.insert(*id, name);
        }
        let mut commands = Vec::new();
        let mut created = 0;
        for id in &order {
            let n = &sheet.nodes[id];
            if n.note_ref.is_some() {
                continue;
            }
            let mut text = n.note.trim().to_string();
            if !n.children.is_empty() {
                if !text.is_empty() {
                    text.push_str("\n\n");
                }
                for c in &n.children {
                    if let Some(name) = names.get(c) {
                        text.push_str(&format!("- [[{name}]]\n"));
                    }
                }
            }
            let name = &names[id];
            v.create(name, &text)
                .map_err(|e| ApiError::new("vault_failed", e))?;
            created += 1;
            commands.push(Command::SetNoteRef {
                sheet: sheet_id,
                node: *id,
                note_ref: Some(name.clone()),
            });
            if !n.note.is_empty() {
                commands.push(Command::SetNote {
                    sheet: sheet_id,
                    node: *id,
                    note: String::new(),
                });
            }
        }
        if !commands.is_empty() {
            self.execute(Command::Batch { commands }, None)?;
        }
        Ok(created)
    }

    /// Saves a copy that works without the note folder: the text of every
    /// linked note file is put into the topic itself.
    pub fn save_bundled(&self, path: &Path) -> Result<(), ApiError> {
        let mut document = self.editor.document().clone();
        if let Some(v) = &self.vault {
            for sheet in &mut document.sheets {
                for n in sheet.nodes.values_mut() {
                    let Some(r) = n.note_ref.take() else { continue };
                    let Ok(text) = v.read(&r) else { continue };
                    n.note = match (n.note.trim().is_empty(), text.trim().is_empty()) {
                        (true, _) => text,
                        (false, true) => n.note.clone(),
                        (false, false) => format!("{}\n\n{}", n.note.trim_end(), text),
                    };
                }
            }
        }
        let package = Package {
            document,
            assets: self.package.assets.clone(),
            preview: None,
            versions: Vec::new(),
        }
        .without_unused_assets();
        mindmap_io::save(path, &package).map_err(|e| ApiError::new("save_failed", e))
    }

    /// What the time machine can show: the saved states (oldest first) and
    /// the steps of this session (oldest first; `back` steps before now).
    pub fn timeline(&self) -> Value {
        let topics = |d: &Document| d.sheets.iter().map(|s| s.nodes.len()).sum::<usize>();
        let times = self.editor.step_times();
        let n = times.len();
        serde_json::json!({
            "versions": self.package.versions.iter().enumerate().map(|(i, v)| serde_json::json!({
                "index": i, "saved_at": v.saved_at, "sheets": v.document.sheets.len(), "topics": topics(&v.document),
            })).collect::<Vec<_>>(),
            "steps": times.iter().enumerate().map(|(i, at)| serde_json::json!({ "back": n - i, "at_ms": at })).collect::<Vec<_>>(),
        })
    }

    /// The document at a point of the time machine: a saved state, or a
    /// number of steps back in this session.
    pub fn timeline_document(&self, point: &TimePoint) -> Result<Document, ApiError> {
        match (point.version, point.back) {
            (Some(i), _) => self
                .package
                .versions
                .get(i)
                .map(|v| v.document.clone())
                .ok_or_else(|| ApiError::new("bad_request", "no such saved state")),
            (None, Some(k)) => self
                .editor
                .document_back(k)
                .map_err(|e| ApiError::new("command_rejected", e)),
            (None, None) => Ok(self.editor.document().clone()),
        }
    }

    pub fn ui_context(&self) -> &UiContext {
        &self.ui
    }

    /// Starts a recording; returns its id for [`Self::append_recording`].
    pub fn begin_recording(&mut self, extension: &str) -> Result<String, ApiError> {
        static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let id = format!("rec-{}-{n}", std::process::id());
        let path = std::env::temp_dir().join(format!("mindmap-{id}.part"));
        let file = std::fs::File::create(&path).map_err(|e| ApiError::new("record_failed", e))?;
        let extension = extension.trim_start_matches('.').to_ascii_lowercase();
        self.recordings.insert(
            id.clone(),
            Recording {
                file,
                path,
                extension,
            },
        );
        Ok(id)
    }

    pub fn append_recording(&mut self, id: &str, bytes: &[u8]) -> Result<(), ApiError> {
        use std::io::Write;
        let r = self
            .recordings
            .get_mut(id)
            .ok_or_else(|| ApiError::new("bad_request", "unknown recording"))?;
        r.file
            .write_all(bytes)
            .map_err(|e| ApiError::new("record_failed", e))
    }

    /// Ends a recording and stores it as an asset; returns the asset name and size.
    pub fn finish_recording(&mut self, id: &str) -> Result<(String, u64), ApiError> {
        let r = self
            .recordings
            .remove(id)
            .ok_or_else(|| ApiError::new("bad_request", "unknown recording"))?;
        let bytes = std::fs::read(&r.path).map_err(|e| ApiError::new("record_failed", e))?;
        let size = bytes.len() as u64;
        Ok((self.add_asset(bytes, &r.extension), size))
    }

    /// Drops a recording and its temporary file.
    pub fn cancel_recording(&mut self, id: &str) {
        self.recordings.remove(id);
    }

    pub fn asset(&self, name: &str) -> Option<&[u8]> {
        self.package.assets.get(name).map(Vec::as_slice)
    }

    pub fn undo(&mut self) -> Result<(), ApiError> {
        match self.editor.undo() {
            Some(Err(e)) => Err(ApiError::new("undo_failed", e)),
            _ => Ok(()),
        }
    }

    pub fn redo(&mut self) -> Result<(), ApiError> {
        match self.editor.redo() {
            Some(Err(e)) => Err(ApiError::new("redo_failed", e)),
            _ => Ok(()),
        }
    }
}

#[derive(Deserialize)]
struct NewParams {
    title: String,
    sheet_name: String,
    root_text: String,
    #[serde(default = "blank")]
    template: String,
    #[serde(default)]
    locale: String,
}

fn blank() -> String {
    "blank".into()
}

#[derive(Deserialize)]
struct ExecuteParams {
    command: Command,
    merge_key: Option<String>,
}

/// A point of the time machine: a saved state, or steps back in this session.
#[derive(Deserialize, Default)]
pub struct TimePoint {
    #[serde(default)]
    pub version: Option<usize>,
    #[serde(default)]
    pub back: Option<usize>,
}

/// The current time in UTC as `YYYY-MM-DDTHH:MM:SSZ`.
pub fn now_utc() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs()) as i64;
    let (days, rest) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    // Days since 1970 to a calendar date (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z",
        rest / 3600,
        rest % 3600 / 60,
        rest % 60
    )
}

/// A SIPOC-R / ETVX step placed by the UI; with `after` (a topic of an
/// existing step) it is chained to that step's exit gate.
#[derive(Deserialize)]
struct EtvxParams {
    sheet: SheetId,
    position: Point,
    #[serde(default)]
    after: Option<NodeId>,
    #[serde(default)]
    locale: String,
}

/// A sheet made from a template, put right after `sheet`.
#[derive(Deserialize)]
struct TemplateSheetParams {
    sheet: SheetId,
    kind: String,
    #[serde(default)]
    locale: String,
}

/// A page to write on, placed by the UI.
#[derive(Deserialize)]
struct PageParams {
    sheet: SheetId,
    node: NodeId,
    position: Point,
    #[serde(default)]
    lines: mindmap_core::PageLines,
}

/// A handwritten note for a topic: a new sheet with a page, linked from the topic.
#[derive(Deserialize)]
struct HandNoteParams {
    sheet: SheetId,
    node: NodeId,
    #[serde(default)]
    locale: String,
}

/// Strokes of a sheet turned into topics and connections.
#[derive(Deserialize)]
struct SketchParams {
    sheet: SheetId,
    strokes: Vec<mindmap_core::StrokeId>,
    #[serde(default)]
    locale: String,
}

/// A branch of a mind map turned into a model on a new sheet.
#[derive(Deserialize)]
struct ConvertParams {
    sheet: SheetId,
    node: NodeId,
    /// `bpmn` or `archimate`.
    to: String,
    #[serde(default)]
    locale: String,
}

#[derive(Deserialize)]
struct LayoutParams {
    sheet: SheetId,
    sizes: HashMap<NodeId, NodeSize>,
    /// Arrangement to apply; defaults to the sheet's own.
    #[serde(default)]
    kind: Option<LayoutKind>,
    /// Fold the moves into the last undo step (automatic re-layout after an edit).
    #[serde(default)]
    amend: bool,
    /// Topics just moved or created: on mind maps they give way when they
    /// land on other topics.
    #[serde(default)]
    last: Vec<NodeId>,
}

#[derive(Deserialize)]
struct RouteParams {
    sheet: SheetId,
    sizes: HashMap<NodeId, NodeSize>,
    /// Boxes of names drawn outside their element (x, y, width, height), by element.
    #[serde(default)]
    labels: HashMap<NodeId, [f64; 4]>,
}

/// Orthogonal routes for every cross-link drawn with orthogonal lines.
pub fn routes(
    session: &Session,
    sheet_id: SheetId,
    sizes: &HashMap<NodeId, NodeSize>,
    labels: &HashMap<NodeId, [f64; 4]>,
) -> Result<BTreeMap<EdgeId, Vec<Point>>, ApiError> {
    let doc = session.document();
    let sheet = doc
        .sheet(sheet_id)
        .ok_or_else(|| ApiError::new("bad_request", "unknown sheet"))?;
    let resolved =
        mindmap_core::resolve::resolve_sheet_with(doc, sheet, &mindmap_notation::kind_style);
    let rect = |id: &NodeId| {
        let s = sizes.get(id).copied().unwrap_or_default();
        Rect::centered(sheet.nodes[id].position, s.w, s.h)
    };
    // Hidden nodes (below collapsed ones) are no obstacles.
    let mut shown = Vec::new();
    let mut stack = sheet.roots.clone();
    while let Some(id) = stack.pop() {
        shown.push(id);
        if !sheet.nodes[&id].collapsed {
            stack.extend(&sheet.nodes[&id].children);
        }
    }
    let mut out = BTreeMap::new();
    for e in sheet.edges.values() {
        let orthogonal =
            resolved.edges.get(&e.id).and_then(|s| s.line_shape) == Some(LineShape::Orthogonal);
        if !orthogonal || !shown.contains(&e.source) || !shown.contains(&e.target) {
            continue;
        }
        let obstacles: Vec<Rect> = shown
            .iter()
            .filter(|&&id| id != e.source && id != e.target)
            // Pools, lanes and other containers are surfaces, not obstacles.
            .filter(|id| {
                !sheet
                    .nodes
                    .get(*id)
                    .and_then(|n| n.kind.as_deref())
                    .and_then(mindmap_notation::element)
                    .is_some_and(|e| e.container)
            })
            .map(rect)
            // A line should not run through the name of another element. The
            // names of its own two ends stay passable, or it could not leave them.
            .chain(
                labels
                    .iter()
                    .filter(|(id, _)| **id != e.source && **id != e.target && shown.contains(id))
                    .map(|(_, b)| {
                        Rect::centered(Point::new(b[0] + b[2] / 2.0, b[1] + b[3] / 2.0), b[2], b[3])
                    }),
            )
            .collect();
        out.insert(
            e.id,
            route_orthogonal_anchored(
                &rect(&e.source),
                &rect(&e.target),
                &obstacles,
                e.source_anchor,
                e.target_anchor,
            ),
        );
    }
    Ok(out)
}

#[derive(Deserialize)]
struct AddAssetParams {
    /// File content, base64-encoded.
    data: String,
    extension: String,
}

#[derive(Deserialize)]
struct RecordingParams {
    id: String,
    /// Chunk content, base64-encoded (only for `append_recording`).
    #[serde(default)]
    data: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum ExportFormat {
    Png,
    Jpg,
    Pdf,
    Svg,
    Markdown,
    Opml,
    Text,
    Html,
    Freemind,
    Bpmn,
    Archimate,
    Pptx,
}

#[derive(Deserialize)]
struct ExportParams {
    format: ExportFormat,
    path: PathBuf,
    /// The drawing (PNG, JPG, SVG), from the UI's renderer.
    #[serde(default)]
    svg: String,
    /// One SVG per page (PDF), each sized in points.
    #[serde(default)]
    pages: Vec<String>,
    /// Pixels per drawing unit (PNG, JPG).
    #[serde(default = "one")]
    scale: f32,
    #[serde(default = "jpeg_quality")]
    quality: u8,
    /// Markdown: sheets in order; branch limits it to one subtree.
    #[serde(default)]
    sheets: Vec<SheetId>,
    #[serde(default)]
    branch: Option<NodeId>,
    #[serde(default)]
    content: mindmap_export::ExportContent,
    #[serde(default)]
    locale: String,
    /// Measured node sizes (BPMN, ArchiMate), for nodes without a fixed size.
    #[serde(default)]
    sizes: HashMap<NodeId, NodeSize>,
    /// Routed lines by edge (BPMN waypoints).
    #[serde(default)]
    routes: HashMap<EdgeId, Vec<Point>>,
}

fn one() -> f32 {
    1.0
}

fn jpeg_quality() -> u8 {
    90
}

#[derive(Deserialize)]
struct ImportParams {
    path: String,
    /// Name for the sheet of the new document.
    #[serde(default)]
    sheet_name: String,
}

#[derive(Deserialize, Default)]
struct VaultParams {
    #[serde(default)]
    people: Vec<mindmap_core::Person>,
    #[serde(default)]
    path: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    to: String,
    #[serde(default)]
    content: String,
    #[serde(default)]
    query: String,
    #[serde(default)]
    folder: String,
    #[serde(default)]
    sheet: Option<SheetId>,
    #[serde(default)]
    node: Option<NodeId>,
    /// A task in a note: its line, the line as the caller read it, and what
    /// it shall say.
    #[serde(default)]
    line: usize,
    #[serde(default)]
    raw: String,
    #[serde(default)]
    task: Option<note_tasks::Fields>,
    /// The text of a new subtask.
    #[serde(default)]
    text: String,
}

/// Project calls: a folder with maps and notes, and its packed form.
fn project_call(session: &mut Session, method: &str, p: VaultParams) -> Result<Value, ApiError> {
    let fail = |e: project::ProjectError| ApiError::new("project_failed", e);
    let state = |s: &Session| -> Result<Value, ApiError> {
        let info = match &s.project {
            Some(root) => project::list(root).map_err(fail)?,
            None => None,
        };
        Ok(serde_json::json!({ "project": info }))
    };
    let enter = |s: &mut Session, root: &Path| -> Result<(), ApiError> {
        // The notes of a project are the Markdown files of its folder.
        s.set_vault(Some(
            vault::Vault::open(root).map_err(|e| ApiError::new("vault_failed", e))?,
        ));
        s.project = Some(root.to_owned());
        Ok(())
    };
    match method {
        "project_open" => {
            let root = PathBuf::from(&p.path);
            project::open(&root).map_err(fail)?;
            enter(session, &root)?;
            state(session)
        }
        "project_unpack" => {
            let root = PathBuf::from(&p.to);
            project::unpack(Path::new(&p.path), &root).map_err(fail)?;
            enter(session, &root)?;
            state(session)
        }
        "project_close" => {
            session.project = None;
            state(session)
        }
        "project_rename" => {
            let root = session
                .project
                .clone()
                .ok_or_else(|| ApiError::new("no_project", "no project is open"))?;
            project::rename(&root, &p.name).map_err(fail)?;
            state(session)
        }
        "project_people" => {
            let root = session
                .project
                .clone()
                .ok_or_else(|| ApiError::new("no_project", "no project is open"))?;
            project::set_people(&root, p.people).map_err(fail)?;
            state(session)
        }
        "project_pack" => {
            let root = session
                .project
                .clone()
                .ok_or_else(|| ApiError::new("no_project", "no project is open"))?;
            let files = project::pack(&root, Path::new(&p.path)).map_err(fail)?;
            Ok(serde_json::json!({ "files": files, "path": p.path }))
        }
        _ => state(session),
    }
}

/// Note folder calls that answer with data instead of the document.
fn vault_call(session: &mut Session, method: &str, p: VaultParams) -> Result<Value, ApiError> {
    let fail = |e: vault::VaultError| ApiError::new("vault_failed", e);
    let listing = |s: &Session| match s.vault() {
        Some(v) => {
            serde_json::json!({ "path": v.root().display().to_string(), "notes": v.list(), "folders": v.folders(), "files": v.files() })
        }
        None => serde_json::json!({ "path": null, "notes": [], "folders": [], "files": [] }),
    };
    match method {
        "vault_open" => {
            session.set_vault(Some(vault::Vault::open(Path::new(&p.path)).map_err(fail)?));
            Ok(listing(session))
        }
        "vault_close" => {
            session.set_vault(None);
            Ok(listing(session))
        }
        "vault_list" => {
            // The listing is when changes made by other programs are picked up.
            if let Some(v) = session.vault() {
                v.refresh();
            }
            Ok(listing(session))
        }
        "vault_read" => {
            let v = session.need_vault()?;
            // A link may use the short name; a note that does not exist yet reads as empty.
            let name = v
                .resolve(&p.name)
                .unwrap_or_else(|| p.name.trim().to_string());
            let (content, exists) = match v.read(&name) {
                Ok(c) => (c, true),
                Err(vault::VaultError::Missing(_)) => (String::new(), false),
                Err(e) => return Err(fail(e)),
            };
            let links: Vec<serde_json::Value> = vault::wikilinks(&content)
                .into_iter()
                .map(|t| serde_json::json!({ "target": t, "note": v.resolve(&t) }))
                .collect();
            Ok(
                serde_json::json!({ "name": name, "content": content, "exists": exists, "backlinks": v.backlinks(&name), "links": links }),
            )
        }
        "vault_write" => {
            session
                .need_vault()?
                .write(&p.name, &p.content)
                .map_err(fail)?;
            Ok(Value::Null)
        }
        "vault_create" => {
            session
                .need_vault()?
                .create(&p.name, &p.content)
                .map_err(fail)?;
            Ok(Value::Null)
        }
        "vault_delete" => {
            session.need_vault()?.delete(&p.name).map_err(fail)?;
            Ok(Value::Null)
        }
        "vault_folder_create" => {
            session.need_vault()?.create_folder(&p.name).map_err(fail)?;
            Ok(listing(session))
        }
        "vault_folder_info" => {
            let (notes, files) = session
                .need_vault()?
                .folder_contents(&p.name)
                .map_err(fail)?;
            Ok(serde_json::json!({ "notes": notes, "files": files }))
        }
        "vault_folder_delete" => {
            session.need_vault()?.delete_folder(&p.name).map_err(fail)?;
            Ok(listing(session))
        }
        "vault_ink_read" => {
            let svg = session.need_vault()?.read_ink(&p.name).map_err(fail)?;
            Ok(serde_json::json!({ "svg": svg }))
        }
        "vault_ink_write" => {
            session
                .need_vault()?
                .write_ink(&p.name, &p.content)
                .map_err(fail)?;
            Ok(Value::Null)
        }
        "vault_tasks" => {
            Ok(serde_json::to_value(session.need_vault()?.tasks()).expect("serializes"))
        }
        "vault_task_set" => {
            let task = p
                .task
                .ok_or_else(|| ApiError::new("bad_request", "task missing"))?;
            let set = session
                .need_vault()?
                .set_task(&p.name, p.line, &p.raw, &task)
                .map_err(fail)?;
            Ok(serde_json::to_value(set).expect("serializes"))
        }
        "vault_task_parse" => {
            // What is typed for a new task, read like the line of a note. Needs no folder.
            let fields = crate::note_tasks::parse_line(&format!("- [ ] {}", p.text.trim()))
                .filter(|f| !f.text.trim().is_empty())
                .ok_or_else(|| ApiError::new("bad_request", "a task needs a text"))?;
            Ok(serde_json::to_value(fields).expect("serializes"))
        }
        "vault_task_new" => {
            let task = p
                .task
                .ok_or_else(|| ApiError::new("bad_request", "task missing"))?;
            let made = session
                .need_vault()?
                .new_task(&p.name, &task)
                .map_err(fail)?;
            Ok(serde_json::to_value(made).expect("serializes"))
        }
        "vault_task_remove" => {
            session
                .need_vault()?
                .remove_task(&p.name, p.line, &p.raw)
                .map_err(fail)?;
            Ok(Value::Null)
        }
        "vault_task_add" => {
            let added = session
                .need_vault()?
                .add_subtask(&p.name, p.line, &p.raw, &p.text)
                .map_err(fail)?;
            Ok(serde_json::to_value(added).expect("serializes"))
        }
        "vault_search" => {
            Ok(serde_json::to_value(session.need_vault()?.search(&p.query)).expect("serializes"))
        }
        _ => Err(ApiError::new("unknown_method", method)),
    }
}

#[derive(Deserialize)]
struct StudyParams {
    today: String,
    #[serde(default)]
    locale: String,
    #[serde(default)]
    sheet: Option<SheetId>,
    #[serde(default)]
    node: Option<NodeId>,
    /// `rate`: the card key and how well it was known.
    #[serde(default)]
    card: String,
    #[serde(default)]
    grade: Option<mindmap_core::Grade>,
    /// `study_export`: where to write the Anki text file.
    #[serde(default)]
    path: String,
}

#[derive(Deserialize)]
struct RecoverParams {
    file: String,
}

#[derive(Deserialize)]
struct BeginRecordingParams {
    extension: String,
}

#[derive(Deserialize)]
struct SaveAssetParams {
    asset: String,
    path: String,
}

/// MIME type for serving an asset, from its extension.
pub fn mime_for(name: &str) -> &'static str {
    let extension = name.rsplit_once('.').map(|(_, e)| e.to_lowercase());
    match extension.as_deref() {
        Some("png") => "image/png",
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("webm") => "video/webm",
        Some("mp4" | "m4v") => "video/mp4",
        Some("mov") => "video/quicktime",
        Some("mp3") => "audio/mpeg",
        Some("m4a") => "audio/mp4",
        Some("ogg" | "oga") => "audio/ogg",
        Some("wav") => "audio/wav",
        Some("pdf") => "application/pdf",
        Some("bmp") => "image/bmp",
        Some("avif") => "image/avif",
        Some("flac") => "audio/flac",
        Some("aac") => "audio/aac",
        Some("txt" | "md" | "log" | "csv") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

#[derive(Deserialize)]
struct PathParams {
    path: Option<String>,
}

fn params<T: for<'de> Deserialize<'de>>(value: Value) -> Result<T, ApiError> {
    serde_json::from_value(value).map_err(|e| ApiError::new("bad_request", e))
}

pub fn catalog() -> AppCatalog {
    AppCatalog {
        styles: mindmap_core::catalog(),
        document_templates: templates::list(),
        notation: mindmap_notation::catalog().clone(),
    }
}

/// Handles one UI call and returns its JSON result: the new [`DocState`]
/// for every method except `catalog`, which returns the [`AppCatalog`].
///
/// | method | params |
/// |---|---|
/// | `catalog` | none |
/// | `new_document` | `{ title, sheet_name, root_text, template?, locale? }` |
/// | `state`, `undo`, `redo`, `seal` | none |
/// | `execute` | `{ command, merge_key? }` |
/// | `layout` | `{ sheet, sizes, kind?, amend? }` – arrange topics (moves are one undo step, or part of the last one with `amend`) |
/// | `routes` | `{ sheet, sizes }` – returns `{ edge id: [points] }` for orthogonal cross-links |
/// | `add_asset` | `{ data (base64), extension }` – returns `{ asset }` |
/// | `save_asset` | `{ asset, path }` – writes the bytes to a file |
/// | `export` | `{ format, path, svg?, pages?, scale?, quality?, sheets?, branch?, content?, locale? }` – returns `{ files }` |
/// | `autosave` | crash-recovery snapshot if there are unsaved changes – `{ written }` |
/// | `recovery_list` | snapshots left by sessions that did not end normally |
/// | `import` | `{ path, sheet_name }` – new document from .md, .opml or .mm |
/// | `recover` | `{ file }` – opens a snapshot as unsaved document |
/// | `discard_recovery` | `{ file }` |
/// | `problems` | `{ sheet, sizes }` – rule hints for BPMN/ArchiMate sheets |
/// | `vault_open` `{ path }`, `vault_close`, `vault_list` | the note folder – `{ path, notes }` |
/// | `vault_read` `{ name }` | `{ name, content, exists, backlinks, links }` |
/// | `vault_write`/`vault_create` `{ name, content }`, `vault_delete` `{ name }`, `vault_search` `{ query }` | notes |
/// | `vault_rename` `{ name, to }` | renames and re-targets links (notes and open document) |
/// | `vault_folder_create` `{ name }` | makes an empty folder; answers with the listing |
/// | `vault_folder_rename` `{ name, to }` | renames or moves a folder with its notes and files; links follow |
/// | `vault_folder_info` `{ name }` | `{ notes, files }`: what deleting the folder would remove |
/// | `vault_folder_delete` `{ name }` | deletes a folder with all it holds; answers with the listing |
/// | `vault_map` `{ name }` | new sheet from a note and its links |
/// | `vault_from_branch` `{ sheet, node, folder? }` | one note per topic of a branch |
/// | `save_bundled` `{ path }` | copy with all linked notes embedded |
/// | `study_cards` `{ today, locale, sheet?, node? }` | cards with their state, mastery per topic, proposed cards |
/// | `rate` `{ sheet, node, card, grade, today }` | records a repetition |
/// | `study_export` `{ path, today, locale, sheet?, node? }` | Anki text import file |
/// | `set_ui_context` | `{ sheet, selection }` – what the user looks at (for assistants) |
/// | `begin_recording` | `{ extension }` – returns `{ id }` |
/// | `append_recording` | `{ id, data (base64) }` |
/// | `finish_recording` | `{ id }` – returns `{ asset, size }` |
/// | `cancel_recording` | `{ id }` |
/// | `open` | `{ path }` |
/// | `save` | `{ path? }` (uses the current path if omitted) |
pub fn dispatch(session: &mut Session, method: &str, p: Value) -> Result<Value, ApiError> {
    match method {
        "catalog" => Ok(serde_json::to_value(catalog()).expect("catalog serializes")),
        "add_asset" => {
            let p: AddAssetParams = params(p)?;
            use base64::Engine;
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(p.data.as_bytes())
                .map_err(|e| ApiError::new("bad_request", e))?;
            Ok(serde_json::json!({ "asset": session.add_asset(bytes, &p.extension) }))
        }
        "export" => {
            let p: ExportParams = params(p)?;
            let files = export(session, p)?;
            Ok(serde_json::json!({ "files": files }))
        }
        "autosave" => Ok(serde_json::json!({ "written": session.autosave()? })),
        "recovery_list" => Ok(serde_json::to_value(session.recovery_list()).expect("serializes")),
        "straighten" => {
            #[derive(Deserialize)]
            struct P {
                points: Vec<f64>,
            }
            let p: P = params(p)?;
            Ok(serde_json::json!({ "points": mindmap_notation::sketch::straighten(&p.points) }))
        }
        "timeline" => Ok(session.timeline()),
        "timeline_view" => {
            let p: TimePoint = params(p)?;
            let document = session.timeline_document(&p)?;
            let resolved = resolve_document_with(&document, &mindmap_notation::kind_style);
            Ok(serde_json::json!({ "document": document, "resolved": resolved }))
        }
        "discard_recovery" => {
            let p: RecoverParams = params(p)?;
            Session::discard_recovery(&p.file);
            Ok(Value::Null)
        }
        "problems" => {
            let p: RouteParams = params(p)?;
            let doc = session.editor.document();
            let sheet = doc
                .sheets
                .iter()
                .find(|s| s.id == p.sheet)
                .ok_or_else(|| ApiError::new("bad_request", "unknown sheet"))?;
            let sizes: mindmap_notation::Sizes =
                p.sizes.iter().map(|(k, v)| (*k, (v.w, v.h))).collect();
            Ok(serde_json::to_value(mindmap_notation::check(sheet, &sizes)).expect("serializes"))
        }
        "project_open" | "project_unpack" | "project_close" | "project_rename" | "project_pack"
        | "project_state" | "project_people" => {
            let p: VaultParams = if p.is_null() {
                VaultParams::default()
            } else {
                params(p)?
            };
            project_call(session, method, p)
        }
        "vault_open"
        | "vault_close"
        | "vault_list"
        | "vault_read"
        | "vault_write"
        | "vault_create"
        | "vault_delete"
        | "vault_search"
        | "vault_tasks"
        | "vault_task_set"
        | "vault_task_add"
        | "vault_task_parse"
        | "vault_task_new"
        | "vault_task_remove"
        | "vault_ink_read"
        | "vault_ink_write"
        | "vault_folder_create"
        | "vault_folder_info"
        | "vault_folder_delete" => {
            let p: VaultParams = if p.is_null() {
                VaultParams::default()
            } else {
                params(p)?
            };
            vault_call(session, method, p)
        }
        "save_bundled" => {
            let p: VaultParams = params(p)?;
            session.save_bundled(Path::new(&p.path))?;
            Ok(Value::Null)
        }
        "study_cards" | "study_export" => {
            let p: StudyParams = params(p)?;
            let doc = session.editor.document();
            let st = study::study(doc, session.vault(), &p.today, &p.locale, p.sheet, p.node);
            if method == "study_cards" {
                return Ok(serde_json::to_value(st).expect("serializes"));
            }
            let deck = if doc.title.trim().is_empty() {
                "D'arulee MindFlow"
            } else {
                doc.title.trim()
            };
            std::fs::write(&p.path, study::anki(&st.cards, deck))
                .map_err(|e| ApiError::new("export_failed", e))?;
            Ok(serde_json::json!({ "cards": st.cards.len() }))
        }
        "set_ui_context" => {
            session.ui = params(p)?;
            Ok(Value::Null)
        }
        "begin_recording" => {
            let p: BeginRecordingParams = params(p)?;
            Ok(serde_json::json!({ "id": session.begin_recording(&p.extension)? }))
        }
        "append_recording" => {
            let p: RecordingParams = params(p)?;
            use base64::Engine;
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(p.data.as_bytes())
                .map_err(|e| ApiError::new("bad_request", e))?;
            session.append_recording(&p.id, &bytes)?;
            Ok(Value::Null)
        }
        "finish_recording" => {
            let p: RecordingParams = params(p)?;
            let (asset, size) = session.finish_recording(&p.id)?;
            Ok(serde_json::json!({ "asset": asset, "size": size }))
        }
        "cancel_recording" => {
            let p: RecordingParams = params(p)?;
            session.cancel_recording(&p.id);
            Ok(Value::Null)
        }
        "save_asset" => {
            let p: SaveAssetParams = params(p)?;
            let bytes = session
                .asset(&p.asset)
                .ok_or_else(|| ApiError::new("bad_request", "unknown asset"))?;
            std::fs::write(&p.path, bytes).map_err(|e| ApiError::new("save_failed", e))?;
            Ok(Value::Null)
        }
        "routes" => {
            let p: RouteParams = params(p)?;
            Ok(
                serde_json::to_value(routes(session, p.sheet, &p.sizes, &p.labels)?)
                    .expect("routes serialize"),
            )
        }
        _ => dispatch_state(session, method, p)
            .map(|s| serde_json::to_value(s).expect("state serializes")),
    }
}

/// Like [`dispatch`], typed, for all methods that return a [`DocState`].
pub fn dispatch_state(session: &mut Session, method: &str, p: Value) -> Result<DocState, ApiError> {
    match method {
        "new_document" => {
            let p: NewParams = params(p)?;
            let doc = templates::build(
                &p.template,
                &p.title,
                &p.sheet_name,
                &p.root_text,
                p.locale != "en",
            )
            .ok_or_else(|| {
                ApiError::new("bad_request", format!("unknown template {}", p.template))
            })?;
            session.drop_snapshot();
            // Note folder and project stay open across documents.
            let (vault, project) = (session.vault.take(), session.project.take());
            *session = Session::from_document(doc);
            session.vault = vault;
            session.project = project;
        }
        "state" => {}
        "execute" => {
            let p: ExecuteParams = params(p)?;
            session.execute(p.command, p.merge_key.as_deref())?;
        }
        "seal" => session.editor.seal(),
        "timeline_restore" => {
            let p: TimePoint = params(p)?;
            let document = session.timeline_document(&p)?;
            session
                .editor
                .execute(Command::RestoreDocument {
                    document: Box::new(document),
                })
                .map_err(|e| ApiError::new("command_rejected", e))?;
        }
        "insert_etvx_step" => {
            use mindmap_notation::etvx;
            let p: EtvxParams = params(p)?;
            let de = !p.locale.starts_with("en");
            let sheet = session
                .document()
                .sheet(p.sheet)
                .ok_or_else(|| ApiError::new("bad_request", "unknown sheet"))?;
            let cell = |n: &mindmap_core::Node, r: usize, c: usize| {
                n.table
                    .as_ref()
                    .and_then(|t| t.rows.get(r))
                    .and_then(|row| row.get(c))
                    .cloned()
                    .unwrap_or_default()
            };
            // The next free number: P-01, P-02, …
            let used = sheet
                .nodes
                .values()
                .filter(|n| n.kind.as_deref() == Some(etvx::HEADER))
                .filter_map(|n| {
                    cell(n, 1, 1)
                        .trim()
                        .trim_start_matches(|c: char| !c.is_ascii_digit())
                        .parse::<u32>()
                        .ok()
                })
                .max()
                .unwrap_or(0);
            let mut step = etvx::blank(&format!("P-{:02}", used + 1), de);
            // Chained: the predecessor's step, its header and its exit gate.
            let before = p
                .after
                .and_then(|a| sheet.frames.values().find(|f| f.members.contains(&a)));
            let member = |kind: &str| {
                before.and_then(|f| {
                    f.members
                        .iter()
                        .find(|m| sheet.nodes.get(m).and_then(|n| n.kind.as_deref()) == Some(kind))
                        .copied()
                })
            };
            let (head, exit) = (member(etvx::HEADER), member(etvx::EXIT));
            if let (Some(h), Some(x)) = (head, exit) {
                let (h, x) = (&sheet.nodes[&h], &sheet.nodes[&x]);
                step.supplier = format!("{} {}", cell(h, 1, 1), cell(h, 2, 1))
                    .trim()
                    .to_string();
                // Its outputs are this step's inputs, from the same supplier.
                let outputs: Vec<(String, String)> = x
                    .table
                    .as_ref()
                    .map(|t| {
                        t.rows
                            .iter()
                            .skip(1)
                            .map(|r| {
                                (
                                    r.get(1).cloned().unwrap_or_default(),
                                    r.get(3).cloned().unwrap_or_default(),
                                )
                            })
                            .filter(|(o, _)| !o.trim().is_empty())
                            .collect()
                    })
                    .unwrap_or_default();
                for (row, (output, format)) in step.entry.iter_mut().zip(outputs) {
                    row[1] = output;
                    row[2] = step.supplier.clone();
                    row[3] = format;
                }
            }
            let (nodes, edges, frame, _) = etvx::step_nodes(&step, p.position, de);
            let entry = nodes[1].id;
            let mut commands: Vec<Command> = Vec::new();
            let roots = sheet.roots.len();
            for (k, n) in nodes.into_iter().enumerate() {
                commands.push(Command::InsertSubtree {
                    sheet: p.sheet,
                    index: roots + k,
                    nodes: vec![n],
                    edges: Vec::new(),
                });
            }
            for e in edges {
                commands.push(Command::AddEdge {
                    sheet: p.sheet,
                    edge: e,
                });
            }
            commands.push(Command::AddFrame {
                sheet: p.sheet,
                frame,
            });
            if let Some(x) = exit {
                commands.push(Command::AddEdge {
                    sheet: p.sheet,
                    edge: etvx::handover_edge(x, entry, de),
                });
            }
            session
                .editor
                .execute(Command::Batch { commands })
                .map_err(|e| ApiError::new("command_rejected", e))?;
        }
        "add_template_sheet" => {
            let p: TemplateSheetParams = params(p)?;
            let de = !p.locale.starts_with("en");
            let index = session
                .document()
                .sheet_index(p.sheet)
                .ok_or_else(|| ApiError::new("bad_request", "unknown sheet"))?;
            let made = match p.kind.as_str() {
                "sipoc_etvx" => templates::etvx_sheet(
                    if de {
                        "Prozess-Template"
                    } else {
                        "Process template"
                    },
                    de,
                ),
                "kanban" => templates::strip_people(
                    templates::kanban_sheet(if de { "Kanban-Board" } else { "Kanban board" }, de).0,
                ),
                _ => return Err(ApiError::new("bad_request", "unknown sheet template")),
            };
            session
                .editor
                .execute(Command::AddSheet {
                    sheet: made,
                    index: index + 1,
                })
                .map_err(|e| ApiError::new("command_rejected", e))?;
        }
        "add_page" => {
            let p: PageParams = params(p)?;
            let sheet = session
                .document()
                .sheet(p.sheet)
                .ok_or_else(|| ApiError::new("bad_request", "unknown sheet"))?;
            let index = sheet.roots.len();
            let page = mindmap_core::Page::node(p.node, p.position, p.lines);
            session
                .editor
                .execute(Command::InsertSubtree {
                    sheet: p.sheet,
                    index,
                    nodes: vec![page],
                    edges: Vec::new(),
                })
                .map_err(|e| ApiError::new("command_rejected", e))?;
        }
        "handwritten_note" => {
            let p: HandNoteParams = params(p)?;
            let doc = session.document();
            let index = doc
                .sheet_index(p.sheet)
                .ok_or_else(|| ApiError::new("bad_request", "unknown sheet"))?;
            let topic = doc.sheets[index]
                .nodes
                .get(&p.node)
                .ok_or_else(|| ApiError::new("bad_request", "unknown topic"))?;
            let title = topic.text.lines().next().unwrap_or("").trim().to_string();
            let word = if p.locale.starts_with("de") {
                "Notiz"
            } else {
                "Note"
            };
            let name = if title.is_empty() {
                word.to_string()
            } else {
                format!("{word}: {title}")
            };
            let mut made = mindmap_core::Sheet::new(
                mindmap_core::SheetId::new(),
                name,
                mindmap_core::SheetKind::Mindmap,
            );
            let page = mindmap_core::Page::node(
                NodeId::new(),
                Point::new(0.0, 0.0),
                mindmap_core::PageLines::Ruled,
            );
            made.roots.push(page.id);
            made.nodes.insert(page.id, page);
            let link = mindmap_core::Link {
                id: mindmap_core::LinkId::new(),
                target: mindmap_core::LinkTarget::Sheet { sheet: made.id },
                title: String::new(),
            };
            let cmd = Command::Batch {
                commands: vec![
                    Command::AddSheet {
                        sheet: made,
                        index: index + 1,
                    },
                    Command::AddLink {
                        sheet: p.sheet,
                        node: p.node,
                        index: topic.links.len(),
                        link,
                    },
                ],
            };
            session
                .editor
                .execute(cmd)
                .map_err(|e| ApiError::new("command_rejected", e))?;
        }
        "sketch_to_structure" => {
            let p: SketchParams = params(p)?;
            let sheet = session
                .document()
                .sheet(p.sheet)
                .ok_or_else(|| ApiError::new("bad_request", "unknown sheet"))?;
            use mindmap_notation::sketch;
            let plan = sketch::sketch_to_structure(
                sheet,
                &p.strokes,
                &sketch::Names::for_locale(&p.locale),
            )
            .map_err(|e| ApiError::new("sketch_empty", e))?;
            session
                .editor
                .execute(plan.command)
                .map_err(|e| ApiError::new("command_rejected", e))?;
        }
        "convert_branch" => {
            let p: ConvertParams = params(p)?;
            let doc = session.document();
            let index = doc
                .sheet_index(p.sheet)
                .ok_or_else(|| ApiError::new("bad_request", "unknown sheet"))?;
            let source = &doc.sheets[index];
            let topic = source
                .nodes
                .get(&p.node)
                .ok_or_else(|| ApiError::new("bad_request", "unknown topic"))?;
            let name = topic.text.lines().next().unwrap_or("").trim().to_string();
            use mindmap_notation::convert;
            let made = match p.to.as_str() {
                "bpmn" => convert::branch_to_bpmn(
                    source,
                    &doc.people,
                    p.node,
                    &name,
                    &convert::Words::for_locale(&p.locale),
                ),
                "archimate" => convert::branch_to_archimate(source, p.node, &name),
                _ => return Err(ApiError::new("bad_request", "to must be bpmn or archimate")),
            }
            .map_err(|e| {
                ApiError::new(
                    if e == convert::ConvertError::Empty {
                        "convert_empty"
                    } else {
                        "bad_request"
                    },
                    e,
                )
            })?;
            // The new sheet next to the map, and a link from the branch to it, as one step.
            let link = mindmap_core::Link {
                id: mindmap_core::LinkId::new(),
                target: mindmap_core::LinkTarget::Sheet { sheet: made.id },
                title: String::new(),
            };
            let cmd = Command::Batch {
                commands: vec![
                    Command::AddSheet {
                        sheet: made,
                        index: index + 1,
                    },
                    Command::AddLink {
                        sheet: p.sheet,
                        node: p.node,
                        index: topic.links.len(),
                        link,
                    },
                ],
            };
            session
                .editor
                .execute(cmd)
                .map_err(|e| ApiError::new("command_rejected", e))?;
        }
        "layout" => {
            let p: LayoutParams = params(p)?;
            let sheet = session
                .document()
                .sheet(p.sheet)
                .ok_or_else(|| ApiError::new("bad_request", "unknown sheet"))?;
            let kind = p.kind.unwrap_or(sheet.layout);
            let container =
                |kind: &str| mindmap_notation::element(kind).is_some_and(|e| e.container);
            let moves =
                mindmap_layout::arrange_separated(sheet, kind, &p.sizes, &p.last, &container);
            if !moves.is_empty() {
                let cmd = Command::MoveNodes {
                    sheet: p.sheet,
                    moves,
                };
                let result = if p.amend {
                    session.editor.amend(cmd)
                } else {
                    session.editor.execute(cmd)
                };
                result.map_err(|e| ApiError::new("command_rejected", e))?;
            }
        }
        "undo" => session.undo()?,
        "redo" => session.redo()?,
        "open" => {
            let p: PathParams = params(p)?;
            let path = p
                .path
                .ok_or_else(|| ApiError::new("bad_request", "path missing"))?;
            let opened = Session::open(Path::new(&path))?;
            session.drop_snapshot();
            // Note folder and project stay open across documents.
            let (vault, project) = (session.vault.take(), session.project.take());
            *session = opened;
            session.vault = vault;
            session.project = project;
        }
        "import" => {
            let p: ImportParams = params(p)?;
            let imported = Session::import(Path::new(&p.path), &p.sheet_name)?;
            session.drop_snapshot();
            // Note folder and project stay open across documents.
            let (vault, project) = (session.vault.take(), session.project.take());
            *session = imported;
            session.vault = vault;
            session.project = project;
        }
        "vault_rename" => {
            let p: VaultParams = params(p)?;
            session.rename_note(&p.name, &p.to)?;
        }
        "vault_folder_rename" => {
            let p: VaultParams = params(p)?;
            session.rename_folder(&p.name, &p.to)?;
        }
        "vault_map" => {
            let p: VaultParams = params(p)?;
            session.map_from_note(&p.name)?;
        }
        "vault_from_branch" => {
            let p: VaultParams = params(p)?;
            let (Some(sheet), Some(node)) = (p.sheet, p.node) else {
                return Err(ApiError::new("bad_request", "sheet and node missing"));
            };
            session.notes_from_branch(sheet, node, &p.folder)?;
        }
        "rate" => {
            let p: StudyParams = params(p)?;
            let (Some(sheet), Some(node), Some(grade)) = (p.sheet, p.node, p.grade) else {
                return Err(ApiError::new(
                    "bad_request",
                    "sheet, node and grade are needed",
                ));
            };
            let previous = session
                .editor
                .document()
                .sheets
                .iter()
                .find(|s| s.id == sheet)
                .and_then(|s| s.nodes.get(&node))
                .ok_or_else(|| ApiError::new("bad_request", "unknown topic"))?
                .reviews
                .get(&p.card)
                .cloned();
            let review = mindmap_core::learn::rate(previous.as_ref(), grade, &p.today)
                .ok_or_else(|| ApiError::new("bad_request", "today must be YYYY-MM-DD"))?;
            session.execute(
                Command::SetReview {
                    sheet,
                    node,
                    card: p.card,
                    review: Some(review),
                },
                None,
            )?;
        }
        "recover" => {
            let p: RecoverParams = params(p)?;
            let recovered = Session::recover(&p.file)?;
            session.drop_snapshot();
            // Note folder and project stay open across documents.
            let (vault, project) = (session.vault.take(), session.project.take());
            *session = recovered;
            session.vault = vault;
            session.project = project;
        }
        "save" => {
            let p: PathParams = params(p)?;
            session.save(p.path.as_deref().map(Path::new))?;
        }
        other => return Err(ApiError::new("unknown_method", other)),
    }
    Ok(session.state())
}

/// The renderer loads fonts once; that takes a moment.
fn renderer() -> &'static mindmap_export::Renderer {
    static R: std::sync::OnceLock<mindmap_export::Renderer> = std::sync::OnceLock::new();
    R.get_or_init(mindmap_export::Renderer::new)
}

/// Writes an export; returns the paths of all files written.
fn export(session: &Session, p: ExportParams) -> Result<Vec<PathBuf>, ApiError> {
    use mindmap_export::Raster;
    let fail = |e: &dyn std::fmt::Display| ApiError::new("export_failed", e);
    let assets = |name: &str| session.asset(name).map(<[u8]>::to_vec);
    let write = |path: &Path, bytes: &[u8]| std::fs::write(path, bytes).map_err(|e| fail(&e));
    match p.format {
        ExportFormat::Png | ExportFormat::Jpg => {
            let format = if matches!(p.format, ExportFormat::Png) {
                Raster::Png
            } else {
                Raster::Jpeg { quality: p.quality }
            };
            let bytes = renderer()
                .raster(&p.svg, &assets, p.scale, format)
                .map_err(|e| fail(&e))?;
            write(&p.path, &bytes)?;
        }
        ExportFormat::Pdf => {
            let bytes = renderer().pdf(&p.pages, &assets).map_err(|e| fail(&e))?;
            write(&p.path, &bytes)?;
        }
        ExportFormat::Svg => write(&p.path, inline_assets(&p.svg, &assets).as_bytes())?,
        ExportFormat::Opml | ExportFormat::Text | ExportFormat::Freemind | ExportFormat::Html => {
            use mindmap_export::interchange as x;
            let doc = session.editor.document();
            let first = p.sheets.first().copied().unwrap_or(doc.sheets[0].id);
            let out = match p.format {
                ExportFormat::Opml => x::opml(doc, &p.sheets, p.branch, &p.content),
                ExportFormat::Text => x::text(doc, &p.sheets, p.branch, &p.content),
                ExportFormat::Freemind => x::freemind(doc, first, p.branch, &p.content),
                _ => {
                    let maps: Vec<String> = p
                        .pages
                        .iter()
                        .map(|svg| inline_assets(svg, &assets))
                        .collect();
                    x::html(
                        doc, &p.sheets, p.branch, &p.content, &maps, &assets, &p.locale,
                    )
                }
            };
            write(&p.path, out.as_bytes())?;
        }
        ExportFormat::Pptx => {
            // One picture per sheet, from the same drawing as the screen.
            let pictures: Vec<Option<mindmap_export::pptx::Picture>> = p
                .pages
                .iter()
                .map(|svg| {
                    if svg.is_empty() {
                        return None;
                    }
                    let png = renderer().raster(svg, &assets, 2.0, Raster::Png).ok()?;
                    // Width and height stand in the PNG header (IHDR).
                    let dim = |at: usize| -> Option<u32> {
                        Some(u32::from_be_bytes(png.get(at..at + 4)?.try_into().ok()?))
                    };
                    let (width, height) = (dim(16)?, dim(20)?);
                    Some(mindmap_export::pptx::Picture { png, width, height })
                })
                .collect();
            let bytes = mindmap_export::pptx::pptx(
                session.editor.document(),
                &p.sheets,
                p.branch,
                &p.content,
                &pictures,
                &p.locale,
            )
            .map_err(|e| fail(&e))?;
            write(&p.path, &bytes)?;
        }
        ExportFormat::Bpmn | ExportFormat::Archimate => {
            let doc = session.editor.document();
            let sizes: mindmap_notation::Sizes =
                p.sizes.iter().map(|(k, v)| (*k, (v.w, v.h))).collect();
            let chosen: Vec<&mindmap_core::Sheet> = p
                .sheets
                .iter()
                .filter_map(|id| doc.sheets.iter().find(|s| s.id == *id))
                .collect();
            let out = if matches!(p.format, ExportFormat::Bpmn) {
                let sheet = chosen
                    .first()
                    .ok_or_else(|| ApiError::new("export_failed", "no sheet"))?;
                mindmap_notation::bpmn_xml::export(sheet, &sizes, &p.routes)
            } else {
                let pairs: Vec<(&mindmap_core::Sheet, &mindmap_notation::Sizes)> =
                    chosen.iter().map(|s| (*s, &sizes)).collect();
                mindmap_notation::archimate_xml::export(&doc.title, &pairs, &p.locale)
            };
            write(&p.path, out.as_bytes())?;
        }
        ExportFormat::Markdown => {
            let stem = p
                .path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("export")
                .to_string();
            let dir_name = format!("{stem}-assets");
            let (md, used) = mindmap_export::markdown(
                session.editor.document(),
                &mindmap_export::MarkdownOptions {
                    sheets: &p.sheets,
                    branch: p.branch,
                    content: &p.content,
                    asset_dir: &dir_name,
                    locale: &p.locale,
                },
            );
            write(&p.path, md.as_bytes())?;
            let mut files = vec![p.path.clone()];
            if !used.is_empty() {
                let dir = p.path.with_file_name(&dir_name);
                std::fs::create_dir_all(&dir).map_err(|e| fail(&e))?;
                for name in used {
                    if let Some(bytes) = session.asset(&name) {
                        let f = dir.join(&name);
                        write(&f, bytes)?;
                        files.push(f);
                    }
                }
            }
            return Ok(files);
        }
    }
    Ok(vec![p.path])
}

/// A self-contained SVG: `asset:` image references become data URLs.
fn inline_assets(svg: &str, assets: &dyn Fn(&str) -> Option<Vec<u8>>) -> String {
    use base64::Engine;
    let mut out = String::with_capacity(svg.len());
    let mut rest = svg;
    while let Some(i) = rest.find("\"asset:") {
        out.push_str(&rest[..=i]);
        let after = &rest[i + 7..];
        let end = after.find('"').unwrap_or(after.len());
        let name = &after[..end];
        match assets(name) {
            Some(bytes) => {
                out.push_str("data:");
                out.push_str(mime_for(name));
                out.push_str(";base64,");
                out.push_str(&base64::engine::general_purpose::STANDARD.encode(bytes));
            }
            None => out.push_str(&rest[i + 1..i + 7 + end]),
        }
        rest = &after[end..];
    }
    out.push_str(rest);
    out
}
