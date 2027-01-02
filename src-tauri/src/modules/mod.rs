//! Desktop feature adapters. Shared logic lives in `coderlens-core`; these
//! modules own Tauri commands, state/orchestration adapters, and event
//! emission. Registering a new feature requires registering its commands in
//! `lib.rs`; unrelated modules remain untouched.

pub mod cleanup_manager;
pub mod git_explorer;
pub mod storage_analyzer;
