// State
let allItems = [];
let filteredItems = [];
let selectedUrls = new Set();
let currentMediaType = 'all'; // 'all' | 'images' | 'video'
let currentDownloadDir = '';
let lastCrawledUrl = '';
let isCrawling = false;
let activeLightboxItem = null;

// DOM Elements
const topBar = document.getElementById('top-bar');
const crawlForm = document.getElementById('crawl-form');
const urlInput = document.getElementById('url-input');
const crawlBtn = document.getElementById('crawl-btn');
const crawlBtnLabel = document.getElementById('crawl-btn-label');
const themeToggle = document.getElementById('theme-toggle');

const sessionMenuBtn = document.getElementById('session-menu-btn');
const sessionPopover = document.getElementById('session-popover');
const sessionDot = document.getElementById('session-dot');
const loginBtn = document.getElementById('login-btn');
const clearSessionBtn = document.getElementById('clear-session-btn');

const mediaTypeTabs = document.getElementById('media-type-tabs');
const searchInput = document.getElementById('search-input');
const sortSelect = document.getElementById('sort-select');

const filtersMenuBtn = document.getElementById('filters-menu-btn');
const filtersPopover = document.getElementById('filters-popover');
const filterBadge = document.getElementById('filter-badge');
const resetFiltersBtn = document.getElementById('reset-filters-btn');
const formatSelect = document.getElementById('format-select');
const resPresets = document.getElementById('res-presets');
const minWidthRange = document.getElementById('min-width-range');
const minWidthVal = document.getElementById('min-width-val');
const highestResCheckbox = document.getElementById('highest-res-checkbox');
const includeYtEmbedsCheckbox = document.getElementById('include-yt-embeds-checkbox');
const autoScrollCheckbox = document.getElementById('autoscroll-checkbox');
const throttleSelect = document.getElementById('throttle-select');
const appVersionLabel = document.getElementById('app-version-label');
const openChangelogBtn = document.getElementById('open-changelog-btn');
const checkUpdatesBtn = document.getElementById('check-updates-btn');

const updateBanner = document.getElementById('update-banner');
const updateBannerText = document.getElementById('update-banner-text');
const updateProgressWrap = document.getElementById('update-progress-wrap');
const updateProgressBar = document.getElementById('update-progress-bar');
const updateProgressText = document.getElementById('update-progress-text');
const updateChangelogBtn = document.getElementById('update-changelog-btn');
const updateDownloadBtn = document.getElementById('update-download-btn');
const updateDismissBtn = document.getElementById('update-dismiss-btn');

const changelogModal = document.getElementById('changelog-modal');
const changelogBackdrop = document.getElementById('changelog-backdrop');
const changelogCloseBtn = document.getElementById('changelog-close-btn');
const changelogCheckBtn = document.getElementById('changelog-check-btn');
const changelogSubtitle = document.getElementById('changelog-subtitle');
const changelogBody = document.getElementById('changelog-body');

let pendingUpdateInfo = null;
let isInstallingUpdate = false;

let activeMinResolution = 0;

const folderNameDisplay = document.getElementById('folder-name-display');
const chooseFolderBtn = document.getElementById('choose-folder-btn');
const openFolderBtn = document.getElementById('open-folder-btn');

const selectAllCheckbox = document.getElementById('select-all-checkbox');
const clearSelectedBtn = document.getElementById('clear-selected-btn');
const visibleCountEl = document.getElementById('visible-count');
const selectedCountEl = document.getElementById('selected-count');
const downloadSelectedBtn = document.getElementById('download-selected-btn');
const downloadProgressWrap = document.getElementById('download-progress-wrap');
const downloadProgressBar = document.getElementById('download-progress-bar');
const downloadProgressText = document.getElementById('download-progress-text');

const loader = document.getElementById('loader');
const loaderText = document.getElementById('loader-text');
const emptyState = document.getElementById('empty-state');
const emptyTitle = document.getElementById('empty-title');
const emptySubtitle = document.getElementById('empty-subtitle');
const mediaGrid = document.getElementById('media-grid');
const statusMessage = document.getElementById('status-message');

const lightbox = document.getElementById('lightbox');
const lightboxBackdrop = document.getElementById('lightbox-backdrop');
const lightboxCloseBtn = document.getElementById('lightbox-close-btn');
const lightboxPrevBtn = document.getElementById('lightbox-prev-btn');
const lightboxNextBtn = document.getElementById('lightbox-next-btn');
const lightboxZoomBtn = document.getElementById('lightbox-zoom-btn');
const lightboxSelectBtn = document.getElementById('lightbox-select-btn');
const lightboxDownloadBtn = document.getElementById('lightbox-download-btn');
const lightboxName = document.getElementById('lightbox-name');
const lightboxMeta = document.getElementById('lightbox-meta');
const lightboxContent = document.getElementById('lightbox-content');
const lightboxUrl = document.getElementById('lightbox-url');

let lightboxActualSize = false;

const toastEl = document.getElementById('toast');
const toastMessage = document.getElementById('toast-message');
const toastOpenBtn = document.getElementById('toast-open-btn');
const toastCloseBtn = document.getElementById('toast-close-btn');
let toastTimer = null;

// Conflict Warning Modal DOM
const conflictModal = document.getElementById('conflict-modal');
const conflictBackdrop = document.getElementById('conflict-backdrop');
const conflictTitle = document.getElementById('conflict-title');
const conflictDesc = document.getElementById('conflict-desc');
const conflictFileList = document.getElementById('conflict-file-list');
const conflictApplyAllWrap = document.getElementById('conflict-apply-all-wrap');
const conflictApplyAllCheckbox = document.getElementById('conflict-apply-all-checkbox');
const conflictCancelBtn = document.getElementById('conflict-cancel-btn');
const conflictSkipBtn = document.getElementById('conflict-skip-btn');
const conflictRenameBtn = document.getElementById('conflict-rename-btn');
const conflictOverwriteBtn = document.getElementById('conflict-overwrite-btn');

// App Sections & Video Queue DOM & State
const appNavTabs = document.getElementById('app-nav-tabs');
const sectionCrawler = document.getElementById('section-crawler');
const sectionYoutube = document.getElementById('section-youtube');
const queueCountBadge = document.getElementById('queue-count-badge');
const queueSubtitle = document.getElementById('queue-subtitle');
const queueUrlsInput = document.getElementById('queue-urls-input');
const queueDelaySelect = document.getElementById('queue-delay-select');
const queueAddBtn = document.getElementById('queue-add-btn');
const queueAddStartBtn = document.getElementById('queue-add-start-btn');
const queueStartBtn = document.getElementById('queue-start-btn');
const queueStopBtn = document.getElementById('queue-stop-btn');
const queueClearDoneBtn = document.getElementById('queue-clear-done-btn');
const queueListEl = document.getElementById('queue-list');
const queueChooseFolderBtn = document.getElementById('queue-choose-folder-btn');
const queueFolderNameDisplay = document.getElementById('queue-folder-name-display');
const queueOpenFolderBtn = document.getElementById('queue-open-folder-btn');

let activeSection = 'crawler'; // 'crawler' | 'youtube'

let videoQueue = []; // { id, url, title, name, poster, status: 'pending'|'probing'|'downloading'|'done'|'error', percent, error, probedItem }
let isQueueRunning = false;
let stopQueueRequested = false;
let queueIdCounter = 1;

// Init
document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  setupEventListeners();
  await initSettings();
  await refreshSessionStatus();
  setTimeout(() => runUpdateCheck(true), 2500);
});

async function initSettings() {
  const settings = await window.omniPull.getSettings();
  setDownloadFolderUI(settings.downloadDir);
  if (settings.version && appVersionLabel) {
    appVersionLabel.textContent = `OmniPull v${settings.version}`;
  }

  if (settings.platform === 'darwin') {
    topBar.classList.add('is-mac');
  }
}

async function runUpdateCheck(silent = false) {
  if (!silent) {
    checkUpdatesBtn.textContent = 'Checking…';
    if (changelogCheckBtn) changelogCheckBtn.textContent = 'Checking…';
  }
  const info = await window.omniPull.checkForUpdates();
  if (!silent) {
    checkUpdatesBtn.textContent = 'Check for updates';
    if (changelogCheckBtn) changelogCheckBtn.textContent = 'Check for updates';
  }

  if (info.updateAvailable) {
    pendingUpdateInfo = info;
    updateBannerText.textContent = `OmniPull v${info.latestVersion} is available (you have v${info.currentVersion}).`;
    updateBanner.classList.remove('hidden');
  } else if (!silent) {
    closePopovers();
    if (info.error && !info.error.includes('No releases')) {
      showToast(`Could not check for updates (${info.error})`, { type: 'error' });
    } else {
      showToast(`You're up to date (v${info.currentVersion}).`, { type: 'success' });
    }
  }
}

async function installPendingUpdate(info) {
  const target = info || pendingUpdateInfo;
  if (!target || !target.downloadUrl || isInstallingUpdate) return;

  isInstallingUpdate = true;
  updateBanner.classList.remove('hidden');
  updateProgressWrap.classList.remove('hidden');
  updateProgressBar.style.width = '0%';
  updateProgressText.textContent = '0%';
  updateDownloadBtn.disabled = true;
  updateDownloadBtn.textContent = 'Downloading…';

  try {
    await window.omniPull.downloadAndInstallUpdate({
      downloadUrl: target.downloadUrl,
      version: target.latestVersion || target.version
    });
    updateBannerText.textContent = `Installer opened for v${target.latestVersion || target.version}.`;
    showToast('Update installer launched!', { type: 'success' });
  } catch (err) {
    showToast(`Update download failed: ${err.message}`, { type: 'error' });
    // Offer fallback to browser download
    window.omniPull.openExternal(target.releaseUrl || target.downloadUrl);
  } finally {
    isInstallingUpdate = false;
    updateDownloadBtn.disabled = false;
    updateDownloadBtn.textContent = 'Install Update';
    setTimeout(() => updateProgressWrap.classList.add('hidden'), 3000);
  }
}

async function openChangelogModal() {
  closePopovers();
  changelogModal.classList.remove('hidden');
  changelogBody.innerHTML = '<div class="queue-empty">Loading release history…</div>';

  const data = await window.omniPull.getChangelog();
  changelogSubtitle.textContent = `Installed: v${data.currentVersion}`;
  const releases = data.releases || [];

  if (releases.length === 0) {
    changelogBody.innerHTML = '<div class="queue-empty">No release notes found.</div>';
    return;
  }

  changelogBody.innerHTML = '';
  releases.forEach((rel) => {
    const entry = document.createElement('div');
    entry.className = 'changelog-entry';

    const header = document.createElement('div');
    header.className = 'changelog-entry-header';

    const verGroup = document.createElement('div');
    verGroup.className = 'changelog-version-group';

    const verEl = document.createElement('span');
    verEl.className = 'changelog-version';
    verEl.textContent = `v${rel.version}`;
    verGroup.appendChild(verEl);

    if (rel.version === data.currentVersion) {
      const curBadge = document.createElement('span');
      curBadge.className = 'inline-badge';
      curBadge.textContent = 'Installed';
      verGroup.appendChild(curBadge);
    }

    if (rel.date) {
      const dateEl = document.createElement('span');
      dateEl.className = 'changelog-date';
      dateEl.textContent = rel.date;
      verGroup.appendChild(dateEl);
    }

    header.appendChild(verGroup);

    if (rel.downloadUrl && rel.version !== data.currentVersion) {
      const dlBtn = document.createElement('button');
      dlBtn.className = 'secondary-btn';
      dlBtn.textContent = 'Install';
      dlBtn.addEventListener('click', () => {
        changelogModal.classList.add('hidden');
        installPendingUpdate({
          downloadUrl: rel.downloadUrl,
          releaseUrl: rel.releaseUrl,
          latestVersion: rel.version
        });
      });
      header.appendChild(dlBtn);
    }

    const list = document.createElement('ul');
    list.className = 'changelog-notes';
    (rel.notes || []).forEach((line) => {
      const li = document.createElement('li');
      li.textContent = line;
      list.appendChild(li);
    });

    entry.appendChild(header);
    entry.appendChild(list);
    changelogBody.appendChild(entry);
  });
}

function setDownloadFolderUI(fullPath) {
  currentDownloadDir = fullPath;
  const parts = fullPath.replace(/[/\\]+$/, '').split(/[/\\]/);
  const folderName = parts[parts.length - 1] || fullPath;
  folderNameDisplay.textContent = folderName;
  chooseFolderBtn.title = `Save to: ${fullPath} (click to change)`;
  if (queueFolderNameDisplay) {
    queueFolderNameDisplay.textContent = folderName;
    queueChooseFolderBtn.title = `Save to: ${fullPath} (click to change)`;
  }
}

async function refreshSessionStatus() {
  const status = await window.omniPull.getSessionStatus();
  sessionDot.classList.toggle('hidden', !status.hasSession);
  clearSessionBtn.classList.toggle('hidden', !status.hasSession);
}

// Theme
function initTheme() {
  const saved = localStorage.getItem('omnipull-theme') || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
  renderThemeIcon(saved);
}

function renderThemeIcon(theme) {
  themeToggle.innerHTML = theme === 'dark'
    ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`
    : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
}

function closePopovers() {
  sessionPopover.classList.add('hidden');
  filtersPopover.classList.add('hidden');
}

// Event Listeners
function setupEventListeners() {
  themeToggle.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('omnipull-theme', next);
    renderThemeIcon(next);
  });

  // Popover toggles
  sessionMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasHidden = sessionPopover.classList.contains('hidden');
    closePopovers();
    if (wasHidden) sessionPopover.classList.remove('hidden');
  });

  filtersMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasHidden = filtersPopover.classList.contains('hidden');
    closePopovers();
    if (wasHidden) filtersPopover.classList.remove('hidden');
  });

  sessionPopover.addEventListener('click', (e) => e.stopPropagation());
  filtersPopover.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', closePopovers);

  crawlForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isCrawling) {
      await window.omniPull.cancelCrawl();
      return;
    }
    await startCrawl();
  });

  loginBtn.addEventListener('click', async () => {
    const targetUrl = urlInput.value.trim();
    if (!targetUrl) {
      closePopovers();
      urlInput.focus();
      showStatus('Paste the site URL first before signing in.', true);
      return;
    }
    closePopovers();
    showStatus('Sign in inside the temporary window, then close it to crawl.');
    try {
      await window.omniPull.openLoginWindow(targetUrl);
      await refreshSessionStatus();
      showStatus('Temporary session ready (clears on quit).');
    } catch (err) {
      showStatus(err?.message || 'Could not open login window.', true);
    }
  });

  clearSessionBtn.addEventListener('click', async () => {
    await window.omniPull.clearSession();
    await refreshSessionStatus();
    closePopovers();
    showStatus('Temporary login session cleared.');
  });

  chooseFolderBtn.addEventListener('click', async () => {
    const res = await window.omniPull.selectFolder();
    if (!res.canceled && res.downloadDir) {
      setDownloadFolderUI(res.downloadDir);
      showStatus('Destination folder updated.');
    }
  });

  openFolderBtn.addEventListener('click', () => {
    window.omniPull.openFolder(currentDownloadDir);
  });

  mediaTypeTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    mediaTypeTabs.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentMediaType = btn.dataset.type;
    applyFilters();
  });

  searchInput.addEventListener('input', applyFilters);
  sortSelect.addEventListener('change', applyFilters);
  formatSelect.addEventListener('change', applyFilters);
  highestResCheckbox.addEventListener('change', applyFilters);
  includeYtEmbedsCheckbox.addEventListener('change', applyFilters);

  resPresets.addEventListener('click', (e) => {
    const chip = e.target.closest('.res-chip');
    if (!chip) return;
    setMinResolution(parseInt(chip.dataset.min, 10) || 0);
    applyFilters();
  });

  minWidthRange.addEventListener('input', (e) => {
    setMinResolution(parseInt(e.target.value, 10) || 0);
    applyFilters();
  });

  resetFiltersBtn.addEventListener('click', () => {
    formatSelect.value = 'all';
    setMinResolution(0);
    highestResCheckbox.checked = true;
    includeYtEmbedsCheckbox.checked = true;
    searchInput.value = '';
    applyFilters();
  });

  selectAllCheckbox.addEventListener('change', (e) => {
    if (e.target.checked) {
      filteredItems.forEach((item) => selectedUrls.add(item.url));
    } else {
      filteredItems.forEach((item) => selectedUrls.delete(item.url));
    }
    updateSelectionUI();
    syncCardSelectionStyles();
  });

  clearSelectedBtn.addEventListener('click', () => {
    selectedUrls.clear();
    updateSelectionUI();
    syncCardSelectionStyles();
    syncLightboxSelectBtn();
  });

  downloadSelectedBtn.addEventListener('click', () => {
    const toDownload = filteredItems.filter((item) => selectedUrls.has(item.url));
    downloadBatch(toDownload);
  });

  // Top-level App Section Switcher (Web Crawler <-> YouTube & Video)
  const switchSection = (sectionName) => {
    activeSection = sectionName;
    closePopovers();
    appNavTabs.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.section === sectionName);
    });
    const isYoutube = sectionName === 'youtube';
    sectionCrawler.classList.toggle('hidden', isYoutube);
    sectionYoutube.classList.toggle('hidden', !isYoutube);
    crawlForm.classList.toggle('hidden', isYoutube);
    if (isYoutube) queueUrlsInput.focus();
  };

  appNavTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn || !btn.dataset.section) return;
    switchSection(btn.dataset.section);
  });

  const parseAndQueueInput = () => {
    const lines = queueUrlsInput.value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => Boolean(l));
    if (lines.length === 0) return 0;
    addUrlsToQueue(lines);
    queueUrlsInput.value = '';
    return lines.length;
  };

  queueAddBtn.addEventListener('click', () => {
    parseAndQueueInput();
  });

  queueAddStartBtn.addEventListener('click', () => {
    parseAndQueueInput();
    runVideoQueue();
  });

  queueStartBtn.addEventListener('click', runVideoQueue);
  queueStopBtn.addEventListener('click', async () => {
    stopQueueRequested = true;
    await window.omniPull.cancelQueueDownload();
  });
  queueClearDoneBtn.addEventListener('click', () => {
    videoQueue = videoQueue.filter((q) => q.status !== 'done');
    renderQueue();
  });

  queueChooseFolderBtn.addEventListener('click', async () => {
    const res = await window.omniPull.selectFolder();
    if (!res.canceled && res.downloadDir) {
      setDownloadFolderUI(res.downloadDir);
      showStatus('Destination folder updated.');
    }
  });

  queueOpenFolderBtn.addEventListener('click', () => {
    window.omniPull.openFolder(currentDownloadDir);
  });

  window.omniPull.onQueueProgress(({ queueId, percent }) => {
    const entry = videoQueue.find((q) => q.id === queueId);
    if (!entry) return;
    entry.percent = percent;
    entry.statusText = `Downloading ${percent}%`;
    renderQueue();
  });

  // Update banner, 1-click installer & Changelog modal
  openChangelogBtn.addEventListener('click', openChangelogModal);
  updateChangelogBtn.addEventListener('click', openChangelogModal);
  changelogBackdrop.addEventListener('click', () => changelogModal.classList.add('hidden'));
  changelogCloseBtn.addEventListener('click', () => changelogModal.classList.add('hidden'));
  changelogCheckBtn.addEventListener('click', () => runUpdateCheck(false));

  checkUpdatesBtn.addEventListener('click', () => runUpdateCheck(false));
  updateDownloadBtn.addEventListener('click', () => installPendingUpdate());
  updateDismissBtn.addEventListener('click', () => {
    updateBanner.classList.add('hidden');
  });

  window.omniPull.onUpdateDownloadProgress((data) => {
    updateProgressWrap.classList.remove('hidden');
    updateProgressBar.style.width = `${data.percent || 0}%`;
    updateProgressText.textContent = data.status || `${data.percent || 0}%`;
  });

  // Toast controls
  toastOpenBtn.addEventListener('click', () => {
    window.omniPull.openFolder(currentDownloadDir);
    toastEl.classList.add('hidden');
  });
  toastCloseBtn.addEventListener('click', () => {
    toastEl.classList.add('hidden');
  });

  // Lightbox
  lightboxBackdrop.addEventListener('click', closeLightbox);
  lightboxCloseBtn.addEventListener('click', closeLightbox);
  lightboxPrevBtn.addEventListener('click', () => navigateLightbox(-1));
  lightboxNextBtn.addEventListener('click', () => navigateLightbox(1));
  lightboxZoomBtn.addEventListener('click', toggleLightboxZoom);
  lightboxSelectBtn.addEventListener('click', () => {
    if (!activeLightboxItem) return;
    const isNowSelected = !selectedUrls.has(activeLightboxItem.url);
    if (isNowSelected) selectedUrls.add(activeLightboxItem.url);
    else selectedUrls.delete(activeLightboxItem.url);
    updateSelectionUI();
    syncCardSelectionStyles();
    syncLightboxSelectBtn();
  });
  lightboxDownloadBtn.addEventListener('click', () => {
    if (activeLightboxItem) downloadBatch([activeLightboxItem]);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closePopovers();
      if (!lightbox.classList.contains('hidden')) closeLightbox();
    } else if (!lightbox.classList.contains('hidden')) {
      if (e.key === 'ArrowLeft') navigateLightbox(-1);
      else if (e.key === 'ArrowRight') navigateLightbox(1);
    }
  });

  window.omniPull.onCrawlStatus((msg) => {
    loaderText.textContent = msg;
  });

  window.omniPull.onDownloadProgress((data) => {
    downloadProgressWrap.classList.remove('hidden');
    if (typeof data.percent === 'number') {
      downloadProgressBar.style.width = `${data.percent}%`;
      downloadProgressText.textContent = `${data.percent}%`;
    } else {
      const pct = data.total > 0 ? Math.round((data.completed / data.total) * 100) : 0;
      downloadProgressBar.style.width = `${pct}%`;
      downloadProgressText.textContent = `${data.completed} / ${data.total}`;
    }
  });
}

// Crawling
async function startCrawl() {
  const rawUrl = urlInput.value.trim();
  if (!rawUrl) {
    urlInput.focus();
    showStatus('Please paste a URL first.', true);
    return;
  }

  closePopovers();
  isCrawling = true;
  crawlBtn.classList.add('danger');
  crawlBtnLabel.textContent = 'Cancel';
  loader.classList.remove('hidden');
  loaderText.textContent = 'Launching crawler…';
  emptyState.classList.add('hidden');
  mediaGrid.innerHTML = '';
  selectedUrls.clear();
  updateSelectionUI();

  try {
    const result = await window.omniPull.crawlUrl({
      url: rawUrl,
      autoScroll: autoScrollCheckbox.checked
    });

    lastCrawledUrl = result.url;
    urlInput.value = result.url;
    allItems = result.items || [];
    if ((result.isDirectMedia || result.isYtDlp) && allItems.length > 0) {
      selectedUrls.add(allItems[0].url);
    }
    applyFilters();
    showStatus(
      result.isYtDlp
        ? `Ready to save video: ${result.pageTitle || result.url}`
        : result.isDirectMedia
          ? 'Loaded direct media file — ready to preview or save.'
          : `Found ${allItems.length} items on ${result.pageTitle || result.url}`
    );
  } catch (err) {
    allItems = [];
    filteredItems = [];
    visibleCountEl.textContent = '0';
    emptyTitle.textContent = 'Unable to crawl page';
    emptySubtitle.textContent = err?.message || 'An unexpected error occurred while loading this URL.';
    emptyState.classList.remove('hidden');
    showStatus('Crawl failed.', true);
  } finally {
    isCrawling = false;
    crawlBtn.classList.remove('danger');
    crawlBtnLabel.textContent = 'Crawl';
    loader.classList.add('hidden');
    await refreshSessionStatus();
  }
}

// Resolution Helpers
function getLongestEdge(item) {
  return Math.max(item.width || 0, item.height || 0, item.hintWidth || 0);
}

function getResolutionTier(px) {
  if (px >= 3840) return '4K';
  if (px >= 2560) return '2K';
  if (px >= 1920) return 'FHD';
  if (px >= 1280) return 'HD';
  return '';
}

function formatResolutionLabel(px) {
  if (!px || px <= 0) return 'Any';
  if (px === 3840) return '4K+ (3840px)';
  if (px === 2560) return '2K+ (2560px)';
  if (px === 1920) return 'FHD+ (1920px)';
  if (px === 1280) return 'HD+ (1280px)';
  return `${px}px+`;
}

function setMinResolution(px) {
  activeMinResolution = px;
  minWidthRange.value = String(Math.min(px, 4000));
  minWidthVal.textContent = formatResolutionLabel(px);

  resPresets.querySelectorAll('.res-chip').forEach((chip) => {
    const chipMin = parseInt(chip.dataset.min, 10) || 0;
    chip.classList.toggle('active', chipMin === px);
  });
}

// Filtering & Sorting
function updateFilterBadge() {
  let activeCount = 0;
  if (formatSelect.value !== 'all') activeCount++;
  if (activeMinResolution > 0) activeCount++;
  if (!highestResCheckbox.checked) activeCount++;
  if (!includeYtEmbedsCheckbox.checked) activeCount++;

  if (activeCount > 0) {
    const tierLabel = activeCount === 1 && activeMinResolution > 0
      ? (getResolutionTier(activeMinResolution) ? `${getResolutionTier(activeMinResolution)}+` : `${activeMinResolution}px+`)
      : String(activeCount);
    filterBadge.textContent = tierLabel;
    filterBadge.classList.remove('hidden');
  } else {
    filterBadge.classList.add('hidden');
  }
}

function applyFilters() {
  updateFilterBadge();

  const query = searchInput.value.toLowerCase().trim();
  const minRes = activeMinResolution;
  const sortBy = sortSelect.value;
  const specificFormat = formatSelect.value;
  const highestResOnly = highestResCheckbox.checked;
  const includeYtEmbeds = includeYtEmbedsCheckbox.checked;

  filteredItems = allItems.filter((item) => {
    if (highestResOnly && !item.isBestVariant) return false;
    if (!includeYtEmbeds && item.isEmbeddedYouTube) return false;

    if (currentMediaType === 'images' && item.isVideo) return false;
    if (currentMediaType === 'video' && !item.isVideo) return false;

    if (specificFormat !== 'all' && item.type !== specificFormat) return false;

    const longestEdge = getLongestEdge(item);
    const tier = getResolutionTier(longestEdge);

    if (minRes > 0) {
      if (longestEdge < minRes) return false;
    }

    if (query) {
      const tierKeywords = tier === '4K' ? '4k uhd 2160p'
        : tier === '2K' ? '2k qhd 1440p'
        : tier === 'FHD' ? 'fhd 1080p fullhd'
        : tier === 'HD' ? 'hd 720p' : '';
      const hay = `${item.name} ${item.alt} ${item.type} ${item.url} ${tierKeywords}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }

    return true;
  });

  filteredItems.sort((a, b) => {
    const areaA = (a.width * a.height) || (a.hintWidth * a.hintWidth) || 0;
    const areaB = (b.width * b.height) || (b.hintWidth * b.hintWidth) || 0;

    if (sortBy === 'size-desc') return areaB - areaA || (b.contentLength - a.contentLength);
    if (sortBy === 'size-asc') return areaA - areaB;
    if (sortBy === 'bytes-desc') return (b.contentLength || 0) - (a.contentLength || 0) || areaB - areaA;
    if (sortBy === 'name-asc') return a.name.localeCompare(b.name);
    return 0;
  });

  visibleCountEl.textContent = filteredItems.length;
  updateSelectionUI();
  renderGrid();
}

function updateSelectionUI() {
  const selectedInView = filteredItems.filter((i) => selectedUrls.has(i.url)).length;
  selectedCountEl.textContent = selectedInView;
  selectAllCheckbox.checked = filteredItems.length > 0 && selectedInView === filteredItems.length;
  clearSelectedBtn.classList.toggle('hidden', selectedUrls.size === 0);

  if (selectedInView > 0) {
    downloadSelectedBtn.classList.remove('disabled');
    downloadSelectedBtn.removeAttribute('disabled');
  } else {
    downloadSelectedBtn.classList.add('disabled');
    downloadSelectedBtn.setAttribute('disabled', 'true');
  }
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Grid Rendering
function renderGrid() {
  mediaGrid.innerHTML = '';

  if (filteredItems.length === 0) {
    if (allItems.length > 0) {
      emptyTitle.textContent = 'No media matches your filters';
      emptySubtitle.textContent = 'Try adjusting the Filters menu or clearing the search box.';
    } else {
      emptyTitle.textContent = 'Paste a link above to start crawling';
      emptySubtitle.textContent = 'OmniPull renders the page, detects network media streams, and isolates the highest-resolution images and videos.';
    }
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  const fragment = document.createDocumentFragment();

  filteredItems.forEach((item) => {
    const isSelected = selectedUrls.has(item.url);
    const card = document.createElement('div');
    card.className = `media-card ${isSelected ? 'selected' : ''}`;
    card.dataset.url = item.url;

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'card-checkbox';
    checkbox.checked = isSelected;
    checkbox.addEventListener('click', (e) => e.stopPropagation());
    checkbox.addEventListener('change', (e) => toggleCardSelection(item.url, e.target.checked, card));

    const badges = document.createElement('div');
    badges.className = 'card-badges';
    const tierBadge = document.createElement('span');
    tierBadge.className = 'badge-pill tier-pill hidden';
    const syncTierBadge = () => {
      const tier = getResolutionTier(getLongestEdge(item));
      if (tier) {
        tierBadge.textContent = tier;
        tierBadge.classList.remove('hidden');
      } else {
        tierBadge.classList.add('hidden');
      }
    };
    syncTierBadge();
    badges.appendChild(tierBadge);

    if (item.variantCount > 1 && item.isBestVariant) {
      const bestBadge = document.createElement('span');
      bestBadge.className = 'badge-pill best-pill';
      bestBadge.textContent = `Best of ${item.variantCount}`;
      badges.appendChild(bestBadge);
    }
    if (item.isVideo) {
      const vidBadge = document.createElement('span');
      vidBadge.className = 'badge-pill video-pill';
      vidBadge.textContent = item.isEmbeddedYouTube ? '▶ YT EMBED' : '▶ VIDEO';
      badges.appendChild(vidBadge);
    }

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'media-thumb-wrap';

    const resEl = document.createElement('div');
    resEl.className = 'card-res';
    resEl.textContent = item.width > 0 && item.height > 0
      ? `${item.width} × ${item.height}`
      : item.hintWidth > 0 ? `~${item.hintWidth}px` : 'Loading…';

    let mediaEl;
    if (item.sourceType === 'yt-dlp') {
      mediaEl = document.createElement('img');
      mediaEl.src = item.poster || '../../build/icon.svg';
      mediaEl.loading = 'lazy';
      mediaEl.alt = item.alt || item.name;
    } else if (item.isVideo) {
      mediaEl = document.createElement('video');
      mediaEl.src = item.url;
      mediaEl.preload = 'metadata';
      mediaEl.muted = true;
      mediaEl.loop = true;
      mediaEl.playsInline = true;
      if (item.poster) mediaEl.poster = item.poster;

      card.addEventListener('mouseenter', () => mediaEl.play().catch(() => {}));
      card.addEventListener('mouseleave', () => mediaEl.pause());

      mediaEl.addEventListener('loadedmetadata', () => {
        if (mediaEl.videoWidth > 0) {
          item.width = mediaEl.videoWidth;
          item.height = mediaEl.videoHeight;
          resEl.textContent = `${item.width} × ${item.height}`;
          syncTierBadge();
        }
      });
    } else {
      mediaEl = document.createElement('img');
      mediaEl.src = item.url;
      mediaEl.loading = 'lazy';
      mediaEl.alt = item.alt || item.name;

      mediaEl.addEventListener('load', () => {
        if (mediaEl.naturalWidth > 0) {
          item.width = mediaEl.naturalWidth;
          item.height = mediaEl.naturalHeight;
          resEl.textContent = `${item.width} × ${item.height}`;
          syncTierBadge();
        }
      });
    }

    mediaEl.addEventListener('error', () => {
      resEl.textContent = item.width > 0 ? `${item.width} × ${item.height}` : 'Preview unavailable';
      card.style.opacity = '0.65';
    });

    const overlay = document.createElement('div');
    overlay.className = 'card-overlay';

    const metaRow = document.createElement('div');
    metaRow.className = 'card-meta-row';

    const typeAndSize = document.createElement('span');
    const sizeStr = formatBytes(item.contentLength);
    typeAndSize.textContent = sizeStr ? `${item.type.toUpperCase()} • ${sizeStr}` : item.type.toUpperCase();

    const btnGroup = document.createElement('div');
    btnGroup.className = 'card-btn-group';

    const previewBtn = document.createElement('button');
    previewBtn.className = 'card-mini-btn';
    previewBtn.title = 'Inspect full preview';
    previewBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
    previewBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openLightbox(item);
    });

    const dlBtn = document.createElement('button');
    dlBtn.className = 'card-mini-btn';
    dlBtn.title = 'Save to folder';
    dlBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
    dlBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      downloadBatch([item]);
    });

    if (item.sourceType === 'yt-dlp') {
      const addQueueBtn = document.createElement('button');
      addQueueBtn.className = 'card-mini-btn';
      addQueueBtn.title = 'Add to Video Queue';
      addQueueBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`;
      addQueueBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        addUrlsToQueue([item.url], item);
        showToast('Added video to YouTube & Video Queue', { type: 'success' });
      });
      btnGroup.appendChild(addQueueBtn);
    }

    btnGroup.appendChild(previewBtn);
    btnGroup.appendChild(dlBtn);
    metaRow.appendChild(typeAndSize);
    metaRow.appendChild(btnGroup);

    overlay.appendChild(resEl);
    overlay.appendChild(metaRow);

    thumbWrap.appendChild(mediaEl);
    card.appendChild(checkbox);
    card.appendChild(badges);
    card.appendChild(thumbWrap);
    card.appendChild(overlay);

    // Click card to view full size (Cmd/Ctrl+click or checkbox toggles selection)
    card.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey) {
        const next = !card.classList.contains('selected');
        checkbox.checked = next;
        toggleCardSelection(item.url, next, card);
      } else {
        openLightbox(item);
      }
    });

    fragment.appendChild(card);
  });

  mediaGrid.appendChild(fragment);
}

function syncCardSelectionStyles() {
  mediaGrid.querySelectorAll('.media-card').forEach((card) => {
    const sel = selectedUrls.has(card.dataset.url);
    card.classList.toggle('selected', sel);
    const cb = card.querySelector('.card-checkbox');
    if (cb) cb.checked = sel;
  });
}

function toggleCardSelection(url, selected, cardEl) {
  if (selected) {
    selectedUrls.add(url);
    cardEl.classList.add('selected');
  } else {
    selectedUrls.delete(url);
    cardEl.classList.remove('selected');
  }
  updateSelectionUI();
}

// Duplicate-File Conflict Prompt
function promptFileConflict(existingFiles, { showApplyAll = false } = {}) {
  return new Promise((resolve) => {
    const folderLabel = folderNameDisplay.textContent || 'this folder';
    const count = existingFiles.length;
    conflictTitle.textContent = count === 1 ? 'File already exists' : `${count} files already exist`;
    conflictDesc.textContent = count === 1
      ? `This file is already in "${folderLabel}". What would you like to do?`
      : `These files are already in "${folderLabel}". What would you like to do?`;

    conflictFileList.innerHTML = '';
    const preview = existingFiles.slice(0, 5);
    preview.forEach((f) => {
      const li = document.createElement('li');
      li.textContent = f.name;
      li.title = f.fullPath || f.name;
      conflictFileList.appendChild(li);
    });
    if (count > 5) {
      const more = document.createElement('li');
      more.style.color = 'var(--text-secondary)';
      more.textContent = `…and ${count - 5} more`;
      conflictFileList.appendChild(more);
    }

    conflictApplyAllCheckbox.checked = false;
    conflictApplyAllWrap.classList.toggle('hidden', !showApplyAll);
    conflictModal.classList.remove('hidden');

    const cleanup = (action) => {
      conflictModal.classList.add('hidden');
      conflictBackdrop.onclick = null;
      conflictCancelBtn.onclick = null;
      conflictSkipBtn.onclick = null;
      conflictRenameBtn.onclick = null;
      conflictOverwriteBtn.onclick = null;
      resolve({ action, applyAll: conflictApplyAllCheckbox.checked });
    };

    conflictBackdrop.onclick = () => cleanup('cancel');
    conflictCancelBtn.onclick = () => cleanup('cancel');
    conflictSkipBtn.onclick = () => cleanup('skip');
    conflictRenameBtn.onclick = () => cleanup('rename');
    conflictOverwriteBtn.onclick = () => cleanup('overwrite');
  });
}

// Downloads
async function downloadBatch(items) {
  if (!items || items.length === 0) return;

  const payloadItems = items.map((i) => ({
    url: i.url,
    name: i.name,
    type: i.type,
    sourceType: i.sourceType,
    isEmbeddedYouTube: Boolean(i.isEmbeddedYouTube)
  }));

  let conflictMode = 'rename';
  const check = await window.omniPull.checkExistingFiles({
    items: payloadItems,
    folderPath: currentDownloadDir
  });

  if (check && check.existingCount > 0) {
    const choice = await promptFileConflict(check.existing, { showApplyAll: false });
    if (choice.action === 'cancel') return;
    conflictMode = choice.action;
  }

  downloadProgressWrap.classList.remove('hidden');
  downloadProgressBar.style.width = '0%';
  downloadProgressText.textContent = `0 / ${items.length}`;
  showStatus(`Saving ${items.length} file${items.length === 1 ? '' : 's'}…`);

  try {
    const res = await window.omniPull.downloadItems({
      items: payloadItems,
      folderPath: currentDownloadDir,
      referer: lastCrawledUrl,
      throttleMode: throttleSelect.value,
      conflictMode
    });

    const folderLabel = folderNameDisplay.textContent || 'folder';
    const skippedNote = res.skipped > 0 ? `, skipped ${res.skipped} existing` : '';
    if (res.failed === 0 && (res.succeeded > 0 || res.skipped > 0)) {
      const msg = res.succeeded > 0
        ? `Saved ${res.succeeded} file${res.succeeded === 1 ? '' : 's'} to ${folderLabel}${skippedNote}`
        : `Skipped ${res.skipped} existing file${res.skipped === 1 ? '' : 's'} in ${folderLabel}`;
      showStatus(msg);
      showToast(msg, { type: 'success', showOpenFolder: true });
    } else if (res.succeeded > 0 && res.failed > 0) {
      const firstErr = res.errors?.[0]?.error || 'unknown error';
      const msg = `Saved ${res.succeeded}, failed ${res.failed}${skippedNote} (${firstErr})`;
      showStatus(msg, true);
      showToast(msg, { type: 'error', showOpenFolder: true });
    } else {
      const firstErr = res.errors?.[0]?.error || 'No files saved';
      const msg = `Failed to save ${res.failed} file${res.failed === 1 ? '' : 's'}: ${firstErr}`;
      showStatus(msg, true);
      showToast(msg, { type: 'error', showOpenFolder: false });
    }
  } catch (err) {
    const msg = `Download error: ${err.message}`;
    showStatus(msg, true);
    showToast(msg, { type: 'error', showOpenFolder: false });
  } finally {
    setTimeout(() => {
      downloadProgressWrap.classList.add('hidden');
    }, 2500);
  }
}

function showToast(msg, { type = 'success', showOpenFolder = false } = {}) {
  toastMessage.textContent = msg;
  toastEl.classList.remove('hidden', 'toast-success', 'toast-error');
  toastEl.classList.add(type === 'error' ? 'toast-error' : 'toast-success');
  toastOpenBtn.classList.toggle('hidden', !showOpenFolder);

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 7000);
}

// Lightbox
function syncLightboxSelectBtn() {
  if (!activeLightboxItem) return;
  const sel = selectedUrls.has(activeLightboxItem.url);
  lightboxSelectBtn.textContent = sel ? '✓ Selected' : 'Select';
}

function toggleLightboxZoom() {
  if (!activeLightboxItem || activeLightboxItem.isVideo) return;
  lightboxActualSize = !lightboxActualSize;
  lightboxContent.classList.toggle('actual-size', lightboxActualSize);
  lightboxZoomBtn.textContent = lightboxActualSize ? 'Fit Screen' : '100% Size';
}

function navigateLightbox(delta) {
  if (!activeLightboxItem || filteredItems.length <= 1) return;
  const idx = filteredItems.findIndex((i) => i.url === activeLightboxItem.url);
  if (idx === -1) return;
  const nextIdx = (idx + delta + filteredItems.length) % filteredItems.length;
  openLightbox(filteredItems[nextIdx]);
}

function openLightbox(item) {
  activeLightboxItem = item;
  lightboxActualSize = false;
  lightboxContent.classList.remove('actual-size');
  lightboxZoomBtn.textContent = '100% Size';
  lightboxZoomBtn.classList.toggle('hidden', Boolean(item.isVideo));

  lightboxName.textContent = `${item.name}.${item.type}`;
  const dims = item.width > 0 && item.height > 0 ? `${item.width} × ${item.height}` : 'Unknown dimensions';
  const size = formatBytes(item.contentLength);
  const variantInfo = item.variantCount > 1 ? `Best of ${item.variantCount} variants` : '';
  lightboxMeta.textContent = [dims, item.type.toUpperCase(), size, variantInfo].filter(Boolean).join(' • ');
  lightboxUrl.textContent = item.url;
  lightboxContent.innerHTML = '';

  if (item.sourceType === 'yt-dlp') {
    const img = document.createElement('img');
    img.src = item.poster || '../../build/icon.svg';
    img.alt = item.alt || item.name;
    lightboxContent.appendChild(img);
  } else if (item.isVideo) {
    const v = document.createElement('video');
    v.src = item.url;
    v.controls = true;
    v.autoplay = true;
    lightboxContent.appendChild(v);
  } else {
    const img = document.createElement('img');
    img.src = item.url;
    img.alt = item.alt || item.name;
    img.title = 'Click image to toggle 100% actual size';
    img.addEventListener('click', toggleLightboxZoom);
    lightboxContent.appendChild(img);
  }

  syncLightboxSelectBtn();
  lightbox.classList.remove('hidden');
}

function closeLightbox() {
  lightbox.classList.add('hidden');
  lightboxContent.innerHTML = '';
  lightboxContent.classList.remove('actual-size');
  lightboxActualSize = false;
  activeLightboxItem = null;
}

// Video Queue Logic (Sequential with configurable cooldown delay)
function addUrlsToQueue(urls, preProbedItem = null) {
  let added = 0;
  for (const raw of urls) {
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    if (videoQueue.some((q) => q.url === normalized && q.status !== 'done')) continue;
    videoQueue.push({
      id: `q_${queueIdCounter++}`,
      url: normalized,
      title: preProbedItem?.name || normalized,
      poster: preProbedItem?.poster || '',
      status: 'pending',
      statusText: 'Pending',
      percent: 0,
      error: '',
      probedItem: preProbedItem && !preProbedItem.isEmbeddedYouTube ? preProbedItem : null
    });
    added++;
  }
  if (added > 0) renderQueue();
}

function renderQueue() {
  const activeCount = videoQueue.filter((q) => q.status === 'pending' || q.status === 'probing' || q.status === 'downloading').length;
  queueCountBadge.textContent = String(activeCount);
  queueCountBadge.classList.toggle('hidden', activeCount === 0);

  queueStartBtn.classList.toggle('hidden', isQueueRunning);
  queueStopBtn.classList.toggle('hidden', !isQueueRunning);

  if (videoQueue.length === 0) {
    queueListEl.innerHTML = '<div class="queue-empty">No videos queued yet. Paste links above or click "+" on any YouTube video card.</div>';
    return;
  }

  queueListEl.innerHTML = '';
  videoQueue.forEach((entry) => {
    const row = document.createElement('div');
    row.className = `queue-item ${entry.status}`;

    const top = document.createElement('div');
    top.className = 'queue-item-top';

    const thumb = document.createElement('img');
    thumb.className = 'queue-thumb';
    thumb.src = entry.poster || '../../build/icon.svg';
    thumb.alt = '';

    const info = document.createElement('div');
    info.className = 'queue-item-info';

    const titleEl = document.createElement('div');
    titleEl.className = 'queue-item-title';
    titleEl.textContent = entry.title;
    titleEl.title = entry.url;

    const statusEl = document.createElement('div');
    statusEl.className = `queue-item-status ${entry.status}`;
    statusEl.textContent = entry.statusText || entry.status;
    if (entry.savedPath) statusEl.title = entry.savedPath;

    info.appendChild(titleEl);
    info.appendChild(statusEl);

    const actions = document.createElement('div');
    actions.className = 'queue-item-actions';

    if (entry.status === 'done') {
      const revealBtn = document.createElement('button');
      revealBtn.className = 'icon-btn icon-btn-sm';
      revealBtn.title = entry.savedPath ? `Reveal in Finder / Explorer: ${entry.savedPath}` : 'Open folder';
      revealBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`;
      revealBtn.addEventListener('click', () => {
        if (entry.savedPath) window.omniPull.revealFile(entry.savedPath);
        else window.omniPull.openFolder(currentDownloadDir);
      });
      actions.appendChild(revealBtn);
    }

    if (entry.status === 'error') {
      const retryBtn = document.createElement('button');
      retryBtn.className = 'icon-btn icon-btn-sm';
      retryBtn.title = 'Retry';
      retryBtn.textContent = '↻';
      retryBtn.addEventListener('click', () => {
        entry.status = 'pending';
        entry.statusText = 'Pending';
        entry.percent = 0;
        entry.error = '';
        renderQueue();
      });
      actions.appendChild(retryBtn);
    }

    if (entry.status !== 'downloading' && entry.status !== 'probing') {
      const rmBtn = document.createElement('button');
      rmBtn.className = 'icon-btn icon-btn-sm';
      rmBtn.title = 'Remove';
      rmBtn.textContent = '✕';
      rmBtn.addEventListener('click', () => {
        videoQueue = videoQueue.filter((q) => q.id !== entry.id);
        renderQueue();
      });
      actions.appendChild(rmBtn);
    }

    top.appendChild(thumb);
    top.appendChild(info);
    top.appendChild(actions);
    row.appendChild(top);

    if (entry.status === 'downloading' || entry.status === 'done') {
      const track = document.createElement('div');
      track.className = 'queue-progress-track';
      const fill = document.createElement('div');
      fill.className = 'queue-progress-fill';
      fill.style.width = `${entry.status === 'done' ? 100 : entry.percent}%`;
      track.appendChild(fill);
      row.appendChild(track);
    }

    queueListEl.appendChild(row);
  });
}

async function sleepWithCountdown(seconds) {
  for (let remaining = seconds; remaining > 0; remaining--) {
    if (stopQueueRequested) return;
    queueSubtitle.textContent = `Cooldown delay: next video in ${remaining}s…`;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function runVideoQueue() {
  if (isQueueRunning) return;
  const pending = videoQueue.filter((q) => q.status === 'pending');
  if (pending.length === 0) {
    showToast('No pending videos in queue.', { type: 'error' });
    return;
  }

  isQueueRunning = true;
  stopQueueRequested = false;
  let completedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let queueConflictChoice = null; // Remembered choice if user checks "Apply to remaining"
  renderQueue();

  try {
    while (!stopQueueRequested) {
      const next = videoQueue.find((q) => q.status === 'pending');
      if (!next) break;

      try {
        // 1. Probe metadata for exact JDownloader H.264 filename
        if (!next.probedItem) {
          next.status = 'probing';
          next.statusText = 'Fetching H.264 MP4 info…';
          queueSubtitle.textContent = `Probing ${next.url}…`;
          renderQueue();
          const probed = await window.omniPull.queueProbeUrl(next.url);
          next.probedItem = probed;
          next.title = `${probed.name}.mp4`;
          if (probed.poster) next.poster = probed.poster;
        }

        if (stopQueueRequested) {
          next.status = 'pending';
          next.statusText = 'Paused';
          break;
        }

        // 2. Check if target file already exists in destination folder
        let conflictMode = queueConflictChoice || 'rename';
        const existingCheck = await window.omniPull.checkExistingFiles({
          items: [{ url: next.probedItem.url, name: next.probedItem.name, type: 'mp4' }],
          folderPath: currentDownloadDir
        });

        if (existingCheck && existingCheck.existingCount > 0 && !queueConflictChoice) {
          const remainingCount = videoQueue.filter((q) => q.status === 'pending' || q.id === next.id).length;
          const choice = await promptFileConflict(existingCheck.existing, { showApplyAll: remainingCount > 1 });
          if (choice.action === 'cancel') {
            stopQueueRequested = true;
            next.status = 'pending';
            next.statusText = 'Stopped';
            renderQueue();
            break;
          }
          conflictMode = choice.action;
          if (choice.applyAll) queueConflictChoice = choice.action;
        }

        // 3. Download sequentially (or skip if chosen)
        next.status = 'downloading';
        next.percent = 0;
        next.statusText = conflictMode === 'skip' && existingCheck?.existingCount > 0 ? 'Skipping…' : 'Starting download…';
        queueSubtitle.textContent = `Downloading ${next.title}`;
        renderQueue();

        const dlRes = await window.omniPull.queueDownloadItem({
          queueId: next.id,
          item: next.probedItem,
          folderPath: currentDownloadDir,
          conflictMode
        });

        const folderLabel = folderNameDisplay.textContent || 'folder';
        next.status = 'done';
        next.percent = 100;
        next.savedPath = dlRes?.savedPath || '';
        if (dlRes?.skipped) {
          next.statusText = `Skipped (already in ${folderLabel})`;
          skippedCount++;
        } else {
          next.statusText = `Saved to ${folderLabel} ✓`;
          completedCount++;
        }
        renderQueue();
      } catch (err) {
        if (stopQueueRequested || err.message === 'Cancelled') {
          next.status = 'pending';
          next.statusText = 'Stopped';
          renderQueue();
          break;
        }
        next.status = 'error';
        next.error = err.message;
        next.statusText = `Failed: ${err.message}`;
        failedCount++;
        renderQueue();
      }

      // 4. Sequential cooldown delay before next video (skip cooldown if the item was skipped)
      const hasMore = videoQueue.some((q) => q.status === 'pending');
      if (hasMore && !stopQueueRequested && !next.statusText.startsWith('Skipped')) {
        const delaySec = parseInt(queueDelaySelect.value, 10) || 10;
        await sleepWithCountdown(delaySec);
      }
    }
  } finally {
    isQueueRunning = false;
    queueSubtitle.textContent = 'Sequential H.264 MP4 downloads';
    renderQueue();
    if (completedCount > 0 || skippedCount > 0 || failedCount > 0) {
      const parts = [];
      if (completedCount > 0) parts.push(`saved ${completedCount}`);
      if (skippedCount > 0) parts.push(`skipped ${skippedCount}`);
      if (failedCount > 0) parts.push(`failed ${failedCount}`);
      showToast(`Queue finished: ${parts.join(', ')}.`, {
        type: failedCount === 0 ? 'success' : 'error',
        showOpenFolder: completedCount > 0 || skippedCount > 0
      });
    }
  }
}

// Status Helper
function showStatus(msg, isError = false) {
  statusMessage.textContent = msg;
  statusMessage.style.color = isError ? 'var(--accent-danger)' : 'var(--text-secondary)';
}
