import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function resolveMediaSrc(path: string): string {
  if (!path) return "";
  if (
    path.startsWith("blob:") ||
    path.startsWith("data:") ||
    path.startsWith("http://") ||
    path.startsWith("https://") ||
    !isTauriRuntime()
  ) {
    return path;
  }
  return convertFileSrc(path);
}

export async function revealInExplorer(path: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  await invoke("reveal_in_explorer", { path });
  return true;
}

export async function openWithDefaultApp(path: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  await invoke("open_with_default_app", { path });
  return true;
}

export async function openParentFolder(path: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  await invoke("open_parent_folder", { path });
  return true;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function minimizeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().minimize();
}

export async function toggleMaximizeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().toggleMaximize();
}

export async function closeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().close();
}

export async function getWindowMaximized(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    return await getCurrentWindow().isMaximized();
  } catch {
    return false;
  }
}

export function subscribeWindowMaximized(cb: (maximized: boolean) => void): () => void {
  if (!isTauriRuntime()) return () => {};
  const win = getCurrentWindow();
  let unlistenFn: (() => void) | null = null;
  let cancelled = false;
  win
    .onResized(async () => {
      try {
        const maximized = await win.isMaximized();
        if (!cancelled) cb(maximized);
      } catch {
        // ignore resize query failures
      }
    })
    .then((fn) => {
      if (cancelled) fn();
      else unlistenFn = fn;
    })
    .catch(() => {});
  return () => {
    cancelled = true;
    if (unlistenFn) unlistenFn();
  };
}
