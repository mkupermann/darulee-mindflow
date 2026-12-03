//! Layout algorithms and edge routing.
//!
//! Node sizes come from the UI, which measures text with the fonts it draws
//! with; this crate only decides positions and line routes.

pub mod arrange;
pub mod route;
mod separate;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

pub use arrange::{arrange, arrange_separated};
pub use route::{Rect, route_orthogonal, route_orthogonal_anchored};

/// Measured size of a node's shape and the space it wants around it.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct NodeSize {
    pub w: f64,
    pub h: f64,
    #[serde(default = "default_margin")]
    pub margin: f64,
}

fn default_margin() -> f64 {
    12.0
}

impl Default for NodeSize {
    fn default() -> Self {
        Self {
            w: 120.0,
            h: 32.0,
            margin: default_margin(),
        }
    }
}
