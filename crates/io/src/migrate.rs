//! Upgrades older `document.json` envelopes step by step to the current format.
//!
//! To introduce format version N+1: raise `FORMAT_VERSION`, add a function
//! `v{N}_to_v{N+1}` that rewrites the JSON, add it to `STEPS`, add a test with
//! a version-N fixture, and document the change in `docs/FORMAT.md`.

use serde_json::Value;

use crate::package::{FORMAT_VERSION, FileError};

type Step = fn(&mut Value) -> Result<(), FileError>;

/// `STEPS[i]` upgrades version `i + 1` to `i + 2`.
const STEPS: &[Step] = &[];

pub(crate) fn migrate(envelope: &mut Value, from: u64) -> Result<(), FileError> {
    if from == 0 {
        return Err(FileError::MissingVersion);
    }
    for step in &STEPS[(from - 1) as usize..] {
        step(envelope)?;
    }
    envelope["format_version"] = FORMAT_VERSION.into();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steps_cover_every_older_version() {
        assert_eq!(STEPS.len() as u32, FORMAT_VERSION - 1);
    }
}
