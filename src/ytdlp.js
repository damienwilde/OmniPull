const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const UPDATE_INTERVAL_MS = 24 * 60 * 60 * 1000; // Auto-update check once every 24 hours

const YTDLP_URL_PATTERNS = [
  /^https?:\/\/(?:www\.|m\.|music\.)?youtube\.com\/(?:watch|shorts|live|embed)\b/i,
  /^https?:\/\/youtu\.be\/[a-zA-Z0-9_-]+/i,
  /^https?:\/\/(?:www\.)?vimeo\.com\/\d+/i,
  /^https?:\/\/(?:www\.)?dailymotion\.com\/video\//i,
  /^https?:\/\/(?:www\.)?twitch\.tv\/(?:videos\/\d+|[^/]+\/clip\/)/i,
  /^https?:\/\/clips\.twitch\.tv\//i,
  /^https?:\/\/(?:www\.|vm\.|vt\.)?tiktok\.com\//i,
  /^https?:\/\/(?:www\.)?streamable\.com\/[a-zA-Z0-9]+/i,
  /^https?:\/\/(?:www\.)?loom\.com\/share\/[a-zA-Z0-9]+/i,
  /^https?:\/\/v\.redd\.it\//i
];

function isYtDlpUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  return YTDLP_URL_PATTERNS.some((re) => re.test(urlStr.trim()));
}

function getBinaryAssetInfo() {
  if (process.platform === 'darwin') {
    return {
      fileName: 'yt-dlp_macos',
      url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos'
    };
  }
  if (process.platform === 'win32') {
    if (process.arch === 'arm64') {
      return {
        fileName: 'yt-dlp_arm64.exe',
        url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_arm64.exe',
        fallbackUrl: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
      };
    }
    return {
      fileName: 'yt-dlp.exe',
      url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
    };
  }
  return {
    fileName: 'yt-dlp',
    url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp'
  };
}

function getBinDir(userDataPath) {
  return path.join(userDataPath, 'bin');
}

function getBinaryPath(userDataPath) {
  const info = getBinaryAssetInfo();
  return path.join(getBinDir(userDataPath), info.fileName);
}

function getMetaPath(userDataPath) {
  return path.join(getBinDir(userDataPath), 'ytdlp-meta.json');
}

function readMeta(userDataPath) {
  try {
    return JSON.parse(fs.readFileSync(getMetaPath(userDataPath), 'utf8'));
  } catch {
    return {};
  }
}

function writeMeta(userDataPath, data) {
  try {
    fs.mkdirSync(getBinDir(userDataPath), { recursive: true });
    fs.writeFileSync(getMetaPath(userDataPath), JSON.stringify(data, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}

function findFfmpegPath() {
  const candidates = [];
  if (process.platform === 'darwin') {
    candidates.push('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/local/bin/ffmpeg');
  } else if (process.platform === 'win32') {
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    candidates.push(path.join(programFiles, 'ffmpeg', 'bin', 'ffmpeg.exe'));
  }

  // Also check PATH
  const envPath = process.env.PATH || '';
  const exeName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  for (const dir of envPath.split(path.delimiter)) {
    if (dir) candidates.push(path.join(dir, exeName));
  }

  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      // Ignore
    }
  }
  return '';
}

async function downloadBinary(userDataPath, onStatus) {
  const info = getBinaryAssetInfo();
  const binDir = getBinDir(userDataPath);
  const binPath = getBinaryPath(userDataPath);
  const tmpPath = `${binPath}.tmp`;

  fs.mkdirSync(binDir, { recursive: true });
  if (onStatus) onStatus('Downloading yt-dlp video engine…');

  const urlsToTry = [info.url, ...(info.fallbackUrl ? [info.fallbackUrl] : [])];
  let lastError = null;

  for (const url of urlsToTry) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60000);
      try {
        const res = await fetch(url, {
          redirect: 'follow',
          headers: { 'User-Agent': 'OmniPull/1.0' },
          signal: controller.signal
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 100_000) throw new Error('Downloaded binary appears incomplete');
        await fs.promises.writeFile(tmpPath, buf);
        if (process.platform !== 'win32') {
          await fs.promises.chmod(tmpPath, 0o755);
        }
        await fs.promises.rename(tmpPath, binPath);
        writeMeta(userDataPath, { lastUpdateCheck: Date.now(), sourceUrl: url });
        return binPath;
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      lastError = err;
      try { fs.unlinkSync(tmpPath); } catch {}
    }
  }

  throw new Error(`Could not download yt-dlp (${lastError?.message || 'network error'})`);
}

let activeEnsurePromise = null;
let activeDownloadChild = null;

function cancelActiveYtDlpDownload() {
  if (activeDownloadChild) {
    try { activeDownloadChild.kill('SIGTERM'); } catch {}
    activeDownloadChild = null;
    return true;
  }
  return false;
}

/**
 * Ensures yt-dlp binary exists in userData/bin, downloading it automatically if missing.
 */
async function ensureYtDlpBinary(userDataPath, onStatus) {
  const binPath = getBinaryPath(userDataPath);
  if (fs.existsSync(binPath)) {
    return binPath;
  }

  if (!activeEnsurePromise) {
    activeEnsurePromise = downloadBinary(userDataPath, onStatus).finally(() => {
      activeEnsurePromise = null;
    });
  }
  return activeEnsurePromise;
}

/**
 * Runs silently in the background on startup: installs yt-dlp if missing,
 * or self-updates via `yt-dlp -U` if more than 24h have passed since last check.
 */
async function autoUpdateYtDlpInBackground(userDataPath) {
  try {
    const binPath = await ensureYtDlpBinary(userDataPath);
    const meta = readMeta(userDataPath);
    const lastCheck = meta.lastUpdateCheck || 0;
    if (Date.now() - lastCheck < UPDATE_INTERVAL_MS) {
      return;
    }

    await new Promise((resolve) => {
      const child = spawn(binPath, ['-U'], {
        windowsHide: true,
        stdio: 'ignore'
      });
      const timer = setTimeout(() => {
        try { child.kill(); } catch {}
        resolve();
      }, 45000);

      child.on('close', () => {
        clearTimeout(timer);
        writeMeta(userDataPath, { ...meta, lastUpdateCheck: Date.now() });
        resolve();
      });
      child.on('error', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  } catch (err) {
    console.warn('[OmniPull yt-dlp auto-update skipped]:', err.message);
  }
}

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return '';
  const s = Math.floor(seconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function sanitizeFileName(raw, fallback = 'video', maxLen = 180) {
  const cleaned = String(raw || '')
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

function isH264Format(f) {
  const vc = (f.vcodec || '').toLowerCase();
  if (!vc || vc === 'none') return false;
  if (vc.startsWith('vp9') || vc.startsWith('vp09') || vc.startsWith('av01') || vc.startsWith('av1')) return false;
  return vc.startsWith('avc') || vc.startsWith('h264') || vc.includes('h264');
}

function isAacFormat(f) {
  const ac = (f.acodec || '').toLowerCase();
  if (!ac || ac === 'none') return false;
  return ac.startsWith('mp4a') || ac.includes('aac');
}

function buildJDownloaderName(title, { height, fps, abr }) {
  const safeTitle = sanitizeFileName(title, 'video', 110);
  const cleanAbr = Math.round(abr || 128);
  if (height > 0) {
    const cleanFps = Math.round(fps || 30);
    return `${safeTitle} (${height}p_${cleanFps}fps_H264-${cleanAbr}kbit_AAC)`;
  }
  return `${safeTitle} (H264-${cleanAbr}kbit_AAC)`;
}

/**
 * Probes a video URL with yt-dlp --dump-single-json and returns normalized OmniPull media items
 * using strict H.264 (no VP9/AV1) + AAC MP4 selection and JDownloader naming format.
 */
async function probeYtDlp(targetUrl, userDataPath, onStatus) {
  const binPath = await ensureYtDlpBinary(userDataPath, onStatus);
  if (onStatus) onStatus('Fetching highest H.264 MP4 format via yt-dlp…');

  const rawJson = await new Promise((resolve, reject) => {
    const args = ['--dump-single-json', '--no-warnings', '--no-playlist', targetUrl];
    const child = spawn(binPath, args, { windowsHide: true });

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      reject(new Error('yt-dlp timed out while reading video info.'));
    }, 40000);

    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`Failed to launch yt-dlp: ${err.message}`));
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0 || !stdout.trim()) {
        const cleanErr = stderr.trim().split('\n').pop() || `yt-dlp exited with code ${code}`;
        reject(new Error(cleanErr));
        return;
      }
      resolve(stdout);
    });
  });

  const info = JSON.parse(rawJson);
  const ffmpegPath = findFfmpegPath();

  // Strictly filter for H.264 (avc1) video and AAC (mp4a) audio — never VP9 or AV1
  const formats = Array.isArray(info.formats) ? info.formats : [];
  const h264Videos = formats.filter((f) => isH264Format(f) && (f.height || f.width));
  const h264Merged = h264Videos.filter((f) => isAacFormat(f) && f.ext === 'mp4');
  const aacAudios = formats
    .filter((f) => (!f.vcodec || f.vcodec === 'none') && isAacFormat(f))
    .sort((a, b) => (b.abr || 0) - (a.abr || 0));

  const videoPool = ffmpegPath && h264Videos.length > 0
    ? h264Videos
    : (h264Merged.length > 0 ? h264Merged : h264Videos);

  videoPool.sort((a, b) =>
    ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)) ||
    (b.fps || 0) - (a.fps || 0) ||
    (b.tbr || 0) - (a.tbr || 0)
  );

  const bestVid = videoPool[0] || {};
  const bestAud = aacAudios[0] || {};

  const width = bestVid.width || info.width || 0;
  const height = bestVid.height || info.height || 0;
  const fps = Math.round(bestVid.fps || info.fps || 30);
  const abr = Math.round(bestAud.abr || bestVid.abr || 128);
  const approxSize =
    (bestVid.filesize || bestVid.filesize_approx || 0) +
    (ffmpegPath && (!bestVid.acodec || bestVid.acodec === 'none') ? (bestAud.filesize || bestAud.filesize_approx || 0) : 0);

  const durationLabel = formatDuration(info.duration);
  const title = info.title || 'Video';
  const jdName = buildJDownloaderName(title, { height, fps, abr });
  const safeBaseTitle = sanitizeFileName(title, 'video');

  // Pick highest-resolution thumbnail
  let bestThumb = info.thumbnail || '';
  let thumbWidth = 0;
  let thumbHeight = 0;
  if (Array.isArray(info.thumbnails) && info.thumbnails.length > 0) {
    const sortedThumbs = [...info.thumbnails]
      .filter((t) => t.url)
      .sort((a, b) => ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)));
    if (sortedThumbs[0]) {
      bestThumb = sortedThumbs[0].url;
      thumbWidth = sortedThumbs[0].width || 0;
      thumbHeight = sortedThumbs[0].height || 0;
    }
  }

  const items = [
    {
      id: `ytdlp_${info.id || Date.now()}`,
      url: info.webpage_url || targetUrl,
      name: jdName,
      type: 'mp4',
      isVideo: true,
      width,
      height,
      hintWidth: width,
      contentLength: approxSize,
      contentType: 'video/mp4',
      alt: [title, `${height}p ${fps}fps H264`, `${abr}kbit AAC`, durationLabel].filter(Boolean).join(' • '),
      sourceType: 'yt-dlp',
      poster: bestThumb,
      canonicalKey: `ytdlp:${info.id || targetUrl}`,
      qualityScore: width * height * 10,
      isBestVariant: true,
      variantCount: h264Videos.length || 1,
      hasFfmpeg: Boolean(ffmpegPath),
      durationLabel
    }
  ];

  // Also include the high-res thumbnail as an optional downloadable image
  if (bestThumb) {
    items.push({
      id: `ytdlp_thumb_${info.id || Date.now()}`,
      url: bestThumb,
      name: `${safeBaseTitle}_thumbnail`,
      type: bestThumb.toLowerCase().includes('.webp') ? 'webp' : 'jpg',
      isVideo: false,
      width: thumbWidth,
      height: thumbHeight,
      hintWidth: thumbWidth,
      contentLength: 0,
      contentType: '',
      alt: `${title} (Thumbnail)`,
      sourceType: 'yt-dlp-thumb',
      poster: '',
      canonicalKey: bestThumb,
      qualityScore: thumbWidth * thumbHeight,
      isBestVariant: true,
      variantCount: 1
    });
  }

  return {
    url: info.webpage_url || targetUrl,
    pageTitle: title,
    items,
    isYtDlp: true,
    hasFfmpeg: Boolean(ffmpegPath)
  };
}

/**
 * Downloads the highest-resolution H.264 + AAC MP4 (no VP9 / AV1) using yt-dlp
 * with JDownloader-formatted output filename.
 */
async function downloadWithYtDlp(item, folderPath, userDataPath, onPercent, conflictMode = 'rename') {
  const binPath = await ensureYtDlpBinary(userDataPath);
  const ffmpegPath = findFfmpegPath();

  // If this came from an embedded YouTube iframe (not pre-probed), probe it first so we get
  // the exact JDownloader filename: <Title> (<Height>p_<FPS>fps_H264-<Bitrate>kbit_AAC).mp4
  let resolvedName = item.name;
  if (item.isEmbeddedYouTube || !/\(\d+p_\d+fps_H264-\d+kbit_AAC\)$/i.test(resolvedName || '')) {
    try {
      const probed = await probeYtDlp(item.url, userDataPath);
      if (probed?.items?.[0]?.name) {
        resolvedName = probed.items[0].name;
      }
    } catch {
      // Fall back to existing name if probe fails
    }
  }

  fs.mkdirSync(folderPath, { recursive: true });
  let safeBase = sanitizeFileName(resolvedName, 'video');
  const expectedMp4 = path.join(folderPath, `${safeBase}.mp4`);

  if (conflictMode === 'skip' && fs.existsSync(expectedMp4)) {
    return { savedPath: expectedMp4, skipped: true };
  }

  if (conflictMode === 'rename' && fs.existsSync(expectedMp4)) {
    let counter = 1;
    while (fs.existsSync(path.join(folderPath, `${safeBase}_${counter}.mp4`))) {
      counter++;
    }
    safeBase = `${safeBase}_${counter}`;
  }

  const outputTemplate = path.join(folderPath, `${safeBase}.%(ext)s`);

  const args = [
    '--no-playlist',
    '--newline',
    '--no-warnings',
    '-o', outputTemplate
  ];

  if (conflictMode === 'overwrite') {
    args.push('--force-overwrites');
  }

  // Strict H.264 (avc1) + AAC (mp4a) in MP4 container — explicitly excludes VP9 & AV1
  if (ffmpegPath) {
    args.push(
      '--ffmpeg-location', path.dirname(ffmpegPath),
      '-f', 'bestvideo[vcodec^=avc1][ext=mp4]+bestaudio[acodec^=mp4a][ext=m4a]/bestvideo[vcodec^=avc1]+bestaudio[acodec^=mp4a]/best[vcodec^=avc1][acodec^=mp4a][ext=mp4]/best[vcodec!=vp9][vcodec!^=vp09][vcodec!^=av01][ext=mp4]',
      '--merge-output-format', 'mp4'
    );
  } else {
    args.push(
      '-f', 'best[vcodec^=avc1][acodec^=mp4a][ext=mp4]/best[vcodec!=vp9][vcodec!^=vp09][vcodec!^=av01][ext=mp4]'
    );
  }

  args.push(item.url);

  return new Promise((resolve, reject) => {
    const child = spawn(binPath, args, { windowsHide: true });
    activeDownloadChild = child;
    let stderr = '';
    let lastDest = '';

    const parseLine = (line) => {
      const pctMatch = line.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
      if (pctMatch && onPercent) {
        onPercent(Math.min(100, Math.round(parseFloat(pctMatch[1]))));
      }
      const destMatch = line.match(/\[(?:download|Merger)\]\s+(?:Destination:|Merging formats into)\s+"?(.+?)"?$/);
      if (destMatch) {
        lastDest = destMatch[1].trim();
      }
    };

    child.stdout.on('data', (chunk) => {
      chunk.toString().split(/\r?\n/).forEach(parseLine);
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      stderr += text;
      text.split(/\r?\n/).forEach(parseLine);
    });

    child.on('error', (err) => {
      if (activeDownloadChild === child) activeDownloadChild = null;
      reject(new Error(`yt-dlp failed to start: ${err.message}`));
    });

    child.on('close', (code, signal) => {
      if (activeDownloadChild === child) activeDownloadChild = null;
      if (signal === 'SIGTERM' || signal === 'SIGKILL') {
        reject(new Error('Cancelled'));
        return;
      }
      if (code !== 0) {
        const cleanErr = stderr.trim().split('\n').pop() || `yt-dlp exited with code ${code}`;
        reject(new Error(cleanErr));
        return;
      }
      resolve(lastDest || outputTemplate);
    });
  });
}

module.exports = {
  isYtDlpUrl,
  ensureYtDlpBinary,
  autoUpdateYtDlpInBackground,
  probeYtDlp,
  downloadWithYtDlp,
  cancelActiveYtDlpDownload,
  getBinaryPath
};
