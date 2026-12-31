import * as Popover from "@radix-ui/react-popover";
import {
  Cpu,
  Crop,
  FolderPlus,
  Moon,
  Plus,
  RefreshCw,
  Scissors,
  Settings,
  Shrink,
  Sun,
  Trash2,
  Zap,
} from "lucide-react";
import type { I18nStrings, Lang } from "../i18n";
import type { HwCapabilities, ToolMode } from "../types";

interface HeaderBarProps {
  lang: Lang;
  theme: "light" | "dark";
  mode: ToolMode;
  queueCount: number;
  isProcessing: boolean;
  hw: HwCapabilities;
  t: I18nStrings;
  onModeChange: (mode: ToolMode) => void;
  onAddFiles: () => void;
  onAddFolder: () => void;
  onClearQueue: () => void;
  onThemeToggle: () => void;
  onLangChange: (lang: Lang) => void;
  onInstallFfmpeg: () => void;
  isInstallingFfmpeg: boolean;
}

const MODES: { id: ToolMode; icon: typeof Shrink; labelKey: keyof I18nStrings }[] = [
  { id: "compress", icon: Shrink, labelKey: "tabCompress" },
  { id: "resize_crop", icon: Crop, labelKey: "tabResizeCrop" },
  { id: "trim_audio", icon: Scissors, labelKey: "tabTrimAudio" },
  { id: "convert", icon: RefreshCw, labelKey: "tabConvert" },
];

export function HeaderBar({
  lang,
  theme,
  mode,
  queueCount,
  isProcessing,
  hw,
  t,
  onModeChange,
  onAddFiles,
  onAddFolder,
  onClearQueue,
  onThemeToggle,
  onLangChange,
  onInstallFfmpeg,
  isInstallingFfmpeg,
}: HeaderBarProps) {
  const hasGpu = hw.nvenc || hw.qsv || hw.amf;

  return (
    <header
      className="flex h-[52px] shrink-0 items-center justify-between border-b px-3 gap-3"
      style={{
        backgroundColor: "var(--surface-header)",
        borderColor: "var(--border-hairline)",
      }}
    >
      {/* Left: Brand & Queue Actions */}
      <div className="flex items-center gap-2 min-w-[240px]">
        <div className="flex items-center gap-2 pr-2">
          <div
            className="flex size-7 items-center justify-center rounded-[7px]"
            style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
          >
            <Shrink size={15} strokeWidth={2} />
          </div>
          <span className="text-[14px] font-semibold tracking-tight" style={{ color: "var(--text-primary)" }}>
            {t.appName}
          </span>
        </div>

        <button
          type="button"
          className="adw-btn"
          onClick={onAddFiles}
          disabled={isProcessing}
          aria-label={t.addFiles}
        >
          <Plus size={15} strokeWidth={1.75} />
          <span>{t.addFiles}</span>
        </button>

        <button
          type="button"
          className="adw-btn adw-btn-ghost px-2"
          onClick={onAddFolder}
          disabled={isProcessing}
          aria-label={t.addFolder}
          title={t.addFolder}
        >
          <FolderPlus size={16} strokeWidth={1.5} />
        </button>

        {queueCount > 0 && (
          <button
            type="button"
            className="adw-btn adw-btn-ghost px-2"
            onClick={onClearQueue}
            disabled={isProcessing}
            aria-label={t.clearQueue}
            title={t.clearQueue}
          >
            <Trash2 size={15} strokeWidth={1.5} />
          </button>
        )}
      </div>

      {/* Center: GNOME ViewSwitcher */}
      <nav
        aria-label="Tools"
        className="flex items-center p-1 rounded-[10px] border gap-1"
        style={{
          backgroundColor: "var(--surface-input)",
          borderColor: "var(--border-hairline)",
        }}
      >
        {MODES.map(({ id, icon: Icon, labelKey }) => {
          const active = mode === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onModeChange(id)}
              className="flex items-center gap-1.5 h-[28px] px-3 rounded-[7px] text-[12.5px] font-medium cursor-pointer"
              style={{
                backgroundColor: active ? "var(--surface-card)" : "transparent",
                color: active ? "var(--text-primary)" : "var(--text-secondary)",
                boxShadow: active ? "var(--shadow-card)" : "none",
                border: active ? "1px solid var(--border-hairline)" : "1px solid transparent",
                transition: "background-color 140ms var(--ease-ui), color 140ms var(--ease-ui)",
              }}
            >
              <Icon size={14} strokeWidth={1.6} />
              <span>{t[labelKey]}</span>
            </button>
          );
        })}
      </nav>

      {/* Right: Hardware Status, Theme, Settings */}
      <div className="flex items-center justify-end gap-1.5 min-w-[240px]">
        <div
          className="hidden xl:flex items-center gap-1.5 h-[26px] px-2.5 rounded-[6px] text-[11.5px] font-mono tabular-nums border"
          style={{
            backgroundColor: hasGpu ? "var(--accent-soft)" : "var(--surface-raised)",
            color: hasGpu ? "var(--accent)" : "var(--text-muted)",
            borderColor: "var(--border-hairline)",
          }}
        >
          {hasGpu ? <Zap size={12} strokeWidth={2} /> : <Cpu size={12} strokeWidth={1.75} />}
          <span>{hw.ffmpegAvailable ? hw.recommendedEncoder : t.cpuOnly}</span>
        </div>

        <button
          type="button"
          className="adw-btn adw-btn-ghost size-8 p-0"
          onClick={onThemeToggle}
          aria-label={t.theme}
          title={theme === "dark" ? t.light : t.dark}
        >
          {theme === "dark" ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
        </button>

        <Popover.Root>
          <Popover.Trigger asChild>
            <button
              type="button"
              className="adw-btn adw-btn-ghost size-8 p-0"
              aria-label={t.settings}
              title={t.settings}
            >
              <Settings size={16} strokeWidth={1.5} />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              align="end"
              sideOffset={6}
              className="w-[260px] p-3 rounded-[12px] border z-50"
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--border-strong)",
                boxShadow: "var(--shadow-popover)",
              }}
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-medium" style={{ color: "var(--text-secondary)" }}>
                    {t.language}
                  </span>
                  <div
                    className="flex p-0.5 rounded-[7px] border"
                    style={{ backgroundColor: "var(--surface-input)", borderColor: "var(--border-hairline)" }}
                  >
                    {(["en", "vi"] as const).map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => onLangChange(code)}
                        className="px-2.5 h-[24px] rounded-[5px] text-[12px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: lang === code ? "var(--surface-card)" : "transparent",
                          color: lang === code ? "var(--text-primary)" : "var(--text-muted)",
                        }}
                      >
                        {code === "en" ? "EN" : "VI"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-t pt-2.5 flex flex-col gap-2" style={{ borderColor: "var(--border-hairline)" }}>
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-medium" style={{ color: "var(--text-secondary)" }}>
                      FFmpeg
                    </span>
                    <span
                      className="text-[11.5px] font-mono"
                      style={{ color: hw.ffmpegAvailable ? "var(--semantic-saved)" : "var(--semantic-warn)" }}
                    >
                      {hw.ffmpegAvailable ? t.ffmpegReady : t.ffmpegMissing}
                    </span>
                  </div>
                  {!hw.ffmpegAvailable && (
                    <button
                      type="button"
                      className="adw-btn adw-btn-primary w-full"
                      onClick={onInstallFfmpeg}
                      disabled={isInstallingFfmpeg}
                    >
                      {isInstallingFfmpeg ? t.installing : t.installFfmpeg}
                    </button>
                  )}
                </div>
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
    </header>
  );
}
