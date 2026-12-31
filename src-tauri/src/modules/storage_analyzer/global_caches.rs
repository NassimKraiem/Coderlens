use std::env;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::shared::process::{configure_hidden, failure_message};

use super::models::{Ecosystem, GlobalCache, GlobalCacheCleanResult, GlobalCacheCleanupKind};
use super::scanner::measure_path_size;

struct CatalogEntry {
    cache: GlobalCache,
    command: Option<(String, Vec<String>)>,
}

/// Discovers known global developer cache locations using installed tools,
/// then measures each location. Only the allowlisted commands from this
/// catalog can ever be executed by [`clean`].
pub fn list() -> Vec<GlobalCache> {
    let mut entries = catalog();
    entries.retain(|entry| Path::new(&entry.cache.path).exists());
    for entry in &mut entries {
        let (bytes, files) = measure_path_size(Path::new(&entry.cache.path), true);
        entry.cache.size_bytes = bytes;
        entry.cache.file_count = files;
    }
    entries.sort_by_key(|entry| std::cmp::Reverse(entry.cache.size_bytes));
    entries.into_iter().map(|entry| entry.cache).collect()
}

pub fn clean(id: &str) -> Result<GlobalCacheCleanResult, String> {
    let entries = catalog();
    let entry = entries
        .into_iter()
        .find(|entry| entry.cache.id == id)
        .ok_or_else(|| format!("Unknown global cache: {id}"))?;
    let (program, args) = entry.command.ok_or_else(|| {
        entry
            .cache
            .cleanup_hint
            .unwrap_or_else(|| "No safe automatic cleanup is available for this cache.".to_string())
    })?;
    let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let mut command = tool_command(&program, &arg_refs);
    let output = command
        .output()
        .map_err(|err| format!("Could not run {program}: {err}"))?;
    if !output.status.success() {
        return Err(failure_message(&program, &output));
    }
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let message = if stdout.is_empty() {
        format!("Cleaned {} using {}.", entry.cache.name, program)
    } else {
        stdout
    };
    Ok(GlobalCacheCleanResult {
        id: entry.cache.id,
        name: entry.cache.name,
        message,
    })
}

fn catalog() -> Vec<CatalogEntry> {
    let mut entries = Vec::new();
    add_npm(&mut entries);
    add_pnpm(&mut entries);
    add_yarn(&mut entries);
    add_bun(&mut entries);
    add_pip(&mut entries);
    add_uv(&mut entries);
    add_poetry(&mut entries);
    add_go(&mut entries);
    add_dotnet(&mut entries);
    add_cargo(&mut entries);
    add_gradle(&mut entries);
    add_composer(&mut entries);
    add_rubygems(&mut entries);
    entries
}

fn add_bun(entries: &mut Vec<CatalogEntry>) {
    let Some(path) = tool_stdout("bun", &["pm", "cache"]).map(PathBuf::from) else {
        return;
    };
    entries.push(CatalogEntry {
        cache: cache(
            "bun-cache",
            "Bun package cache",
            Ecosystem::JavaScript,
            &path,
            "Downloaded Bun packages and metadata. `bun pm cache rm` clears them and they are fetched again when needed.",
            GlobalCacheCleanupKind::OfficialCommand,
            None,
        ),
        command: Some((
            "bun".to_string(),
            vec!["pm".to_string(), "cache".to_string(), "rm".to_string()],
        )),
    });
}

fn add_uv(entries: &mut Vec<CatalogEntry>) {
    let Some(path) = tool_stdout("uv", &["cache", "dir"]).map(PathBuf::from) else {
        return;
    };
    entries.push(CatalogEntry {
        cache: cache(
            "uv-cache",
            "uv package cache",
            Ecosystem::Python,
            &path,
            "uv's shared Python package and wheel cache. `uv cache clean` clears it and packages are fetched again when needed.",
            GlobalCacheCleanupKind::OfficialCommand,
            None,
        ),
        command: Some((
            "uv".to_string(),
            vec!["cache".to_string(), "clean".to_string()],
        )),
    });
}

fn add_poetry(entries: &mut Vec<CatalogEntry>) {
    let Some(path) = tool_stdout("poetry", &["config", "cache-dir"]).map(PathBuf::from) else {
        return;
    };
    entries.push(CatalogEntry {
        cache: cache(
            "poetry-cache",
            "Poetry cache",
            Ecosystem::Python,
            &path,
            "Poetry's downloaded package artifacts and metadata cache. Poetry manages this directory.",
            GlobalCacheCleanupKind::Manual,
            Some(
                "Run `poetry cache list` to see cache names, then `poetry cache clear --all <name>`; or remove this directory manually while no Poetry command is running."
                    .to_string(),
            ),
        ),
        command: None,
    });
}

fn add_composer(entries: &mut Vec<CatalogEntry>) {
    let Some(path) =
        tool_stdout("composer", &["config", "--global", "cache-dir"]).map(PathBuf::from)
    else {
        return;
    };
    entries.push(CatalogEntry {
        cache: cache(
            "composer-cache",
            "Composer cache",
            Ecosystem::Php,
            &path,
            "Downloaded PHP packages and metadata. `composer clear-cache` clears them and they are fetched again when needed.",
            GlobalCacheCleanupKind::OfficialCommand,
            None,
        ),
        command: Some((
            "composer".to_string(),
            vec!["clear-cache".to_string()],
        )),
    });
}

fn add_rubygems(entries: &mut Vec<CatalogEntry>) {
    let Some(gem_dir) = tool_stdout("gem", &["env", "gemdir"]).map(PathBuf::from) else {
        return;
    };
    let path = gem_dir.join("cache");
    entries.push(CatalogEntry {
        cache: cache(
            "rubygems-cache",
            "RubyGems cache",
            Ecosystem::Ruby,
            &path,
            "Downloaded gem archives. `gem cleanup` removes old installed versions, not cached archives.",
            GlobalCacheCleanupKind::Manual,
            Some(
                "Remove this cache directory manually while no gem command is running; installed gems are unaffected."
                    .to_string(),
            ),
        ),
        command: None,
    });
}

fn add_npm(entries: &mut Vec<CatalogEntry>) {
    let path = tool_stdout("npm", &["config", "get", "cache"])
        .filter(|value| value != "undefined")
        .map(PathBuf::from)
        .or_else(|| {
            local_app_data()
                .map(|base| base.join("npm-cache"))
                .filter(|path| path.exists())
        })
        .or_else(|| {
            home_dir()
                .map(|home| home.join(".npm"))
                .filter(|p| p.exists())
        });
    let Some(path) = path else { return };
    entries.push(CatalogEntry {
        cache: cache(
            "npm-cache",
            "npm cache",
            Ecosystem::JavaScript,
            &path,
            "Downloaded npm packages and metadata. npm re-downloads them on demand.",
            GlobalCacheCleanupKind::OfficialCommand,
            None,
        ),
        command: Some((
            "npm".to_string(),
            vec![
                "cache".to_string(),
                "clean".to_string(),
                "--force".to_string(),
            ],
        )),
    });
}

fn add_pnpm(entries: &mut Vec<CatalogEntry>) {
    let Some(path) = tool_stdout("pnpm", &["store", "path"]).map(PathBuf::from) else {
        return;
    };
    entries.push(CatalogEntry {
        cache: cache(
            "pnpm-store",
            "pnpm content-addressable store",
            Ecosystem::JavaScript,
            &path,
            "pnpm's shared package store. `pnpm store prune` removes unreferenced packages.",
            GlobalCacheCleanupKind::OfficialCommand,
            None,
        ),
        command: Some((
            "pnpm".to_string(),
            vec!["store".to_string(), "prune".to_string()],
        )),
    });
}

fn add_yarn(entries: &mut Vec<CatalogEntry>) {
    let Some(path) = tool_stdout("yarn", &["cache", "dir"]).map(PathBuf::from) else {
        return;
    };
    entries.push(CatalogEntry {
        cache: cache(
            "yarn-cache",
            "Yarn cache",
            Ecosystem::JavaScript,
            &path,
            "Yarn's package cache. The safe cleanup command depends on the Yarn major version.",
            GlobalCacheCleanupKind::Manual,
            Some(
                "Yarn 1: run `yarn cache clean`. Yarn Berry: remove this directory manually while no install is running."
                    .to_string(),
            ),
        ),
        command: None,
    });
}

fn add_pip(entries: &mut Vec<CatalogEntry>) {
    let discovered = tool_stdout("pip", &["cache", "dir"])
        .map(|path| {
            (
                path,
                "pip".to_string(),
                vec!["cache".to_string(), "purge".to_string()],
            )
        })
        .or_else(|| {
            tool_stdout("python", &["-m", "pip", "cache", "dir"]).map(|path| {
                (
                    path,
                    "python".to_string(),
                    vec![
                        "-m".to_string(),
                        "pip".to_string(),
                        "cache".to_string(),
                        "purge".to_string(),
                    ],
                )
            })
        });
    let (path, command) = match discovered {
        Some((path, program, args)) => (path, Some((program, args))),
        None => {
            let fallback = local_app_data()
                .map(|base| base.join("pip").join("cache"))
                .or_else(|| home_dir().map(|home| home.join(".cache").join("pip")));
            match fallback {
                Some(path) if path.exists() => (path.to_string_lossy().into_owned(), None),
                _ => return,
            }
        }
    };
    let manual = command.is_none();
    entries.push(CatalogEntry {
        cache: cache(
            "pip-cache",
            "pip cache",
            Ecosystem::Python,
            Path::new(&path),
            "Downloaded Python wheels and HTTP cache. `pip cache purge` removes them without touching installed packages.",
            if manual {
                GlobalCacheCleanupKind::Manual
            } else {
                GlobalCacheCleanupKind::OfficialCommand
            },
            manual.then(|| "Run `pip cache purge` from a terminal.".to_string()),
        ),
        command,
    });
}

fn add_go(entries: &mut Vec<CatalogEntry>) {
    let Some(go) = tool_stdout("go", &["env", "GOMODCACHE", "GOCACHE"]) else {
        return;
    };
    let mut lines = go.lines().map(str::trim).filter(|line| !line.is_empty());
    let module_cache = lines.next();
    let build_cache = lines.next();
    if let Some(path) = module_cache {
        entries.push(CatalogEntry {
            cache: cache(
                "go-module-cache",
                "Go module cache",
                Ecosystem::Go,
                Path::new(path),
                "Downloaded Go modules. `go clean -modcache` clears them and modules are fetched again on demand.",
                GlobalCacheCleanupKind::OfficialCommand,
                None,
            ),
            command: Some((
                "go".to_string(),
                vec!["clean".to_string(), "-modcache".to_string()],
            )),
        });
    }
    if let Some(path) = build_cache {
        entries.push(CatalogEntry {
            cache: cache(
                "go-build-cache",
                "Go build cache",
                Ecosystem::Go,
                Path::new(path),
                "Go build and test results cache. `go clean -cache` clears it; rebuilding repopulates it.",
                GlobalCacheCleanupKind::OfficialCommand,
                None,
            ),
            command: Some((
                "go".to_string(),
                vec!["clean".to_string(), "-cache".to_string()],
            )),
        });
    }
}

fn add_dotnet(entries: &mut Vec<CatalogEntry>) {
    let discovered = tool_stdout("dotnet", &["nuget", "locals", "global-packages", "--list"])
        .and_then(|output| {
            output
                .lines()
                .find_map(|line| line.strip_prefix("global-packages:"))
                .map(|path| path.trim().to_string())
        })
        .filter(|path| !path.is_empty());
    let Some(path) = discovered else { return };
    entries.push(CatalogEntry {
        cache: cache(
            "nuget-global-packages",
            "NuGet global packages",
            Ecosystem::DotNet,
            Path::new(&path),
            "NuGet package cache shared by .NET projects. `dotnet nuget locals global-packages --clear` clears it.",
            GlobalCacheCleanupKind::OfficialCommand,
            None,
        ),
        command: Some((
            "dotnet".to_string(),
            vec![
                "nuget".to_string(),
                "locals".to_string(),
                "global-packages".to_string(),
                "--clear".to_string(),
            ],
        )),
    });
}

fn add_cargo(entries: &mut Vec<CatalogEntry>) {
    let base = env::var_os("CARGO_HOME")
        .map(PathBuf::from)
        .or_else(|| home_dir().map(|home| home.join(".cargo")));
    let Some(path) = base.map(|base| base.join("registry").join("cache")) else {
        return;
    };
    entries.push(CatalogEntry {
        cache: cache(
            "cargo-registry-cache",
            "Cargo registry cache",
            Ecosystem::Rust,
            &path,
            "Downloaded crate archives. Cargo re-downloads them when needed; no official clear command exists.",
            GlobalCacheCleanupKind::Manual,
            Some(
                "Close builds first, then remove this directory manually if you need the space."
                    .to_string(),
            ),
        ),
        command: None,
    });
}

fn add_gradle(entries: &mut Vec<CatalogEntry>) {
    let path = env::var_os("GRADLE_USER_HOME")
        .map(PathBuf::from)
        .or_else(|| home_dir().map(|home| home.join(".gradle")))
        .map(|base| base.join("caches"));
    let Some(path) = path else { return };
    entries.push(CatalogEntry {
        cache: cache(
            "gradle-caches",
            "Gradle user cache",
            Ecosystem::Java,
            &path,
            "Downloaded Gradle dependencies and build caches shared by Gradle/Android projects.",
            GlobalCacheCleanupKind::Manual,
            Some(
                "Use Android Studio's cache cleanup or remove only old, unused version folders while Gradle is not running. Gradle re-downloads dependencies."
                    .to_string(),
            ),
        ),
        command: None,
    });
}

fn cache(
    id: &str,
    name: &str,
    ecosystem: Ecosystem,
    path: &Path,
    description: &str,
    cleanup_kind: GlobalCacheCleanupKind,
    cleanup_hint: Option<String>,
) -> GlobalCache {
    GlobalCache {
        id: id.to_string(),
        name: name.to_string(),
        ecosystem,
        path: path.to_string_lossy().into_owned(),
        size_bytes: 0,
        file_count: 0,
        description: description.to_string(),
        cleanup_kind,
        cleanup_hint,
    }
}

fn home_dir() -> Option<PathBuf> {
    env::var_os("USERPROFILE")
        .or_else(|| env::var_os("HOME"))
        .map(PathBuf::from)
}

fn local_app_data() -> Option<PathBuf> {
    env::var_os("LOCALAPPDATA").map(PathBuf::from)
}

fn tool_stdout(program: &str, args: &[&str]) -> Option<String> {
    let mut command = tool_command(program, args);
    let output = command.output().ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

fn tool_command(program: &str, args: &[&str]) -> Command {
    #[cfg(windows)]
    {
        // npm/pnpm/yarn/pip/composer/gem may be batch shims on Windows and
        // cannot be spawned directly. The program and arguments always come
        // from the hardcoded catalog above, never from user input or paths.
        if matches!(
            program,
            "npm" | "pnpm" | "yarn" | "pip" | "composer" | "gem"
        ) {
            let mut command = Command::new("cmd.exe");
            command.args(["/D", "/S", "/C"]);
            let mut line = String::from(program);
            for arg in args {
                line.push(' ');
                line.push_str(arg);
            }
            command.arg(line);
            configure_hidden(&mut command);
            return command;
        }
    }
    let mut command = Command::new(program);
    command.args(args);
    configure_hidden(&mut command);
    command
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_ids_are_unique_and_commands_are_fixed_allowlist() {
        let entries = catalog();
        let mut ids = std::collections::HashSet::new();
        for entry in &entries {
            assert!(ids.insert(entry.cache.id.clone()), "duplicate cache id");
            if let Some((program, args)) = &entry.command {
                assert!(!program.is_empty());
                for arg in args {
                    // No discovered, user-controlled path may be passed to a command.
                    assert!(!arg.contains(":\\"), "unexpected path argument");
                    assert!(!arg.contains(":/"), "unexpected path argument");
                }
            }
            if entry.command.is_none() {
                assert_eq!(entry.cache.cleanup_kind, GlobalCacheCleanupKind::Manual);
                assert!(entry.cache.cleanup_hint.is_some());
            }
        }
    }

    #[test]
    fn rejects_unknown_global_cache_id() {
        let error = clean("does-not-exist").expect_err("unknown id");
        assert!(error.contains("Unknown global cache"));
    }
}
