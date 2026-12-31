import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Progress, ScanOptions, ScanResult } from "@/features/git-explorer/types";

export function scanDirectory(
  root: string,
  options: ScanOptions,
): Promise<ScanResult> {
  return invoke<ScanResult>("scan_directory", { root, options });
}

export function cancelScan(): Promise<void> {
  return invoke<void>("cancel_scan");
}

export function getDefaultIgnoredDirs(): Promise<string[]> {
  return invoke<string[]>("get_default_ignored_dirs");
}

export function initGit(path: string): Promise<void> {
  return invoke<void>("init_git", { path });
}

export function listenScanProgress(
  handler: (progress: Progress) => void,
): Promise<UnlistenFn> {
  return listen<Progress>("scan-progress", (event) => handler(event.payload));
}
