import * as AlertDialog from "@radix-ui/react-alert-dialog";
import type { I18nStrings } from "../i18n";

interface ConfirmOverwriteDialogProps {
  open: boolean;
  t: I18nStrings;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export function ConfirmOverwriteDialog({
  open,
  t,
  onOpenChange,
  onConfirm,
}: ConfirmOverwriteDialogProps) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay
          className="fixed inset-0 z-50"
          style={{ backgroundColor: "rgba(0,0,0,0.45)" }}
        />
        <AlertDialog.Content
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[380px] p-5 rounded-[14px] border z-50"
          style={{
            backgroundColor: "var(--surface-card)",
            borderColor: "var(--border-strong)",
            boxShadow: "var(--shadow-popover)",
          }}
        >
          <AlertDialog.Title className="text-[15px] font-semibold mb-1.5" style={{ color: "var(--text-primary)" }}>
            {t.overwriteTitle}
          </AlertDialog.Title>
          <AlertDialog.Description className="text-[13px] mb-5" style={{ color: "var(--text-secondary)" }}>
            {t.overwriteDesc}
          </AlertDialog.Description>
          <div className="flex justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <button type="button" className="adw-btn">
                {t.keepSafe}
              </button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <button type="button" className="adw-btn adw-btn-danger" onClick={onConfirm}>
                {t.overwriteConfirm}
              </button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
