import { invoke } from "@tauri-apps/api/core";
import { FolderOpen, X } from "lucide-react";
import type { I18nStrings } from "../i18n";

export interface ToastMessage {
  id: string;
  text: string;
  kind: "info" | "success" | "error";
  revealPath?: string;
}

interface ToastOverlayProps {
  toast: ToastMessage | null;
  t: I18nStrings;
  onDismiss: () => void;
}

export function ToastOverlay({ toast, t, onDismiss }: ToastOverlayProps) {
  if (!toast) return null;

  return (
    <div
      className="adw-toast fixed bottom-5 left-1/2 flex items-center gap-3 px-4 py-2.5 rounded-[12px] border z-50"
      style={{
        backgroundColor: "var(--surface-card)",
        borderColor: "var(--border-strong)",
        boxShadow: "var(--shadow-popover)",
        color: "var(--text-primary)",
      }}
    >
      <span className="text-[13px] font-medium">{toast.text}</span>
      {toast.revealPath && (
        <button
          type="button"
          className="adw-btn h-[26px] px-2.5 text-[12px]"
          onClick={() => {
            invoke("reveal_in_explorer", { path: toast.revealPath });
            onDismiss();
          }}
        >
          <FolderOpen size={13} strokeWidth={1.5} />
          <span>{t.openFolder}</span>
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        className="p-0.5 cursor-pointer"
        style={{ color: "var(--text-muted)" }}
        aria-label="Dismiss"
      >
        <X size={14} />
      </button>
    </div>
  );
}
