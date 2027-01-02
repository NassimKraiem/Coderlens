//! Cleanup Manager desktop adapter: validates and removes artifacts using the
//! shared core engine, emitting throttled progress events through Tauri.

pub mod commands;
mod service;
