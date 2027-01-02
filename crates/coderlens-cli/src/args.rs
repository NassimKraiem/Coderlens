use std::path::PathBuf;

use clap::{Args, Parser, Subcommand};

#[derive(Debug, Parser)]
#[command(
    name = "coderlens",
    version,
    about = "Workspace explorer for Git repositories, storage analysis, and guarded cleanup"
)]
pub struct Cli {
    #[command(subcommand)]
    pub command: Command,
}

#[derive(Debug, Subcommand)]
pub enum Command {
    /// Inspect Git repositories below a directory.
    Git(GitArgs),
    /// Analyze development artifacts and repository storage usage.
    Storage(StorageArgs),
    /// Preview or apply guarded artifact cleanup.
    Cleanup(CleanupArgs),
    /// Discover or clean global developer caches.
    Caches(CachesArgs),
}

#[derive(Debug, Args)]
pub struct GitArgs {
    #[command(subcommand)]
    pub command: GitCommand,
}

#[derive(Debug, Subcommand)]
pub enum GitCommand {
    /// Classify a directory tree by Git repository membership.
    Scan(GitScanArgs),
}

#[derive(Debug, Args)]
pub struct GitScanArgs {
    /// Directory tree to scan.
    pub path: PathBuf,
    /// Emit the scan result as JSON on stdout.
    #[arg(long)]
    pub json: bool,
    /// Additional directory name to ignore; may be repeated.
    #[arg(long = "ignore", value_name = "NAME")]
    pub ignore: Vec<String>,
}

#[derive(Debug, Args)]
pub struct StorageArgs {
    #[command(subcommand)]
    pub command: StorageCommand,
}

#[derive(Debug, Subcommand)]
pub enum StorageCommand {
    /// Detect artifacts below a workspace directory.
    Scan(StorageScanArgs),
    /// Detect artifacts inside one repository directory.
    Repo(StorageRepoArgs),
}

#[derive(Debug, Args)]
pub struct StorageScanArgs {
    /// Workspace directory to scan.
    pub path: PathBuf,
    /// Emit the scan result as JSON on stdout.
    #[arg(long)]
    pub json: bool,
    /// Additional directory name to exclude; may be repeated.
    #[arg(long = "exclude", value_name = "NAME")]
    pub exclude: Vec<String>,
}

#[derive(Debug, Args)]
pub struct StorageRepoArgs {
    /// Repository directory to analyze.
    pub path: PathBuf,
    /// Emit the scan result as JSON on stdout.
    #[arg(long)]
    pub json: bool,
}

#[derive(Debug, Args)]
pub struct CleanupArgs {
    #[command(subcommand)]
    pub command: CleanupCommand,
}

#[derive(Debug, Subcommand)]
pub enum CleanupCommand {
    /// Validate a cleanup selection without deleting anything.
    Preview(CleanupPreviewArgs),
    /// Delete explicitly selected artifacts after revalidation.
    Apply(CleanupApplyArgs),
}

#[derive(Debug, Args)]
pub struct CleanupPreviewArgs {
    /// Scanned workspace root that selected paths must stay inside.
    pub root: PathBuf,
    /// Artifact path to evaluate; may be repeated.
    #[arg(long = "path", value_name = "ARTIFACT_PATH", required = true)]
    pub paths: Vec<PathBuf>,
    /// Emit the cleanup result as JSON on stdout.
    #[arg(long)]
    pub json: bool,
}

#[derive(Debug, Args)]
pub struct CleanupApplyArgs {
    /// Scanned workspace root that selected paths must stay inside.
    pub root: PathBuf,
    /// Artifact path to delete; may be repeated.
    #[arg(long = "path", value_name = "ARTIFACT_PATH", required = true)]
    pub paths: Vec<PathBuf>,
    /// Confirm actual deletion.
    #[arg(long)]
    pub yes: bool,
    /// Emit the cleanup result as JSON on stdout.
    #[arg(long)]
    pub json: bool,
}

#[derive(Debug, Args)]
pub struct CachesArgs {
    #[command(subcommand)]
    pub command: CachesCommand,
}

#[derive(Debug, Subcommand)]
pub enum CachesCommand {
    /// List discovered global developer caches.
    List(CachesListArgs),
    /// Run the allowlisted cleanup command for one global cache.
    Clean(CachesCleanArgs),
}

#[derive(Debug, Args)]
pub struct CachesListArgs {
    /// Emit the cache list as JSON on stdout.
    #[arg(long)]
    pub json: bool,
}

#[derive(Debug, Args)]
pub struct CachesCleanArgs {
    /// Cache ID reported by `coderlens caches list`.
    pub id: String,
    /// Confirm running the cache's official cleanup command.
    #[arg(long)]
    pub yes: bool,
    /// Emit the cleanup result as JSON on stdout.
    #[arg(long)]
    pub json: bool,
}
