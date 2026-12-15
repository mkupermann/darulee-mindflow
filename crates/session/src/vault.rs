//! The note folder ("vault"): plain Markdown files next to the maps, linked
//! with `[[Name]]` like in Obsidian. The files stay readable without the app.
//!
//! A note is named by its path inside the folder without `.md`
//! (`Projekte/Angebot`). A link `[[Angebot]]` finds a note by that full name
//! or, like Obsidian, by its last part alone.

use std::path::{Path, PathBuf};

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
    #[error("{0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone)]
pub struct Vault {
    root: PathBuf,
}

/// Folders that are never notes: hidden ones (`.obsidian`, `.git`, `.trash`).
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
        })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// The file of a note; rejects names that would leave the folder.
    fn path(&self, name: &str) -> Result<PathBuf, VaultError> {
        let name = name.trim().trim_end_matches(".md");
        let bad = name.is_empty()
            || name.starts_with('/')
            || name.contains('\\')
            || name.contains(':')
            || name.split('/').any(|part| {
                part.is_empty() || part == "." || part == ".." || part.starts_with('.')
            })
            || name
                .chars()
                .any(|c| c.is_control() || matches!(c, '[' | ']' | '|' | '#' | '^'));
        if bad {
            return Err(VaultError::BadName(name.to_string()));
        }
        Ok(self.root.join(format!("{name}.md")))
    }

    /// All notes, sorted by name.
    pub fn list(&self) -> Vec<NoteInfo> {
        fn walk(dir: &Path, prefix: &str, out: &mut Vec<NoteInfo>) {
            let Ok(entries) = std::fs::read_dir(dir) else {
                return;
            };
            for e in entries.flatten() {
                let file = e.file_name().to_string_lossy().into_owned();
                if skipped(&file) {
                    continue;
                }
                let Ok(meta) = e.metadata() else { continue };
                if meta.is_dir() {
                    walk(&e.path(), &format!("{prefix}{file}/"), out);
                } else if let Some(stem) = file.strip_suffix(".md") {
                    let modified_ms = meta
                        .modified()
                        .ok()
                        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                        .map_or(0, |d| d.as_millis() as u64);
                    out.push(NoteInfo {
                        name: format!("{prefix}{stem}"),
                        modified_ms,
                        size: meta.len(),
                    });
                }
            }
        }
        let mut out = Vec::new();
        walk(&self.root, "", &mut out);
        out.sort_by_key(|n| n.name.to_lowercase());
        out
    }

    /// All folders below the root, also empty ones, as paths with `/`,
    /// sorted by name. Hidden folders are left out, as their notes are.
    pub fn folders(&self) -> Vec<String> {
        fn walk(dir: &Path, prefix: &str, out: &mut Vec<String>) {
            let Ok(entries) = std::fs::read_dir(dir) else {
                return;
            };
            for e in entries.flatten() {
                let file = e.file_name().to_string_lossy().into_owned();
                if skipped(&file) || !e.metadata().is_ok_and(|m| m.is_dir()) {
                    continue;
                }
                let path = format!("{prefix}{file}");
                walk(&e.path(), &format!("{path}/"), out);
                out.push(path);
            }
        }
        let mut out = Vec::new();
        walk(&self.root, "", &mut out);
        out.sort_by_key(|n| n.to_lowercase());
        out
    }

    /// The note a link target means: the full name, else the only or first note with that last part.
    pub fn resolve(&self, target: &str) -> Option<String> {
        let target = target.trim().trim_end_matches(".md");
        let notes = self.list();
        notes
            .iter()
            .find(|n| same(&n.name, target))
            .or_else(|| notes.iter().find(|n| same(leaf(&n.name), target)))
            .map(|n| n.name.clone())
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
        let tmp = path.with_extension("md.tmp");
        std::fs::write(&tmp, content)?;
        std::fs::rename(&tmp, &path)?;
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
