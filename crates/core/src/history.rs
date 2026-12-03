use std::collections::BTreeSet;

use crate::command::{Command, CommandResult, apply};
use crate::model::{Document, SheetId};

/// What a successful execute, undo or redo changed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Outcome {
    pub touched_sheets: BTreeSet<SheetId>,
}

#[derive(Debug, Clone)]
struct Entry {
    forward: Command,
    inverse: Command,
    merge_key: Option<String>,
    /// When the step was last changed, in milliseconds since 1970.
    at_ms: u64,
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

/// Owns a document and its undo/redo history. All changes go through here.
#[derive(Debug, Clone)]
pub struct Editor {
    doc: Document,
    undo: Vec<Entry>,
    redo: Vec<Entry>,
    /// When false, the next merging command starts a new undo step.
    merge_open: bool,
    revision: u64,
}

impl Editor {
    pub fn new(doc: Document) -> Self {
        Self {
            doc,
            undo: Vec::new(),
            redo: Vec::new(),
            merge_open: false,
            revision: 0,
        }
    }

    pub fn document(&self) -> &Document {
        &self.doc
    }

    pub fn into_document(self) -> Document {
        self.doc
    }

    /// Increases with every change, including undo and redo. Used to detect
    /// unsaved changes and to trigger autosave.
    pub fn revision(&self) -> u64 {
        self.revision
    }

    pub fn can_undo(&self) -> bool {
        !self.undo.is_empty()
    }

    pub fn can_redo(&self) -> bool {
        !self.redo.is_empty()
    }

    /// Executes a command as its own undo step.
    pub fn execute(&mut self, cmd: Command) -> CommandResult<Outcome> {
        self.run(cmd, None)
    }

    /// Executes a command and merges it into the previous undo step if that
    /// step has the same key and has not been sealed. Use this for drags and
    /// typing, then call [`Editor::seal`] when the gesture ends.
    pub fn execute_merging(&mut self, cmd: Command, key: &str) -> CommandResult<Outcome> {
        self.run(cmd, Some(key.to_owned()))
    }

    /// Ends the current merge group.
    pub fn seal(&mut self) {
        self.merge_open = false;
    }

    fn run(&mut self, cmd: Command, key: Option<String>) -> CommandResult<Outcome> {
        let touched_sheets = cmd.touched_sheets();
        let inverse = apply(&mut self.doc, cmd.clone())?;
        self.revision += 1;
        self.redo.clear();

        let merge = self.merge_open
            && key.is_some()
            && self.undo.last().is_some_and(|e| e.merge_key == key);
        if merge {
            let top = self.undo.last_mut().expect("checked");
            top.forward = concat(std::mem::replace(&mut top.forward, empty()), cmd);
            top.inverse = concat(inverse, std::mem::replace(&mut top.inverse, empty()));
            top.at_ms = now_ms();
        } else {
            self.undo.push(Entry {
                forward: cmd,
                inverse,
                merge_key: key.clone(),
                at_ms: now_ms(),
            });
        }
        self.merge_open = key.is_some();
        Ok(Outcome { touched_sheets })
    }

    /// Applies a follow-up change (such as the automatic layout after an
    /// edit) as part of the last undo step, so one undo reverts both. With an
    /// empty history the change is applied without being recorded.
    pub fn amend(&mut self, cmd: Command) -> CommandResult<Outcome> {
        let touched_sheets = cmd.touched_sheets();
        let inverse = apply(&mut self.doc, cmd.clone())?;
        self.revision += 1;
        if let Some(top) = self.undo.last_mut() {
            top.forward = concat(std::mem::replace(&mut top.forward, empty()), cmd);
            top.inverse = concat(inverse, std::mem::replace(&mut top.inverse, empty()));
        }
        Ok(Outcome { touched_sheets })
    }

    /// When each undo step happened (milliseconds since 1970), oldest first.
    pub fn step_times(&self) -> Vec<u64> {
        self.undo.iter().map(|e| e.at_ms).collect()
    }

    /// The document as it was `steps` undo steps ago, without changing
    /// anything: the inverses are applied to a copy.
    pub fn document_back(&self, steps: usize) -> CommandResult<Document> {
        let mut doc = self.doc.clone();
        for entry in self.undo.iter().rev().take(steps) {
            apply(&mut doc, entry.inverse.clone())?;
        }
        Ok(doc)
    }

    /// Reverts the last undo step. Returns `None` if there is nothing to undo.
    pub fn undo(&mut self) -> Option<CommandResult<Outcome>> {
        let entry = self.undo.pop()?;
        self.merge_open = false;
        let touched_sheets = entry.inverse.touched_sheets();
        match apply(&mut self.doc, entry.inverse.clone()) {
            Ok(_) => {
                self.revision += 1;
                self.redo.push(entry);
                Some(Ok(Outcome { touched_sheets }))
            }
            Err(err) => {
                self.undo.push(entry);
                Some(Err(err))
            }
        }
    }

    /// Re-applies the last undone step. Returns `None` if there is nothing to redo.
    pub fn redo(&mut self) -> Option<CommandResult<Outcome>> {
        let entry = self.redo.pop()?;
        self.merge_open = false;
        let touched_sheets = entry.forward.touched_sheets();
        match apply(&mut self.doc, entry.forward.clone()) {
            Ok(_) => {
                self.revision += 1;
                self.undo.push(entry);
                Some(Ok(Outcome { touched_sheets }))
            }
            Err(err) => {
                self.redo.push(entry);
                Some(Err(err))
            }
        }
    }
}

fn empty() -> Command {
    Command::Batch {
        commands: Vec::new(),
    }
}

/// Joins two commands into one batch that runs `first`, then `second`.
fn concat(first: Command, second: Command) -> Command {
    let mut commands = match first {
        Command::Batch { commands } => commands,
        other => vec![other],
    };
    match second {
        Command::Batch { commands: more } => commands.extend(more),
        other => commands.push(other),
    }
    Command::Batch { commands }
}
