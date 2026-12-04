// State variables
let allImages = [];
let filteredImages = [];
let selectedImages = new Set();
let currentFormatFilter = 'all';

// DOM Elements
const loader = document.getElementById('loader');
const emptyState = document.getElementById('empty-state');
const imagesGrid = document.getElementById('images-grid');
const totalCountEl = document.getElementById('total-count');
const visibleCountEl = document.getElementById('visible-count');
const selectedCountEl = document.getElementById('selected-count');
const selectAllCheckbox = document.getElementById('select-all-checkbox');
const downloadSelectedBtn = document.getElementById('download-selected-btn');
const searchInput = document.getElementById('search-input');
const sortSelect = document.getElementById('sort-select');
const minWidthRange = document.getElementById('min-width-range');
const minWidthVal = document.getElementById('min-width-val');
const formatFilters = document.getElementById('format-filters');
const themeToggle = document.getElementById('theme-toggle');
const statusMessage = document.getElementById('status-message');

// Initialize Extension Popup
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  scanPageImages();
  setupEventListeners();
});

// Theme Handling
function initTheme() {
  const savedTheme = localStorage.getItem('theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);
  updateThemeIcon(savedTheme);
}

function updateThemeIcon(theme) {
  themeToggle.innerHTML = theme === 'dark'
    ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>` // Sun icon
    : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`; // Moon icon
}

themeToggle.addEventListener('click', () => {
  const currentTheme = document.documentElement.getAttribute('data-theme');
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', newTheme);
  localStorage.setItem('theme', newTheme);
  updateThemeIcon(newTheme);
});

// Event Listeners setup
function setupEventListeners() {
  searchInput.addEventListener('input', applyFilters);
  sortSelect.addEventListener('change', applyFilters);
  
  minWidthRange.addEventListener('input', (e) => {
    minWidthVal.textContent = e.target.value;
    applyFilters();
  });

  formatFilters.addEventListener('click', (e) => {
    if (e.target.classList.contains('filter-tag')) {
      document.querySelectorAll('.filter-tag').forEach(tag => tag.classList.remove('active'));
      e.target.classList.add('active');
      currentFormatFilter = e.target.getAttribute('data-format');
      applyFilters();
    }
  });

  selectAllCheckbox.addEventListener('change', (e) => {
    const checked = e.target.checked;
    if (checked) {
      filteredImages.forEach(img => selectedImages.add(img.url));
    } else {
      filteredImages.forEach(img => selectedImages.delete(img.url));
    }
    updateSelectedCount();
    renderGridOnlySelection();
  });

  downloadSelectedBtn.addEventListener('click', downloadSelected);
}

// Scanning active tab
async function scanPageImages() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) {
      showError('No active tab found.');
      return;
    }

    // Do not run script on chrome:// pages
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
      showError('Cannot scan internal browser pages.');
      return;
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractImagesFromPage
    });

    if (results && results[0] && results[0].result) {
      allImages = results[0].result;
      allImages = cleanAndDeduplicateImages(allImages);
      totalCountEl.textContent = allImages.length;
      applyFilters();
    } else {
      showError('No images could be extracted.');
    }
  } catch (err) {
    console.error(err);
    showError('Error accessing the webpage content. Try reloading the page.');
  } finally {
    loader.classList.add('hidden');
  }
}

// Function executed inside active tab
function extractImagesFromPage() {
  const media = [];

  const imgRegex = /\.(jpeg|jpg|png|webp|svg|gif|avif)(?:\?.*)?$/i;
  const vidRegex = /\.(mp4|webm|ogg|mov|m4v|3gp)(?:\?.*)?$/i;

  function cleanUrl(url) {
    if (!url) return '';
    try {
      // Decode escaped slashes/characters sometimes found in JSON or data-attributes
      let decoded = url.replace(/\\/g, '');
      return new URL(decoded, document.baseURI).href;
    } catch (e) {
      return url;
    }
  }

  function getHighestResolutionFromSrcset(srcset) {
    if (!srcset) return null;
    const candidates = srcset.split(',').map(s => {
      const parts = s.trim().split(/\s+/);
      const url = parts[0];
      const descriptor = parts[1] || '';
      let value = 1;
      if (descriptor.endsWith('w')) {
        value = parseInt(descriptor.slice(0, -1), 10) || 1;
      } else if (descriptor.endsWith('x')) {
        value = parseFloat(descriptor.slice(0, -1)) * 400 || 400; // rough width approximation for density
      }
      return { url, value };
    });

    candidates.sort((a, b) => b.value - a.value);
    return candidates[0] ? candidates[0].url : null;
  }

  // Helper to safely extract clean media candidate
  function addMediaCandidate(rawUrl, width, height, altText, typeTag, poster = '') {
    const url = cleanUrl(rawUrl);
    if (!url || url.startsWith('data:image/svg+xml')) return;

    // Guess if it's image or video
    const cleanPath = url.split('?')[0].toLowerCase();
    const isImg = cleanPath.match(imgRegex);
    const isVid = cleanPath.match(vidRegex);

    if (isImg || isVid) {
      media.push({
        url: url,
        width: width || 0,
        height: height || 0,
        alt: altText || '',
        sourceType: isVid ? `${typeTag}-vid` : `${typeTag}-img`,
        poster: poster
      });
    }
  }

  // 1. Standard HTML5 elements
  document.querySelectorAll('img').forEach(img => {
    let url = img.currentSrc || img.src;
    const highestSrcset = getHighestResolutionFromSrcset(img.getAttribute('srcset') || img.getAttribute('data-srcset'));
    if (highestSrcset) {
      url = highestSrcset;
    } else {
      const lazyUrl = img.getAttribute('data-src') || 
                      img.getAttribute('data-lazy') || 
                      img.getAttribute('data-original') ||
                      img.getAttribute('data-high-res') ||
                      img.getAttribute('zoom-target');
      if (lazyUrl) url = lazyUrl;
    }
    addMediaCandidate(url, img.naturalWidth || img.clientWidth, img.naturalHeight || img.clientHeight, img.alt, 'img');
  });

  document.querySelectorAll('video').forEach(vid => {
    let url = vid.src;
    const poster = vid.getAttribute('poster');
    
    if (!url) {
      const source = vid.querySelector('source');
      if (source) url = source.src || source.getAttribute('data-src');
    }
    if (url) {
      addMediaCandidate(url, vid.videoWidth || vid.clientWidth, vid.videoHeight || vid.clientHeight, vid.getAttribute('aria-label') || 'Video', 'video', poster);
    }
  });

  document.querySelectorAll('picture source').forEach(source => {
    const highestSrcset = getHighestResolutionFromSrcset(source.getAttribute('srcset') || source.getAttribute('data-srcset'));
    if (highestSrcset) {
      addMediaCandidate(highestSrcset, 0, 0, '', 'picture-source');
    }
  });

  // 2. Scan CSS Backgrounds
  const allElements = document.getElementsByTagName('*');
  for (const el of allElements) {
    const style = window.getComputedStyle(el);
    const bgImage = style.backgroundImage;
    if (bgImage && bgImage !== 'none' && bgImage.startsWith('url(')) {
      const match = bgImage.match(/url\((['"]?)(.*?)\1\)/);
      if (match && match[2]) {
        addMediaCandidate(match[2], el.clientWidth, el.clientHeight, '', 'css-bg');
      }
    }
  }

  // 3. Scan ALL element attributes for hidden/lazy URLs (extremely robust fallback)
  for (const el of allElements) {
    // Avoid double processing standard elements where attributes are standard
    const skipTagName = ['script', 'style', 'head', 'html'].includes(el.tagName.toLowerCase());
    if (skipTagName) continue;

    for (const attr of el.attributes) {
      const val = attr.value;
      if (!val || typeof val !== 'string' || val.length < 5) continue;

      // Extract items that look like URLs or relative asset paths
      const matches = val.match(/(https?:\/\/[^\s'"]+\.(?:jpe?g|gif|png|webp|svg|avif|mp4|webm|ogg|mov|m4v|3gp)(?:\?[^\s'"]*)?)/gi) ||
                      (val.match(/^\/?([^\s'"]+\.(?:jpe?g|gif|png|webp|svg|avif|mp4|webm|ogg|mov|m4v|3gp))/i) ? [val] : null);

      if (matches) {
        matches.forEach(matchUrl => {
          addMediaCandidate(matchUrl, el.clientWidth, el.clientHeight, el.getAttribute('alt') || el.innerText?.substring(0, 30), 'attr');
        });
      }
    }
  }

  // 4. Scan script blocks for media content (e.g. JSON-LD, slideshow configs, lazy-loading arrays)
  document.querySelectorAll('script').forEach(script => {
    const content = script.textContent;
    if (content && content.length > 10) {
      const matches = content.match(/(https?:\/\/[^\s'"]+\.(?:jpe?g|gif|png|webp|svg|avif|mp4|webm|ogg|mov|m4v|3gp)(?:\?[^\s'"]*)?)/gi);
      if (matches) {
        matches.forEach(matchUrl => {
          addMediaCandidate(matchUrl, 0, 0, 'Found in page script data', 'script-data');
        });
      }
    }
  });

  // 5. Links pointing directly to media
  document.querySelectorAll('a').forEach(link => {
    const href = link.getAttribute('href');
    if (href) {
      addMediaCandidate(href, 0, 0, link.innerText, 'link');
    }
  });

  // 6. Inline SVG elements
  document.querySelectorAll('svg').forEach((svg, index) => {
    try {
      const rect = svg.getBoundingClientRect();
      const width = rect.width || svg.clientWidth || parseInt(svg.getAttribute('width')) || 0;
      const height = rect.height || svg.clientHeight || parseInt(svg.getAttribute('height')) || 0;
      
      const serializer = new XMLSerializer();
      const svgString = serializer.serializeToString(svg);
      
      const base64Data = btoa(unescape(encodeURIComponent(svgString)));
      const dataUrl = `data:image/svg+xml;base64,${base64Data}`;
      
      media.push({
        url: dataUrl,
        width: Math.round(width),
        height: Math.round(height),
        alt: `Inline SVG #${index + 1}`,
        sourceType: 'svg-tag'
      });
    } catch (e) {
      // Ignore serialization issues
    }
  });

  return media;
}

// Cleans, filters duplicate URLs and parses file extensions
function cleanAndDeduplicateImages(items) {
  const seenUrls = new Set();
  const uniqueList = [];
  const videoExtensions = ['mp4', 'webm', 'ogg', 'mov', 'm4v', '3gp'];

  items.forEach(item => {
    if (!item.url || seenUrls.has(item.url)) return;
    
    // Attempt to guess type from URL
    let type = 'unknown';
    if (item.url.startsWith('data:image/')) {
      const match = item.url.match(/data:image\/([a-zA-Z+]+);/);
      type = match ? match[1] : 'png';
    } else {
      const cleanUrl = item.url.split('?')[0];
      const match = cleanUrl.match(/\.([a-zA-Z0-9]+)$/);
      type = match ? match[1].toLowerCase() : 'png';
    }

    // Map common extensions
    if (type === 'jpeg') type = 'jpg';

    const isVideo = videoExtensions.includes(type) || item.sourceType === 'video' || item.sourceType === 'video-link';

    // Normalize type string
    if (isVideo) {
      if (!videoExtensions.includes(type)) type = 'mp4'; // fallback video type
    } else {
      if (!['jpg', 'png', 'webp', 'svg', 'gif'].includes(type)) {
        if (item.sourceType === 'svg-tag') type = 'svg';
        else type = 'jpg'; // default fallback
      }
    }

    // Set fallback name
    let name = isVideo ? 'video' : 'image';
    if (item.url.startsWith('data:image/')) {
      name = `svg-image-${Date.now()}`;
    } else {
      const filenameMatch = item.url.split('/').pop().split('?')[0];
      if (filenameMatch) {
        name = filenameMatch.substring(0, filenameMatch.lastIndexOf('.')) || filenameMatch;
      }
    }
    name = decodeURIComponent(name).replace(/[^a-zA-Z0-9_.-]/g, '_');

    seenUrls.add(item.url);
    uniqueList.push({
      ...item,
      name,
      type,
      isVideo
    });
  });

  return uniqueList;
}

// Filtering & Sorting Logical flow
function applyFilters() {
  const searchText = searchInput.value.toLowerCase().trim();
  const minWidth = parseInt(minWidthRange.value, 10);
  const sortBy = sortSelect.value;

  filteredImages = allImages.filter(img => {
    // 1. Text filter
    if (searchText) {
      const nameMatch = img.name.toLowerCase().includes(searchText);
      const altMatch = img.alt.toLowerCase().includes(searchText);
      const extensionMatch = img.type.toLowerCase().includes(searchText);
      if (!nameMatch && !altMatch && !extensionMatch) return false;
    }

    // 2. Width filter
    if (img.width > 0 && img.width < minWidth) {
      return false;
    }

    // 3. Format filter
    if (currentFormatFilter !== 'all') {
      if (currentFormatFilter === 'video') {
        if (!img.isVideo) return false;
      } else {
        if (img.isVideo || img.type !== currentFormatFilter) return false;
      }
    }

    return true;
  });

  // Sort Media
  filteredImages.sort((a, b) => {
    const sizeA = a.width * a.height;
    const sizeB = b.width * b.height;

    if (sortBy === 'size-desc') {
      return sizeB - sizeA;
    } else if (sortBy === 'size-asc') {
      return sizeA - sizeB;
    } else if (sortBy === 'name-asc') {
      return a.name.localeCompare(b.name);
    }
    return 0;
  });

  // Check state of select all checkbox based on filtered results
  const allFilteredSelected = filteredImages.length > 0 && filteredImages.every(img => selectedImages.has(img.url));
  selectAllCheckbox.checked = allFilteredSelected;

  visibleCountEl.textContent = filteredImages.length;
  updateSelectedCount();
  renderGrid();
}

function updateSelectedCount() {
  const count = Array.from(selectedImages).filter(url => 
    filteredImages.some(img => img.url === url)
  ).length;

  selectedCountEl.textContent = count;
  if (count > 0) {
    downloadSelectedBtn.classList.remove('disabled');
    downloadSelectedBtn.removeAttribute('disabled');
  } else {
    downloadSelectedBtn.classList.add('disabled');
    downloadSelectedBtn.setAttribute('disabled', 'true');
  }
}

// Grid Renderer
function renderGrid() {
  imagesGrid.innerHTML = '';
  
  if (filteredImages.length === 0) {
    emptyState.classList.remove('hidden');
    return;
  }
  
  emptyState.classList.add('hidden');

  filteredImages.forEach(img => {
    const isSelected = selectedImages.has(img.url);
    const card = document.createElement('div');
    card.className = `image-card ${isSelected ? 'selected' : ''}`;
    card.dataset.url = img.url;

    // Checkbox overlay
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'card-checkbox checkmark';
    checkbox.checked = isSelected;
    checkbox.addEventListener('click', (e) => {
      e.stopPropagation();
    });
    checkbox.addEventListener('change', (e) => {
      toggleSelection(img.url, e.target.checked, card);
    });

    const wrapper = document.createElement('div');
    wrapper.className = 'image-wrapper';

    let mediaElement;
    if (img.isVideo) {
      mediaElement = document.createElement('video');
      mediaElement.src = img.url;
      mediaElement.preload = 'metadata';
      mediaElement.muted = true;
      mediaElement.loop = true;
      mediaElement.playsInline = true;
      if (img.poster) mediaElement.poster = img.poster;
      
      // Auto-play on hover
      card.addEventListener('mouseenter', () => {
        mediaElement.play().catch(() => {});
      });
      card.addEventListener('mouseleave', () => {
        mediaElement.pause();
      });

      // Resolve dimensions
      mediaElement.addEventListener('loadedmetadata', () => {
        if (img.width === 0 || img.height === 0) {
          img.width = mediaElement.videoWidth;
          img.height = mediaElement.videoHeight;
          resolutionText.textContent = `${img.width} × ${img.height}`;
        }
      });

      // Add visual video badge
      const badge = document.createElement('div');
      badge.className = 'video-badge';
      badge.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>`;
      card.appendChild(badge);
    } else {
      mediaElement = document.createElement('img');
      mediaElement.src = img.url;
      mediaElement.loading = 'lazy';

      // Resolve dimensions
      mediaElement.addEventListener('load', () => {
        if (img.width === 0 || img.height === 0) {
          img.width = mediaElement.naturalWidth;
          img.height = mediaElement.naturalHeight;
          resolutionText.textContent = `${img.width} × ${img.height}`;
        }
      });
    }

    // Handle broken elements gracefully
    mediaElement.addEventListener('error', () => {
      if (img.isVideo) {
        // Simple fallback thumbnail for broken video
        const placeholder = document.createElement('div');
        placeholder.style.color = '#ef4444';
        placeholder.innerHTML = `<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>`;
        wrapper.innerHTML = '';
        wrapper.appendChild(placeholder);
      } else {
        mediaElement.src = 'data:image/svg+xml;charset=utf-8,%3Csvg xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22 width%3D%2248%22 height%3D%2248%22 viewBox%3D%220 0 24 24%22 fill%3D%22none%22 stroke%3D%22%23ef4444%22 stroke-width%3D%221.5%22%3E%3Ccircle cx%3D%2212%22 cy%3D%2212%22 r%3D%2210%22%2F%3E%3Cline x1%3D%2215%22 y1%3D%229%22 x2%3D%229%22 y2%3D%2215%22%2F%3E%3Cline x1%3D%229%22 y1%3D%229%22 x2%3D%2215%22 y2%3D%2215%22%2F%3E%3C%2Fsvg%3E';
      }
      card.style.opacity = '0.6';
    });

    // Info overlay
    const overlay = document.createElement('div');
    overlay.className = 'card-overlay';

    const resolutionText = document.createElement('div');
    resolutionText.className = 'image-resolution';
    resolutionText.textContent = img.width > 0 ? `${img.width} × ${img.height}` : 'Loading...';

    const metaRow = document.createElement('div');
    metaRow.className = 'image-meta';
    
    const typeLabel = document.createElement('span');
    typeLabel.textContent = img.type.toUpperCase();
    
    const downloadBtn = document.createElement('button');
    downloadBtn.className = 'download-icon-btn';
    downloadBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
    downloadBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      downloadSingle(img);
    });

    metaRow.appendChild(typeLabel);
    metaRow.appendChild(downloadBtn);
    
    overlay.appendChild(resolutionText);
    overlay.appendChild(metaRow);

    wrapper.appendChild(mediaElement);
    card.appendChild(checkbox);
    card.appendChild(wrapper);
    card.appendChild(overlay);

    // Card click toggles selection
    card.addEventListener('click', () => {
      const nextState = !card.classList.contains('selected');
      checkbox.checked = nextState;
      toggleSelection(img.url, nextState, card);
    });

    imagesGrid.appendChild(card);
  });
}

// Render selected state styles without full grid repaint
function renderGridOnlySelection() {
  const cards = imagesGrid.querySelectorAll('.image-card');
  cards.forEach(card => {
    const url = card.dataset.url;
    const isSelected = selectedImages.has(url);
    const checkbox = card.querySelector('.card-checkbox');
    
    if (isSelected) {
      card.classList.add('selected');
    } else {
      card.classList.remove('selected');
    }
    if (checkbox) checkbox.checked = isSelected;
  });
}

function toggleSelection(url, isSelected, cardElement) {
  if (isSelected) {
    selectedImages.add(url);
    cardElement.classList.add('selected');
  } else {
    selectedImages.delete(url);
    cardElement.classList.remove('selected');
  }
  
  // Update select all checkbox state
  const allFilteredSelected = filteredImages.length > 0 && filteredImages.every(img => selectedImages.has(img.url));
  selectAllCheckbox.checked = allFilteredSelected;

  updateSelectedCount();
}

// Download processes
function downloadSingle(img) {
  const filename = `OmniPull/${img.name}.${img.type}`;
  chrome.downloads.download({
    url: img.url,
    filename: filename,
    saveAs: false
  }, () => {
    showStatus('Download started!');
  });
}

function downloadSelected() {
  const urlsToDownload = Array.from(selectedImages).filter(url => 
    filteredImages.some(img => img.url === url)
  );

  if (urlsToDownload.length === 0) return;

  let downloadedCount = 0;
  urlsToDownload.forEach(url => {
    const img = filteredImages.find(i => i.url === url);
    if (img) {
      const filename = `OmniPull/${img.name}.${img.type}`;
      chrome.downloads.download({
        url: img.url,
        filename: filename,
        saveAs: false
      }, () => {
        downloadedCount++;
        if (downloadedCount === urlsToDownload.length) {
          showStatus(`Downloaded ${downloadedCount} images successfully!`);
        }
      });
    }
  });
}

// Helpers
function showStatus(msg) {
  statusMessage.textContent = msg;
  statusMessage.style.opacity = '1';
  setTimeout(() => {
    statusMessage.style.opacity = '0';
  }, 3000);
}

function showError(msg) {
  imagesGrid.innerHTML = '';
  emptyState.innerHTML = `
    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
    <p style="color: var(--text-secondary); text-align: center; max-width: 80%;">${msg}</p>
  `;
  emptyState.classList.remove('hidden');
}
