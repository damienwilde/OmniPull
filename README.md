# OmniPull

Cross-platform desktop app (macOS & Windows, including Windows ARM64) for crawling websites and pulling the highest-resolution images and videos directly to a local folder.

## Features
- **Full Browser Rendering + Network Sniffing:** Renders JS-heavy pages in a hidden Chromium window, optionally auto-scrolls lazy galleries, and intercepts `image/*` and `video/*` network responses (including extensionless CDN URLs).
- **Direct Media URL Support:** Paste a direct image or video URL to preview and save immediately without a full page crawl.
- **Smart Duplicate Collapsing:** Automatically groups multi-resolution CDN variants (Google `=w...`/`=s...`, WordPress Jetpack, Cloudflare `/cdn-cgi/image/`, Shopify, Next.js, `@2x`, `.webp`/`.jpg`) and keeps the highest-resolution version (`Best of N`).
- **Resolution & Format Filtering:** Filter by **HD / FHD / 2K / 4K+** presets, custom minimum resolution, file format, or search keywords.
- **Full-Size Lightbox Preview:** Click any file to inspect at Fit-to-Screen or 100% actual pixel size, navigate with `←` / `→`, select, or save directly.
- **Temporary Site Login:** In-memory-only session for authenticated sites (automatically cleared on quit, with one-click session wipe).
- **Polite Download Throttling:** Normal, Polite, and Gentle download speeds with automatic `HTTP 429` backoff.
- **Built-in `yt-dlp` Video Engine:** Auto-downloads and silently self-updates `yt-dlp` (macOS universal, Windows ARM64 & x64) to save highest-resolution **H.264 + AAC `.mp4`** videos (no VP9/AV1) with JDownloader naming (`<Title> (<Height>p_<FPS>fps_H264-<Bitrate>kbit_AAC).mp4`).
- **Embedded YouTube Detection:** Finds embedded YouTube `<iframe>`s on crawled sites (with an **Include embedded YouTube** toggle in Filters).
- **Sequential Video Queue:** JDownloader2-style slide-over queue to paste multiple YouTube/video links, process them sequentially with a configurable cooldown delay (`5s`–`30s`), and reveal saved files directly in Finder / Explorer.
- **Existing File Warnings:** Prompts to **Skip**, **Keep both**, or **Overwrite** whenever a target file already exists in your destination folder.
- **Built-in Update Checker:** Checks GitHub Releases automatically and links directly to the right installer for your OS & CPU architecture.

## Development
```bash
npm install
npm start
```

## Building Installers
```bash
npm run build:mac   # macOS DMG & ZIP (arm64 + x64)
npm run build:win   # Windows universal NSIS installer & portable EXE (arm64 + x64)
```
