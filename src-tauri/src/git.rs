use std::path::Path;
use std::process::Command;

use crate::models::{CommitInfo, RemoteInfo, RepoHead, RepoInfo, WorktreeStatus};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RepoProbe {
    pub is_bare: bool,
    pub is_worktree: bool,
}

pub fn git_available() -> Result<(), String> {
    let mut cmd = Command::new("git");
    cmd.arg("--version");
    configure(&mut cmd);
    match cmd.output() {
        Ok(output) if output.status.success() => Ok(()),
        Ok(output) => Err(format!("Git is not usable: {}", failure_message(&output))),
        Err(err) => Err(format!(
            "Git is not installed or could not be found in PATH ({err}). Install Git, make sure it is available on PATH, and restart the application."
        )),
    }
}

pub fn has_repository_marker(dir: &Path) -> bool {
    if std::fs::symlink_metadata(dir.join(".git")).is_ok() {
        return true;
    }
    let head = std::fs::symlink_metadata(dir.join("HEAD"))
        .map(|meta| meta.is_file())
        .unwrap_or(false);
    let objects = std::fs::symlink_metadata(dir.join("objects"))
        .map(|meta| meta.is_dir())
        .unwrap_or(false);
    head && objects
}

pub fn probe_repository(dir: &Path) -> Result<Option<RepoProbe>, String> {
    if !has_repository_marker(dir) {
        return Ok(None);
    }

    let output = git(
        dir,
        &[
            "rev-parse",
            "--path-format=absolute",
            "--is-inside-work-tree",
            "--is-bare-repository",
            "--git-dir",
            "--git-common-dir",
        ],
    )?;
    if !output.status.success() {
        let message = failure_message(&output);
        if message.contains("not a git repository") {
            return Ok(None);
        }
        return Err(message);
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut lines = stdout.lines();
    let (Some(inside), Some(bare), Some(git_dir), Some(common_dir)) =
        (lines.next(), lines.next(), lines.next(), lines.next())
    else {
        return Err("Unexpected output from `git rev-parse`".to_string());
    };

    if bare == "true" {
        let probe = RepoProbe {
            is_bare: true,
            is_worktree: false,
        };
        return Ok(same_path(Path::new(git_dir), dir).then_some(probe));
    }
    if inside != "true" {
        return Ok(None);
    }

    let toplevel = git(dir, &["rev-parse", "--show-toplevel"])?;
    if !toplevel.status.success() {
        return Ok(None);
    }
    let toplevel = String::from_utf8_lossy(&toplevel.stdout).trim().to_string();
    if !same_path(Path::new(&toplevel), dir) {
        return Ok(None);
    }

    Ok(Some(RepoProbe {
        is_bare: false,
        is_worktree: !same_path(Path::new(git_dir), Path::new(common_dir)),
    }))
}

pub fn is_inside_repository(dir: &Path) -> bool {
    let Ok(output) = git(dir, &["rev-parse", "--show-toplevel"]) else {
        return false;
    };
    if !output.status.success() {
        return false;
    }
    let toplevel = String::from_utf8_lossy(&output.stdout).trim().to_string();
    !toplevel.is_empty() && !same_path(Path::new(&toplevel), dir)
}

pub fn inspect_repository(dir: &Path, probe: &RepoProbe) -> Result<RepoInfo, String> {
    let remotes = read_remotes(dir)?;
    let (head, status) = if probe.is_bare {
        (read_bare_head(dir)?, None)
    } else {
        let (head, status) = read_working_tree_state(dir)?;
        (head, Some(status))
    };

    Ok(RepoInfo {
        path: dir.to_string_lossy().into_owned(),
        is_bare: probe.is_bare,
        is_worktree: probe.is_worktree,
        head,
        remotes,
        status,
        last_commit: read_last_commit(dir),
    })
}

pub fn init_repository(dir: &Path) -> Result<(), String> {
    if !dir.is_dir() {
        return Err(format!("Not a directory: {}", dir.display()));
    }
    let output = git(dir, &["init", "-q"])?;
    if output.status.success() {
        Ok(())
    } else {
        Err(failure_message(&output))
    }
}

fn git(dir: &Path, args: &[&str]) -> Result<std::process::Output, String> {
    let mut cmd = Command::new("git");
    cmd.arg("-C").arg(dir).args(args);
    configure(&mut cmd);
    cmd.output()
        .map_err(|err| format!("Failed to run Git in {}: {err}", dir.display()))
}

fn configure(cmd: &mut Command) {
    cmd.env("GIT_OPTIONAL_LOCKS", "0").env("LC_ALL", "C");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

fn same_path(a: &Path, b: &Path) -> bool {
    match (std::fs::canonicalize(a), std::fs::canonicalize(b)) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    }
}

fn failure_message(output: &std::process::Output) -> String {
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if !stderr.is_empty() {
        return stderr;
    }
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if !stdout.is_empty() {
        return stdout;
    }
    format!("Git exited with status {}", output.status)
}

fn read_working_tree_state(dir: &Path) -> Result<(RepoHead, WorktreeStatus), String> {
    let output = git(dir, &["status", "--porcelain=v2", "--branch", "-z"])?;
    if !output.status.success() {
        return Err(failure_message(&output));
    }
    Ok(parse_status(&String::from_utf8_lossy(&output.stdout)))
}

fn parse_status(stdout: &str) -> (RepoHead, WorktreeStatus) {
    let mut tokens = stdout.split('\0');
    let mut oid: Option<&str> = None;
    let mut head_name: Option<&str> = None;
    let mut modified = 0;
    let mut untracked = 0;
    let mut conflicts = 0;

    while let Some(token) = tokens.next() {
        if let Some(value) = token.strip_prefix("# branch.oid ") {
            oid = Some(value);
        } else if let Some(value) = token.strip_prefix("# branch.head ") {
            head_name = Some(value);
        } else if token.starts_with("? ") {
            untracked += 1;
        } else if token.starts_with("u ") {
            conflicts += 1;
        } else if token.starts_with("1 ") {
            modified += 1;
        } else if token.starts_with("2 ") {
            modified += 1;
            tokens.next();
        }
    }

    let head = build_head(head_name, oid);
    (
        head,
        WorktreeStatus::from_counts(modified, untracked, conflicts),
    )
}

fn build_head(head_name: Option<&str>, oid: Option<&str>) -> RepoHead {
    match (head_name, oid) {
        (Some("(detached)"), Some(oid)) if oid != "(initial)" => RepoHead::Detached {
            commit: Some(short_hash(oid)),
        },
        (Some("(detached)"), _) => RepoHead::Detached { commit: None },
        (Some(name), Some("(initial)")) => RepoHead::Unborn {
            branch: Some(name.to_string()),
        },
        (Some(name), _) => RepoHead::Branch {
            name: name.to_string(),
        },
        (None, _) => RepoHead::Detached { commit: None },
    }
}

fn short_hash(hash: &str) -> String {
    hash.chars().take(7).collect()
}

fn read_bare_head(dir: &Path) -> Result<RepoHead, String> {
    let symbolic = git(dir, &["symbolic-ref", "--short", "-q", "HEAD"])?;
    if symbolic.status.success() {
        let branch = String::from_utf8_lossy(&symbolic.stdout).trim().to_string();
        if !branch.is_empty() {
            let has_commit = git(dir, &["rev-parse", "--verify", "-q", "HEAD"])?
                .status
                .success();
            return Ok(if has_commit {
                RepoHead::Branch { name: branch }
            } else {
                RepoHead::Unborn {
                    branch: Some(branch),
                }
            });
        }
    }

    let detached = git(dir, &["rev-parse", "--short", "HEAD"])?;
    if detached.status.success() {
        let commit = String::from_utf8_lossy(&detached.stdout).trim().to_string();
        if !commit.is_empty() {
            return Ok(RepoHead::Detached {
                commit: Some(commit),
            });
        }
    }
    Ok(RepoHead::Unborn { branch: None })
}

fn read_remotes(dir: &Path) -> Result<Vec<RemoteInfo>, String> {
    let output = git(dir, &["remote", "-v"])?;
    if !output.status.success() {
        return Err(failure_message(&output));
    }
    Ok(parse_remotes(&String::from_utf8_lossy(&output.stdout)))
}

fn parse_remotes(stdout: &str) -> Vec<RemoteInfo> {
    let mut remotes: Vec<RemoteInfo> = Vec::new();
    for line in stdout.lines() {
        let Some((name, rest)) = line.split_once('\t') else {
            continue;
        };
        let Some((url, direction)) = rest.rsplit_once(' ') else {
            continue;
        };
        let index = match remotes.iter().position(|remote| remote.name == name) {
            Some(index) => index,
            None => {
                remotes.push(RemoteInfo {
                    name: name.to_string(),
                    url: String::new(),
                    push_url: None,
                });
                remotes.len() - 1
            }
        };
        match direction {
            "(fetch)" => remotes[index].url = url.to_string(),
            "(push)" => {
                if remotes[index].url.is_empty() {
                    remotes[index].url = url.to_string();
                } else if remotes[index].url != url {
                    remotes[index].push_url = Some(url.to_string());
                }
            }
            _ => {}
        }
    }
    remotes.retain(|remote| !remote.url.is_empty());
    remotes
}

fn read_last_commit(dir: &Path) -> Option<CommitInfo> {
    let output = git(dir, &["log", "-1", "--format=%h%x00%cI%x00%s"]).ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stdout = stdout.trim_end_matches(['\r', '\n']);
    let mut parts = stdout.splitn(3, '\0');
    let hash = parts.next()?;
    let date = parts.next()?;
    let message = parts.next()?;
    if hash.is_empty() || date.is_empty() {
        return None;
    }
    Some(CommitInfo {
        hash: hash.to_string(),
        date: date.to_string(),
        message: message.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_head_from_status_fields() {
        assert_eq!(
            build_head(Some("main"), Some("abc123")),
            RepoHead::Branch {
                name: "main".to_string()
            }
        );
        assert_eq!(
            build_head(Some("(detached)"), Some("0123456789abcdef")),
            RepoHead::Detached {
                commit: Some("0123456".to_string())
            }
        );
        assert_eq!(
            build_head(Some("trunk"), Some("(initial)")),
            RepoHead::Unborn {
                branch: Some("trunk".to_string())
            }
        );
    }

    #[test]
    fn parses_worktree_status_records() {
        let fixture = "# branch.oid 9735715f20f72922b4a55f560a0a5cbd7bbff886\0\
            # branch.head main\0\
            1 .M N... 100644 100644 100644 a b src/main.rs\0\
            2 R. N... 100644 100644 100644 a b new name.txt\0old name.txt\0\
            u UU N... 100644 100644 100644 100644 a b c conflict.txt\0\
            ? untracked.txt\0";

        let (head, status) = parse_status(fixture);

        assert_eq!(
            head,
            RepoHead::Branch {
                name: "main".to_string()
            }
        );
        assert_eq!(status, WorktreeStatus::from_counts(2, 1, 1));
        assert!(!status.clean);
    }

    #[test]
    fn parses_clean_and_unborn_status() {
        let clean = "# branch.oid 1234567\0# branch.head main\0";
        let (_, status) = parse_status(clean);
        assert!(status.clean);

        let unborn = "# branch.oid (initial)\0# branch.head trunk\0";
        let (head, status) = parse_status(unborn);
        assert_eq!(
            head,
            RepoHead::Unborn {
                branch: Some("trunk".to_string())
            }
        );
        assert!(status.clean);
    }

    #[test]
    fn parses_multiple_remotes_and_push_urls() {
        let fixture = "mirror\tgit@gitlab.com:group/sub/proj.git (fetch)\n\
            mirror\tgit@gitlab.com:group/sub/proj.git (push)\n\
            origin\thttps://github.com/acme/demo.git (fetch)\n\
            origin\tssh://git@github.com/acme/demo.git (push)\n";

        let remotes = parse_remotes(fixture);

        assert_eq!(remotes.len(), 2);
        assert_eq!(remotes[0].name, "mirror");
        assert_eq!(remotes[0].push_url, None);
        assert_eq!(remotes[1].name, "origin");
        assert_eq!(remotes[1].url, "https://github.com/acme/demo.git");
        assert_eq!(
            remotes[1].push_url.as_deref(),
            Some("ssh://git@github.com/acme/demo.git")
        );
    }
}
