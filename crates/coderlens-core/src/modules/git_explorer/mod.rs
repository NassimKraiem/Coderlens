//! Git Explorer feature: classifies a directory tree by Git repository
//! membership, inspects repositories and exposes scan/init operations.

mod git;
pub mod models;
mod scanner;

pub use git::init_repository;
pub use models::*;
pub use scanner::{default_ignored_directories, scan};
