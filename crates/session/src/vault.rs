//! The note folder ("vault"): plain Markdown files next to the maps, linked
//! with `[[Name]]` like in Obsidian. The files stay readable without the app.
//!
//! A note is named by its path inside the folder without `.md`
//! (`Projekte/Angebot`). A link `[[Angebot]]` finds a note by that full name
//! or, like Obsidian, by its last part alone.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct NoteInfo {
    /// Path inside the folder without `.md`, with `/` separators.
    pub name: String,
    #[ts(type = "number")]
    pub modified_ms: u64,
    #[ts(type = "number")]
    pub size: u64,
}

/// A file in the note folder that is no note but can be shown: text, PDF,
/// picture, video or sound.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct FileInfo {
    /// Path inside the folder with its extension, with `/` separators.
    pub name: String,
    /// `text`, `pdf`, `image`, `video` or `audio`.
    pub kind: String,
    #[ts(type = "number")]
    pub modified_ms: u64,
    #[ts(type = "number")]
    pub size: u64,
}

/// What kind of preview a file name gets, by its extension; `None` for
/// notes, handwriting pictures of notes and everything that cannot be shown.
pub fn file_kind(name: &str) -> Option<&'static str> {
    let lower = name.to_lowercase();
    if lower.ends_with(".ink.svg") {
        return None;
    }
    match lower.rsplit_once('.')?.1 {
        "txt" | "log" | "csv" => Some("text"),
        "pdf" => Some("pdf"),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp" | "avif" => Some("image"),
        "mp4" | "m4v" | "mov" | "webm" => Some("video"),
        "mp3" | "m4a" | "wav" | "ogg" | "oga" | "flac" | "aac" => Some("audio"),
        _ => None,
    }
}

/// Whether a path of names with `/` would leave the folder or name something hidden.
fn bad_path(name: &str) -> bool {
    name.is_empty()
        || name.starts_with('/')
        || name.contains('\\')
        || name.contains(':')
        || name
            .split('/')
            .any(|part| part.is_empty() || part == "." || part == ".." || part.starts_with('.'))
        || name.chars().any(char::is_control)
}

fn modified_ms(meta: &std::fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as u64)
}

/// A place that links to a note.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Backlink {
    /// The linking note.
    pub note: String,
    /// The line with the link.
    pub snippet: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct NoteHit {
    pub note: String,
    pub snippet: String,
}

#[derive(Debug, thiserror::Error)]
pub enum VaultError {
    #[error("not a valid note name: {0}")]
    BadName(String),
    #[error("a note named {0} already exists")]
    Exists(String),
    #[error("there is no note named {0}")]
    Missing(String),
    #[error("the task cannot be written: {0}")]
    BadTask(&'static str),
    #[error("the note {0} has changed; the task was not written")]
    Changed(String),
    #[error("{0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone)]
pub struct Vault {
    root: PathBuf,
    /// What the folder held when it was last read; copies of the vault share it.
    cache: Arc<Mutex<Option<Arc<Scan>>>>,
    scans: Arc<AtomicUsize>,
}

/// The notes, folders and files of the folder from one pass over the disk,
/// each sorted by name, and where a link finds its note.
#[derive(Debug, Default)]
struct Scan {
    notes: Vec<NoteInfo>,
    folders: Vec<String>,
    files: Vec<FileInfo>,
    /// Lower-case full name → place in `notes`.
    by_name: HashMap<String, usize>,
    /// Lower-case last part of the name → the first note with it.
    by_leaf: HashMap<String, usize>,
}

impl Scan {
    fn read(root: &Path) -> Self {
        fn walk(dir: &Path, prefix: &str, scan: &mut Scan) {
            let Ok(entries) = std::fs::read_dir(dir) else {
                return;
            };
            for e in entries.flatten() {
                let file = e.file_name().to_string_lossy().into_owned();
                if skipped(&file) {
                    continue;
                }
                // The kind of an entry comes with the listing; only a link needs a look at its target.
                let Ok(kind) = e.file_type() else { continue };
                let is_dir = if kind.is_symlink() {
                    e.metadata().is_ok_and(|m| m.is_dir())
                } else {
                    kind.is_dir()
                };
                if is_dir {
                    if file == "node_modules" || e.path().join("CACHEDIR.TAG").is_file() {
                        continue;
                    }
                    let path = format!("{prefix}{file}");
                    walk(&e.path(), &format!("{path}/"), scan);
                    scan.folders.push(path);
                } else if let Some(stem) = file.strip_suffix(".md") {
                    let Ok(meta) = e.metadata() else { continue };
                    scan.notes.push(NoteInfo {
                        name: format!("{prefix}{stem}"),
                        modified_ms: modified_ms(&meta),
                        size: meta.len(),
                    });
                } else if let Some(kind) = file_kind(&file) {
                    let Ok(meta) = e.metadata() else { continue };
                    scan.files.push(FileInfo {
                        name: format!("{prefix}{file}"),
                        kind: kind.to_string(),
                        modified_ms: modified_ms(&meta),
                        size: meta.len(),
                    });
                }
            }
        }
        let mut scan = Scan::default();
        walk(root, "", &mut scan);
        scan.notes.sort_by_key(|n| n.name.to_lowercase());
        scan.folders.sort_by_key(|n| n.to_lowercase());
        scan.files.sort_by_key(|n| n.name.to_lowercase());
        for (i, n) in scan.notes.iter().enumerate() {
            let name = n.name.to_lowercase();
            scan.by_leaf.entry(leaf(&name).to_string()).or_insert(i);
            scan.by_name.insert(name, i);
        }
        scan
    }
}

/// Folders that are never notes: hidden ones (`.obsidian`, `.git`, `.trash`).
/// Left out as well, where the folder is read: `node_modules` and folders a
/// tool marked as its cache with a `CACHEDIR.TAG` file (cargo's `target`).
fn skipped(name: &str) -> bool {
    name.starts_with('.')
}

/// Targets of the `[[links]]` in `text`: the name without alias and heading.
/// An embedded file (`![[Bild.png]]`, `![[Notiz.ink.svg]]`) is no link to a
/// note; an embedded note (`![[Notiz]]`) is.
pub fn wikilinks(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = text;
    while let Some(i) = rest.find("[[") {
        let embed = i > 0 && rest.as_bytes()[i - 1] == b'!';
        let after = &rest[i + 2..];
        let Some(end) = after.find("]]") else { break };
        let inner = &after[..end];
        if !inner.contains('\n') {
            let target = inner
                .split('|')
                .next()
                .unwrap_or_default()
                .split('#')
                .next()
                .unwrap_or_default()
                .trim();
            let file = embed
                && target.rsplit_once('.').is_some_and(|(_, ext)| {
                    !ext.eq_ignore_ascii_case("md")
                        && !ext.is_empty()
                        && ext.len() <= 5
                        && !ext.contains('/')
                });
            if !target.is_empty() && !file {
                out.push(target.to_string());
            }
        }
        rest = &after[end + 2..];
    }
    out
}

/// `text` with every link to `from` pointing to `to` (aliases and headings kept).
pub fn retarget_links(text: &str, from: &str, to: &str) -> String {
    let from_leaf = leaf(from);
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(i) = rest.find("[[") {
        let after = &rest[i + 2..];
        let Some(end) = after.find("]]") else { break };
        let inner = &after[..end];
        let cut = inner.find(['|', '#']).unwrap_or(inner.len());
        let target = inner[..cut].trim();
        out.push_str(&rest[..i + 2]);
        if !inner.contains('\n')
            && (same(target, from) || (!target.contains('/') && same(target, from_leaf)))
        {
            // A link by the short name stays short.
            out.push_str(if target.contains('/') { to } else { leaf(to) });
            out.push_str(&inner[cut..]);
        } else {
            out.push_str(inner);
        }
        out.push_str("]]");
        rest = &after[end + 2..];
    }
    out.push_str(rest);
    out
}

fn leaf(name: &str) -> &str {
    name.rsplit('/').next().unwrap_or(name)
}

/// File systems on macOS and Windows ignore case; so do links.
fn same(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

impl Vault {
    pub fn open(root: &Path) -> Result<Self, VaultError> {
        std::fs::create_dir_all(root)?;
        Ok(Self {
            root: root.to_owned(),
            cache: Arc::default(),
            scans: Arc::default(),
        })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// The file of a note; rejects names that would leave the folder.
    fn path(&self, name: &str) -> Result<PathBuf, VaultError> {
        let name = name.trim().trim_end_matches(".md");
        if bad_path(name)
            || name
                .chars()
                .any(|c| matches!(c, '[' | ']' | '|' | '#' | '^'))
        {
            return Err(VaultError::BadName(name.to_string()));
        }
        Ok(self.root.join(format!("{name}.md")))
    }

    /// What the folder holds. The disk is read once and then again only
    /// after a change made here or after `refresh`; a walk over a large
    /// folder for every link looked up made opening a note take a minute.
    fn scan(&self) -> Arc<Scan> {
        let mut cache = self.cache.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(scan) = cache.as_ref() {
            return scan.clone();
        }
        self.scans.fetch_add(1, Ordering::Relaxed);
        let scan = Arc::new(Scan::read(&self.root));
        *cache = Some(scan.clone());
        scan
    }

    /// Reads the folder anew the next time it is asked for: to see what
    /// another program changed.
    pub fn refresh(&self) {
        *self.cache.lock().unwrap_or_else(|p| p.into_inner()) = None;
    }

    /// How often the folder was read from disk.
    pub fn scans(&self) -> usize {
        self.scans.load(Ordering::Relaxed)
    }

    /// All notes, sorted by name.
    pub fn list(&self) -> Vec<NoteInfo> {
        self.scan().notes.clone()
    }

    /// All folders below the root, also empty ones, as paths with `/`,
    /// sorted by name. Hidden folders are left out, as their notes are.
    pub fn folders(&self) -> Vec<String> {
        self.scan().folders.clone()
    }

    /// The files that are no notes but can be shown, sorted by name.
    pub fn files(&self) -> Vec<FileInfo> {
        self.scan().files.clone()
    }

    /// Where a listed file lies on disk. `None` for anything that is not a
    /// file to show inside the folder: other kinds, hidden files, paths that
    /// leave the folder (also through a link).
    pub fn file_path(&self, name: &str) -> Option<PathBuf> {
        if bad_path(name) {
            return None;
        }
        file_kind(name)?;
        let path = self.root.join(name);
        let (real, root) = (path.canonicalize().ok()?, self.root.canonicalize().ok()?);
        (real.is_file() && real.starts_with(root)).then_some(path)
    }

    /// The directory of a folder; rejects names that would leave the note folder.
    fn folder_path(&self, name: &str) -> Result<PathBuf, VaultError> {
        let name = name.trim();
        if bad_path(name) {
            return Err(VaultError::BadName(name.to_string()));
        }
        Ok(self.root.join(name))
    }

    /// A new, empty folder; folders above it are made as needed.
    pub fn create_folder(&self, name: &str) -> Result<(), VaultError> {
        let path = self.folder_path(name)?;
        if path.exists() {
            return Err(VaultError::Exists(name.trim().to_string()));
        }
        self.refresh();
        Ok(std::fs::create_dir_all(path)?)
    }

    /// Renames or moves a folder with all it holds. Links that name a note
    /// with its folder are re-targeted. Returns old and new name of every
    /// note that moved.
    pub fn rename_folder(&self, name: &str, to: &str) -> Result<Vec<(String, String)>, VaultError> {
        let (name, to) = (name.trim(), to.trim());
        let (old, new) = (self.folder_path(name)?, self.folder_path(to)?);
        if !old.is_dir() {
            return Err(VaultError::Missing(name.to_string()));
        }
        let inside = format!("{}/", name.to_lowercase());
        if to.to_lowercase().starts_with(&inside) {
            return Err(VaultError::BadName(to.to_string()));
        }
        // A change of case only is the same folder on macOS and Windows.
        if new.exists() && !same(name, to) {
            return Err(VaultError::Exists(to.to_string()));
        }
        let moved: Vec<(String, String)> = self
            .list()
            .into_iter()
            .filter(|n| n.name.to_lowercase().starts_with(&inside))
            .map(|n| {
                let next = format!("{to}/{}", &n.name[inside.len()..]);
                (n.name, next)
            })
            .collect();
        if let Some(dir) = new.parent() {
            std::fs::create_dir_all(dir)?;
        }
        std::fs::rename(&old, &new)?;
        self.refresh();
        if !moved.is_empty() {
            for n in self.list() {
                let text = self.read(&n.name)?;
                let mut next = text.clone();
                for (from, to) in &moved {
                    next = retarget_links(&next, from, to);
                }
                if next != text {
                    self.write(&n.name, &next)?;
                }
            }
        }
        Ok(moved)
    }

    /// How many notes and how many other files a folder holds, folders below
    /// it and hidden files included: what deleting it would remove.
    pub fn folder_contents(&self, name: &str) -> Result<(usize, usize), VaultError> {
        fn walk(dir: &Path, count: &mut (usize, usize)) {
            let Ok(entries) = std::fs::read_dir(dir) else {
                return;
            };
            for e in entries.flatten() {
                if e.file_type().is_ok_and(|t| t.is_dir()) {
                    walk(&e.path(), count);
                } else if e.file_name().to_string_lossy().ends_with(".md") {
                    count.0 += 1;
                } else {
                    count.1 += 1;
                }
            }
        }
        let path = self.folder_path(name)?;
        if !path.is_dir() {
            return Err(VaultError::Missing(name.trim().to_string()));
        }
        let mut count = (0, 0);
        walk(&path, &mut count);
        Ok(count)
    }

    /// Deletes a folder with all it holds.
    pub fn delete_folder(&self, name: &str) -> Result<(), VaultError> {
        let path = self.folder_path(name)?;
        if !path.is_dir() {
            return Err(VaultError::Missing(name.trim().to_string()));
        }
        self.refresh();
        Ok(std::fs::remove_dir_all(path)?)
    }

    pub fn resolve(&self, target: &str) -> Option<String> {
        let target = target.trim().trim_end_matches(".md").to_lowercase();
        let scan = self.scan();
        scan.by_name
            .get(&target)
            .or_else(|| scan.by_leaf.get(&target))
            .map(|&i| scan.notes[i].name.clone())
    }

    pub fn read(&self, name: &str) -> Result<String, VaultError> {
        let path = self.path(name)?;
        std::fs::read_to_string(&path).map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                VaultError::Missing(name.to_string())
            } else {
                e.into()
            }
        })
    }

    /// Writes (or creates) a note; first to a temporary file, so a crash leaves the old content.
    pub fn write(&self, name: &str, content: &str) -> Result<(), VaultError> {
        let path = self.path(name)?;
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let new = !path.exists();
        let tmp = path.with_extension("md.tmp");
        std::fs::write(&tmp, content)?;
        std::fs::rename(&tmp, &path)?;
        if new {
            self.refresh();
        }
        Ok(())
    }

    /// The picture of a handwritten note: `<name>.ink.svg` beside the note.
    /// Any SVG viewer (and Obsidian, through `![[<name>.ink.svg]]`) shows it;
    /// the strokes for editing travel inside it.
    fn ink_path(&self, name: &str) -> Result<PathBuf, VaultError> {
        Ok(self.path(name)?.with_extension("ink.svg"))
    }

    /// The handwriting picture of a note, or `None` when it has none yet.
    pub fn read_ink(&self, name: &str) -> Result<Option<String>, VaultError> {
        match std::fs::read_to_string(self.ink_path(name)?) {
            Ok(s) => Ok(Some(s)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    /// Writes the handwriting picture of a note (an SVG document), the same safe way as notes.
    pub fn write_ink(&self, name: &str, svg: &str) -> Result<(), VaultError> {
        if !svg.trim_start().starts_with("<svg") || svg.len() > Self::MAX_INK_BYTES {
            return Err(VaultError::BadName(format!("{name}.ink.svg")));
        }
        let path = self.ink_path(name)?;
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let tmp = path.with_extension("svg.tmp");
        std::fs::write(&tmp, svg)?;
        std::fs::rename(&tmp, &path)?;
        Ok(())
    }

    /// Largest handwriting picture accepted.
    pub const MAX_INK_BYTES: usize = 32 * 1024 * 1024;

    pub fn create(&self, name: &str, content: &str) -> Result<(), VaultError> {
        if self.path(name)?.exists() {
            return Err(VaultError::Exists(name.to_string()));
        }
        self.write(name, content)
    }

    pub fn delete(&self, name: &str) -> Result<(), VaultError> {
        let path = self.path(name)?;
        self.refresh();
        std::fs::remove_file(&path).map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                VaultError::Missing(name.to_string())
            } else {
                e.into()
            }
        })
    }

    /// Whether a link `target` written in some note means the note `name`.
    fn points_to(&self, target: &str, name: &str) -> bool {
        self.resolve(target).is_some_and(|r| same(&r, name))
    }

    /// Notes that link to `name`, with the linking line.
    pub fn backlinks(&self, name: &str) -> Vec<Backlink> {
        let mut out = Vec::new();
        for n in self.list() {
            if same(&n.name, name) {
                continue;
            }
            let Ok(text) = self.read(&n.name) else {
                continue;
            };
            for line in text.lines() {
                if wikilinks(line).iter().any(|t| self.points_to(t, name)) {
                    out.push(Backlink {
                        note: n.name.clone(),
                        snippet: line.trim().chars().take(200).collect(),
                    });
                }
            }
        }
        out
    }

    /// Renames a note and re-targets the links in all other notes. Returns
    /// the notes whose text changed.
    pub fn rename(&self, name: &str, to: &str) -> Result<Vec<String>, VaultError> {
        let (old, new) = (self.path(name)?, self.path(to)?);
        if !old.exists() {
            return Err(VaultError::Missing(name.to_string()));
        }
        // A change of case only is the same file on macOS and Windows.
        if new.exists() && !same(name, to) {
            return Err(VaultError::Exists(to.to_string()));
        }
        // Find the linking notes while the old name still resolves.
        let linking: Vec<String> = self.backlinks(name).into_iter().map(|b| b.note).collect();
        if let Some(dir) = new.parent() {
            std::fs::create_dir_all(dir)?;
        }
        std::fs::rename(&old, &new)?;
        self.refresh();
        // The handwriting picture of the note goes along, and the note keeps showing it.
        let (old_ink, new_ink) = (old.with_extension("ink.svg"), new.with_extension("ink.svg"));
        if old_ink.is_file() && (!new_ink.exists() || same(name, to)) {
            std::fs::rename(&old_ink, &new_ink)?;
            let (was, now) = (
                format!("![[{}.ink.svg]]", leaf(name.trim())),
                format!("![[{}.ink.svg]]", leaf(to.trim())),
            );
            let text = self.read(to)?;
            if was != now && text.contains(&was) {
                self.write(to, &text.replace(&was, &now))?;
            }
        }
        let mut changed = Vec::new();
        for n in linking {
            if changed.contains(&n) {
                continue;
            }
            let text = self.read(&n)?;
            let next = retarget_links(&text, name, to);
            if next != text {
                self.write(&n, &next)?;
                changed.push(n);
            }
        }
        Ok(changed)
    }

    /// The tasks written in the notes: every checkbox line, in the order of
    /// the notes and their lines.
    pub fn tasks(&self) -> Vec<crate::note_tasks::NoteTask> {
        let mut out = Vec::new();
        for n in self.list() {
            let text = self.read(&n.name).unwrap_or_default();
            let lines: Vec<&str> = text.lines().collect();
            for (line, fields, parent) in crate::note_tasks::tasks_with_parents(&text) {
                out.push(crate::note_tasks::NoteTask {
                    note: n.name.clone(),
                    line,
                    raw: lines[line].to_string(),
                    fields,
                    parent,
                });
            }
        }
        out
    }

    /// Adds a subtask to the task in line `line` of a note: an open check box
    /// below the task and everything that belongs to it, one step further in.
    /// `raw` is the task's line as the caller read it.
    pub fn add_subtask(
        &self,
        name: &str,
        line: usize,
        raw: &str,
        text: &str,
    ) -> Result<crate::note_tasks::NoteTask, VaultError> {
        use crate::note_tasks::{Fields, format_line, indent_of, problem};
        let fields = Fields {
            text: text.split_whitespace().collect::<Vec<_>>().join(" "),
            ..Fields::default()
        };
        if let Some(why) = problem(&fields) {
            return Err(VaultError::BadTask(why));
        }
        let content = self.read(name)?;
        let mut lines: Vec<String> = content.lines().map(str::to_string).collect();
        if lines.get(line).is_none_or(|l| l != raw) || crate::note_tasks::parse_line(raw).is_none()
        {
            return Err(VaultError::Changed(name.to_string()));
        }
        let own = indent_of(raw);
        let mut end = line + 1;
        while end < lines.len() && !lines[end].trim().is_empty() && indent_of(&lines[end]) > own {
            end += 1;
        }
        // As far in as the lines already below it, or two spaces further than the task.
        let inner = if end > line + 1 {
            indent_of(&lines[line + 1])
        } else {
            own + 2
        };
        let made = format_line(&format!("{}- [ ] ", " ".repeat(inner)), &fields);
        lines.insert(end, made.clone());
        let mut out = lines.join("\n");
        if content.ends_with('\n') || content.is_empty() {
            out.push('\n');
        }
        self.write(name, &out)?;
        Ok(crate::note_tasks::NoteTask {
            note: name.trim().trim_end_matches(".md").to_string(),
            line: end,
            raw: made,
            fields,
            parent: Some(line),
        })
    }

    /// Rewrites the task in line `line` of a note. `raw` is the line as the
    /// caller read it: when the note says something else there by now,
    /// nothing is written.
    /// Adds a task as a new line at the end of a note; a note that does not
    /// exist yet is made, with its name as heading.
    pub fn new_task(
        &self,
        name: &str,
        fields: &crate::note_tasks::Fields,
    ) -> Result<crate::note_tasks::NoteTask, VaultError> {
        if let Some(why) = crate::note_tasks::problem(fields) {
            return Err(VaultError::BadTask(why));
        }
        let note = name.trim().trim_end_matches(".md").to_string();
        let mut content = match self.read(name) {
            Ok(text) => text,
            Err(VaultError::Missing(_)) => {
                format!("# {}\n\n", note.rsplit('/').next().unwrap_or(&note))
            }
            Err(e) => return Err(e),
        };
        if !content.is_empty() && !content.ends_with('\n') {
            content.push('\n');
        }
        let line = content.lines().count();
        let raw = crate::note_tasks::format_line("- [ ] ", fields);
        content.push_str(&raw);
        content.push('\n');
        self.write(name, &content)?;
        self.refresh();
        Ok(crate::note_tasks::NoteTask {
            note,
            line,
            fields: crate::note_tasks::parse_line(&raw).unwrap_or_else(|| fields.clone()),
            raw,
            parent: None,
        })
    }

    /// Removes the line of a task, as long as it still stands as given.
    pub fn remove_task(&self, name: &str, line: usize, raw: &str) -> Result<(), VaultError> {
        let content = self.read(name)?;
        let mut lines: Vec<&str> = content.lines().collect();
        if lines.get(line).is_none_or(|l| *l != raw) || crate::note_tasks::parse_line(raw).is_none()
        {
            return Err(VaultError::Changed(name.to_string()));
        }
        lines.remove(line);
        let mut out = lines.join("\n");
        if content.ends_with('\n') && !out.is_empty() {
            out.push('\n');
        }
        self.write(name, &out)
    }

    pub fn set_task(
        &self,
        name: &str,
        line: usize,
        raw: &str,
        fields: &crate::note_tasks::Fields,
    ) -> Result<crate::note_tasks::NoteTask, VaultError> {
        if let Some(why) = crate::note_tasks::problem(fields) {
            return Err(VaultError::BadTask(why));
        }
        let text = self.read(name)?;
        let mut lines: Vec<String> = text.lines().map(str::to_string).collect();
        if lines.get(line).is_none_or(|l| l != raw) {
            return Err(VaultError::Changed(name.to_string()));
        }
        lines[line] = crate::note_tasks::format_line(raw, fields);
        let mut out = lines.join("\n");
        if text.ends_with('\n') {
            out.push('\n');
        }
        self.write(name, &out)?;
        Ok(crate::note_tasks::NoteTask {
            note: name.trim().trim_end_matches(".md").to_string(),
            line,
            raw: lines[line].clone(),
            fields: crate::note_tasks::parse_line(&lines[line]).unwrap_or_else(|| fields.clone()),
            parent: crate::note_tasks::tasks_with_parents(&out)
                .into_iter()
                .find(|(l, _, _)| *l == line)
                .and_then(|(_, _, p)| p),
        })
    }

    /// Notes whose name or text contains every word of `query` (case-insensitive).
    pub fn search(&self, query: &str) -> Vec<NoteHit> {
        let words: Vec<String> = query.split_whitespace().map(str::to_lowercase).collect();
        if words.is_empty() {
            return vec![];
        }
        let mut out = Vec::new();
        for n in self.list() {
            let text = self.read(&n.name).unwrap_or_default();
            let hay = format!("{}\n{}", n.name, text).to_lowercase();
            if !words.iter().all(|w| hay.contains(w)) {
                continue;
            }
            let line = text
                .lines()
                .find(|l| words.iter().any(|w| l.to_lowercase().contains(w)))
                .unwrap_or_default();
            out.push(NoteHit {
                note: n.name,
                snippet: line.trim().chars().take(200).collect(),
            });
        }
        out
    }
}
