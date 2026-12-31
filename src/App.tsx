import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmOverwriteDialog } from "./components/ConfirmOverwriteDialog";
import { FfmpegSetupBanner } from "./components/FfmpegSetupBanner";
import { HeaderBar } from "./components/HeaderBar";
import { InspectorPanel } from "./components/InspectorPanel";
import { PreviewCanvas } from "./components/PreviewCanvas";
import { ToastOverlay, type ToastMessage } from "./components/ToastOverlay";
import { WorkbenchSidebar } from "./components/WorkbenchSidebar";
import { getStrings, type Lang } from "./i18n";
import {
  DEFAULT_OPTIONS,
  formatBytes,
  type HwCapabilities,
  type JobOptions,
  type JobProgressEvent,
  type JobResult,
  type LaunchIntent,
  type MediaInfo,
  type MediaKind,
  type PreviewResult,
} from "./types";
import {
  copyText,
  isTauriRuntime,
  openWithDefaultApp,
  revealInExplorer,
} from "./utils/tauri";

type MobilePane = "queue" | "stage" | "inspector";

const INITIAL_HW: HwCapabilities = {
  ffmpegAvailable: false,
  ffmpegPath: null,
  nvenc: false,
  qsv: false,
  amf: false,
  recommendedEncoder: "libx264",
};

function detectKind(file: File): MediaKind {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  return "unknown";
}

function probeBrowserFile(file: File): Promise<MediaInfo> {
  const url = URL.createObjectURL(file);
  const ext = file.name.includes(".") ? file.name.split(".").pop() || "" : "";
  const kind = detectKind(file);
  const base: MediaInfo = {
    id: crypto.randomUUID(),
    path: url,
    fileName: file.name,
    ext,
    kind,
    sizeBytes: file.size,
    hasAudio: kind === "audio" || kind === "video",
  };
  if (kind !== "image") return Promise.resolve(base);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({ ...base, width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => resolve(base);
    img.src = url;
  });
}

export function App() {
  const tauriMode = isTauriRuntime();

  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem("presso-lang");
    return saved === "vi" ? "vi" : "en";
  });
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem("presso-theme");
    if (saved === "light" || saved === "dark") return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });

  const [items, setItems] = useState<MediaInfo[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<MobilePane>("stage");
  const [options, setOptions] = useState<JobOptions>(DEFAULT_OPTIONS);
  const [hw, setHw] = useState<HwCapabilities>(INITIAL_HW);
  const [contextMenuEnabled, setContextMenuEnabled] = useState(true);
  const [isInstallingFfmpeg, setIsInstallingFfmpeg] = useState(false);

  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [progressMap, setProgressMap] = useState<Record<string, JobProgressEvent>>({});
  const [resultMap, setResultMap] = useState<Record<string, JobResult>>({});

  const [isDragging, setIsDragging] = useState(false);
  const [overwriteOpen, setOverwriteOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | null>(null);

  const t = getStrings(lang);
  const selectedItem = items.find((i) => i.id === selectedId) ?? items[0] ?? null;
  const selectedResult = selectedItem ? resultMap[selectedItem.id] ?? null : null;
  const hasAvItems = items.some((i) => i.kind === "video" || i.kind === "audio");

  const showToast = useCallback((msg: Omit<ToastMessage, "id">) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ ...msg, id: crypto.randomUUID() });
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("presso-theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("presso-lang", lang);
  }, [lang]);

  useEffect(() => {
    if (!tauriMode) return;
    invoke<HwCapabilities>("detect_capabilities")
      .then(setHw)
      .catch(() => {});
    invoke<boolean>("get_context_menu_status")
      .then(setContextMenuEnabled)
      .catch(() => {});
  }, [tauriMode]);

  useEffect(() => {
    if (!tauriMode) return;
    const unlistenProg = listen<JobProgressEvent>("job-progress", (e) => {
      setProgressMap((prev) => ({ ...prev, [e.payload.id]: e.payload }));
    });
    const unlistenRes = listen<JobResult>("job-result", (e) => {
      setResultMap((prev) => ({ ...prev, [e.payload.id]: e.payload }));
    });
    return () => {
      unlistenProg.then((f) => f());
      unlistenRes.then((f) => f());
    };
  }, [tauriMode]);

  const addPaths = useCallback(async (paths: string[]) => {
    if (!tauriMode || paths.length === 0) return;
    const probed = await invoke<MediaInfo[]>("probe_files", { paths });
    if (probed.length === 0) return;
    setItems((prev) => {
      const existing = new Set(prev.map((p) => p.path));
      const fresh = probed.filter((p) => !existing.has(p.path));
      return [...prev, ...fresh];
    });
    setSelectedId((curr) => curr ?? probed[0].id);
    setMobilePane("stage");
  }, [tauriMode]);

  useEffect(() => {
    if (!tauriMode) return;
    const webview = getCurrentWebview();
    const unlisten = webview.onDragDropEvent((event) => {
      if (event.payload.type === "over" || event.payload.type === "enter") {
        setIsDragging(true);
      } else if (event.payload.type === "leave") {
        setIsDragging(false);
      } else if (event.payload.type === "drop") {
        setIsDragging(false);
        addPaths(event.payload.paths);
      }
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, [addPaths, tauriMode]);

  const handlePasteClipboard = useCallback(async () => {
    if (!tauriMode) {
      showToast({ text: t.desktopOnlyAction, kind: "info" });
      return;
    }
    try {
      const info = await invoke<MediaInfo>("paste_clipboard_image");
      setItems((prev) => [...prev, info]);
      setSelectedId(info.id);
      setMobilePane("stage");
      showToast({ text: t.pastedToast, kind: "info" });
    } catch {
      showToast({ text: t.noClipboardImg, kind: "error" });
    }
  }, [showToast, t.desktopOnlyAction, t.noClipboardImg, t.pastedToast, tauriMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        e.preventDefault();
        handlePasteClipboard();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlePasteClipboard]);

  useEffect(() => {
    if (!tauriMode || !selectedItem || selectedItem.kind !== "image") {
      setPreview(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsPreviewLoading(true);
      try {
        const res = await invoke<PreviewResult>("generate_preview", {
          path: selectedItem.path,
          options,
        });
        if (!cancelled) setPreview(res);
      } catch {
        if (!cancelled) setPreview(null);
      } finally {
        if (!cancelled) setIsPreviewLoading(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    tauriMode,
    selectedItem?.id,
    selectedItem?.path,
    options.quality,
    options.pngLossy,
    options.imageFormat,
    options.resize.enabled,
    options.resize.width,
    options.resize.height,
    options.resize.keepAspect,
    options.resize.noUpscale,
    options.resize.filter,
    options.crop.enabled,
    options.crop.x,
    options.crop.y,
    options.crop.width,
    options.crop.height,
    options.transform.rotateDeg,
    options.transform.flipH,
    options.transform.flipV,
  ]);

  const handleBrowserFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const probed = (await Promise.all(files.map(probeBrowserFile))).filter(
      (p) => p.kind !== "unknown"
    );
    if (probed.length > 0) {
      setItems((prev) => [...prev, ...probed]);
      setSelectedId((curr) => curr ?? probed[0].id);
      setMobilePane("stage");
    }
    e.target.value = "";
  };

  const handleAddFiles = async () => {
    if (!tauriMode) {
      fileInputRef.current?.click();
      return;
    }
    const res = await open({
      multiple: true,
      filters: [
        {
          name: "Media",
          extensions: [
            "jpg", "jpeg", "png", "webp", "avif", "bmp", "tif", "tiff", "ico",
            "mp4", "mkv", "mov", "webm", "avi", "m4v", "gif",
            "mp3", "wav", "flac", "ogg", "opus", "aac", "m4a",
          ],
        },
      ],
    });
    if (Array.isArray(res)) await addPaths(res);
    else if (typeof res === "string") await addPaths([res]);
  };

  const handleAddFolder = async () => {
    if (!tauriMode) {
      showToast({ text: t.desktopOnlyAction, kind: "info" });
      return;
    }
    const res = await open({ directory: true, multiple: false });
    if (typeof res === "string") await addPaths([res]);
  };

  const handlePickOutputDir = async () => {
    if (!tauriMode) {
      showToast({ text: t.desktopOnlyAction, kind: "info" });
      return;
    }
    const res = await open({ directory: true, multiple: false });
    if (typeof res === "string") {
      setOptions((prev) => ({ ...prev, outputDir: res }));
    }
  };

  const handleRevealFile = useCallback(
    async (path: string) => {
      try {
        const ok = await revealInExplorer(path);
        if (!ok) showToast({ text: t.desktopOnlyAction, kind: "info" });
      } catch (e) {
        showToast({ text: String(e), kind: "error" });
      }
    },
    [showToast, t.desktopOnlyAction]
  );

  const handleOpenFile = useCallback(
    async (path: string) => {
      try {
        const ok = await openWithDefaultApp(path);
        if (!ok) showToast({ text: t.desktopOnlyAction, kind: "info" });
      } catch (e) {
        showToast({ text: String(e), kind: "error" });
      }
    },
    [showToast, t.desktopOnlyAction]
  );

  const handleCopyPath = useCallback(
    async (path: string) => {
      const ok = await copyText(path);
      if (ok) showToast({ text: t.pathCopied, kind: "success" });
    },
    [showToast, t.pathCopied]
  );

  const handleInstallFfmpeg = async () => {
    if (!tauriMode) {
      showToast({ text: t.desktopOnlyAction, kind: "info" });
      return;
    }
    setIsInstallingFfmpeg(true);
    try {
      const caps = await invoke<HwCapabilities>("ensure_ffmpeg");
      setHw(caps);
      showToast({ text: t.ffmpegReady, kind: "success" });
    } catch (e) {
      showToast({ text: String(e), kind: "error" });
    } finally {
      setIsInstallingFfmpeg(false);
    }
  };

  const buildOptionsForAction = useCallback(
    (action: string, base: JobOptions): JobOptions => {
      switch (action) {
        case "compress_balanced":
          return { ...base, mode: "compress", quality: 78, targetSizeMb: null, pngLossy: false };
        case "compress_discord":
          return { ...base, mode: "compress", quality: 70, targetSizeMb: 7.5 };
        case "compress_email":
          return { ...base, mode: "compress", quality: 75, targetSizeMb: 24 };
        case "strip_metadata":
          return { ...base, mode: "compress", quality: 92, stripMetadata: true, targetSizeMb: null };
        case "resize_crop":
          return { ...base, mode: "resize_crop", crop: { ...base.crop, enabled: true } };
        case "trim_audio":
          return { ...base, mode: "trim_audio", trim: { ...base.trim, enabled: true } };
        case "convert_webp":
          return { ...base, mode: "convert", imageFormat: "webp" };
        case "convert_jpeg":
          return { ...base, mode: "convert", imageFormat: "jpeg" };
        case "convert_png":
          return { ...base, mode: "convert", imageFormat: "png" };
        case "convert_avif":
          return { ...base, mode: "convert", imageFormat: "avif" };
        case "convert_mp4":
          return { ...base, mode: "convert", videoFormat: "mp4", videoCodec: "h264" };
        case "convert_gif":
          return { ...base, mode: "convert", videoFormat: "gif" };
        case "extract_mp3":
          return { ...base, mode: "trim_audio", extractAudio: true, muteVideo: false, audioFormat: "mp3" };
        case "mute_video":
          return { ...base, mode: "trim_audio", muteVideo: true, extractAudio: false };
        case "convert_mp3":
          return { ...base, mode: "convert", audioFormat: "mp3" };
        case "convert_opus":
          return { ...base, mode: "convert", audioFormat: "opus" };
        case "convert_flac":
          return { ...base, mode: "convert", audioFormat: "flac" };
        case "convert_wav":
          return { ...base, mode: "convert", audioFormat: "wav" };
        case "normalize_audio":
          return { ...base, mode: "trim_audio", loudnorm: true };
        default:
          return base;
      }
    },
    []
  );

  const runBatchWith = useCallback(
    async (batchItems: MediaInfo[], batchOptions: JobOptions) => {
      if (batchItems.length === 0 || !tauriMode) return;
      setIsProcessing(true);
      setProgressMap({});
      setResultMap({});
      try {
        const results = await invoke<JobResult[]>("start_batch", {
          items: batchItems,
          options: batchOptions,
        });
        const done = results.filter((r) => r.status === "done");
        const saved = done.reduce((acc, r) => acc + Math.max(0, r.savedBytes), 0);
        if (done.length > 0) {
          showToast({
            text:
              saved > 0
                ? `${t.doneToast} ${done.length}/${results.length} (${formatBytes(saved)} ${t.saved})`
                : `${t.doneToast} ${done.length}/${results.length}`,
            kind: saved > 0 ? "success" : "info",
            revealPath: done[0].outputPath,
          });
        } else {
          const err = results.find((r) => r.status === "error");
          showToast({ text: err?.error || t.errorToast, kind: "error" });
        }
      } catch (e) {
        showToast({ text: String(e), kind: "error" });
      } finally {
        setIsProcessing(false);
      }
    },
    [showToast, t.doneToast, t.errorToast, t.saved, tauriMode]
  );

  const applyLaunchIntent = useCallback(
    async (intent: LaunchIntent) => {
      if (!tauriMode || !intent.paths || intent.paths.length === 0) return;
      const probed = await invoke<MediaInfo[]>("probe_files", { paths: intent.paths });
      if (probed.length === 0) return;

      setItems((prev) => {
        const existing = new Set(prev.map((p) => p.path));
        const fresh = probed.filter((p) => !existing.has(p.path));
        return [...prev, ...fresh];
      });
      setSelectedId(probed[0].id);
      setMobilePane("stage");

      const nextOptions = buildOptionsForAction(intent.action, DEFAULT_OPTIONS);
      setOptions(nextOptions);

      if (intent.autoRun) {
        await runBatchWith(probed, nextOptions);
      }
    },
    [buildOptionsForAction, runBatchWith, tauriMode]
  );

  useEffect(() => {
    if (!tauriMode) return;
    invoke<LaunchIntent | null>("take_launch_intent")
      .then((intent) => {
        if (intent) applyLaunchIntent(intent);
      })
      .catch(() => {});
    const unlisten = listen<LaunchIntent>("launch-intent", (e) => {
      applyLaunchIntent(e.payload);
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, [applyLaunchIntent, tauriMode]);

  const handleToggleContextMenu = useCallback(
    async (enabled: boolean) => {
      if (!tauriMode) {
        setContextMenuEnabled(enabled);
        showToast({ text: t.desktopOnlyAction, kind: "info" });
        return;
      }
      try {
        const status = await invoke<boolean>("set_context_menu_enabled", { enabled });
        setContextMenuEnabled(status);
        showToast({
          text: status ? t.explorerMenuEnabledToast : t.explorerMenuDisabledToast,
          kind: "success",
        });
      } catch (e) {
        showToast({ text: String(e), kind: "error" });
      }
    },
    [showToast, t.desktopOnlyAction, t.explorerMenuDisabledToast, t.explorerMenuEnabledToast, tauriMode]
  );

  const executeBatch = async () => {
    if (items.length === 0) return;
    if (!tauriMode) {
      showToast({ text: t.desktopOnlyAction, kind: "info" });
      return;
    }
    await runBatchWith(items, options);
  };

  const handleStartBatch = () => {
    if (options.outputPolicy === "overwrite") {
      setOverwriteOpen(true);
    } else {
      executeBatch();
    }
  };

  const handleCancelBatch = () => {
    if (tauriMode) invoke("cancel_batch");
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*"
        className="hidden"
        onChange={handleBrowserFileChange}
      />

      <HeaderBar
        lang={lang}
        theme={theme}
        mode={options.mode}
        queueCount={items.length}
        isProcessing={isProcessing}
        hw={hw}
        t={t}
        onModeChange={(mode) => setOptions((prev) => ({ ...prev, mode }))}
        onAddFiles={handleAddFiles}
        onAddFolder={handleAddFolder}
        onClearQueue={() => {
          setItems([]);
          setSelectedId(null);
          setProgressMap({});
          setResultMap({});
          setPreview(null);
        }}
        onThemeToggle={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
        onLangChange={setLang}
        onInstallFfmpeg={handleInstallFfmpeg}
        isInstallingFfmpeg={isInstallingFfmpeg}
        contextMenuEnabled={contextMenuEnabled}
        onToggleContextMenu={handleToggleContextMenu}
      />

      {!hw.ffmpegAvailable && (hasAvItems || options.mode === "trim_audio") && (
        <FfmpegSetupBanner
          t={t}
          isInstalling={isInstallingFfmpeg}
          onInstall={handleInstallFfmpeg}
        />
      )}

      {/* Tablet & Phone Pane Switcher (< 1024px) */}
      <div
        className="flex lg:hidden items-center p-1 gap-1 border-b shrink-0"
        style={{
          backgroundColor: "var(--chrome-bg)",
          borderColor: "var(--divider-subtle)",
        }}
      >
        {(
          [
            { id: "queue", label: `${t.paneQueue} (${items.length})` },
            { id: "stage", label: t.paneStage },
            { id: "inspector", label: t.paneControls },
          ] as const
        ).map((pane) => {
          const active = mobilePane === pane.id;
          return (
            <button
              key={pane.id}
              type="button"
              aria-pressed={active}
              onClick={() => setMobilePane(pane.id)}
              className="flex-1 h-8 rounded-[6px] text-[13px] font-medium cursor-pointer tabular-nums"
              style={{
                backgroundColor: active ? "var(--control-bg)" : "transparent",
                color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
                border: active ? "1px solid var(--divider-subtle)" : "1px solid transparent",
                boxShadow: active ? "var(--shadow-control)" : "none",
              }}
            >
              {pane.label}
            </button>
          );
        })}
      </div>

      {/* Main Responsive Workbench */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <WorkbenchSidebar
          items={items}
          selectedId={selectedItem?.id ?? null}
          progressMap={progressMap}
          resultMap={resultMap}
          isProcessing={isProcessing}
          className={mobilePane === "queue" ? "flex lg:flex" : "hidden lg:flex"}
          t={t}
          onSelect={(id) => {
            setSelectedId(id);
            setMobilePane("stage");
          }}
          onRemove={(id) => {
            setItems((prev) => prev.filter((i) => i.id !== id));
            if (selectedId === id) setSelectedId(null);
          }}
          onRevealFile={(path) => handleRevealFile(path)}
        />

        <PreviewCanvas
          item={selectedItem}
          result={selectedResult}
          mode={options.mode}
          preview={preview}
          isPreviewLoading={isPreviewLoading}
          crop={options.crop}
          trim={options.trim}
          isDragging={isDragging}
          className={mobilePane === "stage" ? "flex lg:flex" : "hidden lg:flex"}
          t={t}
          onAddFiles={handleAddFiles}
          onPasteClipboard={handlePasteClipboard}
          onCropChange={(crop) => setOptions((prev) => ({ ...prev, crop }))}
          onTrimChange={(trim) => setOptions((prev) => ({ ...prev, trim }))}
          onRevealFile={(path) => handleRevealFile(path)}
          onOpenFile={(path) => handleOpenFile(path)}
          onCopyPath={(path) => handleCopyPath(path)}
          onQuickRotate={() =>
            setOptions((prev) => ({
              ...prev,
              transform: {
                ...prev.transform,
                rotateDeg: (prev.transform.rotateDeg + 90) % 360,
              },
            }))
          }
          onToggleCrop={() =>
            setOptions((prev) => ({
              ...prev,
              mode: "resize_crop",
              crop: { ...prev.crop, enabled: !prev.crop.enabled },
            }))
          }
        />

        <InspectorPanel
          options={options}
          selectedItem={selectedItem}
          queueCount={items.length}
          isProcessing={isProcessing}
          hw={hw}
          className={mobilePane === "inspector" ? "flex lg:flex" : "hidden lg:flex"}
          t={t}
          onChange={setOptions}
          onPickOutputDir={handlePickOutputDir}
          onStartBatch={handleStartBatch}
          onCancelBatch={handleCancelBatch}
        />
      </div>

      <ConfirmOverwriteDialog
        open={overwriteOpen}
        t={t}
        onOpenChange={setOverwriteOpen}
        onConfirm={() => {
          setOverwriteOpen(false);
          executeBatch();
        }}
      />

      <ToastOverlay
        toast={toast}
        t={t}
        onReveal={(path) => handleRevealFile(path)}
        onDismiss={() => setToast(null)}
      />
    </div>
  );
}
