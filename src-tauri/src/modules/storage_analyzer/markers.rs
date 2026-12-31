use std::collections::HashSet;
use std::path::Path;

/// Project-level marker information accumulated while walking down a directory
/// tree. Descendants inherit their ancestors' context so artifacts inside a
/// project (for example `packages/app/dist`) can be classified without
/// re-reading every manifest at each level.
#[derive(Debug, Clone, Default)]
pub struct ProjectContext {
    files: HashSet<String>,
    unity: bool,
    xcode: bool,
    pub project_path: Option<String>,
}

impl ProjectContext {
    /// Incorporates the direct children of `dir`. Returns `true` when the
    /// directory itself looks like a project root.
    pub fn observe_directory(
        &mut self,
        dir: &Path,
        file_names: &[String],
        dir_names: &[String],
    ) -> bool {
        let mut local_marker = false;
        let mut local_dirs = HashSet::new();
        for name in dir_names {
            local_dirs.insert(name.to_lowercase());
        }

        for name in file_names {
            let lower = name.to_lowercase();
            if is_marker_file(&lower) {
                local_marker = true;
            }
            self.files.insert(lower);
        }

        if local_dirs.contains("projectsettings") && local_dirs.contains("assets") {
            self.unity = true;
            local_marker = true;
        }
        if local_dirs.iter().any(|name| name.ends_with(".xcodeproj")) {
            self.xcode = true;
            local_marker = true;
        }

        if local_marker {
            self.project_path = Some(dir.to_string_lossy().into_owned());
        }
        local_marker
    }

    pub fn has_file(&self, name: &str) -> bool {
        self.files.contains(&name.to_lowercase())
    }

    pub fn has_any_file(&self, names: &[&str]) -> bool {
        names.iter().any(|name| self.has_file(name))
    }

    pub fn has_file_extension(&self, extension: &str) -> bool {
        let suffix = extension.to_lowercase();
        self.files.iter().any(|name| name.ends_with(&suffix))
    }

    pub fn has_javascript(&self) -> bool {
        self.has_any_file(&[
            "package.json",
            "package-lock.json",
            "yarn.lock",
            "pnpm-lock.yaml",
            "tsconfig.json",
        ])
    }

    pub fn has_python(&self) -> bool {
        self.has_any_file(&[
            "pyproject.toml",
            "requirements.txt",
            "requirements-dev.txt",
            "pipfile",
            "setup.py",
            "setup.cfg",
        ])
    }

    pub fn has_gradle(&self) -> bool {
        self.has_any_file(&[
            "build.gradle",
            "build.gradle.kts",
            "settings.gradle",
            "settings.gradle.kts",
            "gradlew",
            "gradlew.bat",
        ])
    }

    pub fn has_maven(&self) -> bool {
        self.has_file("pom.xml")
    }

    pub fn has_dotnet(&self) -> bool {
        self.has_file_extension(".csproj")
            || self.has_file_extension(".sln")
            || self.has_file_extension(".fsproj")
            || self.has_file_extension(".vbproj")
    }

    pub fn has_rust(&self) -> bool {
        self.has_any_file(&["cargo.toml", "cargo.lock"])
    }

    pub fn has_go(&self) -> bool {
        self.has_any_file(&["go.mod", "go.sum"])
    }

    pub fn is_unity(&self) -> bool {
        self.unity
    }

    pub fn is_unreal(&self) -> bool {
        self.has_file_extension(".uproject")
    }

    pub fn is_xcode(&self) -> bool {
        self.xcode || self.has_file("podfile")
    }

    pub fn has_bazel(&self) -> bool {
        self.has_any_file(&[
            "workspace",
            "workspace.bazel",
            "module.bazel",
            "build.bazel",
        ])
    }

    pub fn has_cmake(&self) -> bool {
        self.has_file("cmakelists.txt")
    }

    pub fn has_conan(&self) -> bool {
        self.has_any_file(&["conanfile.txt", "conanfile.py"])
    }

    pub fn has_terraform(&self) -> bool {
        self.has_file_extension(".tf") || self.has_file(".terraform.lock.hcl")
    }

    pub fn has_dart(&self) -> bool {
        self.has_any_file(&["pubspec.yaml", "pubspec.lock", "pubspec_overrides.yaml"])
    }

    pub fn has_swift(&self) -> bool {
        self.has_any_file(&["package.swift", "package.resolved"])
    }
}

fn is_marker_file(lower_name: &str) -> bool {
    matches!(
        lower_name,
        "package.json"
            | "package-lock.json"
            | "yarn.lock"
            | "pnpm-lock.yaml"
            | "tsconfig.json"
            | "pyproject.toml"
            | "requirements.txt"
            | "requirements-dev.txt"
            | "pipfile"
            | "setup.py"
            | "setup.cfg"
            | "cargo.toml"
            | "cargo.lock"
            | "go.mod"
            | "go.sum"
            | "pom.xml"
            | "build.gradle"
            | "build.gradle.kts"
            | "settings.gradle"
            | "settings.gradle.kts"
            | "gradlew"
            | "gradlew.bat"
            | "podfile"
            | "workspace"
            | "workspace.bazel"
            | "module.bazel"
            | "build.bazel"
            | "cmakelists.txt"
            | "conanfile.txt"
            | "conanfile.py"
            | "pubspec.yaml"
            | "pubspec.lock"
            | "pubspec_overrides.yaml"
            | "package.swift"
            | "package.resolved"
            | ".terraform.lock.hcl"
    ) || lower_name.ends_with(".uproject")
        || lower_name.ends_with(".csproj")
        || lower_name.ends_with(".sln")
        || lower_name.ends_with(".fsproj")
        || lower_name.ends_with(".vbproj")
        || lower_name.ends_with(".tf")
}
