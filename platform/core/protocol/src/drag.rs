//! A page's drag over a native window: what it carries and where it is.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// One thing a drag can be dropped as.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct DragItem {
    /// Every MIME type `data` is offered as.
    pub mime_types: Vec<String>,
    /// The bytes, as padded base64.
    pub data: String,
}

/// One step of a page's drag over a window.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "phase", rename_all = "snake_case")]
pub enum Drag {
    /// Over the window, at `x`, `y` in what the client drew, as pointer motion
    /// is. The first one enters the window.
    Motion {
        x: f64,
        y: f64,
    },
    /// Off the window, or canceled over it.
    Leave,
    Drop,
}
