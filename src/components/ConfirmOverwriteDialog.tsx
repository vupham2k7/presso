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
          style={{ backgroundColor: "var(--overlay-scrim)" }}
        />
        <AlertDialog.Content
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-32px)] max-w-[384px] p-6 rounded-[12px] border z-50"
          style={{
            backgroundColor: "var(--popover-bg)",
            borderColor: "var(--divider-subtle)",
            boxShadow: "var(--shadow-popover)",
          }}
        >
          <AlertDialog.Title
            className="text-[16px] font-medium mb-2"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.overwriteTitle}
          </AlertDialog.Title>
          <AlertDialog.Description
            className="text-[13px] mb-6"
            style={{ color: "var(--ink-secondary)" }}
          >
            {t.overwriteDesc}
          </AlertDialog.Description>
          <div className="flex justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <button type="button" className="btn">
                {t.keepSafe}
              </button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <button type="button" className="btn btn-danger" onClick={onConfirm}>
                {t.overwriteConfirm}
              </button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
