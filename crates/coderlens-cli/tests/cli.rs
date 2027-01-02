use std::fs;
use std::path::Path;
use std::process::{Command, Output};

use serde_json::Value;

fn coderlens() -> Command {
    Command::new(env!("CARGO_BIN_EXE_coderlens"))
}

fn stdout(output: &Output) -> String {
    String::from_utf8(output.stdout.clone()).expect("stdout must be UTF-8")
}

fn stderr(output: &Output) -> String {
    String::from_utf8(output.stderr.clone()).expect("stderr must be UTF-8")
}

fn assert_success(output: &Output) {
    assert!(
        output.status.success(),
        "expected success, got {:?}\nstdout:\n{}\nstderr:\n{}",
        output.status,
        stdout(output),
        stderr(output)
    );
}

fn write_js_project(root: &Path) {
    fs::create_dir_all(root.join("node_modules").join("pkg")).expect("create node_modules");
    fs::create_dir_all(root.join("dist")).expect("create dist");
    fs::write(root.join("package.json"), r#"{"name":"demo"}"#).expect("write package.json");
    fs::write(root.join("package-lock.json"), "{}").expect("write lockfile");
    fs::write(
        root.join("node_modules").join("pkg").join("index.js"),
        "module.exports = {};\n",
    )
    .expect("write dependency file");
    fs::write(root.join("dist").join("app.js"), "console.log('built');\n")
        .expect("write build output");
}

fn init_git_repo(dir: &Path) {
    fs::create_dir_all(dir).expect("create repo dir");
    coderlens_core::git_explorer::init_repository(dir).expect("initialize git repository");
}

fn find_directory<'a>(node: &'a Value, name: &str) -> Option<&'a Value> {
    if node.get("name").and_then(Value::as_str) == Some(name) && node.get("kind").is_some() {
        return Some(node);
    }
    for child in node.get("children")?.as_array()? {
        if child.get("type").and_then(Value::as_str) == Some("directory") {
            if let Some(found) = find_directory(child, name) {
                return Some(found);
            }
        }
    }
    None
}

#[test]
fn git_scan_json_keeps_stdout_pure_and_honors_custom_ignore() {
    let temp = tempfile::tempdir().expect("temp dir");
    let workspace = temp.path().join("workspace");
    fs::create_dir_all(&workspace).expect("workspace");
    init_git_repo(&workspace.join("alpha"));
    fs::create_dir_all(workspace.join("loose").join("deep")).expect("plain directories");
    fs::create_dir_all(workspace.join("skipme")).expect("custom ignored directory");

    let output = coderlens()
        .arg("git")
        .arg("scan")
        .arg(&workspace)
        .arg("--json")
        .arg("--ignore")
        .arg("skipme")
        .output()
        .expect("run coderlens");

    assert_success(&output);
    let progress = stderr(&output);
    assert!(
        progress.contains("Git scan:"),
        "progress must go to stderr: {progress}"
    );

    let json: Value = serde_json::from_slice(&output.stdout).expect("stdout must be pure JSON");
    assert_eq!(json["cancelled"], false);
    assert_eq!(json["stats"]["repositories"], 1);
    assert_eq!(json["stats"]["ignoredDirectories"], 1);
    assert_eq!(json["tree"]["kind"], "notRepository");

    let alpha = find_directory(&json["tree"], "alpha").expect("alpha directory");
    assert_eq!(alpha["kind"], "repository");
    let ignored = find_directory(&json["tree"], "skipme").expect("ignored directory");
    assert_eq!(ignored["kind"], "ignored");
    assert!(ignored["note"]
        .as_str()
        .is_some_and(|note| note.contains("skipme")));
    assert!(find_directory(&json["tree"], "deep").is_some());
}

#[test]
fn git_scan_text_reports_repository_tree() {
    let temp = tempfile::tempdir().expect("temp dir");
    let workspace = temp.path().join("workspace");
    fs::create_dir_all(&workspace).expect("workspace");
    init_git_repo(&workspace.join("alpha"));

    let output = coderlens()
        .arg("git")
        .arg("scan")
        .arg(&workspace)
        .output()
        .expect("run coderlens");

    assert_success(&output);
    let text = stdout(&output);
    assert!(text.contains("Repositories: 1"));
    assert!(text.contains("alpha/ [repository]"));
    assert!(stderr(&output).contains("Git scan:"));
}

#[test]
fn storage_scan_json_excludes_requested_directory() {
    let temp = tempfile::tempdir().expect("temp dir");
    let project = temp.path().join("project");
    write_js_project(&project);

    let output = coderlens()
        .arg("storage")
        .arg("scan")
        .arg(&project)
        .arg("--json")
        .arg("--exclude")
        .arg("node_modules")
        .output()
        .expect("run coderlens");

    assert_success(&output);
    assert!(stderr(&output).contains("Storage scan:"));

    let json: Value = serde_json::from_slice(&output.stdout).expect("stdout must be pure JSON");
    assert_eq!(json["cancelled"], false);
    assert_eq!(json["stats"]["ignoredDirectories"], 1);
    let artifacts = json["artifacts"].as_array().expect("artifacts array");
    assert!(artifacts
        .iter()
        .all(|artifact| artifact["name"] != "node_modules"));
    let dist = artifacts
        .iter()
        .find(|artifact| artifact["name"] == "dist")
        .expect("dist artifact");
    assert_eq!(dist["category"], "buildOutput");
    assert_eq!(dist["safety"], "potentiallyRemovable");
}

#[test]
fn storage_repo_text_summarizes_artifacts() {
    let temp = tempfile::tempdir().expect("temp dir");
    let project = temp.path().join("project");
    write_js_project(&project);

    let output = coderlens()
        .arg("storage")
        .arg("repo")
        .arg(&project)
        .output()
        .expect("run coderlens");

    assert_success(&output);
    let text = stdout(&output);
    assert!(text.contains("Artifacts found: 2"));
    assert!(text.contains("node_modules"));
    assert!(text.contains("dist"));
    assert!(text.contains("[safe to regenerate]"));
    assert!(text.contains("[potentially removable]"));
    assert!(text.contains("Total artifact bytes:"));
    assert!(!text.contains("Storage scan:"));
    assert!(stderr(&output).contains("Storage scan:"));
}

#[test]
fn cleanup_preview_is_non_destructive_and_apply_requires_yes() {
    let temp = tempfile::tempdir().expect("temp dir");
    let project = temp.path().join("project");
    write_js_project(&project);
    let artifact = project.join("node_modules");

    let preview = coderlens()
        .arg("cleanup")
        .arg("preview")
        .arg(&project)
        .arg("--path")
        .arg(&artifact)
        .arg("--json")
        .output()
        .expect("run coderlens");
    assert_success(&preview);
    assert!(stderr(&preview).contains("Cleanup:"));
    let json: Value = serde_json::from_slice(&preview.stdout).expect("preview JSON");
    assert_eq!(json["dryRun"], true);
    assert_eq!(json["removed"], 0);
    assert_eq!(json["items"][0]["status"], "wouldRemove");
    assert!(json["freedBytes"].as_u64().expect("freed bytes") > 0);
    assert!(artifact.exists());

    let refused = coderlens()
        .arg("cleanup")
        .arg("apply")
        .arg(&project)
        .arg("--path")
        .arg(&artifact)
        .output()
        .expect("run coderlens");
    assert_eq!(refused.status.code(), Some(2));
    assert!(stdout(&refused).is_empty());
    assert!(stderr(&refused).contains("--yes"));
    assert!(artifact.exists());

    let apply = coderlens()
        .arg("cleanup")
        .arg("apply")
        .arg(&project)
        .arg("--path")
        .arg(&artifact)
        .arg("--yes")
        .arg("--json")
        .output()
        .expect("run coderlens");
    assert_success(&apply);
    let json: Value = serde_json::from_slice(&apply.stdout).expect("apply JSON");
    assert_eq!(json["dryRun"], false);
    assert_eq!(json["removed"], 1);
    assert_eq!(json["failed"], 0);
    assert_eq!(json["items"][0]["status"], "removed");
    assert!(json["freedBytes"].as_u64().expect("freed bytes") > 0);
    assert!(!artifact.exists());
    assert!(project.join("dist").exists());
}

#[test]
fn cleanup_apply_skips_unsafe_paths_without_deleting_them() {
    let temp = tempfile::tempdir().expect("temp dir");
    let workspace = temp.path().join("workspace");
    fs::create_dir_all(workspace.join(".git")).expect("git metadata directory");
    let git_config = workspace.join(".git").join("config");
    fs::write(&git_config, "[core]\n").expect("write git config");
    let artifact = workspace.join("node_modules");
    fs::create_dir_all(&artifact).expect("artifact dir");
    fs::write(artifact.join("keep.js"), "keep").expect("write artifact file");
    let external = temp.path().join("external.txt");
    fs::write(&external, "keep").expect("write external file");

    let output = coderlens()
        .arg("cleanup")
        .arg("apply")
        .arg(&workspace)
        .arg("--path")
        .arg(&workspace)
        .arg("--path")
        .arg(&git_config)
        .arg("--path")
        .arg(&external)
        .arg("--yes")
        .arg("--json")
        .output()
        .expect("run coderlens");

    assert_success(&output);
    let json: Value = serde_json::from_slice(&output.stdout).expect("cleanup JSON");
    assert_eq!(json["requested"], 3);
    assert_eq!(json["removed"], 0);
    assert_eq!(json["failed"], 0);
    assert_eq!(json["skipped"], 3);
    assert_eq!(json["freedBytes"], 0);
    let items = json["items"].as_array().expect("items array");
    assert!(items.iter().all(|item| item["status"] == "skipped"));
    assert!(items.iter().any(|item| item["reason"]
        .as_str()
        .is_some_and(|reason| reason.contains("root directory"))));
    assert!(items.iter().any(|item| item["reason"]
        .as_str()
        .is_some_and(|reason| reason.contains(".git"))));
    assert!(items.iter().any(|item| item["reason"]
        .as_str()
        .is_some_and(|reason| reason.contains("outside the scanned root"))));

    assert!(workspace.exists());
    assert!(git_config.exists());
    assert!(artifact.join("keep.js").exists());
    assert!(external.exists());
}

#[test]
fn caches_clean_requires_yes_and_rejects_unknown_id() {
    let refused = coderlens()
        .arg("caches")
        .arg("clean")
        .arg("npm-cache")
        .output()
        .expect("run coderlens");
    assert_eq!(refused.status.code(), Some(2));
    assert!(stdout(&refused).is_empty());
    assert!(stderr(&refused).contains("--yes"));

    let unknown = coderlens()
        .args(["caches", "clean", "does-not-exist", "--yes", "--json"])
        .output()
        .expect("run coderlens");
    assert_eq!(unknown.status.code(), Some(1));
    assert!(stdout(&unknown).is_empty());
    let diagnostics = stderr(&unknown);
    assert!(diagnostics.contains("error:"));
    assert!(diagnostics.contains("Unknown global cache"));
}

#[test]
fn operational_failures_exit_one_with_clean_stdout() {
    let temp = tempfile::tempdir().expect("temp dir");
    let missing = temp.path().join("missing");

    let output = coderlens()
        .arg("storage")
        .arg("scan")
        .arg(&missing)
        .arg("--json")
        .output()
        .expect("run coderlens");

    assert_eq!(output.status.code(), Some(1));
    assert!(stdout(&output).is_empty());
    let diagnostics = stderr(&output);
    assert!(diagnostics.contains("error:"));
    assert!(diagnostics.contains("Cannot access"));
}

#[test]
fn usage_errors_exit_two_and_help_lists_commands() {
    let missing_required = coderlens()
        .arg("git")
        .arg("scan")
        .output()
        .expect("run coderlens");
    assert_eq!(missing_required.status.code(), Some(2));
    assert!(stdout(&missing_required).is_empty());
    assert!(stderr(&missing_required).contains("Usage:"));

    let invalid = coderlens()
        .arg("not-a-command")
        .output()
        .expect("run coderlens");
    assert_eq!(invalid.status.code(), Some(2));

    let help = coderlens().arg("--help").output().expect("run coderlens");
    assert_success(&help);
    assert!(stderr(&help).is_empty());
    let text = stdout(&help);
    assert!(text.contains("git"));
    assert!(text.contains("storage"));
    assert!(text.contains("cleanup"));
    assert!(text.contains("caches"));

    let version = coderlens()
        .arg("--version")
        .output()
        .expect("run coderlens");
    assert_success(&version);
    assert_eq!(
        stdout(&version).trim(),
        format!("coderlens {}", env!("CARGO_PKG_VERSION"))
    );
}
