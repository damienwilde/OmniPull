const IMG_EXT_REGEX = /\.(jpe?g|png|webp|svg|gif|avif|bmp|ico)(?:$|\?)/i;
const VID_EXT_REGEX = /\.(mp4|webm|ogg|ogv|mov|m4v|3gp)(?:$|\?)/i;

const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'ogg', 'ogv', 'mov', 'm4v', '3gp']);
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'svg', 'gif', 'avif', 'bmp', 'ico']);

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/ogg': 'ogg',
  'video/quicktime': 'mov',
  'video/x-m4v': 'm4v',
  'video/3gpp': '3gp'
};

const RESIZE_QUERY_PARAMS = new Set([
  'w', 'width', 'h', 'height', 'q', 'quality', 'fit', 'crop',
  'resize', 'imwidth', 'impolicy', 'dpr', 's', 'size', 'format',
  'auto', 'fm', 'cs', 'ixlib', 'ixid', 'ver', 'v', 'cb', 't',
  'ssl', 'strip', 'zoom', 'f', 'c', 'e', 'g', 'fl'
]);

/**
 * Returns a JS snippet meant to be executed inside the crawled BrowserWindow.
 * Extracts media from DOM tags, srcset, CSS backgrounds, meta tags, attributes, scripts, and inline SVGs.
 */
function buildDomExtractionScript() {
  return `(() => {
    const media = [];
    const imgRegex = /\\.(jpe?g|png|webp|svg|gif|avif)(?:\\?.*)?$/i;
    const vidRegex = /\\.(mp4|webm|ogg|ogv|mov|m4v|3gp)(?:\\?.*)?$/i;

    function cleanUrl(raw) {
      if (!raw || typeof raw !== 'string') return '';
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith('javascript:') || trimmed.startsWith('blob:')) return '';
      try {
        const decoded = trimmed
          .replace(/\\\\u002F/gi, '/')
          .replace(/\\\\\\//g, '/')
          .replace(/\\\\/g, '');
        return new URL(decoded, document.baseURI).href;
      } catch {
        return '';
      }
    }

    function parseSrcsetCandidates(srcset) {
      if (!srcset) return [];
      return srcset.split(',').map((entry) => {
        const parts = entry.trim().split(/\\s+/);
        const url = parts[0];
        const descriptor = parts[1] || '';
        let hintWidth = 0;
        if (descriptor.endsWith('w')) {
          hintWidth = parseInt(descriptor.slice(0, -1), 10) || 0;
        } else if (descriptor.endsWith('x')) {
          hintWidth = Math.round((parseFloat(descriptor.slice(0, -1)) || 1) * 1000);
        }
        return { url, hintWidth };
      }).filter((c) => Boolean(c.url));
    }

    function addCandidate(rawUrl, opts = {}) {
      const url = cleanUrl(rawUrl);
      if (!url) return;
      if (url.startsWith('data:image/svg+xml') && !opts.allowDataSvg) return;

      const cleanPath = url.split('?')[0].split('#')[0].toLowerCase();
      const isImg = imgRegex.test(cleanPath) || opts.forceImage;
      const isVid = vidRegex.test(cleanPath) || opts.forceVideo;

      if (isImg || isVid) {
        media.push({
          url,
          width: Math.round(opts.width || 0),
          height: Math.round(opts.height || 0),
          hintWidth: opts.hintWidth || 0,
          alt: (opts.alt || '').trim().slice(0, 140),
          sourceType: opts.sourceType || (isVid ? 'video' : 'img'),
          poster: opts.poster ? cleanUrl(opts.poster) : '',
          isVideoHint: Boolean(isVid)
        });
      }
    }

    // 1. <img> elements (including srcset and common lazy attributes)
    document.querySelectorAll('img').forEach((img) => {
      const w = img.naturalWidth || img.clientWidth || 0;
      const h = img.naturalHeight || img.clientHeight || 0;
      const alt = img.alt || img.title || '';

      const srcsetStr = img.getAttribute('srcset') || img.getAttribute('data-srcset') || '';
      const srcsetCandidates = parseSrcsetCandidates(srcsetStr);
      srcsetCandidates.forEach((c) => {
        addCandidate(c.url, {
          width: c.hintWidth > w ? c.hintWidth : w,
          height: h,
          hintWidth: c.hintWidth,
          alt,
          sourceType: 'srcset',
          forceImage: true
        });
      });

      const lazyAttrs = [
        'data-high-res', 'data-full', 'data-full-url', 'data-original',
        'data-zoom-image', 'zoom-target', 'data-src', 'data-lazy-src', 'data-lazy'
      ];
      lazyAttrs.forEach((attr) => {
        const val = img.getAttribute(attr);
        if (val) {
          addCandidate(val, { width: w, height: h, alt, sourceType: 'lazy-img', forceImage: true });
        }
      });

      const directUrl = img.currentSrc || img.src;
      if (directUrl) {
        addCandidate(directUrl, { width: w, height: h, alt, sourceType: 'img', forceImage: true });
      }
    });

    // 2. <picture><source> elements
    document.querySelectorAll('picture source').forEach((source) => {
      const srcsetStr = source.getAttribute('srcset') || source.getAttribute('data-srcset') || '';
      parseSrcsetCandidates(srcsetStr).forEach((c) => {
        addCandidate(c.url, {
          width: c.hintWidth,
          hintWidth: c.hintWidth,
          sourceType: 'picture-source',
          forceImage: true
        });
      });
    });

    // 3. <video> elements and nested <source>
    document.querySelectorAll('video').forEach((vid) => {
      const w = vid.videoWidth || vid.clientWidth || 0;
      const h = vid.videoHeight || vid.clientHeight || 0;
      const poster = vid.getAttribute('poster') || '';
      const alt = vid.getAttribute('aria-label') || vid.getAttribute('title') || 'Video';

      if (poster) {
        addCandidate(poster, { width: w, height: h, alt: alt + ' poster', sourceType: 'video-poster', forceImage: true });
      }

      const urls = new Set();
      if (vid.currentSrc) urls.add(vid.currentSrc);
      if (vid.src) urls.add(vid.src);
      if (vid.getAttribute('data-src')) urls.add(vid.getAttribute('data-src'));
      vid.querySelectorAll('source').forEach((s) => {
        if (s.src) urls.add(s.src);
        if (s.getAttribute('data-src')) urls.add(s.getAttribute('data-src'));
      });

      urls.forEach((u) => {
        addCandidate(u, {
          width: w,
          height: h,
          alt,
          poster,
          sourceType: 'video',
          forceVideo: true
        });
      });
    });

    // 4. OpenGraph & Twitter meta tags (often point to high-res hero images/videos)
    document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"], meta[property="og:video"]').forEach((meta) => {
      const content = meta.getAttribute('content');
      const prop = meta.getAttribute('property') || meta.getAttribute('name') || '';
      if (content) {
        addCandidate(content, {
          alt: document.title || 'Meta media',
          sourceType: 'meta-tag',
          forceImage: prop.includes('image'),
          forceVideo: prop.includes('video')
        });
      }
    });

    // 5. CSS background images & all-attribute sweep
    const allElements = document.getElementsByTagName('*');
    const urlPattern = /(https?:\\/\\/[^\\s'"<>\\\\]+\\.(?:jpe?g|gif|png|webp|svg|avif|mp4|webm|ogg|ogv|mov|m4v|3gp)(?:\\?[^\\s'"<>\\\\]*)?)/gi;

    for (const el of allElements) {
      const tag = el.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'head' || tag === 'html') continue;

      try {
        const bg = window.getComputedStyle(el).backgroundImage;
        if (bg && bg !== 'none' && bg.includes('url(')) {
          const bgMatches = bg.matchAll(/url\\((['"]?)(.*?)\\1\\)/g);
          for (const m of bgMatches) {
            if (m[2]) {
              addCandidate(m[2], {
                width: el.clientWidth,
                height: el.clientHeight,
                sourceType: 'css-bg',
                forceImage: true
              });
            }
          }
        }
      } catch {
        // Ignore computed style errors
      }

      for (const attr of el.attributes) {
        const val = attr.value;
        if (!val || val.length < 6) continue;
        const matches = val.match(urlPattern);
        if (matches) {
          matches.forEach((m) => {
            addCandidate(m, {
              width: el.clientWidth,
              height: el.clientHeight,
              alt: el.getAttribute('alt') || '',
              sourceType: 'attr'
            });
          });
        }
      }
    }

    // 6. Direct media <a> links
    document.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href');
      if (href) {
        addCandidate(href, {
          alt: a.innerText || '',
          sourceType: 'link'
        });
      }
    });

    // 7. Script block data mining (JSON-LD, Next.js state, gallery configs)
    document.querySelectorAll('script').forEach((script) => {
      const text = script.textContent;
      if (!text || text.length < 12 || text.length > 1_500_000) return;
      const unescaped = text.replace(/\\\\\\//g, '/').replace(/\\\\u002F/gi, '/');
      const matches = unescaped.match(urlPattern);
      if (matches) {
        const seenInScript = new Set();
        for (const m of matches) {
          if (seenInScript.has(m)) continue;
          seenInScript.add(m);
          addCandidate(m, {
            alt: 'Embedded page data',
            sourceType: 'script-data'
          });
          if (seenInScript.size > 200) break;
        }
      }
    });

    // 7b. Embedded YouTube videos (iframes, youtube-nocookie, lite-youtube web components)
    const seenYtIds = new Set();
    const addEmbeddedYouTube = (videoId, titleHint, w, h) => {
      if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId) || seenYtIds.has(videoId)) return;
      seenYtIds.add(videoId);
      media.push({
        url: 'https://www.youtube.com/watch?v=' + videoId,
        width: Math.round(w || 1920),
        height: Math.round(h || 1080),
        hintWidth: 1920,
        alt: (titleHint || 'Embedded YouTube Video').trim().slice(0, 140),
        sourceType: 'yt-dlp',
        poster: 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg',
        isVideoHint: true,
        isEmbeddedYouTube: true,
        ytVideoId: videoId
      });
    };

    document.querySelectorAll('iframe').forEach((iframe) => {
      const src = iframe.getAttribute('src') || iframe.getAttribute('data-src') || iframe.getAttribute('data-lazy-src') || '';
      const m = src.match(/(?:youtube(?:-nocookie)?\\.com\\/embed\\/|youtu\\.be\\/)([a-zA-Z0-9_-]{11})/i);
      if (m) {
        addEmbeddedYouTube(m[1], iframe.getAttribute('title') || iframe.getAttribute('aria-label'), iframe.clientWidth, iframe.clientHeight);
      }
    });

    document.querySelectorAll('lite-youtube[videoid], [data-youtube-id]').forEach((el) => {
      const id = el.getAttribute('videoid') || el.getAttribute('data-youtube-id') || '';
      addEmbeddedYouTube(id, el.getAttribute('title') || el.getAttribute('playlabel'), el.clientWidth, el.clientHeight);
    });

    // 8. Inline SVG elements (skip tiny 0x0 hidden SVGs)
    document.querySelectorAll('svg').forEach((svg, idx) => {
      try {
        const rect = svg.getBoundingClientRect();
        const w = Math.round(rect.width || svg.clientWidth || parseInt(svg.getAttribute('width'), 10) || 0);
        const h = Math.round(rect.height || svg.clientHeight || parseInt(svg.getAttribute('height'), 10) || 0);
        if (w < 12 && h < 12) return;
        const svgString = new XMLSerializer().serializeToString(svg);
        const base64 = btoa(unescape(encodeURIComponent(svgString)));
        media.push({
          url: 'data:image/svg+xml;base64,' + base64,
          width: w,
          height: h,
          hintWidth: w,
          alt: 'Inline SVG #' + (idx + 1),
          sourceType: 'svg-tag',
          poster: '',
          isVideoHint: false
        });
      } catch {
        // Ignore serialization issues
      }
    });

    return {
      pageTitle: document.title || '',
      items: media
    };
  })()`;
}

/**
 * Extracts an estimated width hint from URL path or query parameters
 * (e.g. ?w=1920, ?resize=1200,600, -1024x768.jpg, _1200x.png, Google =w1600-rw / =s2048).
 */
function extractWidthHintFromUrl(urlStr) {
  if (!urlStr || urlStr.startsWith('data:')) return 0;
  try {
    const u = new URL(urlStr);
    for (const key of ['w', 'width', 'imwidth', 'size', 's']) {
      const val = u.searchParams.get(key);
      if (val) {
        const n = parseInt(val, 10);
        if (n > 0 && n < 20000) return n;
      }
    }
    const resizeParam = u.searchParams.get('resize') || u.searchParams.get('fit');
    if (resizeParam) {
      const m = resizeParam.match(/(\d{2,5})[,x](\d{2,5})/i);
      if (m) return Math.max(parseInt(m[1], 10) || 0, parseInt(m[2], 10) || 0);
    }
    // Googleusercontent / gstatic size directives: =w1200-rw, =s1600, =w1920-h1080-e365
    const googleMatch = u.pathname.match(/=(?:[^/]*-)?(?:w|s)(\d{2,5})(?:[-/]|$)/i);
    if (googleMatch) {
      return parseInt(googleMatch[1], 10) || 0;
    }
    // Cloudflare /cdn-cgi/image/width=1200,...
    const cfMatch = u.pathname.match(/\/cdn-cgi\/image\/[^/]*width=(\d{2,5})/i);
    if (cfMatch) {
      return parseInt(cfMatch[1], 10) || 0;
    }
    // Check path patterns like -1024x768.jpg or _800x600.webp or /w_1600/
    const pathMatch =
      u.pathname.match(/[-_](\d{2,5})x\d{2,5}(?=\.[a-z0-9]+$)/i) ||
      u.pathname.match(/[-_](\d{2,5})x(?=\.[a-z0-9]+$)/i) ||
      u.pathname.match(/\/w_(\d{2,5})(?:[,/]|$)/i);
    if (pathMatch) {
      return parseInt(pathMatch[1], 10) || 0;
    }
  } catch {
    return 0;
  }
  return 0;
}

/**
 * Computes a canonical key to group resized/re-encoded variants of the same underlying media asset.
 */
function getCanonicalMediaKey(urlStr) {
  if (!urlStr || urlStr.startsWith('data:')) return urlStr;
  try {
    let u = new URL(urlStr);

    // 1. Unwrap Next.js /_next/image?url=...&w=1920&q=75
    if (u.pathname.includes('/_next/image') && u.searchParams.get('url')) {
      return getCanonicalMediaKey(new URL(u.searchParams.get('url'), u.origin).href);
    }

    // 2. Unwrap WordPress Jetpack / Photon CDN: https://i0.wp.com/example.com/path/img.jpg?resize=...
    if (/^i\d\.wp\.com$/i.test(u.hostname)) {
      const stripped = u.pathname.replace(/^\/+/, '');
      if (stripped.includes('/')) {
        return getCanonicalMediaKey(`https://${stripped}`);
      }
    }

    // 3. Unwrap Cloudflare Image Resizing: /cdn-cgi/image/width=800,format=auto/path-or-url
    const cfMatch = u.pathname.match(/^\/cdn-cgi\/image\/[^/]+\/(.+)$/i);
    if (cfMatch) {
      const inner = cfMatch[1];
      const target = /^https?:\/\//i.test(inner) ? inner : `${u.origin}/${inner.replace(/^\/+/, '')}`;
      return getCanonicalMediaKey(target);
    }

    // 4. Normalize pathname by stripping common CDN resize/format suffixes
    let pathname = u.pathname
      // Googleusercontent / gstatic resize suffix: /abc123=w800-rw or /abc123=s1600-e365
      .replace(/=[a-z0-9_-]+$/i, '')
      // WordPress thumbnails: image-300x200.jpg -> image.jpg
      .replace(/-\d{2,5}x\d{2,5}(\.[a-z0-9]+)$/i, '$1')
      // WordPress -scaled / -e1234567890 suffix
      .replace(/-(?:scaled|e\d{8,})(\.[a-z0-9]+)$/i, '$1')
      // Retina @2x / @3x suffixes
      .replace(/@[234]x(\.[a-z0-9]+)$/i, '$1')
      // Shopify resized: image_300x300.jpg or image_600x.jpg -> image.jpg
      .replace(/_\d{2,5}x\d{0,5}(?:_crop_[a-z]+)?(\.[a-z0-9]+)$/i, '$1')
      // Cloudinary / Imgix path transforms like /w_800,c_fill/
      .replace(/\/(?:[a-z]{1,3}_[^/,]+(?:,[a-z]{1,3}_[^/,]+)*)\//gi, '/')
      // Strip image file extension so .webp / .jpg / .png / .avif variants of the same image group together
      .replace(/\.(?:jpe?g|png|webp|avif)$/i, '');

    // Keep only non-resize query parameters
    const keptParams = [];
    for (const [k, v] of u.searchParams.entries()) {
      if (!RESIZE_QUERY_PARAMS.has(k.toLowerCase())) {
        keptParams.push(`${k}=${v}`);
      }
    }
    keptParams.sort();

    // Normalize host (ignore www. and numbered CDN shards like cdn1/cdn2 or lh3/lh4)
    const normalizedHost = u.hostname
      .toLowerCase()
      .replace(/^www\./, '')
      .replace(/^lh\d+\.googleusercontent\.com$/, 'lh.googleusercontent.com');

    return `${normalizedHost}${pathname}${keptParams.length ? '?' + keptParams.join('&') : ''}`.toLowerCase();
  } catch {
    return urlStr.toLowerCase();
  }
}

/**
 * Resolves media extension and whether it's a video from MIME type + URL.
 */
function resolveMediaType(item) {
  const mime = (item.contentType || '').split(';')[0].trim().toLowerCase();
  let type = MIME_TO_EXT[mime] || '';

  if (!type && item.url.startsWith('data:image/')) {
    const m = item.url.match(/^data:image\/([a-zA-Z0-9+.-]+);/);
    if (m) {
      const sub = m[1].toLowerCase();
      type = sub.includes('svg') ? 'svg' : sub === 'jpeg' ? 'jpg' : sub;
    }
  }

  if (!type) {
    const cleanPath = item.url.split('?')[0].split('#')[0];
    const extMatch = cleanPath.match(/\.([a-zA-Z0-9]{2,5})$/);
    if (extMatch) {
      let ext = extMatch[1].toLowerCase();
      if (ext === 'jpeg') ext = 'jpg';
      if (IMAGE_EXTENSIONS.has(ext) || VIDEO_EXTENSIONS.has(ext)) {
        type = ext;
      }
    }
  }

  const isVideo =
    mime.startsWith('video/') ||
    VIDEO_EXTENSIONS.has(type) ||
    Boolean(item.isVideoHint) ||
    item.sourceType === 'video';

  if (!type) {
    if (isVideo) type = 'mp4';
    else if (item.sourceType === 'svg-tag') type = 'svg';
    else type = 'jpg';
  }

  if (type === 'jpeg') type = 'jpg';
  return { type, isVideo };
}

/**
 * Builds a clean, cross-platform safe base filename (without extension).
 */
function buildSafeName(url, isVideo, index) {
  if (url.startsWith('data:image/svg')) {
    return `inline_svg_${index + 1}`;
  }
  try {
    const u = new URL(url);
    // Unwrap Next.js image proxy filename if present
    const targetUrl = u.pathname.includes('/_next/image') && u.searchParams.get('url')
      ? new URL(u.searchParams.get('url'), u.origin)
      : u;

    const rawSegment = decodeURIComponent(targetUrl.pathname.split('/').filter(Boolean).pop() || '');
    const withoutExt = rawSegment.replace(/\.[a-zA-Z0-9]{2,5}$/, '');
    const cleaned = withoutExt.replace(/[<>:"/\\|?*\x00-\x1F\s]+/g, '_').replace(/^_+|_+$/g, '');
    if (cleaned && cleaned.length >= 2) {
      return cleaned.slice(0, 80);
    }
  } catch {
    // Fallback below
  }
  return `${isVideo ? 'video' : 'image'}_${index + 1}`;
}

/**
 * Computes a quality score so we can pick the highest-resolution instance within each canonical group.
 */
function computeQualityScore(item) {
  const pixelArea = (item.width || 0) * (item.height || 0);
  const urlHint = item.hintWidth || extractWidthHintFromUrl(item.url);
  const byteScore = item.contentLength || 0;

  // Prefer known pixel area first, then byte size, then URL width hint, then unresized originals
  let score = 0;
  if (pixelArea > 0) score += pixelArea * 10;
  if (byteScore > 0) score += Math.min(byteScore, 50_000_000);
  if (urlHint > 0) score += urlHint * 1000;

  // Slight bonus if URL doesn't appear to be a resized thumbnail
  if (!/[-_]\d{2,4}x\d{2,4}\./i.test(item.url) && !/[?&](?:w|width)=/i.test(item.url)) {
    score += 500_000;
  }
  return score;
}

/**
 * Merges DOM-extracted items and network-intercepted items, deduplicates exact URLs,
 * and marks the highest-resolution variant in each canonical media group.
 */
function mergeAndProcessMedia(domItems, networkMap) {
  const byExactUrl = new Map();

  // 1. Add DOM items
  for (const item of domItems) {
    if (!item || !item.url) continue;
    const existing = byExactUrl.get(item.url);
    if (!existing) {
      byExactUrl.set(item.url, { ...item });
    } else {
      existing.width = Math.max(existing.width || 0, item.width || 0);
      existing.height = Math.max(existing.height || 0, item.height || 0);
      existing.hintWidth = Math.max(existing.hintWidth || 0, item.hintWidth || 0);
      if (!existing.alt && item.alt) existing.alt = item.alt;
      if (!existing.poster && item.poster) existing.poster = item.poster;
    }
  }

  // 2. Merge network-intercepted media (adds extensionless CDN assets + enriches byte sizes & MIME types)
  for (const [url, netInfo] of networkMap.entries()) {
    const existing = byExactUrl.get(url);
    if (existing) {
      existing.contentType = netInfo.contentType || existing.contentType;
      existing.contentLength = Math.max(existing.contentLength || 0, netInfo.contentLength || 0);
    } else {
      byExactUrl.set(url, {
        url,
        width: 0,
        height: 0,
        hintWidth: extractWidthHintFromUrl(url),
        alt: 'Network media',
        sourceType: 'network',
        poster: '',
        contentType: netInfo.contentType || '',
        contentLength: netInfo.contentLength || 0,
        isVideoHint: (netInfo.contentType || '').startsWith('video/')
      });
    }
  }

  // 3. Normalize metadata
  const normalized = [];
  let idx = 0;
  for (const item of byExactUrl.values()) {
    // Skip tiny tracking pixels (e.g., 1x1 gifs/pngs)
    if (item.width > 0 && item.width <= 2 && item.height > 0 && item.height <= 2) continue;

    const { type, isVideo } = resolveMediaType(item);
    const name = buildSafeName(item.url, isVideo, idx++);
    const canonicalKey = getCanonicalMediaKey(item.url);
    const hintWidth = item.hintWidth || extractWidthHintFromUrl(item.url);

    normalized.push({
      id: `media_${idx}`,
      url: item.url,
      name: item.isEmbeddedYouTube && item.alt ? item.alt.replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').slice(0, 80) : name,
      type: item.isEmbeddedYouTube ? 'mp4' : type,
      isVideo,
      width: item.width || 0,
      height: item.height || 0,
      hintWidth,
      contentLength: item.contentLength || 0,
      contentType: item.contentType || '',
      alt: item.alt || '',
      sourceType: item.sourceType || 'dom',
      poster: item.poster || '',
      canonicalKey,
      qualityScore: 0,
      isBestVariant: true,
      variantCount: 1,
      isEmbeddedYouTube: Boolean(item.isEmbeddedYouTube)
    });
  }

  // 4. Group by canonicalKey and pick the highest-resolution instance
  const groups = new Map();
  for (const item of normalized) {
    item.qualityScore = computeQualityScore(item);
    const list = groups.get(item.canonicalKey) || [];
    list.push(item);
    groups.set(item.canonicalKey, list);
  }

  for (const group of groups.values()) {
    if (group.length <= 1) continue;
    group.sort((a, b) => b.qualityScore - a.qualityScore);
    group.forEach((item, i) => {
      item.isBestVariant = i === 0;
      item.variantCount = group.length;
    });
  }

  return normalized;
}

module.exports = {
  buildDomExtractionScript,
  mergeAndProcessMedia,
  getCanonicalMediaKey,
  extractWidthHintFromUrl,
  IMG_EXT_REGEX,
  VID_EXT_REGEX
};
