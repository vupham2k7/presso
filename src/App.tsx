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
  type MediaInfo,
  type PreviewResult,
} from "./types";

const INITIAL_HW: HwCapabilities = {
  ffmpegAvailable: false,
  ffmpegPath: null,
  nvenc: false,
  qsv: false,
  amf: false,
  recommendedEncoder: "libx264",
};

export function App() {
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
  const [options, setOptions] = useState<JobOptions>(DEFAULT_OPTIONS);
  const [hw, setHw] = useState<HwCapabilities>(INITIAL_HW);
  const [isInstallingFfmpeg, setIsInstallingFfmpeg] = useState(false);

  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [progressMap, setProgressMap] = useState<Record<string, JobProgressEvent>>({});
  const [resultMap, setResultMap] = useState<Record<string, JobResult>>({});

  const [isDragging, setIsDragging] = useState(false);
  const [overwriteOpen, setOverwriteOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const t = getStrings(lang);
  const selectedItem = items.find((i) => i.id === selectedId) ?? items[0] ?? null;
  const hasAvItems = items.some((i) => i.kind === "video" || i.kind === "audio");
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: Omit<ToastMessage, "id">) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ ...msg, id: crypto.randomUUID() });
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  // Theme & Lang persistence
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("presso-theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("presso-lang", lang);
  }, [lang]);

  // Detect FFmpeg + GPU hardware on mount
  useEffect(() => {
    invoke<HwCapabilities>("detect_capabilities")
      .then(setHw)
      .catch(() => {});
  }, []);

  // Listen to job progress & completion events
  useEffect(() => {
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
  }, []);

  const addPaths = useCallback(async (paths: string[]) => {
    if (paths.length === 0) return;
    const probed = await invoke<MediaInfo[]>("probe_files", { paths });
    if (probed.length === 0) return;
    setItems((prev) => {
      const existing = new Set(prev.map((p) => p.path));
      const fresh = probed.filter((p) => !existing.has(p.path));
      return [...prev, ...fresh];
    });
    setSelectedId((curr) => curr ?? probed[0].id);
  }, []);

  // Native Tauri drag-and-drop
  useEffect(() => {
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
  }, [addPaths]);

  const handlePasteClipboard = useCallback(async () => {
    try {
      const info = await invoke<MediaInfo>("paste_clipboard_image");
      setItems((prev) => [...prev, info]);
      setSelectedId(info.id);
      showToast({ text: t.pastedToast, kind: "info" });
    } catch {
      showToast({ text: t.noClipboardImg, kind: "error" });
    }
  }, [showToast, t.noClipboardImg, t.pastedToast]);

  // Ctrl+V global paste listener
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

  // Debounced live image preview
  useEffect(() => {
    if (!selectedItem || selectedItem.kind !== "image") {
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

  const handleAddFiles = async () => {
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
    const res = await open({ directory: true, multiple: false });
    if (typeof res === "string") await addPaths([res]);
  };

  const handlePickOutputDir = async () => {
    const res = await open({ directory: true, multiple: false });
    if (typeof res === "string") {
      setOptions((prev) => ({ ...prev, outputDir: res }));
    }
  };

  const handleInstallFfmpeg = async () => {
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

  const executeBatch = async () => {
    if (items.length === 0) return;
    setIsProcessing(true);
    setProgressMap({});
    setResultMap({});
    try {
      const results = await invoke<JobResult[]>("start_batch", { items, options });
      const done = results.filter((r) => r.status === "done");
      const saved = done.reduce((acc, r) => acc + Math.max(0, r.savedBytes), 0);
      if (done.length > 0) {
        showToast({
          text: `${t.doneToast} ${done.length}/${results.length} · ${formatBytes(saved)} ${t.saved}`,
          kind: "success",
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
  };

  const handleStartBatch = () => {
    if (options.outputPolicy === "overwrite") {
      setOverwriteOpen(true);
    } else {
      executeBatch();
    }
  };

  const handleCancelBatch = () => {
    invoke("cancel_batch");
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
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
      />

      {!hw.ffmpegAvailable && (hasAvItems || options.mode === "trim_audio") && (
        <FfmpegSetupBanner
          t={t}
          isInstalling={isInstallingFfmpeg}
          onInstall={handleInstallFfmpeg}
        />
      )}

      <div className="flex flex-1 min-h-0 overflow-hidden">
        <WorkbenchSidebar
          items={items}
          selectedId={selectedItem?.id ?? null}
          progressMap={progressMap}
          resultMap={resultMap}
          isProcessing={isProcessing}
          t={t}
          onSelect={setSelectedId}
          onRemove={(id) => {
            setItems((prev) => prev.filter((i) => i.id !== id));
            if (selectedId === id) setSelectedId(null);
          }}
        />

        <PreviewCanvas
          item={selectedItem}
          mode={options.mode}
          preview={preview}
          isPreviewLoading={isPreviewLoading}
          crop={options.crop}
          trim={options.trim}
          isDragging={isDragging}
          t={t}
          onAddFiles={handleAddFiles}
          onPasteClipboard={handlePasteClipboard}
          onCropChange={(crop) => setOptions((prev) => ({ ...prev, crop }))}
          onTrimChange={(trim) => setOptions((prev) => ({ ...prev, trim }))}
        />

        <InspectorPanel
          options={options}
          selectedItem={selectedItem}
          queueCount={items.length}
          isProcessing={isProcessing}
          hw={hw}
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

      <ToastOverlay toast={toast} t={t} onDismiss={() => setToast(null)} />
    </div>
  );
}
