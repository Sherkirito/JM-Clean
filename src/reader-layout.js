// 阅读引擎：在来源章节模板（或本地图包页）里接管整个画面。
// 来源模板只提供图片地址和解扰参数；取图、解扰、排版、手势、预加载和自动翻页都由这里负责。
// 只用 ES2017 语法和旧版 Chrome 已支持的 CSS，兼容较旧的 Android 系统 WebView。
function installLayout(options) {
  if (window.jm2Pager) return;
  if (options.offline ? location.protocol !== 'file:' : location.pathname.indexOf('chapter_view_template') < 0) return;
  const count = options.count, session = options.session;
  // 只准备来源模板，等章节校验成功并收到实际页数后再启动阅读器。
  if (options.waiting) {
    if (document.readyState === 'loading') guardScripts();
    send('jm2Template');
    return;
  }
  const MODES = ['vertical', 'horizontal', 'rtl', 'spread-ltr', 'spread-rtl'];
  let mode = MODES.indexOf(options.mode) >= 0 ? options.mode : 'vertical';
  let cache = validCache(options.cache) ? options.cache : {keep: 6, ahead: 2};
  let singles = new Set(cleanList(options.singles));
  let defaults = cleanList(options.defaultSingles);
  let customPairs = cleanCustomPairs(options.customPairs);
  let customSet = new Set();
  const wide = new Set();
  const chapters = {prev: options.prev || null, next: options.next || null};
  let reduceMotion = !!options.reduceMotion, chromeShown = false;
  // 兼容原开关的布尔参数，三档偏好在切换阅读模式时立即生效。
  function normalizeTap(value) { return value === false || value === '0' ? '0' : value === 'paged' ? 'paged' : '1'; }
  let tapTurn = normalizeTap(options.tapTurn);
  function allowTapTurn() { return tapTurn === '1' || (tapTurn === 'paged' && kind() !== 'strip'); }
  let W = window.innerWidth || 360, H = window.innerHeight || 640;
  let units = [], unitOf = [];
  let pos = 0, unit = 0, goal = 0, anim = 0, spring = null;
  let anchor = clampPage(options.initial);
  let mounted = false, suspended = false, booted = false;
  let root = null, stage = null, track = null, scroller = null, column = null;
  let inset = 0, insetR = 0, insetCss = '', insetTimer = 0, insetFit = 1, insetFitTimer = 0, fitQueue = [], held = [], flushFrame = 0, fading = 0, fadeJobs = [], resizeFrame = 0;
  let stripGoal = 0, stripSpring = null;
  let aid = 0, scrambleId = Infinity, speed = '';
  const pages = [], rendered = new Map(), recent = [], resident = new Set();
  let tallRatio = 0, measuredCount = 0, active = 0, ticketSeq = 0, zipWake = 0;
  let lastStart = -1, lastEnd = -1, lastSig = '', shownKey = '';
  const zoom = {s: 1, tx: 0, ty: 0, el: null};
  let heights = [], tops = [], headHeight = 0, headEl = null, tailEl = null, stripColW = 0, stripFrame = 0, stripAnim = 0;
  let autoMs = 0, autoRequest = 0, autoTimer = 0, autoWatch = 0;

  function cleanList(list) {
    return Array.isArray(list) ? list.filter(n => Number.isInteger(n) && n >= 0 && n < count) : [];
  }
  function cleanCustomPairs(list) {
    if (!Array.isArray(list)) return [];
    const valid = [], seen = new Set();
    for (let k = list.length - 1; k >= 0; k--) {
      const pair = list[k];
      if (!Array.isArray(pair) || pair.length !== 2) continue;
      const a = pair[0], b = pair[1];
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || a >= count || b < 0 || b >= count || a === b) continue;
      if (seen.has(a) || seen.has(b)) continue;
      seen.add(a); seen.add(b);
      valid.unshift([a, b]);
    }
    return valid;
  }
  function rebuildCustomSet() {
    customSet = new Set();
    for (let k = 0; k < customPairs.length; k++) {
      customSet.add(customPairs[k][0]);
      customSet.add(customPairs[k][1]);
    }
  }
  function unitPages(u) { return u && u.pages ? u.pages : []; }
  function validCache(c) {
    return !!c && Number.isInteger(c.keep) && c.keep >= 0 && c.keep <= 100 && Number.isInteger(c.ahead) && c.ahead >= 0 && c.ahead <= 20;
  }
  function clampPage(n) { return Math.max(0, Math.min(count - 1, Math.floor(Number(n) || 0))); }
  function kind() { return mode === 'vertical' ? 'strip' : mode.indexOf('spread') === 0 ? 'spread' : 'single'; }
  function rtl() { return mode === 'rtl' || mode === 'spread-rtl'; }
  function dir() { return rtl() ? -1 : 1; }
  function now() { return window.performance && performance.now ? performance.now() : Date.now(); }
  function send(type, extra) {
    try {
      window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({type: type, session: session}, extra || {})));
    } catch (_) {}
  }

  // ---- 解扰：与来源 jquery.photo 的 get_num 一致，优先调用来源自己的实现 ----
  function md5hex(input) {
    const s = unescape(encodeURIComponent(input)), n = s.length, words = [];
    for (let i = 0; i < n; i++) words[i >> 2] |= s.charCodeAt(i) << ((i % 4) * 8);
    words[n >> 2] |= 0x80 << ((n % 4) * 8);
    const total = (((n + 8) >> 6) + 1) * 16;
    words[total - 2] = n * 8;
    const K = [], S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
    let a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;
    for (let i = 0; i < total; i += 16) {
      let A = a, B = b, C = c, D = d;
      for (let j = 0; j < 64; j++) {
        let f, g;
        if (j < 16) { f = (B & C) | (~B & D); g = j; }
        else if (j < 32) { f = (D & B) | (~D & C); g = (5 * j + 1) % 16; }
        else if (j < 48) { f = B ^ C ^ D; g = (3 * j + 5) % 16; }
        else { f = C ^ (B | ~D); g = (7 * j) % 16; }
        const next = D; D = C; C = B;
        const x = (A + f + K[j] + (words[i + g] | 0)) | 0, r = S[(j >> 4) * 4 + (j % 4)];
        B = (B + ((x << r) | (x >>> (32 - r)))) | 0;
        A = next;
      }
      a = (a + A) | 0; b = (b + B) | 0; c = (c + C) | 0; d = (d + D) | 0;
    }
    let out = '';
    [a, b, c, d].forEach(v => { for (let k = 0; k < 4; k++) out += ('0' + ((v >>> (k * 8)) & 255).toString(16)).slice(-2); });
    return out;
  }
  function sliceCount(stem) {
    if (typeof window.get_num === 'function' && typeof window.md5 === 'function') {
      try {
        const n = Number(window.get_num(btoa(String(aid)), btoa(stem)));
        if (n > 0 && n <= 64) return n;
      } catch (_) {}
    }
    const id = parseInt(aid, 10);
    let key = md5hex(String(aid) + stem).slice(-1).charCodeAt(0);
    if (id >= 268850 && id <= 421925) key %= 10;
    else if (id >= 421926) key %= 8;
    return key >= 0 && key <= 9 ? key * 2 + 2 : 10;
  }
  function unscramble(img, stem) {
    const w = img.naturalWidth, h = img.naturalHeight, num = sliceCount(stem);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d'), rest = h % num, base = Math.floor(h / num);
    for (let i = 0; i < num; i++) {
      let height = base, to = base * i;
      const from = h - base * (i + 1) - rest;
      if (i === 0) height += rest; else to += rest;
      ctx.drawImage(img, 0, from, w, height, 0, to, w, height);
    }
    return canvas;
  }

  // ---- 接管来源页面 ----
  function background() { return /^#[0-9a-f]{6}$/i.test(options.background || '') ? options.background : '#000000'; }
  function palette(hex) {
    const v = parseInt(hex.slice(1), 16), light = ((v >> 16) * 299 + ((v >> 8) & 255) * 587 + (v & 255) * 114) / 1000 > 140;
    return light ? {ink: '#1d1d1d', muted: '#7a7a7a', line: 'rgba(0,0,0,.14)'} : {ink: '#ededed', muted: '#8d8d8d', line: 'rgba(255,255,255,.16)'};
  }
  function applyBackground(hex) {
    const p = palette(hex), style = document.documentElement.style;
    style.setProperty('--jm2-bg', hex); style.setProperty('--jm2-ink', p.ink);
    style.setProperty('--jm2-muted', p.muted); style.setProperty('--jm2-line', p.line);
  }
  const css = [
    'html,body{margin:0!important;padding:0!important;width:100%!important;height:100%!important;overflow:hidden!important;background:var(--jm2-bg,#000)!important}',
    'body>*:not(#jm2){display:none!important}',
    '#jm2{position:fixed;left:0;top:0;right:0;bottom:0;overflow:hidden;background:var(--jm2-bg);color:var(--jm2-ink);font:14px/1.5 sans-serif;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none}',
    '#jm2.jm2-paged{touch-action:none}',
    '#jm2-page-hint{position:absolute;bottom:10px;left:50%;transform:translate3d(-50%,0,0);will-change:opacity;z-index:4;pointer-events:none;padding:3px 10px;border-radius:11px;background:rgba(0,0,0,.55);color:#e8e8ea;font:12px/1.3 sans-serif;white-space:nowrap}',
    '#jm2-stage{position:absolute;left:0;top:0;width:100%;height:100%;transform-origin:50% 50%}',
    '#jm2-track{position:absolute;left:0;top:0;width:100%;height:100%;will-change:transform}',
    '.jm2-inset .jm2-unit{visibility:hidden}',
    '.jm2-inset .jm2-unit.jm2-now{visibility:visible}',
    '.jm2-unit{position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;display:flex;align-items:center;justify-content:center}',
    '.jm2-zoom{display:flex;flex-direction:row;align-items:center;justify-content:center;flex:none}',
    '.jm2-rtl .jm2-zoom{flex-direction:row-reverse}',
    '.jm2-page{position:relative;flex:none;overflow:hidden}',
    '.jm2-page>canvas,.jm2-page>img{position:absolute;left:0;top:0;width:100%;height:100%;display:block;border:0;margin:0;padding:0;max-width:none}',
    '.jm2-wait{position:absolute;left:50%;top:50%;width:26px;height:26px;margin:-30px 0 0 -16px;border-radius:50%;border:3px solid var(--jm2-line);border-top-color:#ff7a00}',
    '.jm2-now .jm2-wait,.jm2-strip .jm2-wait{animation:jm2spin .8s linear infinite}',
    '.jm2-num{position:absolute;left:0;right:0;top:50%;margin-top:6px;text-align:center;color:var(--jm2-muted);font-size:13px}',
    '@keyframes jm2spin{to{transform:rotate(360deg)}}',
    '.jm2-fail{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:10px 18px;border-radius:20px;border:1px solid var(--jm2-line);color:var(--jm2-ink);font-size:14px;white-space:nowrap}',
    '#jm2-scroll{position:absolute;left:0;top:0;width:100%;height:100%;overflow-x:hidden;overflow-y:auto;touch-action:pan-y;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;overflow-anchor:none}',
    '#jm2-column{position:relative;width:100%;margin-left:auto;margin-right:auto}',
    '#jm2-column>.jm2-page{width:100%}',
    '.jm2-card{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;box-sizing:border-box}',
    '.jm2-unit>.jm2-card{width:100%;height:100%}',
    '.jm2-card-title{font-size:18px;font-weight:bold;color:var(--jm2-ink)}',
    '.jm2-card-sub{margin-top:8px;font-size:14px;color:var(--jm2-muted);max-width:80%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.jm2-btn{margin-top:22px;padding:11px 26px;border-radius:22px;background:#ff7a00;color:#232323;font-size:15px;font-weight:bold}',
    '.jm2-card-hint{margin-top:14px;font-size:12px;color:var(--jm2-muted)}'
  ].join('\n');

  function early() {
    if (!document.documentElement) {
      const wait = new MutationObserver(() => { if (document.documentElement) { wait.disconnect(); early(); } });
      wait.observe(document, {childList: true});
      return;
    }
    applyBackground(background());
    const style = document.createElement('style');
    style.id = 'jm2-style'; style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
    if (!options.offline && document.readyState === 'loading') guardScripts();
  }
  // 来源页面里的广告和统计脚本在解析阶段就拦下，不让它们运行。
  function guardScripts() {
    if (window.__jm2Guarding) return;
    window.__jm2Guarding = true;
    const blocked = /googletagmanager|google-analytics|chnsrv|td_ga_tracker|webp-hero|\/f_\d+\.js/i;
    function check(node) {
      if (node.nodeType !== 1) return;
      // 来源样式会在接管时被清理，先让它退出渲染，避免后续脚本等待样式下载。
      if (node.tagName === 'LINK' && node.rel === 'stylesheet') node.media = 'not all';
      if (node.matches && node.matches('.ad-body,.thewayhome,iframe,ins')) { node.remove(); return; }
      const scripts = node.tagName === 'SCRIPT' ? [node] : node.querySelectorAll ? node.querySelectorAll('script') : [];
      for (let i = 0; i < scripts.length; i++) {
        const script = scripts[i], src = script.getAttribute('src') || '';
        let foreign = false;
        if (src) { try { foreign = new URL(src, document.baseURI).origin !== location.origin; } catch (_) { foreign = true; } }
        if (foreign || blocked.test(src) || script.closest('.ad-body')) { script.type = 'javascript/blocked'; script.remove(); }
      }
    }
    const watch = new MutationObserver(records => records.forEach(r => r.addedNodes.forEach(check)));
    watch.observe(document.documentElement || document, {childList: true, subtree: true});
    document.addEventListener('DOMContentLoaded', () => watch.disconnect(), {once: true});
  }
  function harvest() {
    const found = [], images = document.querySelectorAll('img[id^="album_photo_"]');
    for (let k = 0; k < images.length; k++) {
      const img = images[k], m = /^album_photo_(\d+)$/.exec(img.id);
      if (!m) continue;
      const i = Number(m[1]);
      if (i >= count || found[i]) continue;
      const raw = img.getAttribute('data-original') || img.getAttribute('data-src') || '';
      if (!raw || /app-loading|\/blank\.jpg/i.test(raw)) continue;
      let url;
      try { url = new URL(raw, document.baseURI).href; } catch (_) { continue; }
      const holder = img.parentElement;
      let stem = holder && holder.id ? holder.id.split('.')[0] : '';
      if (!/^[\w-]+$/.test(stem) || /^page_/.test(stem)) stem = url.split('?')[0].split('/').pop().split('.')[0];
      found[i] = {url: url, stem: stem};
    }
    for (let i = 0; i < count; i++) if (!found[i]) return null;
    if (!options.offline) {
      aid = Number(window.aid) || 0;
      scrambleId = Number(window.scramble_id);
      if (!isFinite(scrambleId)) scrambleId = 220980;
      speed = window.speed == null ? '' : String(window.speed);
    }
    return found;
  }
  function clearTemplate() {
    const $ = window.jQuery;
    try {
      if ($) {
        const owl = $('#photo-container');
        if (owl.data && owl.data('owl.carousel')) owl.trigger('destroy.owl.carousel');
        $(window).off(); $(document).off();
      }
    } catch (_) {}
    window.scramble_image = function () {};
    Array.prototype.slice.call(document.body.children).forEach(node => { if (node !== root) node.remove(); });
    Array.prototype.slice.call(document.querySelectorAll('link[rel="stylesheet"],style:not(#jm2-style)')).forEach(node => node.remove());
    let meta = document.querySelector('meta[name="viewport"]');
    if (!meta) { meta = document.createElement('meta'); meta.name = 'viewport'; (document.head || document.documentElement).appendChild(meta); }
    meta.content = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no';
  }

  // ---- 单页图片：加载、解扰、释放 ----
  function makePages(found) {
    for (let i = 0; i < count; i++) {
      const rec = {i: i, url: found[i].url, stem: found[i].stem, w: 0, h: 0, state: 'idle', surface: null, loader: null,
        ticket: 0, tries: 0, box: null, shown: '', cssW: 0, cssH: 0, view: null, viewKey: '', alt: null, altKey: '', fitF: 1,
        scrambled: !options.offline && aid >= scrambleId && speed !== '1' && !/\.gif(\?|#|$)/i.test(found[i].url)};
      pages.push(rec);
    }
  }

  // ---- 显示用的缩小版 ----
  // 浏览器把大画布缩到页面框里时只做双线性取样，漫画网点缩到一半以下就会出现摩尔纹。
  // 画面停稳后按屏幕实际像素重采样，显示时基本是 1:1，不再交给合成器缩放。
  // 缩小前先按倍数做一次轻微的高斯模糊，把屏幕显示不了的网点细节抹匀，再逐级减半缩到目标尺寸。
  // 模糊半径取缩小倍数的 0.4：细网点缩小后起伏压到肉眼看不出，细线保留约三分之二的对比度。
  const BLUR = 0.4;
  function shrink(src, sw, sh, tw, th) {
    let cur = src, cw = sw, ch = sh;
    const k = Math.min(sw / tw, sh / th);
    const step = (w, h) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
      g.drawImage(cur, 0, 0, cw, ch, 0, 0, w, h);
      if (cur !== src) { cur.width = 0; cur.height = 0; }
      cur = c; cw = w; ch = h;
    };
    if (k > 1.15) {
      const c = document.createElement('canvas'); c.width = sw; c.height = sh;
      const g = c.getContext('2d');
      if ('filter' in g) {
        // 先画一遍原图垫底，模糊后的边缘半透明部分叠在上面，页面边上不会发暗。
        g.drawImage(src, 0, 0);
        g.filter = 'blur(' + Math.min(4, BLUR * k).toFixed(2) + 'px)';
        g.drawImage(src, 0, 0);
        g.filter = 'none';
        cur = c;
      } else { c.width = 0; c.height = 0; }
    }
    while (cw >= tw * 2 && ch >= th * 2) step(Math.max(tw, Math.round(cw / 2)), Math.max(th, Math.round(ch / 2)));
    step(tw, th);
    return cur;
  }
  function dropCanvas(c) { if (c) { c.width = 0; c.height = 0; c.remove(); } }
  // 当前这一组在放大或设置面板预览时另有缩放，其他页按原尺寸。
  function factorOf(rec) {
    if (kind() === 'strip' || unit < 0 || unit >= units.length) return 1;
    const ps = unitPages(units[unit]);
    if (ps.indexOf(rec.i) < 0) return 1;
    return (zoom.s > 1.01 ? zoom.s : 1) * insetFit;
  }
  function sizeFor(rec, f) {
    const dpr = window.devicePixelRatio || 1;
    const tw = Math.round(rec.cssW * dpr * f), th = Math.round(rec.cssH * dpr * f);
    // 只比原图小一点时直接用原图，省掉一次重采样。
    if (!tw || !th || tw * 1.15 >= rec.w || th * 1.15 >= rec.h) return null;
    return [tw, th];
  }
  function ensure(rec, slot, size) {
    const key = size ? size[0] + 'x' + size[1] : '';
    if (rec[slot + 'Key'] === key && (!size || rec[slot])) return;
    dropCanvas(rec[slot]);
    rec[slot] = size ? shrink(rec.surface, rec.w, rec.h, size[0], size[1]) : null;
    rec[slot + 'Key'] = key;
  }
  function wants(rec) {
    const f = factorOf(rec), scaled = Math.abs(f - 1) > 0.01;
    const v = sizeFor(rec, 1), a = scaled ? sizeFor(rec, f) : null;
    return {f: scaled ? f : 1, v: v, a: a, vk: v ? v[0] + 'x' + v[1] : '', ak: a ? a[0] + 'x' + a[1] : ''};
  }
  function fittable(rec) { return rec.state === 'ready' && !!rec.surface && !!rec.cssW && !!rec.cssH && !!rec.w; }
  // 已有合适尺寸的就地切换；需要重采样的排队，当前画面优先，每帧只做一小段，动画和拖动时暂停。
  function fit(rec) {
    if (!fittable(rec)) return;
    const w = wants(rec);
    if (rec.viewKey === w.vk && rec.altKey === w.ak && (!w.vk || rec.view) && (!w.ak || rec.alt)) {
      if (rec.fitF !== w.f) { rec.fitF = w.f; place(rec); }
      return;
    }
    if (fitQueue.indexOf(rec) < 0) fitQueue.push(rec);
    scheduleFlush();
  }
  function fitNow(rec) {
    if (!fittable(rec)) return;
    const w = wants(rec);
    try {
      ensure(rec, 'view', w.v);
      ensure(rec, 'alt', w.a);
      rec.fitF = w.f;
    } catch (_) { dropCanvas(rec.view); dropCanvas(rec.alt); rec.view = rec.alt = null; rec.viewKey = rec.altKey = ''; rec.fitF = 1; }
    place(rec);
  }
  function shown(rec) { return rec.fitF !== 1 ? rec.alt || rec.surface : rec.view || rec.surface; }
  function fitCurrent() {
    if (kind() === 'strip' || unit < 0 || unit >= units.length) return;
    const ps = unitPages(units[unit]);
    for (let j = 0; j < ps.length; j++) fit(pages[ps[j]]);
  }
  function ratio(p) { const r = pages[p]; return r.w && r.h ? r.h / r.w : tallRatio || 1.42; }
  function start(rec) {
    resident.add(rec);
    rec.state = 'loading'; rec.inFlight = true; active++;
    if (options.offline) {
      rec.ticket = ++ticketSeq;
      send('jm2ZipPage', {index: rec.i, ticket: rec.ticket});
      if (!zipWake) zipWake = setTimeout(wakeZip, 200);
      return;
    }
    fetchImage(rec, rec.url);
  }
  // 这台设备的 WebView 可能把桥接回调压在静止页面上，解压未完成时持续唤醒。
  function wakeZip() {
    zipWake = 0;
    if (suspended || !Array.from(resident).some(r => r.state === 'loading' && r.ticket && !r.loader)) return;
    send('jm2ZipWaiting');
    zipWake = setTimeout(wakeZip, 200);
  }
  function fetchImage(rec, src) {
    const img = new Image();
    rec.loader = img;
    img.decoding = 'async';
    // 超时仅覆盖网络下载，拖动期间暂缓解码以及本地图包均不参与计时。
    if (!options.offline) {
      // 动画期间当前组仍指向旧页，目标组要和可见页享有同样的取图优先级。
      const urgent = isCurrent(rec.i) || (spring && unitPages(units[spring.target]).includes(rec.i));
      if ('fetchPriority' in img) img.fetchPriority = urgent ? 'high' : shownKey ? 'auto' : 'low';
      rec.deadline = setTimeout(() => { if (rec.loader === img) failed(rec); }, 15000);
    }
    img.onload = () => {
      if (rec.loader !== img) return;
      clearTimeout(rec.deadline); decodeImage(rec, img);
      // 在线下载结束即可交出名额。解码和上屏仍可等到手势结束，本地解压沿用原有上限。
      if (!options.offline) {
        freeSlot(rec);
        releaseFirst();
        if (spring && spring.fetched) fetchTurn(spring.target);
      }
    };
    img.onerror = () => { if (rec.loader === img) { releaseFirst(); failed(rec); } };
    img.src = src;
  }
  function decodeImage(rec, img) {
    const done = () => {
      if (rec.loader !== img) return;
      // 翻页动画和拖动进行中不做解扰和上屏，等画面停稳再处理，避免动画掉帧。
      const w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h) { failed(rec); return; }
      rec.loader = null; freeSlot(rec);
      let surface = img;
      try { if (rec.scrambled) { surface = unscramble(img, rec.stem); img.removeAttribute('src'); } } catch (_) { surface = img; }
      rec.surface = surface; rec.state = 'ready'; rec.tries = 0;
      measured(rec, w, h);
      place(rec); fit(rec); pump(); report();
      if (autoMs && !autoTimer) autoArm();
    };
    done.page = rec.i;
    const afterDecode = () => {
      if (rec.loader !== img) return;
      if (!holding() && isCurrent(rec.i)) { done(); return; }
      held.push(done);
      scheduleFlush();
    };
    if (typeof img.decode === 'function') img.decode().then(afterDecode, afterDecode); else afterDecode();
  }
  function holding() {
    return kind() !== 'strip' && (!!anim || !!spring || !!(gesture && (gesture.type === 'drag' || gesture.type === 'pinch' || gesture.type === 'pan')));
  }
  function scheduleFlush() {
    if (flushFrame || holding() || (!held.length && !fitQueue.length)) return;
    flushFrame = requestAnimationFrame(() => {
      flushFrame = 0;
      if (holding() || suspended) return;
      // 解扰和重采样共用一帧预算。预取大图和画布缩放都可能占用 GPU，每帧只做一项后台工作。
      const visible = visiblePages(), start = now();
      const current = i => visible.includes(i);
      held.sort((a, b) => Number(current(b.page)) - Number(current(a.page)));
      while (held.length && current(held[0].page) && !holding() && now() - start < 5) held.shift()();
      if (!holding() && now() - start < 5) {
        const at = fitQueue.findIndex(rec => current(rec.i));
        if (at >= 0) fitNow(fitQueue.splice(at, 1)[0]);
        else if (held.length) held.shift()();
        else if (fitQueue.length) fitNow(fitQueue.shift());
      }
      scheduleFlush();
    });
  }
  function freeSlot(rec) {
    if (rec.inFlight) { rec.inFlight = false; active--; }
  }
  function cancelImage(rec) {
    freeSlot(rec);
    clearTimeout(rec.deadline);
    const img = rec.loader;
    if (img) { rec.loader = img.onload = img.onerror = null; img.removeAttribute('src'); }
    if (rec.ticket) { send('jm2ZipDrop', {index: rec.i, ticket: rec.ticket}); rec.ticket = 0; }
  }
  function failed(rec) {
    cancelImage(rec); resident.delete(rec);
    rec.tries++;
    rec.state = rec.tries < 2 ? 'retry' : 'error';
    if (rec.state === 'retry') rec.retryTimer = setTimeout(() => { if (rec.state === 'retry') { rec.state = 'idle'; pump(); } }, 1200);
    else if (options.offline && isCurrent(rec.i)) send('jm2ZipError', {index: rec.i});
    place(rec); pump();
  }
  function release(rec) {
    resident.delete(rec);
    cancelImage(rec); clearTimeout(rec.retryTimer);
    if (rec.surface) {
      if (rec.surface.tagName === 'CANVAS') { rec.surface.width = 0; rec.surface.height = 0; }
      else rec.surface.removeAttribute('src');
      rec.surface.remove(); rec.surface = null;
    }
    dropCanvas(rec.view); dropCanvas(rec.alt);
    rec.view = rec.alt = null; rec.viewKey = rec.altKey = ''; rec.fitF = 1;
    if (rec.state !== 'error') rec.state = 'idle';
    place(rec);
  }
  function zipPage(i, ticket, ok) {
    const rec = pages[i];
    if (!rec || rec.ticket !== ticket || rec.state !== 'loading' || rec.loader) return;
    if (!ok) { failed(rec); return; }
    fetchImage(rec, new URL('p' + i + '.jpg', document.baseURI).href);
  }
  function measured(rec, w, h) {
    const first = !rec.w;
    rec.w = w; rec.h = h;
    if (first) tallRatio += (h / w - tallRatio) / ++measuredCount;
    // 横版跨页图在双页模式下自动单独显示。
    if (w > h * 1.1 && !wide.has(rec.i)) {
      wide.add(rec.i);
      if (mounted && kind() === 'spread') {
        // 只有当前画面的分组跟着变时才淡入淡出，远处的宽图悄悄重新分组。
        const page = visibleRange()[0];
        // 淡出期间用户仍能翻页或旋转。按最后一次翻页目标重排，避免吞掉点按。
        if (wouldChange(page)) fadeSwap(() => { if (kind() === 'spread') rebuild(layoutPage()); });
        else rebuild(page);
        return;
      }
    }
    if (kind() === 'strip') resizeStrip(rec.i);
    else if (mounted && unitOf[rec.i] != null && rendered.has(unitOf[rec.i])) sizeUnit(unitOf[rec.i]);
  }
  function place(rec) {
    const box = rec.box;
    if (!box) return;
    const state = rec.state === 'ready' && rec.surface ? 'ready' : rec.state === 'error' ? 'error' : 'wait';
    if (state === 'ready') {
      const el = shown(rec);
      if (el.parentNode !== box || box.childNodes.length !== 1) { box.textContent = ''; box.appendChild(el); }
    } else if (box.getAttribute('data-state') !== state) {
      box.textContent = '';
      if (state === 'error') {
        const fail = document.createElement('div');
        fail.className = 'jm2-fail'; fail.setAttribute('data-act', 'retry'); fail.setAttribute('data-page', rec.i);
        fail.textContent = '第 ' + (rec.i + 1) + ' 页加载失败，轻点重试';
        box.appendChild(fail);
      } else {
        const spin = document.createElement('div'), num = document.createElement('div');
        spin.className = 'jm2-wait'; num.className = 'jm2-num'; num.textContent = String(rec.i + 1);
        box.appendChild(spin); box.appendChild(num);
      }
    }
    box.setAttribute('data-state', state);
  }

  // ---- 预加载窗口：当前画面优先，其次向后预加载，最近看过的保留 ----
  function visiblePages() {
    if (kind() === 'strip') {
      if (!scroller) return [anchor];
      const r = stripRange(), list = [];
      for (let i = r[0]; i <= r[1]; i++) list.push(i);
      return list.length ? list : [0];
    }
    const k = Math.max(0, Math.min(units.length - 1, unit));
    return units.length ? unitPages(units[k]).slice() : [0];
  }
  function visibleRange() {
    const ps = visiblePages();
    return [ps[0], ps[ps.length - 1]];
  }
  function isCurrent(i) { return visiblePages().indexOf(i) >= 0; }
  function wanted(ps) {
    const order = [], seen = new Set();
    const add = i => { if (i >= 0 && i < count && !seen.has(i)) { seen.add(i); order.push(i); } };
    for (let j = 0; j < ps.length; j++) add(ps[j]);
    if (kind() !== 'strip') {
      const k = Math.max(0, Math.min(units.length - 1, unit));
      if (k + 1 < units.length) {
        const nextPs = unitPages(units[k + 1]);
        for (let j = 0; j < nextPs.length; j++) add(nextPs[j]);
      }
      for (let u = k + 1, added = 0; u < units.length && added < cache.ahead; u++) {
        const ups = unitPages(units[u]);
        for (let j = 0; j < ups.length && added < cache.ahead; j++) { add(ups[j]); added++; }
      }
      if (k - 1 >= 0 && cache.keep > 0) {
        const prevPs = unitPages(units[k - 1]);
        for (let j = 0; j < prevPs.length; j++) add(prevPs[j]);
      }
    } else {
      const r = [ps[0], ps[ps.length - 1]];
      for (let i = r[1] + 1; i <= r[1] + cache.ahead; i++) add(i);
      add(r[0] - 1);
    }
    // 当前画面已单独常驻，不占用用户为回翻保留的已看张数。
    for (let i = recent.length - 1, kept = 0; i >= 0 && kept < cache.keep; i--) {
      if (ps.includes(recent[i])) continue;
      add(recent[i]);
      kept++;
    }
    return order;
  }
  // 进章时只给当前画面一个短暂的下载窗口，首张下载完成就让预取和解码并行。
  let firstWindow = 0;
  function releaseFirst() {
    if (!firstWindow) return;
    clearTimeout(firstWindow);
    firstWindow = 0;
    pump();
  }
  let pumpFrame = 0;
  function pump() {
    if (pumpFrame || suspended) return;
    pumpFrame = requestAnimationFrame(() => {
      pumpFrame = 0;
      if (suspended || !mounted) return;
      const visible = visiblePages(), order = wanted(visible), keep = new Set(order);
      resident.forEach(rec => { if (!keep.has(rec.i)) release(rec); });
      // 快速回翻或跳页时，不能让远处的预加载占满所有名额。只让出缺少的可见页数。
      if (!options.offline) {
        let need = Math.min(3, visible.filter(i => pages[i].state === 'idle').length) - (3 - active);
        for (let k = order.length - 1; need > 0 && k >= visible.length; k--) {
          const rec = pages[order[k]];
          if (rec.state === 'loading' && rec.loader && !rec.loader.complete) { release(rec); need--; }
        }
      }
      for (let k = 0; k < order.length && active < 3; k++) {
        if (firstWindow && k >= visible.length) break;
        const rec = pages[order[k]];
        if (rec.state === 'idle') start(rec);
      }
    });
  }
  function remember(list) {
    for (let j = 0; j < list.length; j++) {
      const i = list[j], at = recent.indexOf(i);
      if (at >= 0) recent.splice(at, 1);
      recent.push(i);
    }
    while (recent.length > 120) recent.shift();
  }

  // ---- 状态上报 ----
  // 单页阅读时页码和画面一起提交，避免停稳后再由原生工具栏单独绘制一帧。
  let hint = null, hintTimer = 0;
  function pageHint(page) {
    if (hintTimer) clearTimeout(hintTimer);
    hintTimer = 0;
    if (page == null || kind() !== 'single' || chromeShown || requestedBottom || requestedRight || suspended) {
      if (hint) { hint.style.transition = 'none'; hint.style.opacity = '0'; hint.setAttribute('aria-hidden', 'true'); }
      return;
    }
    if (!hint) {
      hint = document.createElement('div');
      hint.id = 'jm2-page-hint';
      root.appendChild(hint);
    }
    hint.textContent = (page + 1) + ' / ' + count;
    hint.style.transition = 'none';
    hint.style.opacity = '1';
    hint.removeAttribute('aria-hidden');
    hintTimer = setTimeout(() => {
      hintTimer = 0;
      hint.style.transition = reduceMotion ? 'none' : 'opacity 260ms ease-out';
      hint.style.opacity = '0';
      hint.setAttribute('aria-hidden', 'true');
    }, 1500);
  }
  function report() {
    if (!mounted) return;
    if (kind() === 'strip') { stripReport(); return; }
    const k = Math.max(0, Math.min(units.length - 1, unit));
    const u = units.length ? units[k] : {pages: [0], custom: false};
    const ps = u.pages, start = ps[0], end = ps[ps.length - 1], isCustom = !!u.custom;
    const sig = ps.join(',') + (isCustom ? ':c' : '');
    if ((pos < 0 || pos > units.length - 1) && Math.round(pos) === pos) return;
    if (sig !== lastSig) {
      pageHint(start);
      lastSig = sig; lastStart = start; lastEnd = end; anchor = start;
      const near = [];
      for (let j = 0; j < ps.length; j++) if (wide.has(ps[j])) near.push(ps[j]);
      if (start > 0 && wide.has(start - 1) && near.indexOf(start - 1) < 0) near.push(start - 1);
      if (end + 1 < count && wide.has(end + 1) && near.indexOf(end + 1) < 0) near.push(end + 1);
      send('jm2Page', {page: start, end: end, pages: ps, custom: isCustom, wide: near, shift: shiftState(start)});
    }
    const shown = currentShown();
    const key = mode + ':' + sig;
    if (shown && shownKey !== key) {
      shownKey = key; remember(ps);
      send('jm2Shown', {page: start, end: end, pages: ps, custom: isCustom});
      autoArm();
    }
  }
  function currentShown() {
    if (kind() !== 'strip' && Math.round(pos) !== pos) return false;
    const ps = visiblePages();
    for (let j = 0; j < ps.length; j++) if (pages[ps[j]].state !== 'ready') return false;
    return true;
  }

  // ---- 分组（双页合页） ----
  function buildUnits() {
    units = []; unitOf = new Array(count);
    rebuildCustomSet();
    const byAnchor = new Map(), skip = new Set();
    for (let k = 0; k < customPairs.length; k++) {
      const p = customPairs[k], first = Math.min(p[0], p[1]), second = Math.max(p[0], p[1]);
      byAnchor.set(first, p);
      skip.add(second);
    }
    const solo = p => singles.has(p) || wide.has(p) || customSet.has(p);
    let i = 0;
    while (i < count) {
      if (kind() !== 'spread') {
        unitOf[i] = units.length; units.push({pages: [i], custom: false}); i++; continue;
      }
      if (skip.has(i)) { i++; continue; }
      if (byAnchor.has(i)) {
        const pair = byAnchor.get(i), idx = units.length;
        unitOf[pair[0]] = unitOf[pair[1]] = idx;
        units.push({pages: [pair[0], pair[1]], custom: true});
        i++; continue;
      }
      if (i === count - 1 || solo(i) || solo(i + 1)) {
        unitOf[i] = units.length; units.push({pages: [i], custom: false}); i++;
      } else {
        unitOf[i] = unitOf[i + 1] = units.length; units.push({pages: [i, i + 1], custom: false}); i += 2;
      }
    }
  }
  // 试算新的分组，看指定页所在的那一组会不会变；算完恢复原分组，画面还没换之前保持一致。
  function trial(fn) {
    const saved = [units, unitOf];
    try { buildUnits(); return fn(); } finally { units = saved[0]; unitOf = saved[1]; }
  }
  function wouldChange(page) {
    const before = unitPages(units[unitOf[page]]).join('-');
    return trial(() => unitPages(units[unitOf[page]]).join('-') !== before);
  }
  // 配对只有两种相位：一段的第一页和第二页配（1-2、3-4），或者第一页单独、之后错开一位（1、2-3、4-5）。
  // 横版跨页图与手动合页把整话分成几段，各段的相位分开计算。
  function blocked(p) { return wide.has(p) || customSet.has(p); }
  function runOf(p) {
    if (blocked(p)) return null;
    let a = p, b = p;
    while (a > 0 && !blocked(a - 1)) a--;
    while (b + 1 < count && !blocked(b + 1)) b++;
    return [a, b];
  }
  function phaseAt(p, run) {
    const ps = unitPages(units[unitOf[p]]), r = run[0];
    const s = p === r ? r : r + 1 + 2 * Math.floor((p - r - 1) / 2), e = s === r ? r : Math.min(run[1], s + 1);
    return ps[0] === s && ps[ps.length - 1] === e ? 1 : 0;
  }
  function shiftState(p) {
    if (kind() !== 'spread') return null;
    if (customSet.has(p)) return {can: false, on: false, wide: false, custom: true};
    const run = runOf(p);
    if (!run || run[0] === run[1]) return {can: false, on: false, wide: wide.has(p)};
    return {can: true, on: phaseAt(p, run) !== (defaults.indexOf(run[0]) >= 0 ? 1 : 0), wide: false};
  }
  function pair(action, page, list) {
    const p = clampPage(page);
    if (action === 'reset') {
      if (Array.isArray(list)) defaults = cleanList(list);
      singles = new Set(defaults);
    } else if (action === 'shift') {
      // 错开一页：把这一段换成另一种相位，段内的单独设置一并理顺；画面停在原来看的那一页上。
      const run = runOf(p);
      if (!run || run[0] === run[1]) return;
      const next = 1 - phaseAt(p, run);
      for (let i = run[0]; i <= run[1]; i++) singles.delete(i);
      if (next === 1) singles.add(run[0]);
    } else if (action === 'custom') {
      customPairs = cleanCustomPairs(list);
    } else return;
    const sorted = Array.from(singles).sort((a, b) => a - b);
    fadeSwap(() => {
      anchor = p;
      rebuild(p);
      const u = units[Math.max(0, Math.min(units.length - 1, unit))];
      const ps = unitPages(u);
      send('jm2Pairs', {singles: sorted, customPairs: customPairs, page: lastStart, end: lastEnd, pages: ps, custom: !!(u && u.custom), shift: shiftState(lastStart)});
    });
  }
  function rebuild(page) {
    buildUnits();
    if (kind() === 'strip') return;
    cancelAnim(); resetZoom(); points.clear(); gesture = null; scheduleFlush();
    clearRendered();
    const k = unitOf[clampPage(page)];
    unit = goal = k; setPos(k); renderWindow(k);
    lastStart = -1; lastEnd = -1; lastSig = '';
    report(); pump(); applyInset();
  }
  // 换排版、改合页时整体淡出再淡入，不让画面硬切。
  function fadeSwap(job) {
    const run = fn => { try { fn(); } catch (e) { setTimeout(() => { throw e; }); } };
    if (reduceMotion || !root || document.hidden) { run(job); return; }
    fadeJobs.push(job);
    if (fading) return;
    root.style.transition = 'opacity 90ms ease-in';
    root.style.opacity = '0';
    fading = setTimeout(() => {
      fading = 0;
      const jobs = fadeJobs; fadeJobs = [];
      jobs.forEach(run);
      root.style.transition = 'opacity 180ms ease-out';
      root.style.opacity = '';
    }, 100);
  }

  // ---- 翻页模式 ----
  function minPos() { return chapters.prev ? -1 : 0; }
  function maxPos() { return units.length; }
  function clearRendered() { rendered.forEach(el => el.remove()); rendered.clear(); pages.forEach(r => { r.box = null; }); zoom.el = null; }
  function cardElement(side) {
    const card = document.createElement('div'), title = document.createElement('div'), sub = document.createElement('div');
    card.className = 'jm2-card'; title.className = 'jm2-card-title'; sub.className = 'jm2-card-sub';
    const target = side < 0 ? chapters.prev : chapters.next;
    title.textContent = side < 0 ? '已是本话开头' : '本话完';
    sub.textContent = target ? (side < 0 ? '上一话：' : '下一话：') + target.title : '已是最后一话';
    card.appendChild(title); card.appendChild(sub);
    if (target) {
      const btn = document.createElement('div'), hint = document.createElement('div');
      btn.className = 'jm2-btn'; btn.setAttribute('data-act', 'chapter'); btn.setAttribute('data-delta', String(side));
      btn.textContent = side < 0 ? '回到上一话' : '进入下一话';
      hint.className = 'jm2-card-hint'; hint.textContent = '继续翻页也可以' + (side < 0 ? '回到上一话' : '进入下一话');
      card.appendChild(btn); card.appendChild(hint);
    }
    return card;
  }
  function unitElement(k) {
    const el = document.createElement('div');
    if (k < 0 || k >= units.length) {
      el.className = 'jm2-unit' + (rtl() ? ' jm2-rtl' : '');
      el.appendChild(cardElement(k < 0 ? -1 : 1));
    } else {
      const u = units[k], ps = unitPages(u);
      // 手动合页按用户指定的 [左页, 右页] 顺序固定排布，不做 RTL 反转。
      el.className = 'jm2-unit' + (rtl() && !u.custom ? ' jm2-rtl' : '');
      const wrap = document.createElement('div');
      wrap.className = 'jm2-zoom';
      for (let j = 0; j < ps.length; j++) {
        const p = ps[j], box = document.createElement('div');
        box.className = 'jm2-page'; box.setAttribute('data-page', p);
        wrap.appendChild(box); pages[p].box = box; place(pages[p]);
      }
      el.appendChild(wrap);
    }
    // 单页只做静态定位，滑动时统一移动轨道，减少平板高刷翻页时的合成开销。
    if (kind() === 'spread') el.style.transform = 'translate3d(' + (dir() * k * W) + 'px,0,0)';
    else el.style.left = (dir() * k * W) + 'px';
    return el;
  }
  function sizeUnit(k) {
    const el = rendered.get(k);
    if (!el || k < 0 || k >= units.length) return;
    const ps = unitPages(units[k]), boxes = el.querySelectorAll('.jm2-page');
    const ra = 1 / ratio(ps[0]), rb = ps.length > 1 ? 1 / ratio(ps[1]) : 0;
    const h = Math.min(H, W / (ra + rb));
    const wa = Math.round(ra * h), wb = ps.length > 1 ? Math.min(Math.round(rb * h), Math.floor(W) - wa) : 0;
    boxes[0].style.width = wa + 'px'; boxes[0].style.height = Math.round(h) + 'px';
    if (boxes[1]) { boxes[1].style.width = wb + 'px'; boxes[1].style.height = Math.round(h) + 'px'; }
    const a = pages[ps[0]];
    a.cssW = wa; a.cssH = Math.round(h); fit(a);
    if (ps.length > 1) { const b = pages[ps[1]]; b.cssW = wb; b.cssH = Math.round(h); fit(b); }
    if (k === unit) applyInset();
  }
  // 单页只挂载前后各一组，双页保留两组。预载仍按设置下载，连翻跨组时由 prepare 补齐路径。
  function renderWindow(center) {
    const reach = kind() === 'spread' ? 2 : 1;
    const lo = Math.max(minPos(), center - reach), hi = Math.min(maxPos(), center + reach);
    rendered.forEach((el, k) => {
      if (k < lo || k > hi) {
        if (k >= 0 && k < units.length) {
          const ps = unitPages(units[k]);
          for (let j = 0; j < ps.length; j++) if (pages[ps[j]].box && el.contains(pages[ps[j]].box)) pages[ps[j]].box = null;
        }
        el.remove(); rendered.delete(k);
      }
    });
    prepare(lo, hi);
    markCurrent();
  }
  function prepare(lo, hi) {
    for (let k = Math.max(minPos(), lo); k <= Math.min(maxPos(), hi); k++) {
      if (rendered.has(k)) continue;
      const el = unitElement(k);
      rendered.set(k, el); track.appendChild(el); sizeUnit(k);
    }
  }
  function markCurrent() { rendered.forEach((el, k) => el.classList.toggle('jm2-now', k === unit)); }
  function setPos(p) {
    pos = p;
    track.style.transform = 'translate3d(' + (-dir() * p * W) + 'px,0,0)';
  }
  // 翻页动画用临界阻尼弹簧：松手时的速度直接接上，连点时中途改目标也不会顿一下。
  const OMEGA = 36;
  function springAt(s, t) {
    // 分页越接近终点越快收尾，起步和松手仍沿用原来的速度。条漫滚动保持原曲线。
    const boost = s.target == null ? 0 : (kind() === 'spread' ? 12 : 20) * t * t;
    const u = t * (1 + boost);
    const A = s.x0, B = s.v0 + OMEGA * A, e = Math.exp(-OMEGA * u);
    // 按时间变换的导数换回实际速度，连续点按时从当前速度接力。
    return [(A + B * u) * e, (B - OMEGA * (A + B * u)) * e * (1 + 3 * boost)];
  }
  function noOvershoot(x0, v0) {
    // 反向操作先刹住旧速度，避免向旧方向多滑一段再折返。
    if (x0 * v0 >= 0) return 0;
    return x0 > 0 ? Math.max(v0, -OMEGA * x0) : Math.min(v0, -OMEGA * x0);
  }
  function velocity() { return spring ? springAt(spring, (now() - spring.t0) / 1000)[1] : 0; }
  function cancelAnim() { if (anim) { cancelAnimationFrame(anim); anim = 0; } spring = null; }
  function fetchTurn(target) {
    // 双页按图片数计算，回弹时只取目标页。下载完成时补位也不能越过用户设定的范围。
    let left = target > unit ? cache.ahead : 0;
    for (let k = target; k < units.length && (k === target || left > 0); k++) {
      for (const i of unitPages(units[k])) {
        if (k !== target && (left-- <= 0 || active >= 3)) return;
        const rec = pages[i];
        if (rec.state === 'idle' && active < 3) start(rec);
        else if (k === target && rec.loader && 'fetchPriority' in rec.loader) rec.loader.fetchPriority = 'high';
      }
    }
  }
  function animateTo(target, speed) {
    const v = speed == null ? velocity() : speed;
    if (anim) { cancelAnimationFrame(anim); anim = 0; }
    spring = null;
    goal = target;
    const x0 = pos - target;
    if (reduceMotion || (Math.abs(x0) * W < 0.5 && Math.abs(v) * W < 30)) { setPos(target); settle(); return; }
    // 先登记弹簧再补建页面，补建时的重采样会排到画面停稳以后。
    const s = spring = {target: target, x0: x0, v0: noOvershoot(x0, v), t0: now()};
    prepare(Math.min(Math.round(pos), target), Math.max(Math.round(pos), target));
    const step = () => {
      if (spring !== s) return;
      const t = (now() - s.t0) / 1000, r = springAt(s, t);
      if ((Math.abs(r[0]) * W < 0.6 && Math.abs(r[1]) * W < 40) || t > 1.2) { anim = 0; spring = null; setPos(target); settle(); return; }
      // 快速连翻时等目标稳定，再用空闲名额提前取图。解码后的处理仍留到停稳。
      if (!options.offline && !s.fetched && t >= 0.07 && units[target]) {
        s.fetched = true;
        fetchTurn(target);
      }
      setPos(target + r[0]);
      anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  function settle() {
    const k = Math.max(minPos(), Math.min(maxPos(), Math.round(pos)));
    setPos(k); goal = k;
    if (k !== unit) { resetZoom(); unit = k; }
    renderWindow(k);
    if (k >= 0 && k < units.length) { report(); pump(); }
    applyInset();
    scheduleFlush();
  }
  function jumpPaged(page) {
    cancelAnim(); resetZoom();
    const k = unitOf[clampPage(page)];
    unit = goal = k; setPos(k); renderWindow(k); report(); pump(); applyInset(); scheduleFlush();
  }
  function turnPaged(delta, base) {
    const from = base == null ? goal : base;
    const next = from + delta;
    if (next > maxPos()) { if (chapters.next) send('jm2Chapter', {delta: 1}); else bounce(1); return; }
    if (next < minPos()) { if (chapters.prev && from === -1) send('jm2Chapter', {delta: -1}); else bounce(-1); return; }
    animateTo(next);
  }
  function bounce(side) {
    if (reduceMotion || anim) return;
    const from = goal, t0 = now();
    const step = () => {
      const t = Math.min(1, (now() - t0) / 260);
      setPos(from + side * 0.06 * Math.sin(Math.PI * t));
      if (t < 1) anim = requestAnimationFrame(step); else { anim = 0; setPos(from); scheduleFlush(); }
    };
    anim = requestAnimationFrame(step);
  }

  // ---- 设置面板打开时，把当前画面缩放到面板上方的空间里，边调边看 ----
  function unitWidth() {
    if (unit < 0 || unit >= units.length) return 0;
    const ps = unitPages(units[unit]), ra = 1 / ratio(ps[0]), rb = ps.length > 1 ? 1 / ratio(ps[1]) : 0;
    const h = Math.min(H, W / (ra + rb));
    return Math.min(W, Math.round((ra + rb) * h));
  }
  function unitHeight() {
    if (unit < 0 || unit >= units.length) return 0;
    const ps = unitPages(units[unit]), ra = 1 / ratio(ps[0]), rb = ps.length > 1 ? 1 / ratio(ps[1]) : 0;
    return Math.min(H, W / (ra + rb));
  }
  let requestedBottom = 0, requestedRight = 0;
  function updateInsets() {
    // 原生布局回调可能比 WebView 的 resize 先到，按当前视口重新限幅。
    inset = Math.min(H * 0.85, requestedBottom);
    insetR = Math.min(W * 0.75, requestedRight);
  }
  function applyInset(instant) {
    if (!stage || !root) return;
    if (kind() === 'strip') {
      root.classList.remove('jm2-inset');
      if (insetCss) { insetCss = ''; stage.style.transform = ''; }
      clearTimeout(insetFitTimer); insetFitTimer = 0; insetFit = 1;
      syncStripColumn();
      return;
    }
    const on = inset > 0 || insetR > 0;
    let css = '', s = 1;
    if (on) {
      const roomH = Math.max(1, H - inset - 16), h = unitHeight();
      if (insetR > 0) {
        const roomW = Math.max(240, W - insetR - 24), w = unitWidth() || W;
        s = Math.min(1, roomW / Math.max(1, w), roomH / Math.max(1, h));
        css = 'translate3d(' + (-insetR / 2).toFixed(1) + 'px,' + (-inset / 2).toFixed(1) + 'px,0) scale(' + s.toFixed(4) + ')';
      } else {
        s = h > roomH ? roomH / h : 1;
        css = 'translate3d(0,' + (-inset / 2).toFixed(1) + 'px,0) scale(' + s.toFixed(4) + ')';
      }
    }
    clearTimeout(insetTimer); insetTimer = 0;
    if (on) root.classList.add('jm2-inset');
    else if (root.classList.contains('jm2-inset')) insetTimer = setTimeout(() => { insetTimer = 0; root.classList.remove('jm2-inset'); }, reduceMotion || instant ? 0 : 300);
    if (css === insetCss) return;
    insetCss = css;
    stage.style.transition = reduceMotion || instant ? 'none' : 'transform 260ms cubic-bezier(.2,.8,.2,1)';
    stage.style.transform = css;
    // 缩小预览停稳后，当前这组按缩小后的尺寸重采样；收起时立刻换回原尺寸那份。
    clearTimeout(insetFitTimer); insetFitTimer = 0;
    if (s < 0.99) insetFitTimer = setTimeout(() => { insetFitTimer = 0; insetFit = s; fitCurrent(); }, reduceMotion || instant ? 0 : 300);
    else if (insetFit !== 1) { insetFit = 1; fitCurrent(); }
  }
  function setInset(px, rightPx) {
    const nextB = Math.max(0, Math.round(Number(px) || 0));
    const nextR = Math.max(0, Math.round(Number(rightPx) || 0));
    if (nextB === requestedBottom && nextR === requestedRight) return;
    requestedBottom = nextB; requestedRight = nextR;
    if (nextB || nextR) pageHint(null);
    updateInsets();
    if (inset || insetR) resetZoom();
    applyInset();
  }
  function applyZoom() {
    if (!zoom.el) return;
    zoom.el.style.transform = zoom.s === 1 ? '' : 'translate(' + zoom.tx + 'px,' + zoom.ty + 'px) scale(' + zoom.s + ')';
  }
  function resetZoom() {
    const el = zoom.el, was = zoom.s;
    if (el) el.style.transform = '';
    zoom.s = 1; zoom.tx = 0; zoom.ty = 0; zoom.el = null;
    if (el && was > 1.01) Array.prototype.forEach.call(el.querySelectorAll('.jm2-page'), b => fit(pages[Number(b.getAttribute('data-page'))]));
  }
  function zoomTarget() {
    const el = rendered.get(unit);
    return el && unit >= 0 && unit < units.length ? el.querySelector('.jm2-zoom') : null;
  }
  function clampZoom() {
    if (!zoom.el) return;
    const w = zoom.el.offsetWidth * zoom.s, h = zoom.el.offsetHeight * zoom.s;
    const mx = Math.max(0, (w - W) / 2), my = Math.max(0, (h - H) / 2);
    zoom.tx = Math.max(-mx, Math.min(mx, zoom.tx)); zoom.ty = Math.max(-my, Math.min(my, zoom.ty));
  }

  // ---- 条漫模式 ----
  function stripWidth() {
    let col = W;
    if (W > 760) col = Math.min(Math.max(680, Math.round(W * 0.72)), 920);
    if (insetR > 0) col = Math.min(col, Math.max(320, W - insetR));
    return Math.max(240, col);
  }
  function styleStripColumn(sw) {
    if (!column) return;
    column.style.width = sw + 'px';
    if (insetR > 0) {
      column.style.marginLeft = Math.max(0, Math.floor((W - insetR - sw) / 2)) + 'px';
      column.style.marginRight = '0px';
    } else {
      column.style.marginLeft = 'auto';
      column.style.marginRight = 'auto';
    }
  }
  // 重排时记录视口上沿在长图中的比例，章节过渡区也按其自身高度折算。
  function stripPosition() {
    const y = scroller.scrollTop, p = locate(y);
    if (y < headHeight) return {head: y / headHeight};
    const offset = y - tops[p];
    if (offset > heights[p]) return {tail: (offset - heights[p]) / H};
    return {page: p, fraction: offset / heights[p]};
  }
  function syncStripColumn(position) {
    if (!column || !scroller || kind() !== 'strip') return;
    const sw = stripWidth(), mark = position || stripPosition();
    styleStripColumn(sw);
    if (!position && sw === stripColW) return;
    cancelStripAnim();
    stripColW = sw;
    headHeight = headEl ? Math.round(H * 0.5) : 0;
    if (headEl) headEl.style.height = headHeight + 'px';
    if (tailEl) tailEl.style.height = Math.round(H * 0.6) + 'px';
    for (let p = 0; p < count; p++) {
      heights[p] = stripHeight(p); pages[p].box.style.height = heights[p] + 'px';
      pages[p].cssW = sw; pages[p].cssH = heights[p]; fit(pages[p]);
    }
    computeTops();
    const last = count - 1;
    scroller.scrollTop = mark.head != null ? mark.head * headHeight
      : mark.tail != null ? tops[last] + heights[last] + mark.tail * H
      : tops[mark.page] + mark.fraction * heights[mark.page];
    onStripScroll();
  }
  function stripHeight(p) { return Math.max(40, Math.round(stripWidth() * ratio(p))); }
  function buildStrip() {
    scroller = document.createElement('div'); scroller.id = 'jm2-scroll';
    column = document.createElement('div'); column.id = 'jm2-column';
    const sw = stripColW = stripWidth();
    styleStripColumn(sw);
    headHeight = 0; headEl = null; tailEl = null;
    if (chapters.prev) {
      const head = headEl = cardElement(-1);
      head.style.height = Math.round(H * 0.5) + 'px';
      headHeight = Math.round(H * 0.5);
      column.appendChild(head);
    }
    heights = []; tops = [];
    for (let p = 0; p < count; p++) {
      const box = document.createElement('div');
      box.className = 'jm2-page'; box.setAttribute('data-page', p);
      heights[p] = stripHeight(p); box.style.height = heights[p] + 'px';
      column.appendChild(box); pages[p].box = box; place(pages[p]);
      pages[p].cssW = sw; pages[p].cssH = heights[p]; fit(pages[p]);
    }
    const tail = tailEl = cardElement(1);
    tail.style.height = Math.round(H * 0.6) + 'px';
    column.appendChild(tail);
    computeTops();
    scroller.appendChild(column);
    stage.appendChild(scroller);
    scroller.addEventListener('scroll', onStripScroll, {passive: true});
  }
  function computeTops() {
    let y = headHeight;
    for (let p = 0; p < count; p++) { tops[p] = y; y += heights[p]; }
  }
  function locate(y) {
    let lo = 0, hi = count - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (tops[mid] <= y) lo = mid; else hi = mid - 1; }
    return lo;
  }
  function readingPage() { return locate(scroller.scrollTop + H * 0.3); }
  function stripRange() {
    const top = scroller.scrollTop, bottom = top + H;
    let first = locate(Math.max(0, top)), last = first;
    while (last + 1 < count && tops[last + 1] < bottom) last++;
    return [first, last];
  }
  function onStripScroll() {
    if (stripFrame) return;
    stripFrame = requestAnimationFrame(() => {
      stripFrame = 0;
      if (!mounted || kind() !== 'strip' || !scroller) return;
      stripReport(); pump();
    });
  }
  function stripReport() {
    if (!scroller) return;
    const page = readingPage();
    if (page !== lastStart) {
      lastStart = lastEnd = page; anchor = page;
      send('jm2Page', {page: page, end: page, wide: []});
    }
    stripShown();
  }
  function stripShown() {
    const r = stripRange();
    for (let i = r[0]; i <= r[1]; i++) if (pages[i].state !== 'ready') return;
    const key = 'strip:' + r[0] + '-' + r[1];
    if (shownKey !== key) {
      const stripPs = [];
      for (let i = r[0]; i <= r[1]; i++) stripPs.push(i);
      shownKey = key; remember(stripPs);
      send('jm2Shown', {page: readingPage(), end: readingPage()});
      autoArm();
    }
  }
  function resizeStrip(p) {
    if (!scroller || !pages[p].box) return;
    const next = stripHeight(p), old = heights[p], sw = stripWidth();
    if (Math.abs(next - old) < 1) return;
    const top = scroller.scrollTop, edge = tops[p];
    heights[p] = next; pages[p].box.style.height = next + 'px';
    pages[p].cssW = sw; pages[p].cssH = next; fit(pages[p]);
    computeTops();
    // 视口上方的页面高度变化时补偿滚动位置，正在读的画面不跳。
    if (edge + old <= top + 1) scroller.scrollTop = top + next - old;
    else if (edge < top) scroller.scrollTop = edge + (top - edge) * next / old;
    else return;
    // 上方慢图改变高度后，滚屏目标也要跟着补偿，否则下一帧就会跳回旧坐标。
    if (stripSpring) stripGoal = Math.max(0, Math.min(scroller.scrollHeight - H, stripGoal + scroller.scrollTop - top));
  }
  function jumpStrip(page) {
    cancelStripAnim();
    scroller.scrollTop = page === 0 && !chapters.prev ? 0 : tops[clampPage(page)];
    lastStart = -1; onStripScroll();
  }
  function cancelStripAnim() { if (stripAnim) { cancelAnimationFrame(stripAnim); stripAnim = 0; } stripSpring = null; }
  // 点按滚屏也用弹簧；连点时在上一次的目标上继续累加，速度接续。
  function scrollStrip(delta, done) {
    const max = scroller.scrollHeight - H, from = scroller.scrollTop;
    const moving = stripSpring, v = moving ? springAt(moving, (now() - moving.t0) / 1000)[1] : 0;
    const to = Math.max(0, Math.min(max, (moving ? stripGoal : from) + delta * Math.floor(H * 0.85)));
    cancelStripAnim();
    if (Math.abs(to - from) < 1) { if (done) done(); return; }
    if (reduceMotion) { scroller.scrollTop = to; if (done) done(); return; }
    stripGoal = to;
    const x0 = from - to, s = stripSpring = {x0: x0, v0: noOvershoot(x0, v), t0: now()};
    const step = () => {
      if (stripSpring !== s) return;
      const t = (now() - s.t0) / 1000, r = springAt(s, t);
      if ((Math.abs(r[0]) < 0.6 && Math.abs(r[1]) < 40) || t > 1.2) {
        scroller.scrollTop = stripGoal; stripAnim = 0; stripSpring = null;
        if (done) done();
        return;
      }
      scroller.scrollTop = stripGoal + r[0];
      stripAnim = requestAnimationFrame(step);
    };
    stripAnim = requestAnimationFrame(step);
  }
  function stripAtEnd() { return scroller.scrollTop + H >= tops[count - 1] + heights[count - 1] - 2; }

  // ---- 搭建与切换排版 ----
  function layout(page) {
    cancelAnim(); cancelStripAnim(); resetZoom();
    clearRendered();
    if (scroller) { scroller.remove(); scroller = null; column = null; headEl = null; tailEl = null; stripColW = 0; }
    if (track) { track.remove(); track = null; }
    pages.forEach(r => { r.box = null; });
    buildUnits();
    lastStart = -1; lastEnd = -1; lastSig = ''; shownKey = ''; points.clear(); gesture = null; scheduleFlush();
    root.classList.toggle('jm2-strip', kind() === 'strip');
    root.classList.toggle('jm2-paged', kind() !== 'strip');
    if (kind() === 'strip') {
      pageHint(null);
      buildStrip();
      anchor = clampPage(page);
      jumpStrip(anchor);
      applyInset();
    } else {
      track = document.createElement('div'); track.id = 'jm2-track';
      stage.appendChild(track);
      jumpPaged(page);
    }
  }
  let modeChange = 0;
  function layoutPage() {
    // 松手后已确定翻页目标。旋转或自动切双页时，沿用这次操作，不能退回旧页。
    const target = spring && units[spring.target];
    return target ? unitPages(target)[0] : visibleRange()[0];
  }
  function setMode(next, request, instant) {
    if (MODES.indexOf(next) < 0 || !mounted) { send('jm2Mode', {ok: false, mode: mode, request: request}); return; }
    stopAuto('mode');
    const change = ++modeChange;
    const apply = () => {
      // 旋转的即时切换优先于仍在淡出队列里的旧请求。
      if (change !== modeChange) return;
      const page = kind() === 'strip' ? readingPage() : layoutPage();
      mode = next;
      layout(page);
      if (instant) applyInset(true);
      send('jm2Mode', {ok: true, mode: mode, request: request, page: lastStart});
    };
    if (instant) apply();
    else fadeSwap(apply);
  }
  function scheduleResize() {
    if (resizeFrame) cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      onResize();
    });
  }
  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    if (!mounted || !w || !h || (w === W && h === H)) return;
    const strip = kind() === 'strip', mark = strip ? stripPosition() : layoutPage();
    points.clear(); gesture = null;
    W = w; H = h; updateInsets();
    if (strip) syncStripColumn(mark);
    else { clearRendered(); jumpPaged(mark); applyInset(true); }
  }

  // ---- 手势：轻点分区、跟手拖动、惯性吸附、双指缩放 ----
  const points = new Map();
  let gesture = null;
  // 使用触摸事件的采样时间，避免主线程忙时成批送达的事件被误算成高速甩动。
  function sampleTime(g, e) {
    const stamp = e.timeStamp;
    if (!Number.isFinite(stamp) || stamp < g.lastStamp) g.useClock = true;
    if (g.useClock) return Math.max(g.lastTime, now());
    g.lastStamp = stamp;
    return g.t0 + stamp - g.firstStamp;
  }
  function onDown(e) {
    if (!mounted || suspended || (e.pointerType === 'mouse' && e.button !== 0)) return;
    stopAuto('touch');
    points.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (kind() !== 'strip') { try { root.setPointerCapture(e.pointerId); } catch (_) {} }
    if (points.size === 1) {
      // 按下时不打断正在进行的翻页；确定是拖动才接管，确定是点按就在原动画上改目标。
      const t0 = now();
      gesture = {type: 'pending', x0: e.clientX, y0: e.clientY, t0: t0,
        firstStamp: e.timeStamp, lastStamp: e.timeStamp, lastTime: t0, useClock: !Number.isFinite(e.timeStamp), pos0: pos, base: goal, moving: !!anim,
        samples: [[t0, e.clientX]], tx0: zoom.tx, ty0: zoom.ty, target: e.target};
    } else if (points.size === 2 && kind() !== 'strip') {
      if (anim || Math.round(pos) !== pos) { cancelAnim(); settle(); }
      if (unit < 0 || unit >= units.length) return;
      if (!zoom.el) zoom.el = zoomTarget();
      const p = Array.from(points.values());
      gesture = {type: 'pinch', d0: Math.max(10, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)), s0: zoom.s, tx0: zoom.tx, ty0: zoom.ty,
        fx: (p[0].x + p[1].x) / 2, fy: (p[0].y + p[1].y) / 2};
    }
  }
  function onMove(e) {
    if (!points.has(e.pointerId) || !gesture) return;
    points.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (gesture.type === 'pinch') {
      if (points.size < 2 || !zoom.el) return;
      const p = Array.from(points.values());
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      const s = Math.max(1, Math.min(4, gesture.s0 * d / gesture.d0));
      const fx = (p[0].x + p[1].x) / 2 - W / 2, fy = (p[0].y + p[1].y) / 2 - H / 2;
      const ox = gesture.fx - W / 2, oy = gesture.fy - H / 2;
      zoom.s = s;
      zoom.tx = fx - (ox - gesture.tx0) * s / gesture.s0;
      zoom.ty = fy - (oy - gesture.ty0) * s / gesture.s0;
      clampZoom(); applyZoom();
      return;
    }
    if (gesture.type === 'pending' && Math.hypot(e.clientX - gesture.x0, e.clientY - gesture.y0) > 8) {
      const dx0 = e.clientX - gesture.x0, dy0 = e.clientY - gesture.y0;
      if (kind() === 'strip') { gesture.type = 'scroll'; cancelStripAnim(); }
      else if (zoom.s > 1.01) gesture.type = 'pan';
      else if (Math.abs(dx0) < Math.abs(dy0) * 0.7 && Math.abs(dy0) < 24) return;
      else gesture.type = Math.abs(dx0) >= Math.abs(dy0) * 0.7 ? 'drag' : 'none';
      if (gesture.type === 'drag' || gesture.type === 'pan') {
        // 保留第一帧实际位移。只扣起步死区，动画接手和放大平移也从当前画面开始。
        const dead = 8 / Math.hypot(dx0, dy0);
        cancelAnim();
        gesture.x0 += dx0 * dead; gesture.y0 += dy0 * dead; gesture.pos0 = pos;
        gesture.tx0 = zoom.tx; gesture.ty0 = zoom.ty;
        if (gesture.type === 'drag') prepare(Math.floor(pos) - 1, Math.ceil(pos) + 1);
      }
    }
    const dx = e.clientX - gesture.x0, dy = e.clientY - gesture.y0;
    if (gesture.type === 'drag') {
      const raw = gesture.pos0 - dir() * dx / W;
      gesture.raw = raw;
      const lo = minPos(), hi = maxPos();
      setPos(raw < lo ? lo - (lo - raw) * 0.3 : raw > hi ? hi + (raw - hi) * 0.3 : raw);
      gesture.lastTime = sampleTime(gesture, e);
      gesture.samples.push([gesture.lastTime, e.clientX]);
      while (gesture.samples.length > 2 && gesture.lastTime - gesture.samples[0][0] > 100) gesture.samples.shift();
    } else if (gesture.type === 'pan') {
      zoom.tx = gesture.tx0 + dx; zoom.ty = gesture.ty0 + dy;
      clampZoom(); applyZoom();
    }
  }
  function onUp(e) {
    // 部分 WebView 会把最后一次位移合并到抬手事件。
    const point = points.get(e.pointerId);
    if (e.type === 'pointerup' && point && points.size === 1 && gesture && kind() !== 'strip' &&
        (gesture.type === 'pending' || gesture.type === 'drag') && point.x !== e.clientX) onMove(e);
    const known = points.delete(e.pointerId);
    if (!known || !gesture) return;
    if (gesture.type === 'pinch') {
      if (points.size === 1) {
        const p = Array.from(points.values())[0];
        gesture = {type: 'pan', x0: p.x, y0: p.y, tx0: zoom.tx, ty0: zoom.ty, t0: now()};
      } else if (!points.size) {
        gesture = null;
        // 松开后按放大后的尺寸重采样，放大的画面保持清晰。
        if (zoom.s < 1.05) resetZoom(); else fitCurrent();
        scheduleFlush();
      }
      return;
    }
    if (points.size) return;
    const g = gesture;
    gesture = null;
    if (e.type === 'pointercancel') {
      if (kind() === 'strip') cancelStripAnim();
      restore(g); scheduleFlush(); return;
    }
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (g.type === 'pending') {
      if (now() - g.t0 < 500 && Math.hypot(dx, dy) <= 8) tap(e.clientX, g.target, g);
      else restore(g);
    } else if (g.type === 'drag') finishDrag(g, sampleTime(g, e));
    else if (g.type === 'none') restore(g);
    else if (g.type === 'pan' && zoom.s > 1.01) fitCurrent();
    scheduleFlush();
  }
  // 手势被打断或不算翻页时：动画还在走就让它走完，否则回到最近的一组。
  function restore(g) {
    if (kind() === 'strip' || !g || anim) return;
    if (g.type === 'drag') animateTo(g.base, 0);
    else if (Math.round(pos) !== pos) animateTo(goal, 0);
  }
  function finishDrag(g, released) {
    const s = g.samples, last = s[s.length - 1], first = s[0];
    const v = last[0] > first[0] && released - last[0] < 120 ? (last[1] - first[1]) / (last[0] - first[0]) : 0;
    const forward = -dir() * v, speed = forward * 1000 / W;
    const base = g.moving ? g.base : Math.round(g.pos0), raw = g.raw == null ? pos : g.raw;
    if (base === maxPos() && raw > maxPos() + 0.22 && chapters.next) { animateTo(base, 0); send('jm2Chapter', {delta: 1}); return; }
    if (base === minPos() && base < 0 && raw < minPos() - 0.22 && chapters.prev) { animateTo(base, 0); send('jm2Chapter', {delta: -1}); return; }
    // 连续手势只算本次手指位移，不把上次动画剩余的距离当作反向拖动。
    const distance = (raw - g.pos0) * W;
    const flick = Math.abs(v) > 0.3 && Math.abs(distance) > Math.max(24, Math.min(42, W * 0.045));
    const commit = flick ? forward * distance > 0 : Math.abs(distance) > Math.min(W * 0.2, 144);
    const target = Math.max(minPos(), Math.min(maxPos(), base + (commit ? Math.sign(distance) : 0)));
    // 越过两端的橡皮筋区域时不带速度回弹。
    animateTo(target, pos < minPos() || pos > maxPos() ? 0 : speed);
  }
  function tap(x, target, g) {
    const action = target && target.closest ? target.closest('[data-act]') : null;
    if (action) {
      const act = action.getAttribute('data-act');
      if (act === 'retry') {
        const rec = pages[Number(action.getAttribute('data-page'))];
        if (rec && rec.state === 'error') { rec.tries = 0; rec.state = 'idle'; place(rec); pump(); }
      } else if (act === 'chapter') send('jm2Chapter', {delta: Number(action.getAttribute('data-delta')) < 0 ? -1 : 1});
      restore(g);
      return;
    }
    const zone = x < W * 0.3 ? -1 : x > W * 0.7 ? 1 : 0;
    if (chromeShown || !zone) {
      restore(g);
      send('jm2Menu');
      return;
    }
    // 关掉点按翻页后，左右区域的单击什么也不做，菜单仍然点中间打开。
    if (!allowTapTurn()) { restore(g); return; }
    if (kind() === 'strip') { scrollStrip(zone); return; }
    resetZoom();
    turnPaged(zone * dir(), g.moving ? g.base : null);
  }

  // ---- 自动翻页 ----
  function setAuto(seconds, request) {
    stopAuto(null);
    autoRequest = request;
    if (!seconds) return;
    if (!mounted || suspended || !Number.isInteger(seconds) || seconds < 2 || seconds > 30) { send('jm2Auto', {running: false, request: request}); return; }
    autoMs = seconds * 1000;
    send('jm2Auto', {running: true, request: request});
    autoArm();
  }
  function stopAuto(reason) {
    if (!autoMs) return;
    autoMs = 0; clearTimeout(autoTimer); clearTimeout(autoWatch); autoTimer = autoWatch = 0;
    if (reason) send('jm2Auto', {running: false, reason: reason, request: autoRequest});
  }
  // 当前画面显示完整后才开始计时；图片没到就等，超过 25 秒停下。
  function autoArm() {
    if (!autoMs || suspended) return;
    clearTimeout(autoTimer); autoTimer = 0;
    let ready = kind() === 'strip' ? !!scroller : currentShown();
    if (ready && kind() === 'strip') {
      const r = stripRange();
      for (let i = r[0]; i <= r[1]; i++) if (pages[i].state !== 'ready') ready = false;
    }
    if (!ready) {
      if (!autoWatch) autoWatch = setTimeout(() => { autoWatch = 0; stopAuto('timeout'); }, 25000);
      return;
    }
    clearTimeout(autoWatch); autoWatch = 0;
    autoTimer = setTimeout(() => {
      autoTimer = 0;
      if (!autoMs) return;
      if (kind() === 'strip') {
        if (stripAtEnd()) { stopAuto('end'); return; }
        scrollStrip(1, () => { stripReport(); pump(); autoArm(); });
      } else {
        if (unit >= units.length - 1) { stopAuto('end'); return; }
        animateTo(unit + 1, 0);
      }
    }, autoMs);
  }

  // ---- 对外接口 ----
  function suspend() {
    pageHint(null);
    suspended = true; releaseFirst(); stopAuto('hidden'); cancelAnim(); cancelStripAnim();
    points.clear(); gesture = null; held = []; fitQueue = [];
    if (mounted && kind() !== 'strip' && (pos !== unit || goal !== unit)) {
      goal = unit; setPos(unit); renderWindow(unit);
    }
    resident.forEach(release);
    pages.forEach(rec => { if (rec.state === 'retry') { clearTimeout(rec.retryTimer); rec.state = 'idle'; } });
  }
  function resume() {
    if (!suspended) return;
    suspended = false;
    pages.forEach(rec => { if (rec.state === 'error') { rec.state = 'idle'; rec.tries = 0; place(rec); } });
    pump();
  }
  window.jm2Pager = {
    go(page) {
      if (!mounted) { anchor = clampPage(page); return; }
      stopAuto('manual');
      if (kind() === 'strip') jumpStrip(clampPage(page)); else jumpPaged(page);
    },
    turn(delta) {
      if (!mounted || (delta !== 1 && delta !== -1)) return;
      stopAuto('manual');
      if (kind() === 'strip') scrollStrip(delta); else { resetZoom(); turnPaged(delta); }
    },
    setMode: setMode,
    pair(action, page, list) {
      if (!mounted) return;
      if (kind() === 'spread') pair(action, page, list);
      else if (action === 'reset') {
        if (Array.isArray(list)) defaults = cleanList(list);
        singles = new Set(defaults);
        send('jm2Pairs', {singles: Array.from(singles).sort((a, b) => a - b), page: lastStart, end: lastEnd});
      } else if (action === 'custom') {
        customPairs = cleanCustomPairs(list);
        send('jm2Pairs', {customPairs: customPairs, page: lastStart, end: lastEnd});
      }
    },
    setAuto: setAuto,
    setCache(value) { if (validCache(value)) { cache = value; pump(); } },
    setChrome(shown) { chromeShown = !!shown; if (shown) pageHint(null); },
    setBackground(hex) { if (/^#[0-9a-f]{6}$/i.test(hex)) applyBackground(hex); },
    setReduceMotion(value) { reduceMotion = !!value; },
    setTapTurn(value) { tapTurn = normalizeTap(value); },
    setInset: setInset,
    suspend: suspend, resume: resume, zipPage: zipPage
  };

  // ---- 启动 ----
  let tries = 0;
  function boot() {
    if (booted) return;
    const found = harvest();
    if (!found) {
      if (++tries < 40) { setTimeout(boot, 125); return; }
      booted = true; send('jm2Unavailable'); return;
    }
    booted = true;
    root = document.createElement('div'); root.id = 'jm2';
    stage = document.createElement('div'); stage.id = 'jm2-stage';
    root.appendChild(stage);
    clearTemplate();
    document.body.appendChild(root);
    makePages(found);
    W = window.innerWidth || W; H = window.innerHeight || H;
    mounted = true;
    layout(anchor);
    // 章节已通过校验，优先发起首屏请求，不必等到下一帧的预载调度。
    if (!options.offline && !suspended) {
      // 双页每次要补两张图，给下一组留更多下载时间。
      // 预载为零时仍会准备相邻页，也要先让首图起跑。网慢时到点即放行。
      if (kind() !== 'strip') firstWindow = setTimeout(releaseFirst, kind() === 'spread' ? 200 : 450);
      for (const i of visiblePages()) {
        if (active >= 3) break;
        if (pages[i].state === 'idle') start(pages[i]);
      }
    }
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerup', onUp);
    root.addEventListener('pointercancel', onUp);
    root.addEventListener('contextmenu', e => e.preventDefault());
    root.addEventListener('dragstart', e => e.preventDefault());
    window.addEventListener('resize', scheduleResize);
    window.addEventListener('orientationchange', scheduleResize);
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopAuto('hidden'); });
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', resume);
    send('jm2Mounted', {page: lastStart < 0 ? anchor : lastStart, mode: mode});
    report(); pump();
  }
  early();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once: true});
  else boot();
}
