//! Cleanup Manager feature (planned).
//!
//! Owns safe cleanup workflows for artifacts reported by the Storage Analyzer.
//! It communicates with the analyzer through its explicit public interface
//! rather than internal modules, and reuses shared task/progress/system
//! infrastructure. Deletion logic stays here and will be registered in
//! `lib.rs` when implemented.
