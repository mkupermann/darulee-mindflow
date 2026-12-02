//! Projects: a folder that holds several maps and the Markdown notes that
//! belong together, and a single file that carries such a folder around.
//!
//! The folder is the place of work. It is an ordinary folder with a small
//! settings file in `.darulee/project.json`, so the notes stay usable with
//! any Markdown editor and the maps stay ordinary `.mindmap` files. The
//! project file (`.mindproject`) is the folder packed into one ZIP archive,
//! for handing over and archiving; opening it unpacks it into a folder.

use std::fs;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};
use ts_rs::TS;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

pub const SETTINGS_DIR: &str = ".darulee";
pub const SETTINGS_FILE: &str = "project.json";
/// Extension of a project packed into one file.
pub const PACKED_EXT: &str = "mindproject";
const MAP_EXT: &str = "mindmap";

/// Limits when unpacking, so a damaged or hostile archive cannot fill the disk.
const MAX_ENTRIES: usize = 50_000;
const MAX_UNPACKED: u64 = 8 * 1024 * 1024 * 1024;

#[derive(Debug, thiserror::Error)]
pub enum ProjectError {
    #[error("{0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Archive(#[from] zip::result::ZipError),
    #[error("the settings file of the project cannot be read: {0}")]
    Settings(#[from] serde_json::Error),
    #[error("this is not a project file (it has no {SETTINGS_DIR}/{SETTINGS_FILE})")]
    NotAProject,
    #[error("the folder {0} is not empty")]
    FolderNotEmpty(String),
    #[error("the archive contains an unsafe path: {0}")]
    UnsafePath(String),
    #[error("the archive is too large to unpack")]
    TooLarge,
}

/// What `.darulee/project.json` stores.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Settings {
    pub version: u32,
    pub name: String,
    /// People the maps of the project share; a map takes them over on request.
    #[serde(default)]
    pub people: Vec<mindmap_core::Person>,
}

/// A project as the interface shows it.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ProjectInfo {
    /// The project folder.
    pub path: String,
    pub name: String,
    /// Maps in the folder, relative paths with `/`, sorted.
    pub maps: Vec<String>,
    /// Number of Markdown notes in the folder.
    pub notes: usize,
    /// People kept with the project, for all its maps.
    pub people: Vec<mindmap_core::Person>,
}

fn settings_path(root: &Path) -> PathBuf {
    root.join(SETTINGS_DIR).join(SETTINGS_FILE)
}

/// Folders that never belong to a project's content.
fn skipped_dir(name: &str) -> bool {
    name.starts_with('.') || name == "node_modules"
}

fn relative(root: &Path, path: &Path) -> Option<String> {
    let rel = path.strip_prefix(root).ok()?;
    let parts: Vec<_> = rel
        .components()
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .collect();
    Some(parts.join("/"))
}

/// All regular files of the project, relative paths, sorted. Hidden folders
/// are left out except the settings folder; links are not followed.
fn files(root: &Path) -> Vec<String> {
    fn walk(root: &Path, dir: &Path, out: &mut Vec<String>) {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().into_owned();
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if kind.is_symlink() {
                continue;
            }
            if kind.is_dir() {
                let settings = dir == root && name == SETTINGS_DIR;
                if settings || !skipped_dir(&name) {
                    walk(root, &path, out);
                }
            } else if kind.is_file()
                && name != ".DS_Store"
                && let Some(rel) = relative(root, &path)
            {
                out.push(rel);
            }
        }
    }
    let mut out = Vec::new();
    walk(root, root, &mut out);
    out.sort();
    out
}

fn has_ext(path: &str, ext: &str) -> bool {
    Path::new(path)
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case(ext))
}

fn info(root: &Path, settings: &Settings) -> ProjectInfo {
    let all = files(root);
    let content = |f: &&String| !f.starts_with(&format!("{SETTINGS_DIR}/"));
    ProjectInfo {
        path: root.display().to_string(),
        name: settings.name.clone(),
        maps: all
            .iter()
            .filter(content)
            .filter(|f| has_ext(f, MAP_EXT))
            .cloned()
            .collect(),
        notes: all
            .iter()
            .filter(content)
            .filter(|f| has_ext(f, "md"))
            .count(),
        people: settings.people.clone(),
    }
}

fn read_settings(root: &Path) -> Result<Option<Settings>, ProjectError> {
    match fs::read(settings_path(root)) {
        Ok(bytes) => Ok(Some(serde_json::from_slice(&bytes)?)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}

fn write_settings(root: &Path, settings: &Settings) -> Result<(), ProjectError> {
    let path = settings_path(root);
    fs::create_dir_all(path.parent().expect("settings file has a folder"))?;
    // Written next to the file and renamed, so a crash leaves the old settings.
    let tmp = path.with_extension("json.tmp");
    fs::write(
        &tmp,
        serde_json::to_vec_pretty(settings).expect("settings serialize"),
    )?;
    fs::rename(tmp, path)?;
    Ok(())
}

/// Opens a folder as a project. A folder that was never a project becomes
/// one: it gets a settings file named after the folder.
pub fn open(root: &Path) -> Result<ProjectInfo, ProjectError> {
    fs::create_dir_all(root)?;
    let settings = match read_settings(root)? {
        Some(s) => s,
        None => {
            let name = root
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            let s = Settings {
                version: 1,
                name,
                people: Vec::new(),
            };
            write_settings(root, &s)?;
            s
        }
    };
    Ok(info(root, &settings))
}

/// The project as it is now, without changing anything (None if the folder is not a project).
pub fn list(root: &Path) -> Result<Option<ProjectInfo>, ProjectError> {
    Ok(read_settings(root)?.map(|s| info(root, &s)))
}

pub fn rename(root: &Path, name: &str) -> Result<ProjectInfo, ProjectError> {
    let mut settings = read_settings(root)?.unwrap_or(Settings {
        version: 1,
        name: String::new(),
        people: Vec::new(),
    });
    settings.name = name.trim().to_string();
    write_settings(root, &settings)?;
    Ok(info(root, &settings))
}

/// Replaces the people kept with the project.
pub fn set_people(
    root: &Path,
    people: Vec<mindmap_core::Person>,
) -> Result<ProjectInfo, ProjectError> {
    let mut settings = read_settings(root)?.ok_or(ProjectError::NotAProject)?;
    settings.people = people;
    write_settings(root, &settings)?;
    Ok(info(root, &settings))
}

/// Packs the project folder into one file. Returns the number of files packed.
pub fn pack(root: &Path, target: &Path) -> Result<usize, ProjectError> {
    if read_settings(root)?.is_none() {
        return Err(ProjectError::NotAProject);
    }
    let target_abs = fs::canonicalize(target.parent().unwrap_or(Path::new(".")))
        .map(|d| d.join(target.file_name().unwrap_or_default()))
        .unwrap_or_else(|_| target.to_owned());
    let root_abs = fs::canonicalize(root)?;
    let tmp = target.with_extension(format!("{PACKED_EXT}.tmp"));
    let tmp_name = tmp.file_name().map(|n| n.to_owned());
    let mut zip = ZipWriter::new(fs::File::create(&tmp)?);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    let mut count = 0;
    for rel in files(root) {
        let path = root_abs.join(&rel);
        // A project file saved into its own folder must not swallow itself.
        if path == target_abs
            || path.file_name() == tmp_name.as_deref()
            || has_ext(&rel, PACKED_EXT)
        {
            continue;
        }
        zip.start_file(rel, options)?;
        let mut file = fs::File::open(&path)?;
        std::io::copy(&mut file, &mut zip)?;
        count += 1;
    }
    zip.finish()?.flush()?;
    fs::rename(tmp, target)?;
    Ok(count)
}

/// Unpacks a project file into `target`, which must be empty or not exist yet.
pub fn unpack(file: &Path, target: &Path) -> Result<ProjectInfo, ProjectError> {
    let mut zip = ZipArchive::new(fs::File::open(file)?)?;
    if zip.len() > MAX_ENTRIES {
        return Err(ProjectError::TooLarge);
    }
    let settings_name = format!("{SETTINGS_DIR}/{SETTINGS_FILE}");
    if zip.by_name(&settings_name).is_err() {
        return Err(ProjectError::NotAProject);
    }
    if target.exists() && fs::read_dir(target)?.next().is_some() {
        return Err(ProjectError::FolderNotEmpty(target.display().to_string()));
    }
    // Check every path before anything is written.
    let mut total = 0u64;
    for i in 0..zip.len() {
        let entry = zip.by_index(i)?;
        let name = String::from_utf8_lossy(entry.name_raw()).into_owned();
        let safe = entry
            .enclosed_name()
            .is_some_and(|p| p.components().all(|c| matches!(c, Component::Normal(_))));
        if !safe {
            return Err(ProjectError::UnsafePath(name));
        }
        total = total.saturating_add(entry.size());
        if total > MAX_UNPACKED {
            return Err(ProjectError::TooLarge);
        }
    }
    fs::create_dir_all(target)?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i)?;
        let rel = entry.enclosed_name().expect("checked above");
        let path = target.join(rel);
        if entry.is_dir() {
            fs::create_dir_all(&path)?;
            continue;
        }
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        let mut out = fs::File::create(&path)?;
        // The declared size was checked; never write more than it says.
        let declared = entry.size();
        std::io::copy(&mut (&mut entry).take(declared), &mut out)?;
    }
    open(target)
}
