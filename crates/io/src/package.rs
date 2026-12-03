//! The native file format: a ZIP archive with `document.json`, content-addressed
//! `assets/` and an optional `preview.png`. See `docs/FORMAT.md`.

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{self, BufReader, BufWriter, Read, Seek, Write};
use std::path::{Path, PathBuf};

use mindmap_core::{Document, validate_document};
use serde_json::Value;
use sha2::{Digest, Sha256};
use thiserror::Error;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

pub const FORMAT_VERSION: u32 = 1;
pub const EXTENSION: &str = "mindmap";

const DOCUMENT_ENTRY: &str = "document.json";
const PREVIEW_ENTRY: &str = "preview.png";
const ASSET_DIR: &str = "assets/";
const VERSION_DIR: &str = "versions/";
/// Saved states kept in a file for the time machine; older ones are dropped.
pub const MAX_VERSIONS: usize = 30;
/// Guards against archives that claim absurd sizes (zip bombs).
const MAX_ENTRY_SIZE: u64 = 4 * 1024 * 1024 * 1024;

/// Everything stored in a document file.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Package {
    pub document: Document,
    /// Media keyed by [`asset_name`].
    pub assets: BTreeMap<String, Vec<u8>>,
    pub preview: Option<Vec<u8>>,
    /// Earlier saved states, oldest first (time machine). Their media is not
    /// kept: an attachment deleted since shows as missing in an old state.
    pub versions: Vec<Version>,
}

/// A state of the document as it was saved.
#[derive(Debug, Clone, PartialEq)]
pub struct Version {
    /// UTC, `YYYY-MM-DDTHH:MM:SSZ`.
    pub saved_at: String,
    pub document: Document,
}

impl Package {
    /// Records `document` as a saved state, unless it equals the last one;
    /// keeps the newest [`MAX_VERSIONS`].
    pub fn record_version(&mut self, document: &Document, saved_at: String) {
        if self
            .versions
            .last()
            .is_some_and(|v| v.document == *document)
        {
            return;
        }
        self.versions.push(Version {
            saved_at,
            document: document.clone(),
        });
        let extra = self.versions.len().saturating_sub(MAX_VERSIONS);
        self.versions.drain(..extra);
    }
}

impl Package {
    pub fn new(document: Document) -> Self {
        Self {
            document,
            ..Self::default()
        }
    }

    /// Stores bytes as an asset and returns its name. Identical content is stored once.
    pub fn add_asset(&mut self, bytes: Vec<u8>, extension: &str) -> String {
        let name = asset_name(&bytes, extension);
        self.assets.entry(name.clone()).or_insert(bytes);
        name
    }

    /// A copy for saving that leaves out assets no attachment refers to.
    /// The in-memory package keeps them, so undoing a deletion still finds
    /// its media.
    pub fn without_unused_assets(&self) -> Package {
        let used = self.document.referenced_assets();
        Package {
            document: self.document.clone(),
            assets: self
                .assets
                .iter()
                .filter(|(name, _)| used.contains(name.as_str()))
                .map(|(k, v)| (k.clone(), v.clone()))
                .collect(),
            preview: self.preview.clone(),
            versions: self.versions.clone(),
        }
    }

    /// Attachments whose bytes are missing, e.g. after a damaged file was opened.
    pub fn missing_assets(&self) -> Vec<String> {
        self.document
            .referenced_assets()
            .into_iter()
            .filter(|name| !self.assets.contains_key(*name))
            .map(str::to_owned)
            .collect()
    }
}

#[derive(Debug, Error)]
pub enum FileError {
    #[error("the file could not be read or written: {0}")]
    Io(#[from] io::Error),
    #[error("the file is not a valid document archive: {0}")]
    Archive(#[from] zip::result::ZipError),
    #[error("the file does not contain {DOCUMENT_ENTRY}")]
    MissingDocument,
    #[error("the document data is damaged: {0}")]
    Json(#[from] serde_json::Error),
    #[error("the file has no format version")]
    MissingVersion,
    #[error(
        "the file was created by a newer version of the app (format {0}, supported up to {FORMAT_VERSION})"
    )]
    TooNew(u64),
    #[error("the document structure is inconsistent: {0}")]
    Invalid(#[from] mindmap_core::CommandError),
    #[error("the archive contains an invalid entry: {0}")]
    BadEntry(String),
}

/// Content-addressed name: SHA-256 of the bytes plus a sanitized extension.
pub fn asset_name(bytes: &[u8], extension: &str) -> String {
    let hash = Sha256::digest(bytes);
    let mut name: String = hash.iter().map(|b| format!("{b:02x}")).collect();
    let ext: String = extension
        .trim_start_matches('.')
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .take(10)
        .collect::<String>()
        .to_ascii_lowercase();
    if !ext.is_empty() {
        name.push('.');
        name.push_str(&ext);
    }
    name
}

fn is_valid_asset_name(name: &str) -> bool {
    let (hash, ext) = name.split_once('.').unwrap_or((name, ""));
    hash.len() == 64
        && hash.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
        && ext.len() <= 10
        && ext
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
}

pub fn write_package<W: Write + Seek>(writer: W, pkg: &Package) -> Result<W, FileError> {
    let deflate = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    // Media is usually compressed already; storing avoids wasted CPU.
    let stored = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
    let mut zip = ZipWriter::new(writer);

    let envelope = serde_json::json!({
        "format_version": FORMAT_VERSION,
        "document": pkg.document,
    });
    zip.start_file(DOCUMENT_ENTRY, deflate)?;
    serde_json::to_writer(&mut zip, &envelope)?;

    for (name, bytes) in &pkg.assets {
        if !is_valid_asset_name(name) {
            return Err(FileError::BadEntry(name.clone()));
        }
        zip.start_file(format!("{ASSET_DIR}{name}"), stored)?;
        zip.write_all(bytes)?;
    }
    if let Some(preview) = &pkg.preview {
        zip.start_file(PREVIEW_ENTRY, stored)?;
        zip.write_all(preview)?;
    }
    for (i, v) in pkg.versions.iter().enumerate() {
        let envelope = serde_json::json!({
            "format_version": FORMAT_VERSION,
            "saved_at": v.saved_at,
            "document": v.document,
        });
        zip.start_file(format!("{VERSION_DIR}{i:04}.json"), deflate)?;
        serde_json::to_writer(&mut zip, &envelope)?;
    }
    Ok(zip.finish()?)
}

pub fn read_package<R: Read + Seek>(reader: R) -> Result<Package, FileError> {
    let mut zip = ZipArchive::new(reader)?;
    let mut document = None;
    let mut assets = BTreeMap::new();
    let mut preview = None;
    let mut versions: Vec<(String, Version)> = Vec::new();

    for i in 0..zip.len() {
        let mut entry = zip.by_index(i)?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name()?.into_owned();
        if entry.size() > MAX_ENTRY_SIZE {
            return Err(FileError::BadEntry(name));
        }
        let mut bytes = Vec::with_capacity(entry.size().min(64 * 1024 * 1024) as usize);
        entry.read_to_end(&mut bytes)?;

        if name == DOCUMENT_ENTRY {
            document = Some(parse_document(&bytes)?);
        } else if name == PREVIEW_ENTRY {
            preview = Some(bytes);
        } else if name.starts_with(VERSION_DIR) {
            // An old state that cannot be read is left out; it never stops the file from opening.
            let saved_at = serde_json::from_slice::<Value>(&bytes)
                .ok()
                .and_then(|v| v.get("saved_at").and_then(Value::as_str).map(str::to_owned))
                .unwrap_or_default();
            if let Ok(document) = parse_document(&bytes) {
                versions.push((name, Version { saved_at, document }));
            }
        } else if let Some(asset) = name.strip_prefix(ASSET_DIR) {
            if !is_valid_asset_name(asset) {
                return Err(FileError::BadEntry(name));
            }
            assets.insert(asset.to_owned(), bytes);
        }
        // Unknown entries are ignored so newer minor additions do not break older readers.
    }

    versions.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(Package {
        document: document.ok_or(FileError::MissingDocument)?,
        assets,
        preview,
        versions: versions.into_iter().map(|(_, v)| v).collect(),
    })
}

fn parse_document(bytes: &[u8]) -> Result<Document, FileError> {
    let mut envelope: Value = serde_json::from_slice(bytes)?;
    let version = envelope
        .get("format_version")
        .and_then(Value::as_u64)
        .ok_or(FileError::MissingVersion)?;
    if version > u64::from(FORMAT_VERSION) {
        return Err(FileError::TooNew(version));
    }
    crate::migrate::migrate(&mut envelope, version)?;
    let document: Document = serde_json::from_value(
        envelope
            .get_mut("document")
            .map(Value::take)
            .ok_or(FileError::MissingDocument)?,
    )?;
    validate_document(&document)?;
    Ok(document)
}

/// Writes the package to `path` atomically: a crash or full disk never
/// leaves a half-written file in place of the previous version.
pub fn save(path: &Path, pkg: &Package) -> Result<(), FileError> {
    let tmp = temp_path(path);
    let result = (|| {
        let file = File::create(&tmp)?;
        let writer = write_package(BufWriter::new(file), pkg)?;
        let file = writer
            .into_inner()
            .map_err(io::IntoInnerError::into_error)?;
        file.sync_all()?;
        fs::rename(&tmp, path)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

pub fn open(path: &Path) -> Result<Package, FileError> {
    read_package(BufReader::new(File::open(path)?))
}

fn temp_path(path: &Path) -> PathBuf {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    path.with_file_name(format!(".{name}.tmp-{}", std::process::id()))
}
