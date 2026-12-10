const { app, BrowserWindow, ipcMain, dialog, shell, session, nativeImage, net } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { buildDomExtractionScript, mergeAndProcessMedia, IMG_EXT_REGEX, VID_EXT_REGEX } = require('./crawler');
const { isYtDlpUrl, autoUpdateYtDlpInBackground, probeYtDlp, downloadWithYtDlp, cancelActiveYtDlpDownload } = require('./ytdlp');

// Ephemeral (in-memory only) session partition — NO "persist:" prefix.
// Any login cookies/storage are never written to disk and are wiped automatically on app quit.
const CRAWLER_PARTITION = 'omnipull-crawler';
const ICON_PATH = path.join(__dirname, '..', 'build', 'icon.png');
const GITHUB_REPO = 'damienwilde/OmniPull';

let mainWindow = null;
let lastCrawledUrl = '';
let activeCrawlWindow = null;
let sessionHardened = false;

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function getDefaultDownloadDir() {
  return path.join(app.getPath('downloads'), 'OmniPull');
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(getSettingsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      downloadDir: parsed.downloadDir || getDefaultDownloadDir()
    };
  } catch {
    return {
      downloadDir: getDefaultDownloadDir()
    };
  }
}

function saveSettings(settings) {
  try {
    fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
    fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to save settings:', err);
  }
}

function getCleanUserAgent(webContents) {
  const defaultUA = webContents.getUserAgent();
  return defaultUA
    .replace(/\s*Electron\/[^\s]+/i, '')
    .replace(/\s*omnipull\/[^\s]+/i, '');
}

function normalizeTargetUrl(input) {
  const trimmed = (input || '').trim();
  if (!trimmed) throw new Error('Please enter a website URL.');
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withScheme);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are supported.');
  }
  return parsed.href;
}

function isSameSiteDomain(targetUrl, referenceUrl) {
  try {
    const a = new URL(targetUrl).hostname.toLowerCase();
    const b = new URL(referenceUrl).hostname.toLowerCase();
    if (a === b) return true;
    const baseA = a.split('.').slice(-2).join('.');
    const baseB = b.split('.').slice(-2).join('.');
    return baseA === baseB;
  } catch {
    return false;
  }
}

function getCrawlerSession() {
  const s = session.fromPartition(CRAWLER_PARTITION);
  if (!sessionHardened) {
    sessionHardened = true;
    // Deny sensitive browser permissions inside crawled/login pages
    s.setPermissionRequestHandler((_wc, _permission, callback) => {
      callback(false);
    });
  }
  return s;
}

function createMainWindow() {
  const windowIcon = fs.existsSync(ICON_PATH) ? nativeImage.createFromPath(ICON_PATH) : undefined;

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 880,
    minHeight: 600,
    backgroundColor: '#0b0f19',
    title: 'OmniPull',
    icon: windowIcon,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  if (process.platform === 'darwin' && app.dock && windowIcon && !windowIcon.isEmpty()) {
    app.dock.setIcon(windowIcon);
  }

  // Attach Referer only for image/media preview fetches so hotlink-protected thumbnails render
  const mainSession = mainWindow.webContents.session;
  mainSession.webRequest.onBeforeSendHeaders(
    { urls: ['http://*/*', 'https://*/*'], types: ['image', 'media'] },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      if (lastCrawledUrl && (!headers.Referer || headers.Referer.startsWith('file://'))) {
        headers.Referer = lastCrawledUrl;
      }
      callback({ requestHeaders: headers });
    }
  );

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function sendCrawlStatus(message) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('crawl-status', message);
  }
}

function sendDownloadProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('download-progress', payload);
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function autoScrollPage(webContents) {
  try {
    await webContents.executeJavaScript(`
      (async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const maxSteps = 10;
        const stepHeight = Math.max(window.innerHeight * 0.85, 650);
        let prevY = -1;
        for (let i = 0; i < maxSteps; i++) {
          window.scrollBy({ top: stepHeight, behavior: 'instant' });
          await sleep(450);
          if (window.scrollY === prevY || window.innerHeight + window.scrollY >= document.body.scrollHeight - 10) {
            break;
          }
          prevY = window.scrollY;
        }
        window.scrollTo({ top: 0, behavior: 'instant' });
        await sleep(300);
      })()
    `);
  } catch {
    // Ignore scroll errors on restricted pages
  }
}

function sanitizeBaseFileName(baseName) {
  return (baseName || 'media')
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_')
    .replace(/\.+$/, '')
    .slice(0, 180) || 'media';
}

function getTargetFilePath(folderPath, baseName, ext, conflictMode = 'rename') {
  const safeBase = sanitizeBaseFileName(baseName);
  const safeExt = (ext || 'bin').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
  const exactPath = path.join(folderPath, `${safeBase}.${safeExt}`);

  if (conflictMode === 'overwrite' || !fs.existsSync(exactPath)) {
    return { targetFile: exactPath, exists: fs.existsSync(exactPath) };
  }
  if (conflictMode === 'skip') {
    return { targetFile: exactPath, exists: true, shouldSkip: true };
  }

  let candidate = exactPath;
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(folderPath, `${safeBase}_${counter}.${safeExt}`);
    counter++;
  }
  return { targetFile: candidate, exists: true };
}

// --- IPC Handlers ---

function compareSemver(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function pickBestReleaseAsset(assets) {
  if (!Array.isArray(assets) || assets.length === 0) return '';
  const names = assets.map((a) => ({ name: (a.name || '').toLowerCase(), url: a.browser_download_url || '' }));

  if (process.platform === 'darwin') {
    const armDmg = names.find((a) => a.name.endsWith('.dmg') && a.name.includes('arm64'));
    const intelDmg = names.find((a) => a.name.endsWith('.dmg') && !a.name.includes('arm64'));
    const chosen = process.arch === 'arm64' ? (armDmg || intelDmg) : (intelDmg || armDmg);
    if (chosen) return chosen.url;
  } else if (process.platform === 'win32') {
    const setupExe = names.find((a) => a.name.endsWith('.exe') && a.name.includes('setup'));
    const anyExe = names.find((a) => a.name.endsWith('.exe'));
    const chosen = setupExe || anyExe;
    if (chosen) return chosen.url;
  }
  return '';
}

ipcMain.handle('get-settings', () => {
  const settings = loadSettings();
  return {
    ...settings,
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch
  };
});

const LOCAL_CHANGELOG_FALLBACK = [
  {
    version: '1.2.0',
    title: 'OmniPull v1.2.0',
    date: '2026-12-10',
    notes: [
      'Dedicated YouTube & Video workspace tab (separate from Web Crawler) with full-width sequential yt-dlp queue, Add & Start button, and configurable cooldown delay (5s–30s).',
      'In-app What\'s New / Changelog modal synced with GitHub Releases.',
      '1-Click in-app Update Installer with live download progress for macOS and Windows.'
    ]
  },
  {
    version: '1.1.0',
    title: 'OmniPull v1.1.0',
    date: '2026-12-09',
    notes: [
      'Built-in auto-updating yt-dlp engine (macOS universal, Windows ARM64 & x64).',
      'Strict H.264 + AAC MP4 downloads (no VP9/AV1) with JDownloader naming convention.',
      'Embedded YouTube detection on crawled sites with an Include embedded YouTube toggle.',
      'Sequential Video Queue drawer with configurable cooldown delay (5s–30s) and Reveal in Finder / Explorer.',
      'Existing File Warning dialog (Skip, Keep both, or Overwrite) for both main saves and the Video Queue.',
      'In-app Changelog and 1-click Update Installer.'
    ]
  },
  {
    version: '1.0.0',
    title: 'OmniPull v1.0.0',
    date: '2026-12-04',
    notes: [
      'Initial cross-platform Electron release for macOS (Apple Silicon & Intel) and Windows (ARM64 & x64).',
      'Hidden Chromium crawler + live network media sniffer for high-resolution images and videos.',
      'Smart CDN duplicate collapsing (Google, WordPress Jetpack, Cloudflare, Shopify, Next.js).',
      'Resolution tier filters (HD / FHD / 2K / 4K+), full-size lightbox preview, and polite download throttling.'
    ]
  }
];

ipcMain.handle('get-changelog', async () => {
  const currentVersion = app.getVersion();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=10`, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'User-Agent': `OmniPull/${currentVersion}`
      },
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const releases = await res.json();
    if (!Array.isArray(releases) || releases.length === 0) {
      return { currentVersion, source: 'local', releases: LOCAL_CHANGELOG_FALLBACK };
    }
    const formatted = releases
      .filter((r) => !r.draft)
      .map((r) => {
        const version = String(r.tag_name || '').replace(/^v/i, '');
        const rawLines = String(r.body || '')
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith('#'));
        const notes = rawLines.map((l) => l.replace(/^[-*•]\s*/, '').replace(/\*\*/g, ''));
        return {
          version,
          title: r.name || `OmniPull v${version}`,
          date: r.published_at ? r.published_at.slice(0, 10) : '',
          notes: notes.length > 0 ? notes : ['Bug fixes and improvements.'],
          downloadUrl: pickBestReleaseAsset(r.assets) || r.html_url || '',
          releaseUrl: r.html_url || ''
        };
      });
    return { currentVersion, source: 'github', releases: formatted };
  } catch {
    return { currentVersion, source: 'local', releases: LOCAL_CHANGELOG_FALLBACK };
  } finally {
    clearTimeout(timer);
  }
});

ipcMain.handle('download-and-install-update', async (_event, payload) => {
  const downloadUrl = payload?.downloadUrl;
  const version = String(payload?.version || 'latest').replace(/[^a-zA-Z0-9._-]/g, '');
  if (!downloadUrl || !/^https:\/\/(github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)\//i.test(downloadUrl)) {
    throw new Error('Invalid update download URL.');
  }

  const updateDir = path.join(os.tmpdir(), 'omnipull-updates');
  fs.mkdirSync(updateDir, { recursive: true });
  const rawName = decodeURIComponent(new URL(downloadUrl).pathname.split('/').pop() || `OmniPull-${version}`);
  const safeName = sanitizeBaseFileName(rawName.replace(/\.[^.]+$/, ''));
  const ext = (rawName.match(/\.([a-zA-Z0-9]+)$/)?.[1] || (process.platform === 'darwin' ? 'dmg' : 'exe')).toLowerCase();
  const destPath = path.join(updateDir, `${safeName}.${ext}`);

  const sendUpdateProgress = (data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-download-progress', data);
    }
  };

  sendUpdateProgress({ percent: 0, status: 'Connecting…' });

  const response = await fetch(downloadUrl, {
    redirect: 'follow',
    headers: { 'User-Agent': `OmniPull/${app.getVersion()}` }
  });
  if (!response.ok) {
    throw new Error(`Failed to download update (HTTP ${response.status})`);
  }

  const totalBytes = parseInt(response.headers.get('content-length') || '0', 10) || 0;
  let receivedBytes = 0;
  const fileStream = fs.createWriteStream(destPath);

  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      fileStream.write(Buffer.from(value));
      receivedBytes += value.length;
      const percent = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : 0;
      sendUpdateProgress({ percent, receivedBytes, totalBytes, status: totalBytes > 0 ? `Downloading update… ${percent}%` : 'Downloading update…' });
    }
  } finally {
    await new Promise((resolve) => fileStream.end(resolve));
  }

  sendUpdateProgress({ percent: 100, status: 'Opening installer…' });
  const openErr = await shell.openPath(destPath);
  if (openErr) {
    shell.showItemInFolder(destPath);
  }
  return { ok: true, destPath };
});

ipcMain.handle('check-for-updates', async () => {
  const currentVersion = app.getVersion();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'User-Agent': `OmniPull/${currentVersion}`
      },
      signal: controller.signal
    });
    if (!res.ok) {
      return { currentVersion, updateAvailable: false, error: res.status === 404 ? 'No releases published yet' : `HTTP ${res.status}` };
    }
    const release = await res.json();
    const latestVersion = String(release.tag_name || '').replace(/^v/i, '');
    const updateAvailable = Boolean(latestVersion) && compareSemver(latestVersion, currentVersion) > 0;
    const downloadUrl = pickBestReleaseAsset(release.assets) || release.html_url || `https://github.com/${GITHUB_REPO}/releases/latest`;

    return {
      currentVersion,
      latestVersion,
      updateAvailable,
      downloadUrl,
      releaseUrl: release.html_url || `https://github.com/${GITHUB_REPO}/releases/latest`,
      releaseNotes: release.body || ''
    };
  } catch (err) {
    return { currentVersion, updateAvailable: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
});

ipcMain.handle('open-external', async (_event, url) => {
  if (typeof url === 'string' && /^https:\/\/(github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)\//i.test(url)) {
    await shell.openExternal(url);
    return { ok: true };
  }
  return { ok: false };
});

ipcMain.handle('get-session-status', async () => {
  const crawlerSession = getCrawlerSession();
  const cookies = await crawlerSession.cookies.get({});
  return {
    hasSession: cookies.length > 0,
    cookieCount: cookies.length
  };
});

ipcMain.handle('clear-session', async () => {
  const crawlerSession = getCrawlerSession();
  await crawlerSession.clearStorageData();
  await crawlerSession.clearCache();
  return { cleared: true };
});

ipcMain.handle('select-folder', async () => {
  const settings = loadSettings();
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose Download Folder',
    defaultPath: settings.downloadDir,
    properties: ['openDirectory', 'createDirectory']
  });

  if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
    return { canceled: true, downloadDir: settings.downloadDir };
  }

  const downloadDir = result.filePaths[0];
  saveSettings({ ...settings, downloadDir });
  return { canceled: false, downloadDir };
});

ipcMain.handle('open-folder', async (_event, folderPath) => {
  const target = folderPath || loadSettings().downloadDir;
  fs.mkdirSync(target, { recursive: true });
  await shell.openPath(target);
  return { ok: true };
});

ipcMain.handle('reveal-file', async (_event, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
    return { ok: true };
  }
  const fallback = loadSettings().downloadDir;
  fs.mkdirSync(fallback, { recursive: true });
  await shell.openPath(fallback);
  return { ok: true };
});

ipcMain.handle('open-login-window', async (_event, rawUrl) => {
  const targetUrl = normalizeTargetUrl(rawUrl);
  // Ensure hardened session is initialized
  getCrawlerSession();

  const loginWin = new BrowserWindow({
    width: 1000,
    height: 740,
    parent: mainWindow || undefined,
    title: `Site Login (Temporary Session) — ${targetUrl}`,
    webPreferences: {
      partition: CRAWLER_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: false
    }
  });

  loginWin.webContents.setUserAgent(getCleanUserAgent(loginWin.webContents));

  const updateTitle = (urlStr) => {
    try {
      const u = new URL(urlStr);
      const lock = u.protocol === 'https:' ? '🔒' : '⚠️';
      loginWin.setTitle(`${lock} ${u.origin}${u.pathname} — Temporary Session (cleared on quit)`);
    } catch {
      loginWin.setTitle('Site Login — Temporary Session');
    }
  };

  // Block navigation to non-http(s) protocols (e.g. file://, custom schemes)
  loginWin.webContents.on('will-navigate', (e, nextUrl) => {
    if (!/^https?:\/\//i.test(nextUrl)) {
      e.preventDefault();
      return;
    }
    updateTitle(nextUrl);
  });

  loginWin.webContents.on('did-navigate', (_e, nextUrl) => updateTitle(nextUrl));
  loginWin.webContents.on('did-navigate-in-page', (_e, nextUrl) => updateTitle(nextUrl));

  // Only allow https:// popups (e.g. OAuth windows) with strict sandboxed preferences
  loginWin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 600,
          height: 700,
          webPreferences: {
            partition: CRAWLER_PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            devTools: false
          }
        }
      };
    }
    return { action: 'deny' };
  });

  updateTitle(targetUrl);
  loginWin.loadURL(targetUrl);

  return new Promise((resolve) => {
    loginWin.on('closed', async () => {
      const cookies = await getCrawlerSession().cookies.get({});
      resolve({ closed: true, hasSession: cookies.length > 0, cookieCount: cookies.length });
    });
  });
});

ipcMain.handle('cancel-crawl', () => {
  if (activeCrawlWindow && !activeCrawlWindow.isDestroyed()) {
    activeCrawlWindow.destroy();
    activeCrawlWindow = null;
    return { cancelled: true };
  }
  return { cancelled: false };
});

async function probeDirectMediaUrl(targetUrl, userAgent) {
  const cleanPath = targetUrl.split('?')[0].split('#')[0];
  const looksLikeMedia = IMG_EXT_REGEX.test(cleanPath) || VID_EXT_REGEX.test(cleanPath);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(targetUrl, {
      method: 'HEAD',
      headers: { 'User-Agent': userAgent },
      redirect: 'follow',
      signal: controller.signal
    });
    if (res.ok) {
      const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const contentLength = parseInt(res.headers.get('content-length') || '0', 10) || 0;
      if (contentType.startsWith('image/') || contentType.startsWith('video/')) {
        return { isDirect: true, finalUrl: res.url || targetUrl, contentType, contentLength };
      }
      if (contentType.includes('text/html')) {
        return { isDirect: false };
      }
    }
  } catch {
    // HEAD may be unsupported by some servers; fall back to extension check
  } finally {
    clearTimeout(timer);
  }

  if (looksLikeMedia) {
    return { isDirect: true, finalUrl: targetUrl, contentType: '', contentLength: 0 };
  }
  return { isDirect: false };
}

ipcMain.handle('crawl-url', async (_event, options) => {
  const targetUrl = normalizeTargetUrl(options?.url);
  const autoScroll = Boolean(options?.autoScroll);

  if (activeCrawlWindow && !activeCrawlWindow.isDestroyed()) {
    activeCrawlWindow.destroy();
    activeCrawlWindow = null;
  }

  lastCrawledUrl = targetUrl;

  // Fast path 1: Supported video platform URL (YouTube, Vimeo, etc.) -> probe via auto-managed yt-dlp
  if (isYtDlpUrl(targetUrl)) {
    const ytResult = await probeYtDlp(targetUrl, app.getPath('userData'), sendCrawlStatus);
    lastCrawledUrl = ytResult.url;
    return ytResult;
  }

  const cleanUA = mainWindow && !mainWindow.isDestroyed()
    ? getCleanUserAgent(mainWindow.webContents)
    : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

  // Fast path: if the user pasted a direct image or video URL, load it directly without crawling HTML
  sendCrawlStatus('Checking URL…');
  const directCheck = await probeDirectMediaUrl(targetUrl, cleanUA);
  if (directCheck.isDirect) {
    const netMap = new Map([[directCheck.finalUrl, {
      contentType: directCheck.contentType,
      contentLength: directCheck.contentLength
    }]]);
    const merged = mergeAndProcessMedia([{
      url: directCheck.finalUrl,
      width: 0,
      height: 0,
      alt: 'Direct media URL',
      sourceType: 'direct-url',
      isVideoHint: directCheck.contentType.startsWith('video/') || VID_EXT_REGEX.test(directCheck.finalUrl)
    }], netMap);
    lastCrawledUrl = directCheck.finalUrl;
    return {
      url: directCheck.finalUrl,
      pageTitle: 'Direct Media File',
      items: merged,
      isDirectMedia: true,
      networkCount: 1
    };
  }

  const crawlerSession = getCrawlerSession();
  const networkMedia = new Map();

  const crawlWin = new BrowserWindow({
    show: false,
    width: 1440,
    height: 900,
    webPreferences: {
      partition: CRAWLER_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });
  activeCrawlWindow = crawlWin;

  crawlWin.webContents.setAudioMuted(true);
  crawlWin.webContents.setUserAgent(getCleanUserAgent(crawlWin.webContents));
  crawlWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const targetWebContentsId = crawlWin.webContents.id;

  const onHeadersReceived = (details, callback) => {
    try {
      if (details.webContentsId === targetWebContentsId && details.statusCode >= 200 && details.statusCode < 400) {
        const headers = details.responseHeaders || {};
        let contentType = '';
        let contentLength = 0;

        for (const [k, v] of Object.entries(headers)) {
          const lower = k.toLowerCase();
          if (lower === 'content-type' && Array.isArray(v) && v[0]) {
            contentType = v[0].split(';')[0].trim().toLowerCase();
          } else if (lower === 'content-length' && Array.isArray(v) && v[0]) {
            contentLength = parseInt(v[0], 10) || 0;
          }
        }

        if (contentType.startsWith('image/') || contentType.startsWith('video/')) {
          const prev = networkMedia.get(details.url);
          networkMedia.set(details.url, {
            contentType,
            contentLength: Math.max(prev?.contentLength || 0, contentLength)
          });
        }
      }
    } catch {
      // Ignore header inspection errors
    }
    callback({ cancel: false });
  };

  crawlerSession.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, onHeadersReceived);

  try {
    sendCrawlStatus('Loading webpage...');

    await new Promise((resolve, reject) => {
      let settled = false;
      const done = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        if (err) reject(err);
        else resolve();
      };

      const timeoutId = setTimeout(() => done(), 22000);

      crawlWin.webContents.once('did-finish-load', () => done());
      crawlWin.webContents.once('did-fail-load', (_e, errorCode, errorDesc, _url, isMainFrame) => {
        if (isMainFrame && errorCode !== -3) {
          done(new Error(`Failed to load page (${errorDesc || errorCode})`));
        }
      });
      crawlWin.once('closed', () => done(new Error('Crawl cancelled.')));

      crawlWin.loadURL(targetUrl).catch((err) => {
        if (err && !String(err.message).includes('ERR_ABORTED')) {
          done(err);
        }
      });
    });

    if (crawlWin.isDestroyed()) throw new Error('Crawl cancelled.');

    sendCrawlStatus('Waiting for dynamic media...');
    await delay(1200);

    if (autoScroll && !crawlWin.isDestroyed()) {
      sendCrawlStatus('Auto-scrolling to load lazy media...');
      await autoScrollPage(crawlWin.webContents);
    }

    if (crawlWin.isDestroyed()) throw new Error('Crawl cancelled.');

    sendCrawlStatus('Extracting images & videos...');
    const finalUrl = crawlWin.webContents.getURL() || targetUrl;
    lastCrawledUrl = finalUrl;

    const extracted = await crawlWin.webContents.executeJavaScript(buildDomExtractionScript(), true);
    const merged = mergeAndProcessMedia(extracted?.items || [], networkMedia);

    return {
      url: finalUrl,
      pageTitle: extracted?.pageTitle || '',
      items: merged,
      networkCount: networkMedia.size
    };
  } finally {
    crawlerSession.webRequest.onHeadersReceived(null);
    if (!crawlWin.isDestroyed()) {
      crawlWin.destroy();
    }
    if (activeCrawlWindow === crawlWin) {
      activeCrawlWindow = null;
    }
  }
});

function getExtensionFromContentType(contentType) {
  const mime = (contentType || '').split(';')[0].trim().toLowerCase();
  const map = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg',
    'image/avif': 'avif',
    'image/bmp': 'bmp',
    'image/x-icon': 'ico',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/ogg': 'ogg',
    'video/quicktime': 'mov',
    'video/x-m4v': 'm4v'
  };
  return map[mime] || '';
}

async function buildCookieHeader(crawlerSession, url) {
  try {
    const cookies = await crawlerSession.cookies.get({ url });
    if (!cookies || cookies.length === 0) return '';
    return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  } catch {
    return '';
  }
}

async function fetchBufferWithNode(url, { userAgent, referer, cookieHeader, timeoutMs = 30000 }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = {
      'User-Agent': userAgent,
      'Accept': 'image/avif,image/webp,image/apng,image/*,video/*,*/*;q=0.8'
    };
    if (referer) headers.Referer = referer;
    if (cookieHeader) headers.Cookie = cookieHeader;

    const response = await fetch(url, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: controller.signal
    });

    if (!response.ok) {
      const err = new Error(`HTTP ${response.status}`);
      err.status = response.status;
      err.retryAfter = response.headers.get('retry-after') || '';
      throw err;
    }

    const contentType = response.headers.get('content-type') || '';
    const arrayBuf = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.length === 0) {
      throw new Error('Empty response (0 bytes)');
    }

    return { buffer, contentType, status: response.status };
  } finally {
    clearTimeout(timer);
  }
}

function fetchBufferWithNet(url, { crawlerSession, userAgent, referer, useSessionCookies, timeoutMs = 30000 }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(result);
    };

    const req = net.request({
      method: 'GET',
      url,
      session: crawlerSession,
      useSessionCookies: Boolean(useSessionCookies),
      redirect: 'follow'
    });

    const timer = setTimeout(() => {
      try { req.abort(); } catch {}
      finish(new Error('Request timed out'));
    }, timeoutMs);

    if (userAgent) req.setHeader('User-Agent', userAgent);
    req.setHeader('Accept', 'image/avif,image/webp,image/apng,image/*,video/*,*/*;q=0.8');
    if (referer) req.setHeader('Referer', referer);

    req.on('response', (res) => {
      const status = res.statusCode || 0;
      const contentTypeHeader = res.headers['content-type'];
      const contentType = Array.isArray(contentTypeHeader) ? contentTypeHeader[0] : (contentTypeHeader || '');

      if (status < 200 || status >= 300) {
        res.on('data', () => {});
        res.on('end', () => finish(new Error(`HTTP ${status}`)));
        return;
      }

      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        if (buffer.length === 0) {
          finish(new Error('Empty response (0 bytes)'));
          return;
        }
        finish(null, { buffer, contentType, status });
      });
      res.on('error', (err) => finish(err));
    });

    req.on('error', (err) => finish(err));
    req.end();
  });
}

async function downloadMediaBuffer(url, { crawlerSession, userAgent, referer, sameSite }) {
  const cookieHeader = sameSite ? await buildCookieHeader(crawlerSession, url) : '';

  // Attempt 1: Node native fetch (immune to Chromium net::ERR_BLOCKED_BY_CLIENT, sends Referer & UA verbatim)
  try {
    return await fetchBufferWithNode(url, { userAgent, referer, cookieHeader });
  } catch (err1) {
    // Polite retry on HTTP 429 (Too Many Requests)
    if (err1.status === 429) {
      const retrySec = Math.min(Math.max(parseInt(err1.retryAfter, 10) || 2, 1), 5);
      await delay(retrySec * 1000);
      return await fetchBufferWithNode(url, { userAgent, referer, cookieHeader });
    }

    // Attempt 2: Retry without Referer (handles signed CDNs / S3 that reject cross-origin Referers)
    if (referer && /HTTP (400|401|403)/.test(err1.message)) {
      try {
        return await fetchBufferWithNode(url, { userAgent, referer: '', cookieHeader });
      } catch {
        // Fall through to Electron net.request fallback
      }
    }

    // Attempt 3: Fallback to Electron net.request (handles corporate proxies / Chromium TLS)
    try {
      return await fetchBufferWithNet(url, {
        crawlerSession,
        userAgent,
        referer,
        useSessionCookies: sameSite
      });
    } catch {
      throw err1;
    }
  }
}

ipcMain.handle('check-existing-files', (_event, payload) => {
  const items = Array.isArray(payload?.items) ? payload.items : [];
  const folderPath = payload?.folderPath || loadSettings().downloadDir;
  const existing = [];

  for (const item of items) {
    const safeBase = sanitizeBaseFileName(item.name);
    const safeExt = (item.type || 'bin').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
    const fullPath = path.join(folderPath, `${safeBase}.${safeExt}`);
    if (fs.existsSync(fullPath)) {
      existing.push({ name: `${safeBase}.${safeExt}`, fullPath, url: item.url });
    }
  }

  return {
    existingCount: existing.length,
    existing
  };
});

ipcMain.handle('download-items', async (_event, payload) => {
  const items = Array.isArray(payload?.items) ? payload.items : [];
  const folderPath = payload?.folderPath || loadSettings().downloadDir;
  const referer = payload?.referer || lastCrawledUrl || '';
  const conflictMode = payload?.conflictMode || 'rename';

  if (items.length === 0) {
    return { succeeded: 0, skipped: 0, failed: 0, folderPath, savedFiles: [], errors: [] };
  }

  fs.mkdirSync(folderPath, { recursive: true });
  const crawlerSession = getCrawlerSession();
  const cleanUA = mainWindow && !mainWindow.isDestroyed()
    ? getCleanUserAgent(mainWindow.webContents)
    : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

  let completed = 0;
  let succeeded = 0;
  let skipped = 0;
  let failed = 0;
  const savedFiles = [];
  const errors = [];

  const downloadOne = async (item) => {
    try {
      if (item.sourceType === 'yt-dlp') {
        const ytRes = await downloadWithYtDlp(item, folderPath, app.getPath('userData'), (percent) => {
          sendDownloadProgress({
            completed,
            total: items.length,
            succeeded,
            failed,
            percent,
            currentName: `${item.name}.${item.type}`
          });
        }, conflictMode);
        if (ytRes && typeof ytRes === 'object' && ytRes.skipped) {
          skipped++;
          return;
        }
        savedFiles.push(typeof ytRes === 'string' ? ytRes : ytRes?.savedPath || '');
      } else if (item.url.startsWith('data:')) {
        const match = item.url.match(/^data:([^;]+)(;base64)?,(.*)$/s);
        if (!match) throw new Error('Invalid data URL');
        const isBase64 = Boolean(match[2]);
        const buffer = isBase64
          ? Buffer.from(match[3], 'base64')
          : Buffer.from(decodeURIComponent(match[3]), 'utf8');
        const ext = getExtensionFromContentType(match[1]) || item.type || 'svg';
        const resolved = getTargetFilePath(folderPath, item.name, ext, conflictMode);
        if (resolved.shouldSkip) {
          skipped++;
          return;
        }
        await fs.promises.writeFile(resolved.targetFile, buffer);
        savedFiles.push(resolved.targetFile);
      } else {
        // Fast skip check before fetching if filename with expected extension already exists
        if (conflictMode === 'skip') {
          const preCheck = getTargetFilePath(folderPath, item.name, item.type || 'bin', 'skip');
          if (preCheck.shouldSkip) {
            skipped++;
            return;
          }
        }

        const sameSite = Boolean(referer && isSameSiteDomain(item.url, referer));
        const result = await downloadMediaBuffer(item.url, {
          crawlerSession,
          userAgent: cleanUA,
          referer,
          sameSite
        });

        // Guard against saving an HTML error page instead of media
        if (result.contentType && result.contentType.toLowerCase().includes('text/html')) {
          throw new Error('Server returned HTML instead of media');
        }

        const detectedExt = getExtensionFromContentType(result.contentType);
        const finalExt = detectedExt || item.type || 'bin';
        const resolved = getTargetFilePath(folderPath, item.name, finalExt, conflictMode);
        if (resolved.shouldSkip) {
          skipped++;
          return;
        }
        await fs.promises.writeFile(resolved.targetFile, result.buffer);
        savedFiles.push(resolved.targetFile);
      }

      succeeded++;
    } catch (err) {
      failed++;
      console.error(`[OmniPull download failed] ${item.url}:`, err.message);
      errors.push({ url: item.url, name: item.name, error: err.message });
    } finally {
      completed++;
      sendDownloadProgress({
        completed,
        total: items.length,
        succeeded,
        failed,
        currentName: `${item.name}.${item.type}`
      });
    }
  };

  const throttleMode = payload?.throttleMode || 'normal';
  const throttleConfig = throttleMode === 'gentle'
    ? { concurrency: 1, delayMs: 800 }
    : throttleMode === 'polite'
      ? { concurrency: 2, delayMs: 350 }
      : { concurrency: 4, delayMs: 0 };

  let cursor = 0;
  const workers = Array.from({ length: Math.min(throttleConfig.concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await downloadOne(items[idx]);
      if (throttleConfig.delayMs > 0 && cursor < items.length) {
        await delay(throttleConfig.delayMs);
      }
    }
  });

  await Promise.all(workers);

  return { succeeded, skipped, failed, folderPath, savedFiles, errors };
});

ipcMain.handle('queue-probe-url', async (_event, rawUrl) => {
  const targetUrl = normalizeTargetUrl(rawUrl);
  const res = await probeYtDlp(targetUrl, app.getPath('userData'));
  const videoItem = res.items?.[0];
  if (!videoItem) throw new Error('No video found at URL');
  return videoItem;
});

ipcMain.handle('queue-download-item', async (_event, payload) => {
  const item = payload?.item;
  const queueId = payload?.queueId;
  const folderPath = payload?.folderPath || loadSettings().downloadDir;
  const conflictMode = payload?.conflictMode || 'rename';
  if (!item || !item.url) throw new Error('Invalid queue item');

  const ytRes = await downloadWithYtDlp(item, folderPath, app.getPath('userData'), (percent) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('queue-progress', { queueId, percent });
    }
  }, conflictMode);

  if (ytRes && typeof ytRes === 'object' && ytRes.skipped) {
    return { savedPath: ytRes.savedPath, skipped: true };
  }
  return { savedPath: typeof ytRes === 'string' ? ytRes : ytRes?.savedPath || '', skipped: false };
});

ipcMain.handle('cancel-queue-download', () => {
  return { cancelled: cancelActiveYtDlpDownload() };
});

app.whenReady().then(() => {
  createMainWindow();

  // Silently ensure yt-dlp is installed and up to date (once every 24h) in the background
  setTimeout(() => {
    autoUpdateYtDlpInBackground(app.getPath('userData'));
  }, 4000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
