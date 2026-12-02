//! An open document with its history and file location, plus a single
//! JSON dispatch entry point shared by the Tauri app and the browser dev server.

use std::path::{Path, PathBuf};

use std::collections::BTreeMap;

use mindmap_core::resolve::resolve_document;
use std::collections::HashMap;

use mindmap_core::{
    Command, Document, EdgeId, Editor, LayoutKind, LineShape, NodeId, Point, ResolvedSheet, SheetId,
};
use mindmap_io::Package;
use mindmap_layout::{NodeSize, Rect, arrange, route_orthogonal_anchored};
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
}

pub mod media;
pub mod templates;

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
    /// Recordings in progress: chunks go straight to a temporary file, so a
    /// long recording does not pile up in memory on the UI side.
    recordings: HashMap<String, Recording>,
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
            resolved: resolve_document(self.editor.document()),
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
}

#[derive(Deserialize)]
struct RouteParams {
    sheet: SheetId,
    sizes: HashMap<NodeId, NodeSize>,
}

/// Orthogonal routes for every cross-link drawn with orthogonal lines.
pub fn routes(
    session: &Session,
    sheet_id: SheetId,
    sizes: &HashMap<NodeId, NodeSize>,
) -> Result<BTreeMap<EdgeId, Vec<Point>>, ApiError> {
    let doc = session.document();
    let sheet = doc
        .sheet(sheet_id)
        .ok_or_else(|| ApiError::new("bad_request", "unknown sheet"))?;
    let resolved = mindmap_core::resolve_sheet(doc, sheet);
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
            .map(rect)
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
    match name.rsplit_once('.').map(|(_, e)| e) {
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
        Some("txt" | "md") => "text/plain; charset=utf-8",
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
                serde_json::to_value(routes(session, p.sheet, &p.sizes)?)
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
            *session = Session::from_document(doc);
        }
        "state" => {}
        "execute" => {
            let p: ExecuteParams = params(p)?;
            session.execute(p.command, p.merge_key.as_deref())?;
        }
        "seal" => session.editor.seal(),
        "layout" => {
            let p: LayoutParams = params(p)?;
            let sheet = session
                .document()
                .sheet(p.sheet)
                .ok_or_else(|| ApiError::new("bad_request", "unknown sheet"))?;
            let kind = p.kind.unwrap_or(sheet.layout);
            let moves = arrange(sheet, kind, &p.sizes);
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
