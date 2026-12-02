//! Document model, commands, undo/redo and style cascade.
//!
//! This crate must not depend on Tauri.

pub mod command;
pub mod history;
pub mod model;

pub use command::{Command, CommandError, NodeMove, apply, validate_document, validate_sheet};
pub use history::{Editor, Outcome};
pub use model::{Document, Edge, EdgeId, Node, NodeId, Point, Sheet, SheetId, SheetKind};

pub use uuid;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
