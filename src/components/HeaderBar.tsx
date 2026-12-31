import {
  ArrowsClockwise,
  ArrowsInSimple,
  CopySimple,
  Cpu,
  Crop,
  FolderPlus,
  Gear,
  Lightning,
  Minus,
  Moon,
  Plus,
  Scissors,
  Square,
  Sun,
  Trash,
  X,
} from "@phosphor-icons/react";
import * as Popover from "@radix-ui/react-popover";
import * as Switch from "@radix-ui/react-switch";
import { useEffect, useState, type MouseEvent } from "react";
import type { I18nStrings, Lang } from "../i18n";
import type { HwCapabilities, ToolMode } from "../types";
import {
  closeWindow,
  getWindowMaximized,
  minimizeWindow,
  subscribeWindowMaximized,
  toggleMaximizeWindow,
} from "../utils/tauri";
import { BrandMark } from "./BrandMark";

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
  contextMenuEnabled: boolean;
  onToggleContextMenu: (enabled: boolean) => void;
}

const MODES: { id: ToolMode; icon: typeof ArrowsInSimple; labelKey: keyof I18nStrings }[] = [
  { id: "compress", icon: ArrowsInSimple, labelKey: "tabCompress" },
  { id: "resize_crop", icon: Crop, labelKey: "tabResizeCrop" },
  { id: "trim_audio", icon: Scissors, labelKey: "tabTrimAudio" },
  { id: "convert", icon: ArrowsClockwise, labelKey: "tabConvert" },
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
  contextMenuEnabled,
  onToggleContextMenu,
}: HeaderBarProps) {
  const hasGpu = hw.nvenc || hw.qsv || hw.amf;
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    getWindowMaximized().then(setIsMaximized);
    return subscribeWindowMaximized(setIsMaximized);
  }, []);

  const handleHeaderDoubleClick = (e: MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button, a, input, select, nav")) return;
    toggleMaximizeWindow();
  };

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={handleHeaderDoubleClick}
      className="flex h-12 shrink-0 items-center justify-between border-b pl-3 sm:pl-4 pr-3 sm:pr-0 gap-2 sm:gap-4"
      style={{
        backgroundColor: "var(--chrome-bg)",
        borderColor: "var(--divider-subtle)",
      }}
    >
      {/* Left: Brand and queue actions */}
      <div data-tauri-drag-region className="flex items-center gap-2 shrink-0">
        <div
          data-tauri-drag-region
          className="flex items-center gap-2 pr-2"
          style={{ color: "var(--ink-primary)" }}
        >
          <BrandMark size={18} />
          <span
            data-tauri-drag-region
            className="text-[13px] font-medium hidden sm:inline"
          >
            {t.appName}
          </span>
        </div>

        <button
          type="button"
          className="btn"
          onClick={onAddFiles}
          disabled={isProcessing}
          aria-label={t.addFiles}
          title={t.addFiles}
        >
          <Plus size={16} />
          <span className="hidden md:inline">{t.addFiles}</span>
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-icon hidden sm:inline-flex"
          onClick={onAddFolder}
          disabled={isProcessing}
          aria-label={t.addFolder}
          title={t.addFolder}
        >
          <FolderPlus size={16} />
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-icon hidden sm:inline-flex"
          onClick={onClearQueue}
          disabled={isProcessing || queueCount === 0}
          aria-label={t.clearQueue}
          title={t.clearQueue}
        >
          <Trash size={16} />
        </button>
      </div>

      {/* Center: Concentric segmented mode switcher (outer 8px, padding 4px, inner 4px) */}
      <nav
        aria-label="Tools"
        className="flex items-center p-1 rounded-[8px] border gap-1 min-w-0"
        style={{
          backgroundColor: "var(--field-bg)",
          borderColor: "var(--divider-subtle)",
        }}
      >
        {MODES.map(({ id, icon: Icon, labelKey }) => {
          const active = mode === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onModeChange(id)}
              aria-pressed={active}
              aria-label={t[labelKey]}
              title={t[labelKey]}
              className="flex items-center justify-center gap-2 h-7 px-2 md:px-3 rounded-[4px] text-[13px] font-medium cursor-pointer whitespace-nowrap shrink-0"
              style={{
                backgroundColor: active ? "var(--control-bg)" : "transparent",
                color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
                boxShadow: active ? "var(--shadow-control)" : "none",
                border: active ? "1px solid var(--divider-subtle)" : "1px solid transparent",
                transition: "background-color 140ms var(--ease-out), color 140ms var(--ease-out)",
              }}
            >
              <Icon size={16} weight={active ? "fill" : "regular"} />
              <span className="hidden lg:inline">{t[labelKey]}</span>
            </button>
          );
        })}
      </nav>

      {/* Right: Hardware status, theme toggle, settings, custom window controls */}
      <div data-tauri-drag-region className="flex items-center justify-end shrink-0">
        <div
          data-tauri-drag-region
          className="flex items-center gap-1 sm:gap-2 sm:pr-2"
        >
          <div
            data-tauri-drag-region
            className="hidden xl:flex items-center gap-2 px-2 text-[12px] tabular-nums"
            style={{
              color: hasGpu ? "var(--action-subtle-ink)" : "var(--ink-muted)",
            }}
          >
            {hasGpu ? <Lightning size={16} weight="fill" /> : <Cpu size={16} />}
            <span>{hw.ffmpegAvailable ? hw.recommendedEncoder : t.cpuOnly}</span>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onThemeToggle}
            aria-label={theme === "dark" ? t.light : t.dark}
            title={theme === "dark" ? t.light : t.dark}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <Popover.Root>
            <Popover.Trigger asChild>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                aria-label={t.settings}
                title={t.settings}
              >
                <Gear size={16} />
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
              align="end"
              sideOffset={8}
              className="popover-surface w-72 p-4 z-50"
            >
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px]" style={{ color: "var(--ink-secondary)" }}>
                      {t.language}
                    </span>
                    <div
                      className="flex p-1 rounded-[8px] border gap-1"
                      style={{
                        backgroundColor: "var(--field-bg)",
                        borderColor: "var(--divider-subtle)",
                      }}
                    >
                      {(["en", "vi"] as const).map((code) => {
                        const selected = lang === code;
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => onLangChange(code)}
                            aria-pressed={selected}
                            className="px-2 h-6 rounded-[4px] text-[12px] font-medium cursor-pointer"
                            style={{
                              backgroundColor: selected ? "var(--control-bg)" : "transparent",
                              color: selected ? "var(--ink-primary)" : "var(--ink-muted)",
                              boxShadow: selected ? "var(--shadow-control)" : "none",
                            }}
                          >
                            {code === "en" ? "EN" : "VI"}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div
                    className="border-t pt-3 flex items-center justify-between gap-3"
                    style={{ borderColor: "var(--divider-subtle)" }}
                  >
                    <div className="flex flex-col gap-1 min-w-0">
                      <label htmlFor="explorer-menu-switch" className="text-[13px] cursor-pointer">
                        {t.explorerMenu}
                      </label>
                      <span className="text-[12px]" style={{ color: "var(--ink-muted)" }}>
                        {t.explorerMenuHint}
                      </span>
                    </div>
                    <Switch.Root
                      id="explorer-menu-switch"
                      className="switch"
                      checked={contextMenuEnabled}
                      onCheckedChange={onToggleContextMenu}
                    >
                      <Switch.Thumb className="switch-thumb" />
                    </Switch.Root>
                  </div>

                  <div
                    className="border-t pt-3 flex flex-col gap-3"
                    style={{ borderColor: "var(--divider-subtle)" }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[13px]" style={{ color: "var(--ink-secondary)" }}>
                        FFmpeg
                      </span>
                      <span
                        className="text-[12px]"
                        style={{
                          color: hw.ffmpegAvailable ? "var(--state-saved)" : "var(--state-warning)",
                        }}
                      >
                        {hw.ffmpegAvailable ? t.ffmpegReady : t.ffmpegMissing}
                      </span>
                    </div>
                    {!hw.ffmpegAvailable && (
                      <button
                        type="button"
                        className="btn btn-primary w-full"
                        onClick={onInstallFfmpeg}
                        disabled={isInstallingFfmpeg}
                      >
                        {isInstallingFfmpeg ? t.installing : t.installFfmpeg}
                      </button>
                    )}
                  </div>

                  <div className="sm:hidden border-t pt-3 flex gap-2" style={{ borderColor: "var(--divider-subtle)" }}>
                    <button
                      type="button"
                      className="btn flex-1"
                      onClick={onAddFolder}
                      disabled={isProcessing}
                    >
                      <FolderPlus size={16} />
                      <span>{t.addFolder}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon"
                      onClick={onClearQueue}
                      disabled={isProcessing || queueCount === 0}
                      aria-label={t.clearQueue}
                      title={t.clearQueue}
                    >
                      <Trash size={16} />
                    </button>
                  </div>
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>

        {/* Custom Frameless Window Controls (replaces native Windows titlebar) */}
        <div
          className="hidden sm:flex items-center border-l h-12"
          style={{ borderColor: "var(--divider-subtle)" }}
        >
          <button
            type="button"
            className="win-btn"
            onClick={minimizeWindow}
            aria-label={t.minimizeWindow}
            title={t.minimizeWindow}
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className="win-btn"
            onClick={toggleMaximizeWindow}
            aria-label={isMaximized ? t.restoreWindow : t.maximizeWindow}
            title={isMaximized ? t.restoreWindow : t.maximizeWindow}
          >
            {isMaximized ? <CopySimple size={14} /> : <Square size={12} />}
          </button>
          <button
            type="button"
            className="win-btn win-btn-close"
            onClick={closeWindow}
            aria-label={t.closeWindow}
            title={t.closeWindow}
          >
            <X size={14} />
          </button>
        </div>
      </div>
    </header>
  );
}
