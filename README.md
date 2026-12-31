# Presso

A fast, quiet, GNOME/Libadwaita-inspired desktop utility for compressing, resizing, cropping, trimming, and converting images, video, and audio locally. Built with a **100% native Rust core engine** and **Tauri v2**.

## Features

- **Image Compression (Pure-Rust SIMD)**
  - Fast JPEG decoding (`zune-jpeg`) and progressive encoding (`jpeg-encoder`)
  - Lossless PNG optimization (`oxipng` with multi-threading) and lossy quantization (`exoquant`)
  - WebP (lossless pure-Rust via `image-webp`, lossy via FFmpeg) and AVIF support
  - Live **Before / After Split-Curtain Inspector** with real-time byte-delta estimates
  - Strip EXIF & GPS metadata by default
- **Resize, Crop & Transform**
  - SIMD-accelerated resampling (`fast_image_resize` — Lanczos3, Catmull-Rom, Bilinear, Nearest)
  - Visual crop frame with rule-of-thirds grid and aspect presets (`Free`, `1:1`, `16:9`, `9:16`, `4:3`, `4:5`)
  - Rotate (`90°/180°/270°`), flip horizontal/vertical, keep aspect ratio, no-upscale guard
- **Video & Audio Workbench (FFmpeg Sidecar)**
  - Automatic GPU encoder detection (`NVENC` → `QSV` → `AMF` → CPU fallback)
  - **Lossless Instant Trim** (`-c copy`) with dual-handle timeline scrubber
  - Target file size compression presets (**Discord 8 MB**, **Email 25 MB**, or custom MB)
  - High-quality 2-pass palette **Video → GIF** and **Animated WebP**
  - Extract audio, mute video, and EBU R128 loudness normalization (`loudnorm`)
  - Audio conversion: `Opus`, `MP3`, `AAC/M4A`, `FLAC`, `WAV`, `OGG`
- **Daily Ergonomics**
  - Drag and drop files or entire folders, plus global `Ctrl+V` clipboard image paste
  - Parallel image batching via `rayon` and throttled video queue via `tokio`
  - Safe overwrite confirmation dialog, Light/Dark themes, and **English / Tiếng Việt** UI

## FFmpeg Sidecar

To keep the Windows `.exe` installer compact (~10 MB), Presso uses a hybrid sidecar strategy:
- It automatically detects `ffmpeg.exe` if placed next to the executable, in AppData, or on your system `PATH`.
- If FFmpeg is not found, a non-intrusive banner inside the app lets you download and install it once with one click.

## Download

Grab the latest Windows installer (`Presso_0.2.0_x64-setup.exe`) or standalone portable executable (`presso.exe`) from [GitHub Releases](https://github.com/vupham2k7/presso/releases).

## Build from Source

Requirements: Rust (`x86_64-pc-windows-msvc`), Node.js 20+, and WebView2 (pre-installed on Windows 10/11).

```powershell
git clone https://github.com/vupham2k7/presso.git
cd presso
npm install
npm run tauri build
```

Run Rust unit tests:

```powershell
cd src-tauri
cargo test
```

## License

MIT
