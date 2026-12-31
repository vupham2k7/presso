import { CircleNotch, DownloadSimple, WarningCircle } from "@phosphor-icons/react";
import type { I18nStrings } from "../i18n";

interface FfmpegSetupBannerProps {
  t: I18nStrings;
  isInstalling: boolean;
  onInstall: () => void;
}

export function FfmpegSetupBanner({
  t,
  isInstalling,
  onInstall,
}: FfmpegSetupBannerProps) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-b text-[13px]"
      style={{
        backgroundColor: "var(--state-warning-bg)",
        borderColor: "var(--divider-subtle)",
        color: "var(--ink-primary)",
      }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <WarningCircle
          size={16}
          weight="fill"
          style={{ color: "var(--state-warning)", flexShrink: 0 }}
        />
        <span className="truncate">{t.ffmpegBannerTitle}</span>
      </div>
      <button
        type="button"
        className="btn btn-primary shrink-0"
        onClick={onInstall}
        disabled={isInstalling}
      >
        {isInstalling ? (
          <CircleNotch size={16} className="animate-spin" />
        ) : (
          <DownloadSimple size={16} />
        )}
        <span>{isInstalling ? t.installing : t.installFfmpeg}</span>
      </button>
    </div>
  );
}
