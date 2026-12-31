//! Git Explorer feature: classifies a directory tree by Git repository
//! membership, inspects repositories and exposes scan/init commands.

pub mod commands;
mod git;
mod models;
mod scanner;
mod service;
