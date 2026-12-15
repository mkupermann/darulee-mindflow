//! Document model, commands, undo/redo and style cascade.
//!
//! This crate must not depend on Tauri.

pub mod command;
pub mod history;
pub mod kanban;
pub mod learn;
pub mod model;
pub mod resolve;
pub mod spans;
pub mod style;
pub mod theme;

pub use command::{
    Command, CommandError, NodeMove, StrokeLayer, StrokeMove, StrokeShape, StyleTarget, apply,
    validate_document,
};
pub use history::{Editor, Outcome};
pub use learn::{Card, Grade, Mastery, Review};
pub use model::*;
pub use resolve::{ResolvedNode, ResolvedSheet, Role, resolve_sheet};
pub use style::*;
pub use theme::{Catalog, Theme, catalog};

pub use uuid;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
