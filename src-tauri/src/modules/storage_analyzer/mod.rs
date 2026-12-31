//! Storage Analyzer feature: detects regenerable development artifacts,
//! measures their disk usage and exposes read-only analysis commands.
//!
//! Detectors live in `detectors` behind an internal registry. The cleanup
//! module uses the public `revalidate_candidate` function below instead of
//! reaching into analyzer internals.

pub mod commands;
mod detectors;
mod global_caches;
mod markers;
mod models;
mod scanner;
mod service;

use std::path::Path;

pub use models::{Artifact, ArtifactKind};

/// Re-runs artifact detection and measurement for a cleanup candidate.
pub(crate) fn revalidate_candidate(root: &Path, candidate: &Path) -> Result<Artifact, String> {
    scanner::inspect_candidate(root, candidate)
}
