/* ==========================================================================
   一则 OneFable — app.js
   数据：data/stories.json   状态：localStorage（无需登录）
   ========================================================================== */
(function () {
  'use strict';

  var DATA_URL = 'data/stories.json';
  var KEY = 'fables.state.v1';
  var THEME_KEY = 'fables.theme';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var stories = [];
  var current = null;
  var drawerTab = 'archive';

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
  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    return function () { seed = (seed + 0x6D2B79F5) | 0; var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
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

  /* ---------------- Theme ---------------- */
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

    // 纸面细线网格
    for (var x = 80; x < W; x += 80) out.push('<line x1="' + x + '" y1="0" x2="' + x + '" y2="' + H + '" stroke="' + C + '" stroke-opacity=".06"/>');
    for (var y = 100; y < H; y += 100) out.push('<line x1="0" y1="' + y + '" x2="' + W + '" y2="' + y + '" stroke="' + C + '" stroke-opacity=".06"/>');

    var cx = 420 + r() * 220, cy = 150 + r() * 120, R = 110 + r() * 60;
    if (variant === 0) {
      // 大日 + 远山弧线 + 细线
      out.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="' + A + '"/>');
      out.push('<circle cx="' + (cx - R * .9) + '" cy="' + (cy + R * .5) + '" r="' + R * .32 + '" fill="' + B + '"/>');
      for (var i = 0; i < 4; i++) out.push('<path d="M0 ' + (360 + i * 26) + ' Q ' + (200 + i * 40) + ' ' + (300 + i * 20) + ' 420 ' + (380 + i * 18) + ' T 800 ' + (350 + i * 24) + '" fill="none" stroke="' + C + '" stroke-width="1.4" stroke-opacity="' + (.55 - i * .1) + '"/>');
    } else if (variant === 1) {
      // 拱门 + 半圆
      var ax = 300 + r() * 120, aw = 190;
      out.push('<path d="M' + ax + ' ' + H + ' V 250 a ' + aw / 2 + ' ' + aw / 2 + ' 0 0 1 ' + aw + ' 0 V ' + H + ' Z" fill="' + A + '"/>');
      out.push('<path d="M' + (ax + aw + 40) + ' ' + H + ' a 110 110 0 0 1 220 0 Z" fill="' + B + '"/>');
      out.push('<circle cx="' + (ax + aw / 2) + '" cy="150" r="26" fill="' + B + '"/>');
      out.push('<line x1="60" y1="' + (H - 60) + '" x2="' + (W - 60) + '" y2="' + (H - 60) + '" stroke="' + C + '" stroke-width="1.4" stroke-opacity=".5"/>');
    } else if (variant === 2) {
      // 声波同心圆 + 点阵（注意力）
      for (var k = 0; k < 6; k++) out.push('<circle cx="' + cx + '" cy="' + (cy + 40) + '" r="' + (40 + k * 34) + '" fill="none" stroke="' + A + '" stroke-width="' + (k === 0 ? 30 : 1.4) + '" stroke-opacity="' + (k === 0 ? 1 : .7 - k * .1) + '"/>');
      for (var gx = 0; gx < 7; gx++) for (var gy = 0; gy < 4; gy++) {
        var on = r() > .72;
        out.push('<circle cx="' + (90 + gx * 34) + '" cy="' + (120 + gy * 34) + '" r="' + (on ? 7 : 3) + '" fill="' + (on ? B : C) + '" fill-opacity="' + (on ? 1 : .35) + '"/>');
      }
      out.push('<path d="M' + (90 + 6 * 34) + ' 160 C 380 140, ' + (cx - 120) + ' ' + (cy + 10) + ', ' + (cx - 40) + ' ' + (cy + 40) + '" fill="none" stroke="' + B + '" stroke-width="1.6" stroke-dasharray="4 6"/>');
    } else {
      // 书页 / 矩形层叠（检索）
      for (var j = 0; j < 3; j++) {
        var rx = 330 + j * 46, ry = 110 + j * 34;
        out.push('<rect x="' + rx + '" y="' + ry + '" width="230" height="290" rx="6" fill="' + (j === 2 ? A : 'var(--cbg)') + '" stroke="' + C + '" stroke-opacity=".5" stroke-width="1.4"/>');
      }
      for (var l = 0; l < 6; l++) out.push('<line x1="' + (444) + '" y1="' + (220 + l * 26) + '" x2="' + (444 + 120 - (l % 3) * 30) + '" y2="' + (220 + l * 26) + '" stroke="var(--cbg)" stroke-width="5" stroke-linecap="round" stroke-opacity=".85"/>');
      out.push('<circle cx="250" cy="200" r="62" fill="none" stroke="' + B + '" stroke-width="12"/>');
      out.push('<line x1="294" y1="244" x2="340" y2="290" stroke="' + B + '" stroke-width="14" stroke-linecap="round"/>');
    }

    var style = '--cb:' + p.bg + ';--cbd:' + p.bgd + ';--ca-l:' + p.a + ';--ca-d:' + (p.ad || p.a) + ';--cc-l:' + p.c + ';--cc-d:' + p.cd;
    return '<div class="cover" style="' + style + '">' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid slice" role="img" aria-label="' + esc(s.title) + ' 封面">' +
      '<rect width="' + W + '" height="' + H + '" fill="var(--cbg)"/>' + out.join('') + '</svg>' +
      '<span class="cover__no">' + esc(s.id) + '</span><span class="cover__tag">OneFable</span></div>';
  }

  /* ---------------- Render ---------------- */
  var ICON = {
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    para: '<svg viewBox="0 0 24 24"><path d="M5 6h14M5 10h14M5 14h14M5 18h9"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
    arrow: '<svg viewBox="0 0 24 24"><path d="M4 12h15M14 7l5 5-5 5"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24"><path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.2-6.5 4.2v-16a1 1 0 0 1 1-1z"/></svg>',
    share: '<svg viewBox="0 0 24 24"><path d="M12 3.5v12M7.5 8 12 3.5 16.5 8M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/></svg>'
  };

  function renderStory(s) {
    current = s;
    var idx = stories.indexOf(s);
    var prev = stories[idx - 1], next = stories[idx + 1];
    var c = splitConcept(s.conceptName);
    var revealed = has('revealed', s.id);
    var read = has('read', s.id);
    var paras = (s.storyParagraphs || []).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
    var rows = (s.metaphors || []).map(function (m) {
      return '<tr><td class="map__story">' + esc(m.storyElement) + '</td>' +
        '<td class="map__arrow" aria-hidden="true">' + ICON.arrow + '</td>' +
        '<td class="map__term">' + esc(m.techTerm) + '</td>' +
        '<td class="map__desc">' + esc(m.desc) + '</td></tr>';
    }).join('');

    var html =
      '<header class="story__head">' + (s.coverImage
        ? '<div class="cover"><img src="' + esc(s.coverImage) + '" alt="" style="width:100%;height:100%;object-fit:cover"></div>'
        : coverSVG(s)) + '</header>' +

      '<div class="story__intro">' +
        '<p class="kicker"><span class="kicker__cat">第 ' + esc(s.id) + ' 则</span><span class="kicker__sep"></span><span>' + fmtDate(s.date) + '</span></p>' +
        '<h1 class="story__title">' + esc(s.title) + '</h1>' +
        '<p class="story__meta"><span>' + ICON.clock + '约 ' + readMinutes(s) + ' 分钟</span>' +
        '<span>' + ICON.para + (s.storyParagraphs || []).length + ' 段</span>' +
        (read ? '<span class="read-flag">' + ICON.check + '已学</span>' : '') + '</p>' +
      '</div>' +

      '<section class="story__body" aria-label="寓言正文">' + paras + '</section>' +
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
            '<p class="concept__summary">' + esc(s.conceptSummary) + '</p></div>' +
          (rows ? '<div class="concept__block"><p class="section-label">隐喻映射 <em>Mapping</em></p>' +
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
          '<button class="pill" id="shareBtn" type="button">' + ICON.share + '<span>分享本篇</span></button></div>' +
        '</div>' +
      '</section>' +

      '<nav class="pager" aria-label="往期切换">' +
        (prev ? '<a class="pager__item" href="#/story/' + encodeURIComponent(prev.id) + '"><span class="pager__dir">← 上一期 · ' + esc(prev.id) + '</span><span class="pager__title">' + esc(prev.title) + '</span></a>'
              : '<span class="pager__item is-empty"><span class="pager__dir">← 上一期</span><span class="pager__title">这是第一期</span></span>') +
        (next ? '<a class="pager__item pager__item--next" href="#/story/' + encodeURIComponent(next.id) + '"><span class="pager__dir">下一期 · ' + esc(next.id) + ' →</span><span class="pager__title">' + esc(next.title) + '</span></a>'
              : '<span class="pager__item pager__item--next is-empty"><span class="pager__dir">下一期 →</span><span class="pager__title">明天见</span></span>') +
      '</nav>' +
      '<div class="pager__all"><button class="text-btn" id="openArchive" type="button">查看全部往期 · ' + stories.length + ' 篇</button></div>';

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

  function bindStory() {
    $('#revealBtn').addEventListener('click', function () {
      var r = $('#reveal');
      r.classList.remove('no-anim'); r.classList.add('is-open');
      this.setAttribute('aria-expanded', 'true');
      add('revealed', current.id); add('read', current.id);
      refreshEngage(); renderDrawer();
      setTimeout(function () {
        var top = r.getBoundingClientRect().top + window.pageYOffset - 80;
        window.scrollTo({ top: top, behavior: 'smooth' });
      }, 60);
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
      if (i > -1) { state.favs.splice(i, 1); toast('已取消收藏'); } else { state.favs.push(id); toast('已收藏，可在右上角书签中找到'); }
      save(); refreshEngage(); renderDrawer();
    });
    $('#shareBtn').addEventListener('click', share);
    $('#openArchive').addEventListener('click', function () { openDrawer('archive'); });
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
    var badge = $('#favBadge');
    badge.hidden = !state.favs.length; badge.textContent = state.favs.length;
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
    var burst = document.createElement('span'); burst.className = 'burst';
    for (var i = 0; i < 12; i++) { var d = document.createElement('i'); d.style.setProperty('--a', (i * 30) + 'deg'); d.style.animationDelay = '.18s'; burst.appendChild(d); }
    btn.appendChild(burst);
    if (navigator.vibrate) try { navigator.vibrate(18); } catch (e) {}
    setTimeout(function () { btn.classList.remove('is-stamping'); burst.remove(); }, 1200);
    toast(state.streak > 1 ? '打卡成功 · 已连续 ' + state.streak + ' 天' : '打卡成功 · 好的开始');
  }

  function copyText(text, cb) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { cb(true); }, function () { cb(legacyCopy(text)); });
    } else cb(legacyCopy(text));
  }
  function legacyCopy(text) {
    // 微信内置浏览器等环境的降级方案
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
  function share() {
    var url = location.href.split('#')[0] + '#/story/' + encodeURIComponent(current.id);
    var text = '《' + current.title + '》— 一则 OneFable｜每天一则故事，读懂一个 AI 概念。';
    if (navigator.share) {
      navigator.share({ title: current.title + ' — 一则 OneFable', text: text, url: url }).catch(function () {});
    } else copyText(text + '\n' + url, function (ok) { toast(ok ? '链接已复制，快去分享吧' : '请复制地址栏链接分享'); });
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
      return '<li><a href="#/story/' + encodeURIComponent(s.id) + '" class="' + (current && current.id === s.id ? 'is-current' : '') + '">' +
        '<span class="toc__no">' + esc(s.id) + '</span>' +
        '<span class="toc__title">' + esc(s.title) + '<span class="toc__concept">' + (revealed ? esc(c.zh) : '概念待揭晓 · ' + esc((s.date || '').slice(5).replace('-', '.'))) + '</span></span>' +
        '<span class="toc__state' + (read ? ' is-read' : '') + '">' + (read ? '已学' : '未读') + '</span></a></li>';
    }).join('') : '<li class="toc__empty">还没有收藏<br>读到喜欢的故事，点「收藏本篇」吧</li>';
    $$('.tab').forEach(function (t) {
      var on = t.getAttribute('data-tab') === drawerTab;
      t.classList.toggle('is-active', on); t.setAttribute('aria-selected', on);
    });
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
    document.body.classList.remove('is-locked');
    setTimeout(function () { if (!d.classList.contains('is-open')) scrim.hidden = true; }, 360);
  }
  $('#drawerOpen').addEventListener('click', function () { openDrawer(); });
  $('#drawerClose').addEventListener('click', closeDrawer);
  $('#scrim').addEventListener('click', closeDrawer);
  $('#tocList').addEventListener('click', function (e) { if (e.target.closest('a')) closeDrawer(); });
  $$('.tab').forEach(function (t) { t.addEventListener('click', function () { drawerTab = t.getAttribute('data-tab'); renderDrawer(); }); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeDrawer();
    if ($('#drawer').classList.contains('is-open') || /input|textarea/i.test((e.target.tagName || ''))) return;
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
    var m = location.hash.match(/^#\/story\/(.+)$/);
    var s = m && stories.filter(function (x) { return String(x.id) === decodeURIComponent(m[1]); })[0];
    var target = s || stories[stories.length - 1];
    var changed = !current || current.id !== target.id;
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
      // 日期晚于今天的条目视为“定时发布”，到当天才显示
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
