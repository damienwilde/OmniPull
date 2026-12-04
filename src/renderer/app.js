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
const autoScrollCheckbox = document.getElementById('autoscroll-checkbox');
const throttleSelect = document.getElementById('throttle-select');
const appVersionLabel = document.getElementById('app-version-label');
const checkUpdatesBtn = document.getElementById('check-updates-btn');

const updateBanner = document.getElementById('update-banner');
const updateBannerText = document.getElementById('update-banner-text');
const updateDownloadBtn = document.getElementById('update-download-btn');
const updateDismissBtn = document.getElementById('update-dismiss-btn');
let pendingUpdateUrl = '';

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
  }
  const info = await window.omniPull.checkForUpdates();
  if (!silent) {
    checkUpdatesBtn.textContent = 'Check for updates';
  }

  if (info.updateAvailable) {
    pendingUpdateUrl = info.downloadUrl || info.releaseUrl;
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

function setDownloadFolderUI(fullPath) {
  currentDownloadDir = fullPath;
  const parts = fullPath.replace(/[/\\]+$/, '').split(/[/\\]/);
  const folderName = parts[parts.length - 1] || fullPath;
  folderNameDisplay.textContent = folderName;
  chooseFolderBtn.title = `Save to: ${fullPath} (click to change)`;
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

  // Update banner & manual check
  checkUpdatesBtn.addEventListener('click', () => runUpdateCheck(false));
  updateDownloadBtn.addEventListener('click', () => {
    if (pendingUpdateUrl) window.omniPull.openExternal(pendingUpdateUrl);
  });
  updateDismissBtn.addEventListener('click', () => {
    updateBanner.classList.add('hidden');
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
    const pct = data.total > 0 ? Math.round((data.completed / data.total) * 100) : 0;
    downloadProgressBar.style.width = `${pct}%`;
    downloadProgressText.textContent = `${data.completed} / ${data.total}`;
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
    if (result.isDirectMedia && allItems.length === 1) {
      selectedUrls.add(allItems[0].url);
    }
    applyFilters();
    showStatus(
      result.isDirectMedia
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

  filteredItems = allItems.filter((item) => {
    if (highestResOnly && !item.isBestVariant) return false;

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
      vidBadge.textContent = '▶ VIDEO';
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
    if (item.isVideo) {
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

// Downloads
async function downloadBatch(items) {
  if (!items || items.length === 0) return;

  downloadProgressWrap.classList.remove('hidden');
  downloadProgressBar.style.width = '0%';
  downloadProgressText.textContent = `0 / ${items.length}`;
  showStatus(`Saving ${items.length} file${items.length === 1 ? '' : 's'}…`);

  try {
    const res = await window.omniPull.downloadItems({
      items: items.map((i) => ({ url: i.url, name: i.name, type: i.type })),
      folderPath: currentDownloadDir,
      referer: lastCrawledUrl,
      throttleMode: throttleSelect.value
    });

    const folderLabel = folderNameDisplay.textContent || 'folder';
    if (res.failed === 0 && res.succeeded > 0) {
      const msg = `Saved ${res.succeeded} file${res.succeeded === 1 ? '' : 's'} to ${folderLabel}`;
      showStatus(msg);
      showToast(msg, { type: 'success', showOpenFolder: true });
    } else if (res.succeeded > 0 && res.failed > 0) {
      const firstErr = res.errors?.[0]?.error || 'unknown error';
      const msg = `Saved ${res.succeeded}, failed ${res.failed} (${firstErr})`;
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

  if (item.isVideo) {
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

// Status Helper
function showStatus(msg, isError = false) {
  statusMessage.textContent = msg;
  statusMessage.style.color = isError ? 'var(--accent-danger)' : 'var(--text-secondary)';
}
