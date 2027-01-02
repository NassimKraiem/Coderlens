pub mod modules;
pub mod shared;

pub use modules::{cleanup_manager, git_explorer, storage_analyzer};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
