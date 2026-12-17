/* ==========================================================================
   一则 OneFable — app.js
   数据：data/stories.json   状态：localStorage（无需登录）
   ========================================================================== */
(function () {
  'use strict';

  var DATA_URL = 'data/stories.json';
  var KEY = 'fables.state.v1';
  var THEME_KEY = 'fables.theme';
  var FONT_KEY = 'fables.font';
  var SITE_URL = 'https://jingjingtu.github.io/ai-fables/';

  var TRACK_META = {
    'llm-core':       { name: '大模型核心原理', desc: '理解模型如何看、记与思考' },
    'ai-pm':          { name: 'AI 产品与落地',  desc: '检索、对齐与业务闭环方法论' },
    'agent-workflow': { name: 'Agent 与智能体', desc: '工具调用、规划与推理链实战' }
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var stories = [];
  var current = null;
  var viewMode = 'story'; // 'story' | 'library'
  var drawerTab = 'archive';
  var libTrack = 'all';
  var libFilter = 'all';  // 'all' | 'unread' | 'read' | 'fav'
  var libQuery = '';
  var lastPosterUrl = '';

  /* ---------------- Utils ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return ymd(new Date()); }
  function addDays(str, n) {
    var p = str.split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2]); d.setDate(d.getDate() + n); return ymd(d);
  }
  function fmtDate(str) {
    if (!str) return '';
    var p = str.split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2]);
    if (isNaN(d)) return esc(str);
    return p[0] + '.' + p[1] + '.' + p[2] + ' · 周' + '日一二三四五六'.charAt(d.getDay());
  }
  function readMinutes(s) {
    var m = String(s.readTime || '').match(/\d+/);
    if (m) return m[0];
    var chars = (s.storyParagraphs || []).join('').length;
    return Math.max(1, Math.round(chars / 400));
  }
  function splitConcept(name) {
    var m = String(name || '').match(/^(.*?)\s*[(（](.+)[)）]\s*$/);
    return m ? { zh: m[1], en: m[2] } : { zh: name || '', en: '' };
  }
  function trackInfo(id) {
    if (!id) return { id: 'general', name: '综合寓言', desc: '' };
    var m = TRACK_META[id];
    return { id: id, name: m ? m.name : id, desc: m ? m.desc : '' };
  }
  function getTracks() {
    var seen = {}, order = [];
    stories.forEach(function (s) {
      var id = s.track || 'general';
      if (!seen[id]) { seen[id] = true; order.push(trackInfo(id)); }
    });
    return order;
  }
  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------- State (localStorage) ---------------- */
  var state = load();
  function load() {
    var base = { streak: 0, best: 0, lastCheck: '', checkins: [], read: [], favs: [], revealed: [] };
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || '{}');
      for (var k in base) if (!(k in s)) s[k] = base[k];
      return s;
    } catch (e) { return base; }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function has(list, id) { return state[list].indexOf(id) > -1; }
  function add(list, id) { if (!has(list, id)) { state[list].push(id); save(); } }
  function liveStreak() {
    var t = today();
    return (state.lastCheck === t || state.lastCheck === addDays(t, -1)) ? state.streak : 0;
  }
  function checkedToday() { return state.lastCheck === today(); }
  function updateFavBadge() {
    var badge = $('#favBadge');
    if (!badge) return;
    badge.hidden = !state.favs.length;
    badge.textContent = state.favs.length;
  }

  /* ---------------- Theme & Font ---------------- */
  function setFontSize(size, persist) {
    document.documentElement.setAttribute('data-font', size || 'md');
    if (persist) try { localStorage.setItem(FONT_KEY, size); } catch (e) {}
    $$('.font-ctrl button').forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-size') === (size || 'md')); });
  }
  try { setFontSize(localStorage.getItem(FONT_KEY) || 'md', false); } catch (e) {}

  function setTheme(t, persist) {
    document.documentElement.setAttribute('data-theme', t);
    $$('meta[name="theme-color"]').forEach(function (m) { m.setAttribute('content', t === 'dark' ? '#121212' : '#F9F7F2'); });
    if (persist) try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
  }
  $('#themeToggle').addEventListener('click', function () {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    setTheme(next, true);
  });
  try {
    if (localStorage.getItem(THEME_KEY)) setTheme(localStorage.getItem(THEME_KEY), false);
    else if (window.matchMedia) {
      var mq = matchMedia('(prefers-color-scheme: dark)');
      var onChange = function (e) { if (!localStorage.getItem(THEME_KEY)) setTheme(e.matches ? 'dark' : 'light'); };
      mq.addEventListener ? mq.addEventListener('change', onChange) : mq.addListener && mq.addListener(onChange);
    }
  } catch (e) {}

  /* ---------------- Cover (generative SVG) ---------------- */
  var PALETTES = {
    amber:     { bg: '#F2E9D8', bgd: '#2A241B', a: '#C9952F', b: '#C04838', c: '#1A1A1A', cd: '#ECE4D4' },
    vermilion: { bg: '#F3E4DC', bgd: '#2B1D1A', a: '#C04838', b: '#E0A44A', c: '#1A1A1A', cd: '#F0E2DA' },
    ink:       { bg: '#E9E6DF', bgd: '#202020', a: '#2B2B2B', b: '#C04838', c: '#8A8579', cd: '#ECECEC', ad: '#DCD6CA' },
    jade:      { bg: '#E3EAE2', bgd: '#18211D', a: '#3F7A64', b: '#C04838', c: '#1A1A1A', cd: '#E1EAE3' },
    indigo:    { bg: '#E3E5EE', bgd: '#181B26', a: '#33427A', b: '#D08A3A', c: '#1A1A1A', cd: '#E3E6F2' },
    rose:      { bg: '#F2E3E3', bgd: '#2A1C1E', a: '#B4566A', b: '#2B2B2B', c: '#1A1A1A', cd: '#F2E3E5' }
  };
  function paletteFor(s) {
    var t = String(s.coverTheme || '').toLowerCase();
    for (var k in PALETTES) if (t.indexOf(k) > -1) return PALETTES[k];
    var keys = Object.keys(PALETTES); return PALETTES[keys[hash(s.id || s.title || '') % keys.length]];
  }
  function coverSVG(s) {
    var p = paletteFor(s);
    var r = rng(hash(String(s.id) + s.title));
    var W = 800, H = 500, out = [];
    var A = 'var(--ca)', B = p.b, C = 'var(--cc)';
    var variant = hash(String(s.id)) % 4;

    for (var x = 80; x < W; x += 80) out.push('<line x1="' + x + '" y1="0" x2="' + x + '" y2="' + H + '" stroke="' + C + '" stroke-opacity=".06"/>');
    for (var y = 100; y < H; y += 100) out.push('<line x1="0" y1="' + y + '" x2="' + W + '" y2="' + y + '" stroke="' + C + '" stroke-opacity=".06"/>');

    var cx = 420 + r() * 220, cy = 150 + r() * 120, R = 110 + r() * 60;
    if (variant === 0) {
      out.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="' + A + '"/>');
      out.push('<circle cx="' + (cx - R * .9) + '" cy="' + (cy + R * .5) + '" r="' + R * .32 + '" fill="' + B + '"/>');
      for (var i = 0; i < 4; i++) out.push('<path d="M0 ' + (360 + i * 26) + ' Q ' + (200 + i * 40) + ' ' + (300 + i * 20) + ' 420 ' + (380 + i * 18) + ' T 800 ' + (350 + i * 24) + '" fill="none" stroke="' + C + '" stroke-width="1.4" stroke-opacity="' + (.55 - i * .1) + '"/>');
    } else if (variant === 1) {
      var ax = 300 + r() * 120, aw = 190;
      out.push('<path d="M' + ax + ' ' + H + ' V 250 a ' + aw / 2 + ' ' + aw / 2 + ' 0 0 1 ' + aw + ' 0 V ' + H + ' Z" fill="' + A + '"/>');
      out.push('<path d="M' + (ax + aw + 40) + ' ' + H + ' a 110 110 0 0 1 220 0 Z" fill="' + B + '"/>');
      out.push('<circle cx="' + (ax + aw / 2) + '" cy="150" r="26" fill="' + B + '"/>');
      out.push('<line x1="60" y1="' + (H - 60) + '" x2="' + (W - 60) + '" y2="' + (H - 60) + '" stroke="' + C + '" stroke-width="1.4" stroke-opacity=".5"/>');
    } else if (variant === 2) {
      for (var k = 0; k < 6; k++) out.push('<circle cx="' + cx + '" cy="' + (cy + 40) + '" r="' + (40 + k * 34) + '" fill="none" stroke="' + A + '" stroke-width="' + (k === 0 ? 30 : 1.4) + '" stroke-opacity="' + (k === 0 ? 1 : .7 - k * .1) + '"/>');
      for (var gx = 0; gx < 7; gx++) for (var gy = 0; gy < 4; gy++) {
        var on = r() > .72;
        out.push('<circle cx="' + (90 + gx * 34) + '" cy="' + (120 + gy * 34) + '" r="' + (on ? 7 : 3) + '" fill="' + (on ? B : C) + '" fill-opacity="' + (on ? 1 : .35) + '"/>');
      }
      out.push('<path d="M' + (90 + 6 * 34) + ' 160 C 380 140, ' + (cx - 120) + ' ' + (cy + 10) + ', ' + (cx - 40) + ' ' + (cy + 40) + '" fill="none" stroke="' + B + '" stroke-width="1.6" stroke-dasharray="4 6"/>');
    } else {
      for (var j = 0; j < 3; j++) {
        var rx = 330 + j * 46, ry = 110 + j * 34;
        out.push('<rect x="' + rx + '" y="' + ry + '" width="230" height="290" rx="6" fill="' + (j === 2 ? A : 'var(--cbg)') + '" stroke="' + C + '" stroke-opacity=".5" stroke-width="1.4"/>');
      }
      for (var l = 0; l < 6; l++) out.push('<line x1="444" y1="' + (220 + l * 26) + '" x2="' + (444 + 120 - (l % 3) * 30) + '" y2="' + (220 + l * 26) + '" stroke="var(--cbg)" stroke-width="5" stroke-linecap="round" stroke-opacity=".85"/>');
      out.push('<circle cx="250" cy="200" r="62" fill="none" stroke="' + B + '" stroke-width="12"/>');
      out.push('<line x1="294" y1="244" x2="340" y2="290" stroke="' + B + '" stroke-width="14" stroke-linecap="round"/>');
    }

    var style = '--cb:' + p.bg + ';--cbd:' + p.bgd + ';--ca-l:' + p.a + ';--ca-d:' + (p.ad || p.a) + ';--cc-l:' + p.c + ';--cc-d:' + p.cd;
    return '<div class="cover" style="' + style + '">' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid slice" role="img" aria-label="' + esc(s.title) + ' 封面">' +
      '<rect width="' + W + '" height="' + H + '" fill="var(--cbg)"/>' + out.join('') + '</svg>' +
      '<span class="cover__no">' + esc(s.id) + '</span><span class="cover__tag">OneFable</span></div>';
  }

  /* ---------------- Icons ---------------- */
  var ICON = {
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    para: '<svg viewBox="0 0 24 24"><path d="M5 6h14M5 10h14M5 14h14M5 18h9"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
    arrow: '<svg viewBox="0 0 24 24"><path d="M4 12h15M14 7l5 5-5 5"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24"><path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.2-6.5 4.2v-16a1 1 0 0 1 1-1z"/></svg>',
    poster: '<svg viewBox="0 0 24 24"><rect x="4" y="3.5" width="16" height="17" rx="2"/><circle cx="9.5" cy="9.5" r="1.5"/><path d="M4.5 16.5l4.5-4 3.5 3 2.5-2 4.5 3.5"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>'
  };

  /* ---------------- Story View ---------------- */
  function renderStory(s) {
    viewMode = 'story';
    current = s;
    $('#libraryLink').classList.remove('is-active');
    $('#library').hidden = true;

    var idx = stories.indexOf(s);
    var prev = stories[idx - 1], next = stories[idx + 1];
    var c = splitConcept(s.conceptName);
    var tk = trackInfo(s.track);
    var revealed = has('revealed', s.id);
    var read = has('read', s.id);
    var paras = (s.storyParagraphs || []).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
    var rows = (s.metaphors || []).map(function (m) {
      return '<tr><td class="map__story">' + esc(m.storyElement) + '</td>' +
        '<td class="map__arrow" aria-hidden="true">' + ICON.arrow + '</td>' +
        '<td class="map__term">' + esc(m.techTerm) + '</td>' +
        '<td class="map__desc">' + esc(m.desc) + '</td></tr>';
    }).join('');

    var fontCur = document.documentElement.getAttribute('data-font') || 'md';
    var coverHTML = s.coverImage
      ? '<div class="cover" id="storyCover"><img class="cover__img" src="' + esc(s.coverImage) + '" alt="' + esc(s.title) + ' 插画" onload="this.classList.add(\'is-loaded\')" />' +
        '<span class="cover__no">' + esc(s.id) + '</span><span class="cover__tag">OneFable</span></div>'
      : coverSVG(s);

    var html =
      '<header class="story__head">' + coverHTML + '</header>' +

      '<div class="story__intro">' +
        '<p class="kicker"><span class="kicker__cat">第 ' + esc(s.id) + ' 则</span><span class="kicker__sep"></span><span>' + fmtDate(s.date) + '</span>' +
        '<a class="kicker__track" href="#/library/' + encodeURIComponent(tk.id) + '">' + esc(tk.name) + '</a></p>' +
        '<h1 class="story__title">' + esc(s.title) + '</h1>' +
        '<div class="story__meta"><span>' + ICON.clock + '约 ' + readMinutes(s) + ' 分钟</span>' +
        '<span>' + ICON.para + (s.storyParagraphs || []).length + ' 段</span>' +
        (read ? '<span class="read-flag">' + ICON.check + '已学</span>' : '') +
        '<div class="font-ctrl" role="group" aria-label="字号调节">' +
          [['sm', '小'], ['md', '标'], ['lg', '大']].map(function (f) {
            return '<button type="button" data-size="' + f[0] + '" class="' + (fontCur === f[0] ? 'is-active' : '') + '">' + f[1] + '</button>';
          }).join('') +
        '</div></div>' +
      '</div>' +

      '<section class="story__body" id="storyBody" aria-label="寓言正文">' + paras + '</section>' +
      '<div class="ornament" aria-hidden="true"><span>寓·意</span></div>' +

      '<section class="reveal' + (revealed ? ' is-open no-anim' : '') + '" id="reveal" aria-label="今日 AI 概念">' +
        '<div class="reveal__locked">' +
          '<div class="reveal__teaser" aria-hidden="true"><div class="teaser-line teaser-line--title"></div>' +
            '<div class="teaser-line" style="width:92%"></div><div class="teaser-line" style="width:78%"></div>' +
            '<div class="teaser-grid"><i></i><i></i><i></i><i></i><i></i><i></i></div></div>' +
          '<div class="reveal__veil"><p class="reveal__hint">故事背后，藏着一个 AI 概念</p>' +
            '<button class="reveal__btn" id="revealBtn" type="button" aria-expanded="' + revealed + '" aria-controls="concept"><span class="key"></span>点击揭晓今日 AI 概念</button></div>' +
        '</div>' +
        '<div class="reveal__panel"><div class="concept" id="concept">' +
          '<div class="concept__head"><p class="section-label">今日概念 <em>Concept</em></p>' +
            '<h2 class="concept__name">' + esc(c.zh) + (c.en ? '<span class="concept__en">' + esc(c.en) + '</span>' : '') + '</h2>' +
            '<span class="concept__brush" aria-hidden="true"></span>' +
            '<p class="concept__summary">' + esc(s.conceptSummary) + '</p></div>' +
          (rows ? '<div class="concept__block"><p class="section-label">隐喻映射 <em>Mapping</em></p>' +
            '<p class="map__tip">点击任意一行，回溯高亮故事里对应的原文</p>' +
            '<table class="map"><thead><tr><th>故事里</th><th></th><th>技术里</th><th>一句话解释</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '') +
          (s.pmInterviewScript ? '<div class="concept__block"><p class="section-label">PM 实战话术 <em>Interview</em></p>' +
            '<div class="script"><p class="script__text" id="scriptText">' + esc(s.pmInterviewScript) + '</p>' +
            '<div class="script__foot"><span class="script__who">AI 产品经理 · 面试可直接引用</span>' +
            '<button class="pill" id="copyBtn" type="button">' + ICON.copy + '<span>一键复制</span></button></div></div></div>' : '') +
        '</div></div>' +
      '</section>' +

      '<section class="engage" aria-label="打卡与收藏">' +
        '<button class="checkin" id="checkinBtn" type="button"></button>' +
        '<div class="engage__info"><h3 id="engageTitle"></h3><p id="engageDesc"></p>' +
          '<div class="streak"><div><b id="stStreak">0</b><span>连续天数</span></div><div><b id="stBest">0</b><span>最长连续</span></div><div><b id="stRead">0</b><span>已学篇数</span></div></div>' +
          '<div class="engage__actions"><button class="pill fav" id="favBtn" type="button">' + ICON.bookmark + '<span></span></button>' +
          '<button class="pill" id="posterBtn" type="button">' + ICON.poster + '<span>生成分享海报</span></button></div>' +
        '</div>' +
      '</section>' +

      '<nav class="pager" aria-label="往期切换">' +
        (prev ? '<a class="pager__item" href="#/story/' + encodeURIComponent(prev.id) + '"><span class="pager__dir">← 上一则 · ' + esc(prev.id) + '</span><span class="pager__title">' + esc(prev.title) + '</span></a>'
              : '<span class="pager__item is-empty"><span class="pager__dir">← 上一则</span><span class="pager__title">这是第一则</span></span>') +
        (next ? '<a class="pager__item pager__item--next" href="#/story/' + encodeURIComponent(next.id) + '"><span class="pager__dir">下一则 · ' + esc(next.id) + ' →</span><span class="pager__title">' + esc(next.title) + '</span></a>'
              : '<span class="pager__item pager__item--next is-empty"><span class="pager__dir">下一则 →</span><span class="pager__title">明天见</span></span>') +
      '</nav>' +
      '<div class="pager__all"><a class="text-btn" href="#/library" style="text-decoration:none">浏览完整知识图鉴 · ' + stories.length + ' 篇 →</a></div>';

    var el = $('#story');
    el.innerHTML = html;
    el.hidden = false;
    $('#loading').hidden = true;
    el.classList.remove('is-entering'); void el.offsetWidth; el.classList.add('is-entering');

    $('#issueMeta').innerHTML = '<b>No.' + esc(s.id) + '</b><span class="issue-date"><span class="dot"></span>' + esc((s.date || '').replace(/-/g, '.')) + '</span>';
    document.title = s.title + ' — 一则 OneFable';

    bindStory();
    refreshEngage();
    updateProgress();
  }

  function launchConfetti(anchor) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var rect = anchor.getBoundingClientRect();
    var ox = rect.left + rect.width / 2, oy = rect.top + rect.height / 2;
    var layer = document.createElement('div');
    layer.className = 'confetti-layer';
    var colors = ['#C04838', '#C9952F', '#3F7A64', '#33427A', '#1A1A1A'];
    for (var i = 0; i < 26; i++) {
      var piece = document.createElement('span');
      piece.className = 'confetti-piece';
      var angle = (Math.PI * 2 * i / 26) + (Math.random() - 0.5) * 0.3;
      var dist = 70 + Math.random() * 140;
      var dx = Math.cos(angle) * dist;
      var dy = Math.sin(angle) * dist - 40 + Math.random() * 90;
      var w = 5 + Math.random() * 5;
      var h = Math.random() > 0.45 ? w : w * 1.9;
      piece.style.cssText = 'left:' + ox + 'px;top:' + oy + 'px;width:' + w + 'px;height:' + h + 'px;background:' + colors[i % colors.length] + ';border-radius:' + (Math.random() > 0.5 ? '50%' : '2px');
      piece.style.setProperty('--dx', dx.toFixed(1) + 'px');
      piece.style.setProperty('--dy', dy.toFixed(1) + 'px');
      piece.style.setProperty('--rot', ((Math.random() - 0.5) * 520).toFixed(0) + 'deg');
      piece.style.setProperty('--dur', (0.85 + Math.random() * 0.45).toFixed(2) + 's');
      layer.appendChild(piece);
    }
    document.body.appendChild(layer);
    setTimeout(function () { layer.remove(); }, 1500);
  }

  function bindCoverParallax() {
    var cover = $('#storyCover');
    if (!cover || (window.matchMedia && !matchMedia('(hover: hover)').matches)) return;
    var img = $('.cover__img', cover);
    if (img && img.complete) img.classList.add('is-loaded');
    cover.addEventListener('mousemove', function (e) {
      var r = cover.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width;
      var py = (e.clientY - r.top) / r.height;
      var rx = (0.5 - py) * 4.5;
      var ry = (px - 0.5) * 4.5;
      cover.classList.add('is-tilting');
      cover.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
      cover.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      cover.style.transform = 'perspective(900px) rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg)';
    });
    cover.addEventListener('mouseleave', function () {
      cover.classList.remove('is-tilting');
      cover.style.transform = '';
    });
  }

  function highlightStoryForMetaphor(phrase) {
    var paras = $$('#storyBody p');
    if (!paras.length) return;
    var clean = String(phrase || '').replace(/[“”"'《》（）()·\s]/g, '');
    var bestIdx = 0, bestScore = -1;
    paras.forEach(function (p, idx) {
      var txt = p.textContent || '', score = 0;
      if (clean && txt.indexOf(clean) > -1) score += 20;
      for (var i = 0; i < clean.length - 1; i++) {
        var bi = clean.slice(i, i + 2);
        if (txt.indexOf(bi) > -1) score += 3;
      }
      for (var j = 0; j < clean.length; j++) {
        if (txt.indexOf(clean[j]) > -1) score += 1;
      }
      if (score > bestScore) { bestScore = score; bestIdx = idx; }
    });
    var target = paras[bestIdx];
    paras.forEach(function (p) { p.classList.remove('is-flash'); });
    void target.offsetWidth;
    target.classList.add('is-flash');
    var top = target.getBoundingClientRect().top + window.pageYOffset - 110;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    toast('已定位到故事对应段落');
    setTimeout(function () { target.classList.remove('is-flash'); }, 2200);
  }

  function bindStory() {
    bindCoverParallax();
    $$('.font-ctrl button').forEach(function (b) {
      b.addEventListener('click', function () { setFontSize(this.getAttribute('data-size'), true); });
    });

    $('#revealBtn').addEventListener('click', function () {
      launchConfetti(this);
      var r = $('#reveal');
      r.classList.remove('no-anim'); r.classList.add('is-open');
      this.setAttribute('aria-expanded', 'true');
      add('revealed', current.id); add('read', current.id);
      refreshEngage(); renderDrawer();
      if (navigator.vibrate) try { navigator.vibrate(14); } catch (e) {}
      setTimeout(function () {
        var top = r.getBoundingClientRect().top + window.pageYOffset - 80;
        window.scrollTo({ top: top, behavior: 'smooth' });
      }, 90);
    });

    $$('.map tbody tr').forEach(function (tr) {
      tr.addEventListener('click', function () {
        $$('.map tbody tr').forEach(function (x) { x.classList.remove('is-active'); });
        tr.classList.add('is-active');
        var storyEl = $('.map__story', tr);
        if (storyEl) highlightStoryForMetaphor(storyEl.textContent);
      });
    });

    var copyBtn = $('#copyBtn');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      copyText(current.pmInterviewScript, function (ok) {
        if (!ok) return toast('复制失败，请长按文字手动复制');
        copyBtn.classList.add('is-done'); copyBtn.querySelector('span').textContent = '已复制';
        toast('话术已复制，去面试里用上它');
        setTimeout(function () { copyBtn.classList.remove('is-done'); copyBtn.querySelector('span').textContent = '一键复制'; }, 2200);
      });
    });

    $('#checkinBtn').addEventListener('click', checkin);
    $('#favBtn').addEventListener('click', function () {
      var id = current.id, i = state.favs.indexOf(id);
      if (i > -1) { state.favs.splice(i, 1); toast('已取消收藏'); } else { state.favs.push(id); toast('已收藏，可在图鉴或书签中找到'); }
      save(); refreshEngage(); renderDrawer();
    });
    $('#posterBtn').addEventListener('click', function () { openPoster(current); });
  }

  function refreshEngage() {
    var done = checkedToday();
    var btn = $('#checkinBtn');
    if (!btn) return;
    btn.classList.toggle('is-done', done);
    btn.setAttribute('aria-pressed', done);
    btn.innerHTML = done
      ? '<span class="checkin__big">已学</span><span class="checkin__small">' + today().slice(5).replace('-', '.') + '</span>'
      : '<span class="checkin__big">打卡</span><span class="checkin__small">今日已学</span>';
    var st = liveStreak();
    $('#engageTitle').textContent = done ? (st > 1 ? '连续学习第 ' + st + ' 天' : '今天也学到了一点') : '今天学懂了吗？';
    $('#engageDesc').textContent = done ? '明天同一时间，下一则故事在等你。' : '读完故事、揭晓概念，盖上今天的印章。';
    $('#stStreak').textContent = st;
    $('#stBest').textContent = Math.max(state.best, st);
    $('#stRead').textContent = state.read.length;
    var fav = has('favs', current.id), fb = $('#favBtn');
    fb.classList.toggle('is-on', fav);
    fb.setAttribute('aria-pressed', fav);
    fb.querySelector('span').textContent = fav ? '已收藏' : '收藏本篇';
    updateFavBadge();
  }

  function checkin() {
    if (checkedToday()) { toast('今天已经打过卡啦'); return; }
    var t = today();
    state.streak = state.lastCheck === addDays(t, -1) ? state.streak + 1 : 1;
    state.best = Math.max(state.best || 0, state.streak);
    state.lastCheck = t;
    if (state.checkins.indexOf(t) < 0) state.checkins.push(t);
    if (!has('read', current.id)) state.read.push(current.id);
    save();
    refreshEngage(); renderDrawer();
    var btn = $('#checkinBtn');
    btn.classList.add('is-stamping');
    $$('.streak b').forEach(function (n) { n.classList.remove('is-pop'); void n.offsetWidth; n.classList.add('is-pop'); });
    var burst = document.createElement('span'); burst.className = 'burst';
    for (var i = 0; i < 12; i++) { var d = document.createElement('i'); d.style.setProperty('--a', (i * 30) + 'deg'); d.style.animationDelay = '.18s'; burst.appendChild(d); }
    btn.appendChild(burst);
    if (navigator.vibrate) try { navigator.vibrate(18); } catch (e) {}
    setTimeout(function () { btn.classList.remove('is-stamping'); burst.remove(); }, 1200);
    toast(state.streak > 1 ? '打卡成功 · 已连续 ' + state.streak + ' 天' : '打卡成功 · 好的开始');
  }

  /* ---------------- Library View (知识图鉴) ---------------- */
  function librarySubText() {
    var curTk = libTrack === 'all' ? null : trackInfo(libTrack);
    return curTk && curTk.desc
      ? curTk.name + ' · ' + curTk.desc
      : '选择感兴趣的知识库，逐一点亮每一个 AI 概念。未读故事保留悬念，读完自动解锁。';
  }

  function buildLibraryCardsHTML() {
    var list = stories.slice().reverse().filter(function (s) {
      if (libTrack !== 'all' && (s.track || 'general') !== libTrack) return false;
      if (libFilter === 'read' && !has('read', s.id)) return false;
      if (libFilter === 'unread' && has('read', s.id)) return false;
      if (libFilter === 'fav' && !has('favs', s.id)) return false;
      if (libQuery) {
        var q = libQuery.toLowerCase();
        var hit = s.title.toLowerCase().indexOf(q) > -1 || s.id.indexOf(q) > -1 || trackInfo(s.track).name.toLowerCase().indexOf(q) > -1;
        if (!hit && has('revealed', s.id)) hit = String(s.conceptName || '').toLowerCase().indexOf(q) > -1;
        return hit;
      }
      return true;
    });
    return list.length ? list.map(function (s) {
      var lit = has('read', s.id), rev = has('revealed', s.id), fav = has('favs', s.id);
      var tk = trackInfo(s.track), p = paletteFor(s), c = splitConcept(s.conceptName);
      var media = s.coverImage
        ? '<div class="card__media"><img src="' + esc(s.coverImage) + '" alt="' + esc(s.title) + '" loading="lazy" />' +
          '<span class="card__media-no">' + esc(s.id) + '</span>' + (lit ? '<span class="card__lit-tag">已点亮</span>' : '') + '</div>'
        : '<div class="card__media" style="background:' + p.bg + '"><span class="card__media-no">' + esc(s.id) + '</span>' + (lit ? '<span class="card__lit-tag">已点亮</span>' : '') + '</div>';
      return '<a class="card' + (lit ? ' is-lit' : '') + '" href="#/story/' + encodeURIComponent(s.id) + '">' +
        media +
        '<div class="card__body">' +
          '<div class="card__top"><span class="card__swatch"><i class="card__dot" style="--sw:' + p.a + '"></i>' + esc(tk.name) + '</span>' +
            '<span class="card__badge' + (lit ? ' is-lit' : '') + '">' + (fav ? '★ ' : '') + (lit ? '已学' : '未读') + '</span></div>' +
          '<h2 class="card__title">' + esc(s.title) + '</h2>' +
          '<p class="card__concept">' + (rev ? esc(c.zh) + (c.en ? ' · ' + esc(c.en) : '') : '概念待揭晓 · 点击阅读故事') + '</p>' +
          '<div class="card__foot"><span>' + esc((s.date || '').replace(/-/g, '.')) + ' · 约 ' + readMinutes(s) + ' 分钟</span><span>阅读 →</span></div>' +
        '</div></a>';
    }).join('') : '<p class="cards__empty">这个筛选条件下还没有故事，换个知识库或关键词看看吧。</p>';
  }

  function updateLibraryCards() {
    var el = $('#library');
    var sub = $('#libSub', el), cards = $('#libCards', el);
    if (sub) sub.textContent = librarySubText();
    if (cards) cards.innerHTML = buildLibraryCardsHTML();
    $$('.track-btn', el).forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-track') === libTrack); });
    $$('.filter-btn', el).forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-filter') === libFilter); });
  }

  function renderLibrary(entering) {
    viewMode = 'library';
    $('#story').hidden = true;
    $('#loading').hidden = true;
    $('#libraryLink').classList.add('is-active');
    $('#issueMeta').innerHTML = '<b>LIBRARY</b><span class="issue-date"><span class="dot"></span>' + stories.length + ' FABLES</span>';
    document.title = '知识图鉴 — 一则 OneFable';

    var tracks = getTracks();
    var litCount = stories.filter(function (s) { return has('read', s.id); }).length;
    var pct = stories.length ? Math.round(litCount / stories.length * 100) : 0;

    var trackBtns = '<button class="track-btn' + (libTrack === 'all' ? ' is-active' : '') + '" data-track="all" type="button">全部知识库<small>' + litCount + '/' + stories.length + '</small></button>' +
      tracks.map(function (tk) {
        var sub = stories.filter(function (s) { return (s.track || 'general') === tk.id; });
        var subLit = sub.filter(function (s) { return has('read', s.id); }).length;
        return '<button class="track-btn' + (libTrack === tk.id ? ' is-active' : '') + '" data-track="' + esc(tk.id) + '" type="button">' +
          esc(tk.name) + '<small>' + subLit + '/' + sub.length + '</small></button>';
      }).join('');

    var el = $('#library');
    el.innerHTML =
      '<header class="lib__head">' +
        '<p class="lib__eyebrow">Knowledge Index</p>' +
        '<h1 class="lib__title">知识图鉴</h1>' +
        '<p class="lib__sub" id="libSub">' + esc(librarySubText()) + '</p>' +
        '<div class="lib__meter"><div class="lib__meter-row"><span><b>' + litCount + ' / ' + stories.length + '</b>已点亮概念</span><span>连续打卡 ' + liveStreak() + ' 天 · ' + pct + '%</span></div>' +
          '<div class="lib__bar"><span style="width:' + pct + '%"></span></div></div>' +
      '</header>' +
      '<div class="tracks" role="tablist" aria-label="知识库切换">' + trackBtns + '</div>' +
      '<div class="lib__controls">' +
        '<div class="filters" role="tablist" aria-label="状态筛选">' +
          [['all', '全部'], ['unread', '未读'], ['read', '已点亮'], ['fav', '收藏']].map(function (f) {
            return '<button class="filter-btn' + (libFilter === f[0] ? ' is-active' : '') + '" data-filter="' + f[0] + '" type="button">' + f[1] + '</button>';
          }).join('') +
        '</div>' +
        '<label class="search">' + ICON.search + '<input id="libSearch" type="search" placeholder="搜索标题或已解锁概念…" value="' + esc(libQuery) + '" /></label>' +
      '</div>' +
      '<div class="cards" id="libCards">' + buildLibraryCardsHTML() + '</div>';

    el.hidden = false;
    if (entering) { el.classList.remove('is-entering'); void el.offsetWidth; el.classList.add('is-entering'); }

    $$('.track-btn', el).forEach(function (b) {
      b.addEventListener('click', function () {
        libTrack = this.getAttribute('data-track');
        updateLibraryCards();
      });
    });
    $$('.filter-btn', el).forEach(function (b) {
      b.addEventListener('click', function () {
        libFilter = this.getAttribute('data-filter');
        updateLibraryCards();
      });
    });
    $('#libSearch', el).addEventListener('input', function () {
      libQuery = this.value.trim();
      updateLibraryCards();
    });

    updateFavBadge();
    updateProgress();
  }

  /* ---------------- Poster Generator (Canvas) ---------------- */
  var NO_LINE_START = /^[。，、；：！？）》”’,.!?;:]$/;
  function wrapLines(ctx, text, maxW, maxLines) {
    var lines = [], cur = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ctx.measureText(cur + ch).width > maxW && cur) {
        if (NO_LINE_START.test(ch)) {
          lines.push(cur + ch);
          cur = '';
        } else {
          lines.push(cur);
          cur = ch;
        }
        if (maxLines && lines.length >= maxLines) {
          if (i < text.length - 1) lines[lines.length - 1] = lines[lines.length - 1].replace(/[。，、；：！？]?$/, '') + '…';
          return lines;
        }
      } else cur += ch;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function buildPosterDataURL(s, coverImg) {
    var W = 750, H = 1120;
    var canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    var p = paletteFor(s);
    var tk = trackInfo(s.track);
    var c = splitConcept(s.conceptName);
    var revealed = has('revealed', s.id);
    var st = liveStreak();
    var serif = '"Iowan Old Style","Songti SC","STSong","Noto Serif SC",Georgia,serif';
    var sans = '-apple-system,BlinkMacSystemFont,"PingFang SC","Helvetica Neue",sans-serif';

    // 宣纸背景 + 网格 + 细框
    ctx.fillStyle = '#F9F7F2';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(26,26,26,0.04)';
    ctx.lineWidth = 1;
    for (var gx = 60; gx < W; gx += 60) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
    for (var gy = 60; gy < H; gy += 60) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(26,26,26,0.14)';
    ctx.strokeRect(32, 32, W - 64, H - 64);

    // 顶部字标 & 期号
    ctx.fillStyle = '#1A1A1A';
    ctx.font = '600 28px ' + serif;
    ctx.fillText('一 则', 64, 94);
    ctx.fillStyle = 'rgba(26,26,26,0.3)';
    ctx.fillRect(142, 72, 1.5, 22);
    ctx.fillStyle = '#1A1A1A';
    ctx.font = 'italic 26px ' + serif;
    ctx.fillText('OneFable', 158, 93);
    ctx.fillStyle = '#C04838';
    ctx.font = '26px ' + serif;
    ctx.fillText('.', 262, 93);

    ctx.fillStyle = '#666666';
    ctx.font = '600 16px ' + sans;
    ctx.textAlign = 'right';
    ctx.fillText('NO.' + s.id + '  ·  ' + (s.date || '').replace(/-/g, '.'), W - 64, 90);
    ctx.textAlign = 'left';

    // 杂志视觉区块（优先使用专属艺术插画，无图则降级几何封面）
    var bx = 64, by = 126, bw = W - 128, bh = 290;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bx, by, bw, bh);
    ctx.clip();
    if (coverImg) {
      var ir = coverImg.width / coverImg.height, br = bw / bh;
      var dw = bw, dh = bh, dx = bx, dy = by;
      if (ir > br) { dw = bh * ir; dx = bx - (dw - bw) / 2; }
      else { dh = bw / ir; dy = by - (dh - bh) / 2; }
      ctx.drawImage(coverImg, dx, dy, dw, dh);
      ctx.fillStyle = 'rgba(249,247,242,0.78)';
      ctx.fillRect(bx + 18, by + bh - 56, 74, 38);
      ctx.fillStyle = '#1A1A1A';
      ctx.font = '600 28px ' + serif;
      ctx.fillText(s.id, bx + 32, by + bh - 28);
    } else {
      ctx.fillStyle = p.bg;
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = p.a;
      ctx.beginPath(); ctx.arc(bx + bw - 140, by + 130, 96, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p.b;
      ctx.beginPath(); ctx.arc(bx + bw - 234, by + 186, 34, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(26,26,26,0.82)';
      ctx.font = '600 54px ' + serif;
      ctx.fillText(s.id, bx + 26, by + bh - 26);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(26,26,26,0.1)';
    ctx.strokeRect(bx, by, bw, bh);

    // 知识库标签 + 故事标题
    ctx.fillStyle = '#C04838';
    ctx.font = '600 15px ' + sans;
    ctx.fillText(tk.name + '  ·  FABLE', 64, 464);

    ctx.fillStyle = '#1A1A1A';
    ctx.font = '600 42px ' + serif;
    var titleLines = wrapLines(ctx, s.title, W - 128, 2);
    var ty = 520;
    titleLines.forEach(function (line) { ctx.fillText(line, 64, ty); ty += 54; });

    // 精选故事引文
    var excerpt = (s.storyParagraphs && s.storyParagraphs[0]) || '';
    ctx.fillStyle = '#3A3A3A';
    ctx.font = '22px ' + serif;
    var exLines = wrapLines(ctx, excerpt, W - 128, 3);
    var ey = ty + 14;
    exLines.forEach(function (line) { ctx.fillText(line, 64, ey); ey += 36; });

    // 分隔线
    var cardY = Math.max(ey + 28, 728);
    ctx.strokeStyle = 'rgba(26,26,26,0.12)';
    ctx.beginPath(); ctx.moveTo(64, cardY - 20); ctx.lineTo(W - 64, cardY - 20); ctx.stroke();

    // 概念卡片区
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(64, cardY, W - 128, 198);
    ctx.strokeStyle = 'rgba(26,26,26,0.12)';
    ctx.strokeRect(64, cardY, W - 128, 198);
    ctx.fillStyle = '#C04838';
    ctx.fillRect(64, cardY, 5, 198);

    if (revealed) {
      ctx.fillStyle = '#C04838';
      ctx.font = '600 14px ' + sans;
      ctx.fillText('今日读懂 · TODAY\'S CONCEPT', 92, cardY + 38);
      ctx.fillStyle = '#1A1A1A';
      ctx.font = '600 30px ' + serif;
      ctx.fillText(wrapLines(ctx, c.zh, W - 200, 1)[0], 92, cardY + 82);
      ctx.fillStyle = '#555555';
      ctx.font = '18.5px ' + sans;
      var sumLines = wrapLines(ctx, s.conceptSummary || '', W - 200, 3);
      var sy = cardY + 120;
      sumLines.forEach(function (line) { ctx.fillText(line, 92, sy); sy += 27; });
    } else {
      ctx.fillStyle = '#C04838';
      ctx.font = '600 14px ' + sans;
      ctx.fillText('故事背后 · GUESS THE CONCEPT', 92, cardY + 48);
      ctx.fillStyle = '#1A1A1A';
      ctx.font = '600 28px ' + serif;
      ctx.fillText('这则故事藏着一个 AI 核心概念', 92, cardY + 100);
      ctx.fillStyle = '#666666';
      ctx.font = '18.5px ' + sans;
      ctx.fillText('打开 OneFable 读完故事，点击揭晓答案与 PM 面试话术。', 92, cardY + 144);
    }

    // 底部栏：品牌 Slogan + 网址 + 打卡印章
    var fy = H - 110;
    ctx.fillStyle = '#1A1A1A';
    ctx.font = '600 20px ' + serif;
    ctx.fillText('每天一则故事，读懂一个 AI 概念。', 64, fy);
    ctx.fillStyle = '#666666';
    ctx.font = '15px ' + sans;
    ctx.fillText('jingjingtu.github.io/ai-fables', 64, fy + 32);

    if (st > 0) {
      ctx.save();
      ctx.translate(W - 122, fy + 6);
      ctx.rotate(-0.14);
      ctx.strokeStyle = '#C04838';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#C04838';
      ctx.textAlign = 'center';
      ctx.font = '600 14px ' + serif;
      ctx.fillText('已连续', 0, -6);
      ctx.font = '700 20px ' + serif;
      ctx.fillText(st + ' 天', 0, 18);
      ctx.restore();
    }

    return canvas.toDataURL('image/png');
  }

  function openPoster(s) {
    var m = $('#posterModal');
    m.hidden = false;
    m.setAttribute('aria-hidden', 'false');
    document.body.classList.add('is-locked');
    var show = function (img) {
      lastPosterUrl = buildPosterDataURL(s, img);
      $('#posterImg').src = lastPosterUrl;
    };
    if (s.coverImage) {
      var im = new Image();
      im.onload = function () { show(im); };
      im.onerror = function () { show(null); };
      im.src = s.coverImage;
    } else show(null);
  }
  function closePoster() {
    var m = $('#posterModal');
    m.hidden = true;
    m.setAttribute('aria-hidden', 'true');
    if (!$('#drawer').classList.contains('is-open')) document.body.classList.remove('is-locked');
  }
  $('#posterClose').addEventListener('click', closePoster);
  $('#posterBackdrop').addEventListener('click', closePoster);
  $('#posterDownload').addEventListener('click', function () {
    if (!lastPosterUrl || !current) return;
    var a = document.createElement('a');
    a.href = lastPosterUrl;
    a.download = 'OneFable-' + current.id + '-' + current.title + '.png';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    toast('海报已保存');
  });
  $('#posterCopyLink').addEventListener('click', function () {
    if (!current) return;
    var url = SITE_URL + '#/story/' + encodeURIComponent(current.id);
    var text = '《' + current.title + '》— 一则 OneFable｜每天一则故事，读懂一个 AI 概念。\n' + url;
    copyText(text, function (ok) { toast(ok ? '链接已复制，快去分享吧' : '请复制地址栏链接分享'); });
  });

  function copyText(text, cb) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { cb(true); }, function () { cb(legacyCopy(text)); });
    } else cb(legacyCopy(text));
  }
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.appendChild(ta);
    var range = document.createRange(); range.selectNodeContents(ta);
    var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
    ta.setSelectionRange(0, text.length);
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    return ok;
  }

  /* ---------------- Drawer ---------------- */
  function renderDrawer() {
    var st = liveStreak();
    $('#drawerStats').innerHTML =
      '<div><b>' + st + '</b><span>连续打卡</span></div>' +
      '<div><b>' + state.read.length + '<small style="font-size:14px;color:var(--muted)"> / ' + stories.length + '</small></b><span>已学篇数</span></div>' +
      '<div><b>' + state.favs.length + '</b><span>收藏</span></div>';
    var list = stories.slice().reverse();
    if (drawerTab === 'favorites') list = list.filter(function (s) { return has('favs', s.id); });
    $('#tocList').innerHTML = list.length ? list.map(function (s) {
      var c = splitConcept(s.conceptName), read = has('read', s.id), revealed = has('revealed', s.id);
      var tk = trackInfo(s.track);
      return '<li><a href="#/story/' + encodeURIComponent(s.id) + '" class="' + (viewMode === 'story' && current && current.id === s.id ? 'is-current' : '') + '">' +
        '<span class="toc__no">' + esc(s.id) + '</span>' +
        '<span class="toc__title">' + esc(s.title) + '<span class="toc__concept">' + (revealed ? esc(c.zh) : esc(tk.name) + ' · 待揭晓') + '</span></span>' +
        '<span class="toc__state' + (read ? ' is-read' : '') + '">' + (read ? '已学' : '未读') + '</span></a></li>';
    }).join('') : '<li class="toc__empty">还没有收藏<br>读到喜欢的故事，点「收藏本篇」吧</li>';
    $$('.tab').forEach(function (t) {
      var on = t.getAttribute('data-tab') === drawerTab;
      t.classList.toggle('is-active', on); t.setAttribute('aria-selected', on);
    });
    updateFavBadge();
  }
  function openDrawer(tab) {
    if (tab) drawerTab = tab;
    renderDrawer();
    var scrim = $('#scrim'), d = $('#drawer');
    scrim.hidden = false; void scrim.offsetWidth;
    scrim.classList.add('is-on'); d.classList.add('is-open');
    d.setAttribute('aria-hidden', 'false'); $('#drawerOpen').setAttribute('aria-expanded', 'true');
    document.body.classList.add('is-locked');
  }
  function closeDrawer() {
    var scrim = $('#scrim'), d = $('#drawer');
    scrim.classList.remove('is-on'); d.classList.remove('is-open');
    d.setAttribute('aria-hidden', 'true'); $('#drawerOpen').setAttribute('aria-expanded', 'false');
    if ($('#posterModal').hidden) document.body.classList.remove('is-locked');
    setTimeout(function () { if (!d.classList.contains('is-open')) scrim.hidden = true; }, 360);
  }
  $('#drawerOpen').addEventListener('click', function () { openDrawer(); });
  $('#drawerClose').addEventListener('click', closeDrawer);
  $('#scrim').addEventListener('click', closeDrawer);
  $('#tocList').addEventListener('click', function (e) { if (e.target.closest('a')) closeDrawer(); });
  $('#drawerLibraryLink').addEventListener('click', closeDrawer);
  $$('.tab').forEach(function (t) { t.addEventListener('click', function () { drawerTab = t.getAttribute('data-tab'); renderDrawer(); }); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closePoster(); closeDrawer(); }
    if (viewMode !== 'story' || !$('#posterModal').hidden || $('#drawer').classList.contains('is-open') || /input|textarea/i.test((e.target.tagName || ''))) return;
    if (!current) return;
    var i = stories.indexOf(current);
    if (e.key === 'ArrowLeft' && stories[i - 1]) location.hash = '#/story/' + stories[i - 1].id;
    if (e.key === 'ArrowRight' && stories[i + 1]) location.hash = '#/story/' + stories[i + 1].id;
  });

  /* ---------------- Toast / progress ---------------- */
  var toastTimer;
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('is-on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2200);
  }
  var ticking = false;
  function updateProgress() {
    var h = document.documentElement.scrollHeight - window.innerHeight;
    $('#progressBar').style.width = (h > 0 ? Math.min(100, window.pageYOffset / h * 100) : 0) + '%';
    ticking = false;
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(updateProgress); } }, { passive: true });

  /* ---------------- Router ---------------- */
  function route() {
    if (!stories.length) return;
    closePoster();
    var h = location.hash || '#/';
    var libMatch = h.match(/^#\/library(?:\/(.+))?$/);
    if (libMatch) {
      if (libMatch[1]) libTrack = decodeURIComponent(libMatch[1]);
      renderLibrary(true);
      window.scrollTo(0, 0);
      return;
    }
    var m = h.match(/^#\/story\/(.+)$/);
    var s = m && stories.filter(function (x) { return String(x.id) === decodeURIComponent(m[1]); })[0];
    var target = s || stories[stories.length - 1];
    var changed = viewMode !== 'story' || !current || current.id !== target.id;
    renderStory(target);
    if (changed) window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  /* ---------------- Boot ---------------- */
  $('#yearNow').textContent = new Date().getFullYear();
  fetch(DATA_URL + '?t=' + Date.now(), { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (data) {
      if (!Array.isArray(data)) throw new Error('stories.json 顶层必须是数组 [ ]');
      var t = today();
      var all = data.filter(function (s) { return s && s.id != null && s.title; })
        .map(function (s) { s.id = String(s.id); return s; })
        .sort(function (a, b) { return (a.date || '').localeCompare(b.date || '') || a.id.localeCompare(b.id, undefined, { numeric: true }); });
      var published = all.filter(function (s) { return !s.date || s.date <= t; });
      stories = published.length ? published : all;
      if (!stories.length) throw new Error('stories.json 里还没有故事');
      route();
      renderDrawer();
    })
    .catch(function (err) {
      $('#loading').outerHTML = '<div class="error"><h2>今天这一则走丢了</h2><p>' + esc(err.message) +
        '</p><p style="font-size:13px">若为本地预览，请用本地服务器打开（如 <code>python3 -m http.server</code>），并检查 stories.json 格式（逗号、引号）。</p></div>';
      console.error(err);
    });
})();
