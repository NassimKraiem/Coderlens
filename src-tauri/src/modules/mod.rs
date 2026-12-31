//! Feature modules. Each module owns its commands, service logic, models and
//! tests. Adding a feature module only requires registering its public commands
//! in `lib.rs`; unrelated modules remain untouched.

pub mod cleanup_manager;
pub mod git_explorer;
pub mod storage_analyzer;
