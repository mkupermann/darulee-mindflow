//! An open document with its history and file location, plus a single
//! JSON dispatch entry point shared by the Tauri app and the browser dev server.

use std::path::{Path, PathBuf};

use mindmap_core::{Command, Document, Editor, Node, NodeId, Point, Sheet, SheetId, SheetKind};
use mindmap_io::Package;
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
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ApiError {
    /// Stable machine-readable code for UI messages.
    pub code: String,
    /// English detail for logs and the "details" section of an error message.
    pub message: String,
}

impl ApiError {
    fn new(code: &str, message: impl ToString) -> Self {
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
}

impl Session {
    /// A new document with one mindmap sheet and a central topic at the origin.
    pub fn new_document(title: &str, sheet_name: &str, root_text: &str) -> Self {
        let mut sheet = Sheet::new(SheetId::new(), sheet_name, SheetKind::Mindmap);
        let root = NodeId::new();
        sheet.roots.push(root);
        sheet
            .nodes
            .insert(root, Node::new(root, None, root_text, Point::default()));
        Self::from_package(Package::new(Document::new(title, sheet)), None)
    }

    fn from_package(mut package: Package, path: Option<PathBuf>) -> Self {
        let document = std::mem::take(&mut package.document);
        Self {
            editor: Editor::new(document),
            package,
            path,
            saved_revision: 0,
        }
    }

    pub fn open(path: &Path) -> Result<Self, ApiError> {
        let package = mindmap_io::open(path).map_err(|e| ApiError::new("open_failed", e))?;
        Ok(Self::from_package(package, Some(path.to_owned())))
    }

    pub fn save(&mut self, path: Option<&Path>) -> Result<(), ApiError> {
        let path = path
            .map(Path::to_owned)
            .or_else(|| self.path.clone())
            .ok_or_else(|| ApiError::new("no_path", "the document has not been saved yet"))?;
        let package = Package {
            document: self.editor.document().clone(),
            assets: std::mem::take(&mut self.package.assets),
            preview: self.package.preview.take(),
        };
        let to_write = package.without_unused_assets();
        // Keep every asset in memory so undoing a deletion finds its media.
        self.package.assets = package.assets;
        self.package.preview = package.preview;
        mindmap_io::save(&path, &to_write).map_err(|e| ApiError::new("save_failed", e))?;
        self.path = Some(path);
        self.saved_revision = self.editor.revision();
        Ok(())
    }

    pub fn document(&self) -> &Document {
        self.editor.document()
    }

    pub fn state(&self) -> DocState {
        DocState {
            document: self.editor.document().clone(),
            can_undo: self.editor.can_undo(),
            can_redo: self.editor.can_redo(),
            revision: self.editor.revision(),
            dirty: self.editor.revision() != self.saved_revision,
            path: self.path.as_ref().map(|p| p.display().to_string()),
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
}

#[derive(Deserialize)]
struct ExecuteParams {
    command: Command,
    merge_key: Option<String>,
}

#[derive(Deserialize)]
struct PathParams {
    path: Option<String>,
}

fn params<T: for<'de> Deserialize<'de>>(value: Value) -> Result<T, ApiError> {
    serde_json::from_value(value).map_err(|e| ApiError::new("bad_request", e))
}

/// Handles one UI call. Every method returns the new [`DocState`].
///
/// | method | params |
/// |---|---|
/// | `new_document` | `{ title, sheet_name, root_text }` |
/// | `state`, `undo`, `redo`, `seal` | none |
/// | `execute` | `{ command, merge_key? }` |
/// | `open` | `{ path }` |
/// | `save` | `{ path? }` (uses the current path if omitted) |
pub fn dispatch(session: &mut Session, method: &str, p: Value) -> Result<DocState, ApiError> {
    match method {
        "new_document" => {
            let p: NewParams = params(p)?;
            *session = Session::new_document(&p.title, &p.sheet_name, &p.root_text);
        }
        "state" => {}
        "execute" => {
            let p: ExecuteParams = params(p)?;
            session.execute(p.command, p.merge_key.as_deref())?;
        }
        "seal" => session.editor.seal(),
        "undo" => session.undo()?,
        "redo" => session.redo()?,
        "open" => {
            let p: PathParams = params(p)?;
            let path = p
                .path
                .ok_or_else(|| ApiError::new("bad_request", "path missing"))?;
            *session = Session::open(Path::new(&path))?;
        }
        "save" => {
            let p: PathParams = params(p)?;
            session.save(p.path.as_deref().map(Path::new))?;
        }
        other => return Err(ApiError::new("unknown_method", other)),
    }
    Ok(session.state())
}
