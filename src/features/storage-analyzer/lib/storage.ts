import type {
  Artifact,
  ArtifactCategory,
  CleanupSafety,
  Confidence,
  Ecosystem,
} from "@/features/storage-analyzer/types";

export const CATEGORY_LABELS: Record<ArtifactCategory, string> = {
  dependencies: "Dependencies",
  buildOutput: "Build output",
  cache: "Cache",
  coverage: "Coverage",
  logs: "Logs / runtime",
  temp: "Temporary",
  generated: "Generated",
};

export const ECOSYSTEM_LABELS: Record<Ecosystem, string> = {
  javaScript: "JavaScript / TypeScript",
  python: "Python",
  java: "Java / Kotlin",
  dotNet: ".NET",
  rust: "Rust",
  go: "Go",
  unity: "Unity",
  unreal: "Unreal Engine",
  mobile: "Mobile",
  native: "C/C++ / Native build tools",
  infrastructure: "Infrastructure / DevOps",
  swift: "Swift",
  php: "PHP",
  ruby: "Ruby",
  general: "General",
};

export const ECOSYSTEM_SHORT_LABELS: Record<Ecosystem, string> = {
  javaScript: "JS/TS",
  python: "Python",
  java: "Java",
  dotNet: ".NET",
  rust: "Rust",
  go: "Go",
  unity: "Unity",
  unreal: "Unreal",
  mobile: "Mobile",
  native: "Native",
  infrastructure: "Infra",
  swift: "Swift",
  php: "PHP",
  ruby: "Ruby",
  general: "General",
};

export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  low: "Low confidence",
  medium: "Medium confidence",
  high: "High confidence",
};

export interface SafetyMeta {
  label: string;
  description: string;
  badgeClass: string;
  dotClass: string;
}

export const SAFETY_META: Record<CleanupSafety, SafetyMeta> = {
  safeToRegenerate: {
    label: "Safe to regenerate",
    description:
      "Generated automatically by package managers or build tools and recreated on demand.",
    badgeClass:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
    dotClass: "bg-emerald-500",
  },
  potentiallyRemovable: {
    label: "Potentially removable",
    description:
      "Usually generated output, but confirm it is not a distributable or hand-edited content.",
    badgeClass:
      "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400",
    dotClass: "bg-sky-500",
  },
  requiresCaution: {
    label: "Requires caution",
    description:
      "May include user settings, local data or ambiguous generated content. Review before removing.",
    badgeClass:
      "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    dotClass: "bg-amber-500",
  },
  doNotRecommend: {
    label: "Do not remove",
    description:
      "Protected source, configuration or runtime data. Cleanup is disabled for this item.",
    badgeClass:
      "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400",
    dotClass: "bg-red-500",
  },
};

export function isSelectable(artifact: Artifact): boolean {
  return artifact.safety !== "doNotRecommend";
}

export function confidenceClass(confidence: Confidence): string {
  switch (confidence) {
    case "high":
      return "text-emerald-700 dark:text-emerald-400";
    case "medium":
      return "text-sky-700 dark:text-sky-400";
    case "low":
      return "text-amber-700 dark:text-amber-300";
  }
}

export interface ArtifactTreeNode {
  name: string;
  key: string;
  sizeBytes: number;
  artifactCount: number;
  artifact?: Artifact;
  children: ArtifactTreeNode[];
}

function normalize(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "");
}

export function buildArtifactTree(
  root: string,
  artifacts: Artifact[],
): ArtifactTreeNode {
  const rootKey = normalize(root);
  const tree: ArtifactTreeNode = {
    name: rootKey.split("/").pop() || root,
    key: rootKey,
    sizeBytes: 0,
    artifactCount: 0,
    children: [],
  };

  for (const artifact of artifacts) {
    const normalized = normalize(artifact.path);
    const relative =
      normalized === rootKey
        ? normalized.split("/").pop() || artifact.name
        : normalized.startsWith(`${rootKey}/`)
          ? normalized.slice(rootKey.length + 1)
          : normalized;
    const parts = relative.split("/").filter(Boolean);
    if (parts.length === 0) continue;

    let node = tree;
    for (let index = 0; index < parts.length - 1; index += 1) {
      const part = parts[index] ?? "";
      const key = `${rootKey}/${parts.slice(0, index + 1).join("/")}`;
      let child = node.children.find((entry) => entry.key === key);
      if (!child) {
        child = {
          name: part,
          key,
          sizeBytes: 0,
          artifactCount: 0,
          children: [],
        };
        node.children.push(child);
      }
      node = child;
    }

    node.children.push({
      name: artifact.name,
      key: artifact.path,
      sizeBytes: artifact.sizeBytes,
      artifactCount: 1,
      artifact,
      children: [],
    });
  }

  const finalize = (node: ArtifactTreeNode): void => {
    node.children.sort((a, b) => {
      const aDir = a.artifact ? 1 : 0;
      const bDir = b.artifact ? 1 : 0;
      if (aDir !== bDir) return aDir - bDir;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
    for (const child of node.children) {
      finalize(child);
      node.sizeBytes += child.sizeBytes;
      node.artifactCount += child.artifactCount;
    }
  };
  finalize(tree);
  return tree;
}

export function collectTreeKeys(node: ArtifactTreeNode): string[] {
  const keys: string[] = [];
  for (const child of node.children) {
    if (!child.artifact) {
      keys.push(child.key);
      keys.push(...collectTreeKeys(child));
    }
  }
  return keys;
}
