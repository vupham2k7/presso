import { CheckCircle, FolderOpen, Info, WarningCircle, X } from "@phosphor-icons/react";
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
  onReveal: (path: string) => void;
  onDismiss: () => void;
}

export function ToastOverlay({
  toast,
  t,
  onReveal,
  onDismiss,
}: ToastOverlayProps) {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="toast-surface fixed bottom-4 left-1/2 flex items-center gap-3 px-4 py-3 rounded-[12px] border z-50 max-w-[calc(100%-32px)]"
      style={{
        backgroundColor: "var(--popover-bg)",
        borderColor: "var(--divider-subtle)",
        boxShadow: "var(--shadow-popover)",
        color: "var(--ink-primary)",
      }}
    >
      {toast.kind === "success" ? (
        <CheckCircle
          size={16}
          weight="fill"
          style={{ color: "var(--state-saved)", flexShrink: 0 }}
        />
      ) : toast.kind === "error" ? (
        <WarningCircle
          size={16}
          weight="fill"
          style={{ color: "var(--state-danger)", flexShrink: 0 }}
        />
      ) : (
        <Info
          size={16}
          style={{ color: "var(--ink-secondary)", flexShrink: 0 }}
        />
      )}

      <span className="text-[13px] truncate">{toast.text}</span>

      {toast.revealPath && (
        <button
          type="button"
          className="btn shrink-0"
          onClick={() => {
            onReveal(toast.revealPath!);
            onDismiss();
          }}
        >
          <FolderOpen size={16} />
          <span>{t.openFolder}</span>
        </button>
      )}

      <button
        type="button"
        onClick={onDismiss}
        className="flex size-6 items-center justify-center rounded-[4px] border-0 bg-transparent cursor-pointer shrink-0"
        style={{ color: "var(--ink-muted)" }}
        aria-label={t.dismissLabel}
      >
        <X size={16} />
      </button>
    </div>
  );
}
