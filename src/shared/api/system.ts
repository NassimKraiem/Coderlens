import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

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
