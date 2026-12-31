import { Download, Loader2 } from "lucide-react";
import type { I18nStrings } from "../i18n";

interface FfmpegSetupBannerProps {
  t: I18nStrings;
  isInstalling: boolean;
  onInstall: () => void;
}

export function FfmpegSetupBanner({ t, isInstalling, onInstall }: FfmpegSetupBannerProps) {
  return (
    <div
      className="flex items-center justify-between gap-4 px-4 py-2 border-b text-[12.5px]"
      style={{
        backgroundColor: "var(--semantic-warn-soft)",
        borderColor: "var(--border-hairline)",
        color: "var(--text-primary)",
      }}
    >
      <div className="min-w-0">
        <span className="font-medium">{t.ffmpegBannerTitle}. </span>
        <span style={{ color: "var(--text-secondary)" }}>{t.ffmpegBannerDesc}</span>
      </div>
      <button
        type="button"
        className="adw-btn adw-btn-primary h-[28px] shrink-0 text-[12px]"
        onClick={onInstall}
        disabled={isInstalling}
      >
        {isInstalling ? (
          <Loader2 size={13} className="animate-spin" />
        ) : (
          <Download size={13} strokeWidth={1.75} />
        )}
        <span>{isInstalling ? t.installing : t.installFfmpeg}</span>
      </button>
    </div>
  );
}
