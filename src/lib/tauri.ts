import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import type { Progress, ScanOptions, ScanResult } from "@/types";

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

export function openInExplorer(path: string): Promise<void> {
  return invoke<void>("open_in_explorer", { path });
}

export function openInVscode(path: string): Promise<void> {
  return invoke<void>("open_in_vscode", { path });
}

export function openTerminal(path: string): Promise<void> {
  return invoke<void>("open_terminal", { path });
}

export function openUrl(url: string): Promise<void> {
  return invoke<void>("open_url", { url });
}

export function initGit(path: string): Promise<void> {
  return invoke<void>("init_git", { path });
}

export function listenScanProgress(
  handler: (progress: Progress) => void,
): Promise<UnlistenFn> {
  return listen<Progress>("scan-progress", (event) => handler(event.payload));
}

export async function pickDirectory(
  defaultPath?: string,
): Promise<string | null> {
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Select root directory",
    defaultPath,
  });
  return typeof selected === "string" ? selected : null;
}
