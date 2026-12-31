//! Storage Analyzer feature (planned).
//!
//! Owns development-artifact detection and disk usage analysis. Detectors will
//! live inside this module behind an internal registry so adding a new ecosystem
//! detector does not touch other modules. Shared infrastructure
//! (`crate::shared::fs`, `process`, `progress`, `crate::app::state::TaskState`)
//! is reused for traversal, sizes, progress and cancellation. Public commands
//! will be registered in `lib.rs` alongside the existing ones.
