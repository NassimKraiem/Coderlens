//! Storage Analyzer feature: detects regenerable development artifacts,
//! measures their disk usage and exposes read-only analysis operations.
//!
//! Detectors live in `detectors` behind an internal registry. The cleanup
//! module uses `revalidate_candidate` below instead of reaching into analyzer
//! internals.

mod detectors;
pub mod global_caches;
mod markers;
pub mod models;
mod scanner;

pub use models::*;
pub(crate) use scanner::inspect_candidate as revalidate_candidate;
pub use scanner::scan;
