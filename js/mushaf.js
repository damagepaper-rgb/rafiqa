/* رفيقة الحفظ — المصحف الكامل: العرض، التجويد، التفسير، الإخفاء، التكرار، والتسميع */
(function () {
  'use strict';

  const Q = window.QINDEX;
  const FIRST = 1, LAST = 604;
  const $ = (id) => document.getElementById(id);
  const arNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const NAMES = Q.names;
  const store = {
    get(k, def) { try { const v = localStorage.getItem('rafiqa.' + k); return v === null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem('rafiqa.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  // ================= أدوات واجهة عامة =================
  let toastT;
  const UI = {
    toast(msg, ms = 2600) {
      const t = $('toast');
      t.textContent = msg; t.hidden = false;
      clearTimeout(toastT);
      toastT = setTimeout(() => { t.hidden = true; }, ms);
    },
    openSheet(title, content, onClose) {
      closeCard();
      $('sheetTitle').textContent = title;
      const body = $('sheetBody');
      body.innerHTML = '';
      if (typeof content === 'string') body.innerHTML = content; else body.appendChild(content);
      $('sheet').hidden = false;
      UI._onSheetClose = onClose || null;
      return body;
    },
    closeSheet() {
      $('sheet').hidden = true;
      const f = UI._onSheetClose; UI._onSheetClose = null;
      if (f) f();
    },
    modal(html) {
      $('modalBox').innerHTML = html;
      $('modal').hidden = false;
      return $('modalBox');
    },
    closeModal() { $('modal').hidden = true; },
    el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; },
    esc(s) { return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
    arNum
  };
  window.UI = UI;

  // ================= بيانات المصحف =================
  const juzOfPage = (p) => { let j = 1; for (let k = 0; k < 30; k++) if (p >= Q.juzStart[k]) j = k + 1; return j; };
  const juzData = {};      // رقم الجزء -> {pages, tafsir}
  const juzLoading = {};
  const ayahPage = {};     // "s:a" -> الصفحة
  const pageSurah = {};    // الصفحة -> السورة الظاهرة في رأسها
  const TAFSIR = {};

  function loadJuz(j) {
    if (juzData[j]) return Promise.resolve(juzData[j]);
    if (juzLoading[j]) return juzLoading[j];
    juzLoading[j] = fetch(`data/q/${String(j).padStart(2, '0')}.json`).then((r) => r.json()).then((d) => {
      juzData[j] = d;
      Object.assign(TAFSIR, d.tafsir);
      for (const [p, lines] of Object.entries(d.pages)) {
        const first = lines[0];
        pageSurah[p] = first.s || first.b || (first.w ? first.w[0][1] : (lines.find((l) => l.w) || { w: [[0, 1]] }).w[0][1]);
        for (const l of lines) if (l.w) for (const w of l.w) { const k = w[1] + ':' + w[2]; if (!(k in ayahPage)) ayahPage[k] = +p; }
      }
      return d;
    }).catch((e) => { delete juzLoading[j]; throw e; });
    return juzLoading[j];
  }
  const pageLines = async (p) => (await loadJuz(juzOfPage(p))).pages[p];
  async function pageOfAyah(s, a) {
    const key = s + ':' + a;
    if (ayahPage[key]) return ayahPage[key];
    // نبحث في الجزء الذي تقع فيه الآية
    for (let j = 1; j <= 30; j++) {
      if (Q.juzVerses[j].some(([ss, a1, a2]) => ss === s && a >= a1 && a <= a2)) { await loadJuz(j); return ayahPage[key]; }
    }
    return Q.surahStart[s][0];
  }

  // ================= الخطوط =================
  function installFonts() {
    let css = '@font-face{font-family:"sura_names";src:url(fonts/sura_names.woff2) format("woff2");font-display:block}\n' +
              '@font-face{font-family:"hafs";src:url(fonts/hafs.woff2) format("woff2");font-display:swap}\n';
    for (let p = FIRST; p <= LAST; p++) {
      css += `@font-face{font-family:"qcf_p${p}";src:url(fonts/p${p}.woff2) format("woff2");font-display:block}\n`;
      css += `@font-face{font-family:"qcf_t${p}";src:url(fonts/t${p}.woff2) format("woff2");font-display:block}\n`;
    }
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
  }
  // تحميل خطوط صفحات مسبقاً لتعمل بدون نت (عامل الخدمة يحفظها)
  function prefetchPages(pages, tajweedToo = true) {
    const urls = [];
    for (const p of pages) { urls.push(`fonts/p${p}.woff2`); if (tajweedToo) urls.push(`fonts/t${p}.woff2`); }
    let i = 0;
    const worker = async () => { while (i < urls.length) { const u = urls[i++]; try { await fetch(u); } catch (e) {} } };
    return Promise.all([worker(), worker(), worker()]);
  }

  // ================= بناء الصفحات (عرض كسول) =================
  const book = $('book');
  const slides = [];
  const rendered = new Set();

  function rank(s, a, pos) {
    let h = (s * 73856093) ^ (a * 19349663) ^ (pos * 83492791);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    return ((h ^ (h >>> 16)) >>> 0) % 4;
  }

  function buildSlides() {
    const frag = document.createDocumentFragment();
    for (let p = FIRST; p <= LAST; p++) {
      const s = document.createElement('section');
      s.className = 'slide';
      s.dataset.page = p;
      slides[p] = s;
      frag.appendChild(s);
    }
    book.appendChild(frag);
  }

  function buildPageEl(p, lines) {
    const page = document.createElement('div');
    page.className = 'page' + (p <= 2 ? ' opening' : '');
    page.dataset.page = p;
    const wrap = document.createElement('div');
    wrap.className = 'lines';
    for (const line of lines) {
      if (line.s) {
        const h = document.createElement('div');
        h.className = 'sura-head';
        h.dataset.surah = line.s;
        for (const txt of ['surah', String(line.s).padStart(3, '0')]) {
          const sn = document.createElement('span');
          sn.className = 'sn';
          sn.textContent = txt;
          h.appendChild(sn);
        }
        wrap.appendChild(h);
      } else if (line.b) {
        const b = document.createElement('div');
        b.className = 'bsml';
        b.textContent = Q.bsml;
        wrap.appendChild(b);
      } else if (line.w) {
        const row = document.createElement('div');
        row.className = 'line';
        for (const [glyph, s, a, pos, isEnd, fl] of line.w) {
          const w = document.createElement('span');
          w.className = isEnd ? 'w end' : 'w';
          w.dataset.v = s + ':' + a;
          w.dataset.p = pos;
          if (!isEnd) { w.dataset.r = rank(s, a, pos); w.dataset.fl = fl; }
          const g = document.createElement('span');
          g.className = 'g';
          g.textContent = glyph;
          w.appendChild(g);
          row.appendChild(w);
        }
        wrap.appendChild(row);
      } else {
        const e = document.createElement('div');
        e.className = 'line';
        wrap.appendChild(e);
      }
    }
    page.appendChild(wrap);
    const num = document.createElement('div');
    num.className = 'page-num';
    num.textContent = arNum(p);
    page.appendChild(num);
    return page;
  }

  async function renderPage(p) {
    if (p < FIRST || p > LAST || rendered.has(p)) return;
    rendered.add(p);
    let lines;
    try { lines = await pageLines(p); } catch (e) { rendered.delete(p); return; }
    if (!rendered.has(p)) return;
    const pg = buildPageEl(p, lines);
    pg.style.fontFamily = `"${tajweed ? 'qcf_t' : 'qcf_p'}${p}"`;
    applySize(pg);
    slides[p].replaceChildren(pg);
    decorate(pg);
    const fam = `${tajweed ? 'qcf_t' : 'qcf_p'}${p}`;
    document.fonts.load(`20px "${fam}"`).then(() => {
      const face = [...document.fonts].find((f) => f.family === fam || f.family === `"${fam}"`);
      if (face && face.status === 'error') noFont(pg);
      else measurePage(pg);
    }).catch(() => noFont(pg));
  }
  // خط الصفحة غير محفوظ ولا يوجد إنترنت
  function noFont(pg) {
    if (pg.querySelector('.nofont')) return;
    pg.classList.add('missing');
    pg.appendChild(UI.el(`<div class="nofont"><b>هالصفحة بتحتاج إنترنت أول مرة</b><small>بعد ما تنفتح مرة وحدة بتنحفظ وبتشتغل بدون نت.</small><button class="pill">إعادة المحاولة</button></div>`));
    pg.querySelector('.nofont button').onclick = () => location.reload();
  }
  function unrender(p) {
    rendered.delete(p);
    if (slides[p]) slides[p].replaceChildren();
  }
  function ensureAround(p) {
    for (let d = -2; d <= 2; d++) renderPage(p + d);
    for (const q of [...rendered]) if (Math.abs(q - p) > 4) unrender(q);
  }

  // ================= المقاس =================
  let natEm = 16.0;     // أعرض سطر بوحدة em (يُحدَّث عند القياس)
  let fs = 20, pageW = 360;
  function fit() {
    const slide = slides[current] || book.querySelector('.slide');
    if (!slide || !slide.clientWidth) return;
    const PAD = 24;
    const inner = slide.clientWidth - 24 - PAD;
    const byWidth = (inner / natEm) * 0.94;
    const avail = slide.clientHeight - 12 - 18 - 22;
    const byHeight = avail / (15 * 1.82);
    fs = Math.floor(Math.min(byWidth, byHeight) * 10) / 10;
    pageW = Math.min(inner, (natEm * fs) / 0.94) + PAD;
    book.querySelectorAll('.page').forEach(applySize);
  }
  function applySize(pg) {
    pg.style.setProperty('--fs', fs + 'px');
    pg.style.width = pageW + 'px';
  }
  function measurePage(pg) {
    if (pg.classList.contains('opening')) return;
    let max = 0;
    pg.querySelectorAll('.line').forEach((ln) => {
      let wsum = 0;
      for (const w of ln.children) wsum += w.getBoundingClientRect().width;
      if (wsum > max) max = wsum;
    });
    const em = max / fs;
    if (em > natEm * 1.004) { natEm = em; store.set('natEm', natEm); fit(); }
  }

  // ================= التنقل =================
  let current = store.get('page', 604);
  let visible = false;
  function goTo(p, smooth) {
    p = Math.max(FIRST, Math.min(LAST, p));
    ensureAround(p);
    slides[p].scrollIntoView({ behavior: smooth ? 'smooth' : 'instant', inline: 'center', block: 'nearest' });
    setCurrent(p);
  }
  async function setCurrent(p) {
    if (p !== current) closeCard();
    current = p;
    store.set('page', p);
    ensureAround(p);
    $('curPage').textContent = arNum(p);
    $('curJuz').textContent = arNum(juzOfPage(p));
    $('btnPrev').disabled = p <= FIRST;
    $('btnNext').disabled = p >= LAST;
    try { await loadJuz(juzOfPage(p)); } catch (e) {}
    if (current === p) $('curSurah').textContent = pageSurah[p] ? 'سورة ' + NAMES[pageSurah[p]] : '';
    if (ext && current === p) extBar();
  }
  function watchScroll() {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting && e.intersectionRatio > 0.6) setCurrent(+e.target.dataset.page);
    }, { root: book, threshold: [0.6] });
    slides.forEach((s) => s && io.observe(s));
  }
  const curPageEl = () => slides[current] && slides[current].querySelector('.page');

  // ================= التجويد =================
  let tajweed = store.get('tajweed', false);
  function applyFonts() {
    book.querySelectorAll('.page').forEach((pg) => { pg.style.fontFamily = `"${tajweed ? 'qcf_t' : 'qcf_p'}${pg.dataset.page}"`; });
    $('btnTajweed').setAttribute('aria-pressed', tajweed);
  }
  async function toggleTajweed() {
    tajweed = !tajweed;
    store.set('tajweed', tajweed);
    let bad = '';
    if (tajweed) {
      UI.toast('جاري تحميل ألوان التجويد…', 1500);
      await Promise.all([current - 1, current, current + 1].filter((p) => p >= 1 && p <= 604).map((p) => document.fonts.load(`20px "qcf_t${p}"`).catch((e) => { bad = String(e && e.message || e); })));
      const face = [...document.fonts].find((f) => f.family.replace(/"/g, '') === 'qcf_t' + current);
      if (face && face.status !== 'loaded') bad = bad || face.status;
    }
    applyFonts();
    if (bad) UI.toast('ما قدرت أحمّل ألوان التجويد لهالصفحة (' + bad + '). تأكدي من الإنترنت وجرّبي مرة ثانية', 5000);
    else UI.toast(tajweed ? 'تلوين التجويد: يعمل 🎨' : 'تلوين التجويد: متوقف');
  }

  // ================= أوضاع الإخفاء =================
  let mode = store.get('mode', 'none');
  let stage = store.get('stage', 1);
  function decorate(pg) {
    // الإخفاء
    pg.querySelectorAll('.w:not(.end)').forEach((w) => {
      let hide = false;
      if (ext) hide = false;
      else if (mode === 'letter') hide = true;
      else if (mode === 'word') hide = w.dataset.p !== '1';
      else if (mode === 'fade') hide = +w.dataset.r < stage;
      w.classList.toggle('hid', hide);
      w.classList.toggle('fl', hide && mode === 'letter');
    });
    // التسميع
    pg.classList.toggle('rc-hide', !!(recite && recite.page === +pg.dataset.page && recite.phase !== 'check'));
    // تظليل الآية التي تُتلى
    pg.querySelectorAll('.w.play').forEach((w) => w.classList.remove('play'));
    if (playingKey) pg.querySelectorAll(`.w[data-v="${playingKey}"]`).forEach((w) => w.classList.add('play'));
    // علامات الأخطاء
    paintMistakes(pg);
  }
  function applyMode() {
    book.querySelectorAll('.w.rev').forEach((w) => w.classList.remove('rev', 'flash'));
    book.querySelectorAll('.page').forEach(decorate);
    $('modeChips').querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.mode === mode));
    $('fadeStage').textContent = arNum(stage);
    $('btnTalqin').disabled = mode === 'none' && !(recite && recite.phase !== 'check');
    store.set('mode', mode);
    store.set('stage', stage);
  }
  function onModeChip(m) {
    if (m === 'fade' && mode === 'fade') stage = stage >= 4 ? 1 : stage + 1;
    else if (m === 'fade') stage = 1;
    mode = m;
    applyMode();
    if (m === 'fade') UI.toast(['', 'المرحلة ١: ربع الكلمات مخفية', 'المرحلة ٢: نصف الكلمات مخفية', 'المرحلة ٣: ثلاثة أرباع الكلمات مخفية', 'المرحلة ٤: الصفحة فاضية، سمّعي من حفظك'][stage]);
  }
  function reveal(w) {
    w.classList.add('rev', 'flash');
    setTimeout(() => w.classList.remove('flash'), 1300);
  }
  let lastRevealed = null;
  function talqin() {
    const pg = curPageEl();
    if (!pg) return;
    const rc = pg.classList.contains('rc-hide');
    const sel = rc ? '.w:not(.end):not(.rev)' : '.w.hid:not(.rev)';
    let next = null;
    // نكمل من بعد آخر كلمة انكشفت، مش من أول الصفحة
    if (lastRevealed && pg.contains(lastRevealed)) {
      const all = [...pg.querySelectorAll('.w')];
      const from = all.indexOf(lastRevealed);
      next = all.slice(from + 1).find((w) => w.matches(sel)) || null;
    }
    if (!next) next = pg.querySelector(sel);
    if (!next) { UI.toast('ما في كلمات مخفية باقية بهالصفحة'); return; }
    if (rc) reciteReveal(next, 'talqin'); else { reveal(next); lastRevealed = next; }
  }
  // كشف كلمة أثناء التسميع + تسجيلها بأخطائي (بدون إزعاج)
  function reciteReveal(w, via) {
    reveal(w);
    lastRevealed = w;
    addMistake('word', w.dataset.v, +w.dataset.p, via);
    const n = (recite.revealed = (recite.revealed || 0) + 1);
    if (n === 1) UI.toast('انكشفت الكلمة وانحفظت بأخطائي. كمّلي 🌿', 2200);
  }

  // ================= علامات الأخطاء =================
  let showMarks = false;
  function paintMistakes(pg) {
    pg.querySelectorAll('.mk-word,.mk-hes,.mk-forgot').forEach((w) => w.classList.remove('mk-word', 'mk-hes', 'mk-forgot'));
    if (!showMarks && !ext && !(recite && recite.phase === 'check')) return;
    const p = +pg.dataset.page;
    for (const m of mistakeList()) {
      if (m.page !== p || m.resolved) continue;
      if (m.type === 'word') pg.querySelectorAll(`.w[data-v="${m.verse}"][data-p="${m.word}"]`).forEach((w) => w.classList.add('mk-word'));
      else pg.querySelectorAll(`.w[data-v="${m.verse}"]:not(.end)`).forEach((w) => w.classList.add(m.type === 'forgot' ? 'mk-forgot' : 'mk-hes'));
    }
  }
  const repaintMarks = () => book.querySelectorAll('.page').forEach(paintMistakes);

  // ================= بطاقة الآية =================
  let selKey = null;
  let pickWord = null; // انتظار اختيار كلمة الخطأ
  function markAyah(cls, key) {
    book.querySelectorAll('.w.' + cls).forEach((w) => w.classList.remove(cls));
    if (key) book.querySelectorAll(`.w[data-v="${key}"]`).forEach((w) => w.classList.add(cls));
  }
  function placeCard(key) {
    const card = $('tafsirCard');
    card.hidden = false;
    const pg = curPageEl();
    const words = pg ? [...pg.querySelectorAll(`.w[data-v="${key}"]`)] : [];
    if (!words.length) { card.style.top = '80px'; return; }
    const bottom = Math.max(...words.map((w) => w.getBoundingClientRect().bottom));
    const top = Math.min(...words.map((w) => w.getBoundingClientRect().top));
    const h = card.offsetHeight;
    card.style.top = (bottom + 6 + h < window.innerHeight - 8 ? bottom + 6 : Math.max(8, top - 6 - h)) + 'px';
  }
  function openTafsir(key) {
    selKey = key;
    markAyah('sel', key);
    const [s, a] = key.split(':');
    $('tcRef').textContent = `سورة ${NAMES[s]} · الآية ${arNum(a)}`;
    $('tcText').textContent = TAFSIR[key] || 'التفسير غير متوفر لهذه الآية.';
    $('tcText').hidden = false;
    $('tcActions').innerHTML = '<button class="pill" data-a="listen">▶ استمعي</button><button class="pill" data-a="repeat">كرّري هذه الآية</button>';
    placeCard(key);
  }
  function openMistakeCard(key) {
    selKey = key;
    markAyah('sel', key);
    const [s, a] = key.split(':');
    const mine = mistakeList().filter((m) => m.verse === key && !m.resolved);
    $('tcRef').textContent = `سورة ${NAMES[s]} · الآية ${arNum(a)}`;
    $('tcText').hidden = !mine.length;
    $('tcText').textContent = mine.length ? 'مسجّل: ' + mine.map((m) => TYPE_LABEL[m.type]).join('، ') : '';
    $('tcActions').innerHTML =
      '<button class="pill mk" data-a="word">خطأ بكلمة</button>' +
      '<button class="pill mk" data-a="hesitate">تردّد</button>' +
      '<button class="pill mk" data-a="forgot">نسيت الآية</button>' +
      (mine.length ? '<button class="pill" data-a="clear">مسح</button>' : '');
    placeCard(key);
  }
  function closeCard() {
    $('tafsirCard').hidden = true;
    selKey = null;
    pickWord = null;
    markAyah('sel', null);
  }
  const TYPE_LABEL = { word: 'خطأ بكلمة', hesitate: 'تردّد', forgot: 'نسيت الآية' };

  // قائمة الأخطاء المعروضة: أخطائي، أو أخطاء الطالبة بوضع المحفّظة
  const mistakeList = () => (ext ? ext.mistakes : DB.all('mistakes'));
  async function addMistake(type, key, word, via) {
    const page = ayahPage[key] || current;
    if (ext) {
      if (word && ext.mistakes.some((m) => m.verse === key && m.word === word && !m.resolved)) return;
      try { await ext.onMistake({ page, verse: key, word: word || null, type }); }
      catch (e) { UI.toast('ما انحفظ الخطأ: ' + e.message, 4000); return; }
      repaintMarks();
      UI.toast('انسجّل عند الطالبة: ' + TYPE_LABEL[type]);
      return;
    }
    const date = Plan.today();
    // ما نكرر نفس الكلمة بنفس اليوم
    if (word && DB.all('mistakes').some((m) => m.verse === key && m.word === word && m.date === date && !m.resolved)) return;
    const source = Plan.sourceOf(page, date, recite && recite.task);
    await DB.put('mistakes', { page, verse: key, word: word || null, type, date, source, via: via || 'mark', reviews: 0, resolved: false });
    repaintMarks();
    if (!via) UI.toast('انحفظ بقائمة أخطائي: ' + TYPE_LABEL[type]);
    if (window.Screens) Screens.refreshBadge();
  }
  async function onCardAction(a) {
    const key = selKey;
    if (!key) return;
    const [s, ay] = key.split(':').map(Number);
    if (a === 'listen') { closeCard(); startPlayer({ surah: s, from: ay, to: ay, repAyah: 1, repRange: 1, gap: 0 }); }
    else if (a === 'repeat') { closeCard(); P.surah = s; P.from = ay; P.to = ay; openPlayer(); }
    else if (a === 'word') {
      pickWord = key;
      $('tcText').hidden = false;
      $('tcText').textContent = 'اضغطي على الكلمة اللي غلطتي فيها';
      $('tcActions').innerHTML = '<button class="pill" data-a="cancelpick">إلغاء</button>';
    } else if (a === 'cancelpick') openMistakeCard(key);
    else if (a === 'hesitate' || a === 'forgot') { await addMistake(a, key); closeCard(); }
    else if (a === 'clear' && ext) {
      try { await ext.onClear(key); } catch (e) { UI.toast(e.message); }
      repaintMarks(); closeCard();
    }
    else if (a === 'clear') {
      for (const m of DB.all('mistakes').filter((m) => m.verse === key && !m.resolved)) await DB.remove('mistakes', m.id);
      repaintMarks(); closeCard();
      if (window.Screens) Screens.refreshBadge();
    }
  }

  function onWordTap(e) {
    const w = e.target.closest('.w');
    if (!w) { closeCard(); return; }
    const key = w.dataset.v;
    if (pickWord) {
      if (key === pickWord && !w.classList.contains('end')) { const k = pickWord; pickWord = null; addMistake('word', k, +w.dataset.p).then(closeCard); }
      else UI.toast('اختاري كلمة من نفس الآية المظللة');
      return;
    }
    if (ext) { if (selKey === key) closeCard(); else openMistakeCard(key); return; }
    if (recite && recite.phase !== 'check' && recite.page === current) {
      // أثناء التسميع: الضغط على مكان كلمة يكشفها وتنحفظ بأخطائي
      if (!w.classList.contains('end') && !w.classList.contains('rev')) reciteReveal(w, 'tap');
      return;
    }
    if (w.classList.contains('hid') && !w.classList.contains('rev')) { reveal(w); return; }
    if (recite && recite.phase === 'check') { if (selKey === key) closeCard(); else openMistakeCard(key); return; }
    if (selKey === key) closeCard(); else openTafsir(key);
  }

  // ================= الصوت والتكرار =================
  const AUDIO_CACHE = 'rafiqa-audio-husary64';
  const audioUrl = (s, a) => `https://everyayah.com/data/Husary_64kbps/${String(s).padStart(3, '0')}${String(a).padStart(3, '0')}.mp3`;
  const audio = $('audio');
  let blobUrl = null;
  let playingKey = null;
  const P = Object.assign({ surah: 114, from: 1, to: 6, repAyah: 3, repRange: 1, speed: 1, gap: 4 }, store.get('player', {}));

  function juzOfAyah(s, a) {
    for (let j = 1; j <= 30; j++) if (Q.juzVerses[j].some(([ss, a1, a2]) => ss === s && a >= a1 && a <= a2)) return j;
    return 1;
  }
  function juzAyahs(j) {
    const out = [];
    for (const [s, a1, a2] of Q.juzVerses[j]) for (let a = a1; a <= a2; a++) out.push([s, a]);
    return out;
  }
  async function srcFor(s, a) {
    const url = audioUrl(s, a);
    try {
      const hit = await (await caches.open(AUDIO_CACHE)).match(url);
      if (hit) {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        blobUrl = URL.createObjectURL(await hit.blob());
        return blobUrl;
      }
    } catch (e) {}
    return url;
  }
  function setPlaying(key) {
    playingKey = key;
    markAyah('play', key);
  }

  let run = null, paused = false;
  async function waitWhilePaused(r) { while (paused && run === r) await sleep(150); }
  async function pauseAwareSleep(ms, r) {
    let left = ms;
    while (left > 0 && run === r) { await waitWhilePaused(r); await sleep(100); left -= 100; }
  }
  function playOne(s, a, r, speed) {
    return new Promise(async (resolve) => {
      audio.src = await srcFor(s, a);
      audio.playbackRate = speed;
      const done = () => { audio.onended = audio.onerror = null; resolve(); };
      audio.onended = done;
      audio.onerror = () => { done(); if (run === r) { UI.toast('تعذّر تشغيل الصوت. تأكدي من الإنترنت أو نزّلي صوت الجزء'); stopPlayer(); } };
      r.stopCurrent = done;
      try { await audio.play(); } catch (e) { done(); if (run === r) stopPlayer(); }
    });
  }
  async function startPlayer(opts) {
    stopPlayer();
    const o = Object.assign({}, P, opts || {});
    const r = {};
    run = r; paused = false;
    setPlayingUI(true);
    for (let rr = 1; rr <= o.repRange && run === r; rr++) {
      for (let a = o.from; a <= o.to && run === r; a++) {
        const key = o.surah + ':' + a;
        setPlaying(key);
        const pg = await pageOfAyah(o.surah, a);
        if (run !== r) break;
        if (pg && pg !== current) goTo(pg, true);
        for (let k = 1; k <= o.repAyah && run === r; k++) {
          $('nowLabel').textContent = `${NAMES[o.surah]} ${arNum(a)} · ${arNum(k)}/${arNum(o.repAyah)}` + (o.repRange > 1 ? ` · مقطع ${arNum(rr)}/${arNum(o.repRange)}` : '');
          await waitWhilePaused(r);
          await playOne(o.surah, a, r, o.speed);
          if (run !== r) break;
          const last = rr === o.repRange && a === o.to && k === o.repAyah;
          if (!last) await pauseAwareSleep(o.gap === -1 ? (audio.duration || 3) / o.speed * 1000 : o.gap * 1000, r);
        }
      }
    }
    if (run === r) { stopPlayer(); UI.toast('انتهى التكرار ✓'); }
  }
  function stopPlayer() {
    const r = run;
    run = null; paused = false;
    audio.pause();
    if (r && r.stopCurrent) r.stopCurrent();
    setPlaying(null);
    setPlayingUI(false);
  }
  function togglePause() {
    if (!run) return;
    paused = !paused;
    if (paused) audio.pause(); else if (audio.src && !audio.ended && audio.currentTime > 0) audio.play().catch(() => {});
    $('icoPause').innerHTML = paused ? '<path d="M7 5l12 7-12 7z" fill="currentColor"/>' : '<path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor"/>';
  }
  function setPlayingUI(on) {
    $('btnPlayer').hidden = on;
    $('nowPlaying').hidden = !on;
    $('icoPause').innerHTML = '<path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor"/>';
  }

  // ---------- لوح التكرار ----------
  function openPlayer() {
    // اقتراح ذكي: إذا الصفحة الحالية لا تحتوي المقطع المحفوظ، نقترح أول آية في الصفحة
    const pg = curPageEl();
    if (pg && !pg.querySelector(`.w[data-v="${P.surah}:${P.from}"]`)) {
      const fw = pg.querySelector('.w');
      if (fw) {
        const [s, a] = fw.dataset.v.split(':').map(Number);
        const lastW = [...pg.querySelectorAll(`.w[data-v^="${s}:"]`)].pop();
        P.surah = s; P.from = a; P.to = lastW ? +lastW.dataset.v.split(':')[1] : a;
      }
    }
    const body = UI.el(`<div class="form">
      <label class="row"><span>السورة</span><select id="pSurah"></select></label>
      <div class="row two">
        <label><span>من الآية</span><select id="pFrom"></select></label>
        <label><span>إلى الآية</span><select id="pTo"></select></label>
      </div>
      <div class="row"><span>تكرار كل آية</span><div class="stepper" data-key="repAyah"><button data-d="-1">−</button><b></b><button data-d="1">+</button></div></div>
      <div class="row"><span>تكرار المقطع كاملاً</span><div class="stepper" data-key="repRange"><button data-d="-1">−</button><b></b><button data-d="1">+</button></div></div>
      <div class="row col"><span>السرعة</span><div class="seg" id="pSpeed">
        <button data-v="0.5">٠٫٥</button><button data-v="0.75">٠٫٧٥</button><button data-v="1">١</button><button data-v="1.25">١٫٢٥</button><button data-v="1.5">١٫٥</button></div></div>
      <div class="row col"><span>سكتة بعد كل آية (لتعيدي خلف القارئ)</span><div class="seg" id="pGap">
        <button data-v="0">بدون</button><button data-v="2">٢ث</button><button data-v="4">٤ث</button><button data-v="7">٧ث</button><button data-v="10">١٠ث</button><button data-v="-1">بطول الآية</button></div></div>
      <button class="primary" id="pStart">▶ ابدئي التكرار</button>
      <div class="audio-box" id="audioBox"></div>
    </div>`);
    for (let s = 1; s <= 114; s++) body.querySelector('#pSurah').add(new Option(`${arNum(s)}. ${NAMES[s]}`, s));
    const render = () => {
      const n = Q.counts[P.surah];
      P.from = Math.min(Math.max(1, P.from), n);
      P.to = Math.min(Math.max(P.from, P.to), n);
      body.querySelector('#pSurah').value = P.surah;
      const fill = (sel, min, val) => { sel.innerHTML = ''; for (let a = min; a <= n; a++) sel.add(new Option(arNum(a), a, false, a === val)); };
      fill(body.querySelector('#pFrom'), 1, P.from);
      fill(body.querySelector('#pTo'), P.from, P.to);
      body.querySelectorAll('.stepper').forEach((st) => { st.querySelector('b').textContent = arNum(P[st.dataset.key]); });
      body.querySelectorAll('#pSpeed button').forEach((b) => b.classList.toggle('on', +b.dataset.v === P.speed));
      body.querySelectorAll('#pGap button').forEach((b) => b.classList.toggle('on', +b.dataset.v === P.gap));
      store.set('player', P);
      renderAudioBox(body.querySelector('#audioBox'), juzOfAyah(P.surah, P.from));
    };
    body.querySelector('#pSurah').addEventListener('change', (e) => { P.surah = +e.target.value; P.from = 1; P.to = Math.min(Q.counts[P.surah], 5); render(); });
    body.querySelector('#pFrom').addEventListener('change', (e) => { P.from = +e.target.value; if (P.to < P.from) P.to = P.from; render(); });
    body.querySelector('#pTo').addEventListener('change', (e) => { P.to = +e.target.value; render(); });
    body.querySelectorAll('.stepper').forEach((st) => st.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      P[st.dataset.key] = Math.min(50, Math.max(1, P[st.dataset.key] + +b.dataset.d));
      render();
    }));
    body.querySelector('#pSpeed').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { P.speed = +b.dataset.v; audio.playbackRate = P.speed; render(); } });
    body.querySelector('#pGap').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { P.gap = +b.dataset.v; render(); } });
    body.querySelector('#pStart').addEventListener('click', () => { UI.closeSheet(); startPlayer(); });
    UI.openSheet('التكرار · الحصري مرتّل', body);
    render();
  }

  // ---------- صوت الجزء ----------
  const downloading = {};
  async function juzAudioCount(j) {
    try {
      const c = await caches.open(AUDIO_CACHE);
      const keys = new Set((await c.keys()).map((r) => r.url));
      return juzAyahs(j).filter(([s, a]) => keys.has(audioUrl(s, a))).length;
    } catch (e) { return 0; }
  }
  async function renderAudioBox(box, j) {
    if (!box) return;
    const total = juzAyahs(j).length;
    const n = await juzAudioCount(j);
    const dl = downloading[j];
    box.innerHTML = `
      <div class="ab-head"><strong>صوت الجزء ${arNum(j)} بدون إنترنت</strong><span>${dl ? `جاري التنزيل… ${arNum(dl.done)} / ${arNum(total)}` : n >= total ? 'محفوظ بالكامل ✓' : n ? `محفوظ ${arNum(n)} من ${arNum(total)}` : 'غير محفوظ'}</span></div>
      <div class="bar"><i style="width:${((dl ? dl.done : n) / total) * 100}%"></i></div>
      <div class="ab-actions">
        <button class="pill" data-a="dl" ${n >= total || dl ? 'disabled' : ''}>${n >= total ? 'محفوظ ✓' : n ? 'أكملي التنزيل' : 'تنزيل صوت الجزء'}</button>
        <button class="pill danger" data-a="del" ${n === 0 || dl ? 'disabled' : ''}>حذف الصوت</button>
      </div>
      <small>بدون تنزيل، الصوت بيشتغل من الإنترنت مباشرة. كل جزء تقريباً ٣٠–٤٥ ميغا.</small>`;
    let armed = null;
    box.onclick = async (e) => {
      const b = e.target.closest('button[data-a]'); if (!b) return;
      if (b.dataset.a === 'dl') { downloadJuzAudio(j, () => renderAudioBox(box, j)); renderAudioBox(box, j); }
      if (b.dataset.a === 'del') {
        if (!armed) { b.textContent = 'اضغطي مرة ثانية للتأكيد'; armed = setTimeout(() => { armed = null; renderAudioBox(box, j); }, 4000); return; }
        clearTimeout(armed);
        await deleteJuzAudio(j);
        renderAudioBox(box, j);
      }
    };
  }
  async function downloadJuzAudio(j, onProgress) {
    if (downloading[j]) return;
    const all = juzAyahs(j);
    // نعلن البدء فوراً حتى يتغير الزر مباشرة
    const st = downloading[j] = { done: 0, failed: 0, err: '' };
    if (onProgress) onProgress();
    UI.toast(`بدأ تنزيل صوت الجزء ${arNum(j)}… خلّي التطبيق مفتوح`);
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
    let c, todo;
    try {
      c = await caches.open(AUDIO_CACHE);
      const have = new Set((await c.keys()).map((r) => r.url));
      todo = all.filter(([s, a]) => !have.has(audioUrl(s, a)));
      st.done = all.length - todo.length;
    } catch (e) {
      delete downloading[j];
      if (onProgress) onProgress();
      if (e && e.name === 'SecurityError') UI.toast('إعدادات المتصفح مانعة الحفظ على الجوال. الصوت بيشتغل من الإنترنت، وللتنزيل لازم تسمحي بحفظ بيانات الموقع (الخطوات بتطلع لما تفتحي التطبيق)', 7000);
      else UI.toast('جوالك ما سمح بحفظ الصوت (' + (e && e.message || e) + ')', 5000);
      return;
    }
    // طلب مع مهلة: على الجوال أحياناً يعلق الطلب للأبد
    const get = async (url) => {
      const ctl = window.AbortController ? new AbortController() : null;
      const to = setTimeout(() => ctl && ctl.abort(), 20000);
      try { return await fetch(url, { mode: 'cors', signal: ctl ? ctl.signal : undefined }); } finally { clearTimeout(to); }
    };
    let i = 0, last = 0;
    const worker = async () => {
      while (i < todo.length) {
        const [s, a] = todo[i++];
        let ok = false;
        for (let t = 0; t < 3 && !ok; t++) {
          try {
            const res = await get(audioUrl(s, a));
            if (res.ok) { await c.put(audioUrl(s, a), res); ok = true; } else st.err = 'HTTP ' + res.status;
          } catch (e) { st.err = (e && (e.name === 'QuotaExceededError' ? 'المساحة على الجوال ما بتكفي' : e.message)) || String(e); await sleep(800); }
        }
        if (ok) st.done++; else st.failed++;
        if (onProgress && Date.now() - last > 700) { last = Date.now(); onProgress(); }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    delete downloading[j];
    if (onProgress) onProgress();
    UI.toast(st.failed ? `فشل تنزيل ${arNum(st.failed)} آية (${st.err}). جرّبي "أكملي التنزيل"` : `صوت الجزء ${arNum(j)} محفوظ للاستخدام بدون إنترنت ✓`, 4500);
    // خطوط صفحات الجزء بعد الصوت حتى ما يتزاحموا
    const st0 = Q.juzStart[j - 1], en = j < 30 ? Q.juzStart[j] - 1 : 604;
    const pages = []; for (let p = st0; p <= en; p++) pages.push(p);
    prefetchPages(pages);
  }
  async function deleteJuzAudio(j) {
    const c = await caches.open(AUDIO_CACHE);
    await Promise.all(juzAyahs(j).map(([s, a]) => c.delete(audioUrl(s, a))));
    UI.toast(`تم حذف صوت الجزء ${arNum(j)}`);
  }

  // ================= الفهرس =================
  function openIndex(tab = store.get('indexTab', 'surah')) {
    const body = UI.el(`<div><div class="seg tabs"><button data-t="surah">السور</button><button data-t="juz">الأجزاء</button></div><ul class="surah-list"></ul></div>`);
    const ul = body.querySelector('ul');
    const draw = (t) => {
      store.set('indexTab', t);
      body.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
      ul.innerHTML = '';
      const curS = pageSurah[current], curJ = juzOfPage(current);
      if (t === 'surah') {
        for (let s = 1; s <= 114; s++) {
          ul.appendChild(UI.el(`<li><button data-p="${Q.surahStart[s][0]}" class="${s === curS ? 'cur' : ''}"><span>${arNum(s)}. سورة ${NAMES[s]}</span><span class="num">صفحة ${arNum(Q.surahStart[s][0])}</span></button></li>`));
        }
      } else {
        for (let j = 1; j <= 30; j++) {
          const pr = Plan.juzProgress(j);
          ul.appendChild(UI.el(`<li><button data-p="${Q.juzStart[j - 1]}" class="${j === curJ ? 'cur' : ''}"><span>الجزء ${arNum(j)}</span><span class="num">${pr.done ? `محفوظ ${arNum(pr.done)}/${arNum(pr.total)} · ` : ''}صفحة ${arNum(Q.juzStart[j - 1])}</span></button></li>`));
        }
      }
      const c = ul.querySelector('.cur'); if (c) c.scrollIntoView({ block: 'center' });
    };
    body.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) draw(b.dataset.t); });
    ul.addEventListener('click', (e) => { const b = e.target.closest('button[data-p]'); if (b) { UI.closeSheet(); goTo(+b.dataset.p, false); } });
    UI.openSheet('الفهرس', body);
    draw(tab);
  }

  // ================= سمّعي لحالك =================
  let recite = null; // {page, phase: ready|recording|check, rec, chunks, url, t0, timer}
  function reciteBar() {
    if (ext) return extBar();
    const bar = $('reciteBar');
    const wasHidden = bar.hidden;
    requestAnimationFrame(() => { if (bar.hidden !== wasHidden || !recite) { fit(); goTo(current, false); } });
    if (!recite) { bar.hidden = true; document.body.classList.remove('reciting'); return; }
    document.body.classList.add('reciting');
    bar.hidden = false;
    const r = recite;
    const mmss = (s) => `${arNum(Math.floor(s / 60))}:${arNum(String(Math.floor(s % 60)).padStart(2, '0'))}`;
    if (r.phase === 'ready') {
      bar.innerHTML = `<div class="rb-text"><b>سمّعي صفحة ${arNum(r.page)} غيباً</b><small>الصفحة مخفية. سجّلي تلاوتك وبعدين قارنيها بالمصحف.</small></div>
        <button class="rb-btn rec" data-a="start">● سجّلي</button><button class="rb-x" data-a="cancel" aria-label="إلغاء">✕</button>`;
    } else if (r.phase === 'recording') {
      bar.innerHTML = `<div class="rb-text"><b class="live">● جاري التسجيل <span id="rbTime">${mmss((Date.now() - r.t0) / 1000)}</span></b><small>إذا علّقتي، اضغطي مكان الكلمة لتنكشف، أو "لقّنّي" للكلمة الجاية.</small></div>
        <button class="rb-btn" data-a="stop">⏹ خلّصت</button>`;
    } else {
      bar.innerHTML = `<div class="rb-text"><b>قارني تسجيلك بالمصحف</b><small>اضغطي على أي آية لتسجّلي خطأ أو تردد أو نسيان.</small></div>
        <button class="rb-btn ghost" data-a="play" id="rbPlay">▶ تسجيلي</button><button class="rb-btn" data-a="finish">✓ إنهاء</button>`;
    }
  }
  async function startRecite(page, opts = {}) {
    stopPlayer();
    await cancelRecite(true);
    recite = { page, phase: 'ready', task: opts.task || null };
    await openPage(page);
    reciteBar();
    applyMode();
  }
  async function reciteAction(a) {
    const r = recite;
    if (!r) return;
    if (a === 'cancel') return cancelRecite();
    if (a === 'start') {
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
      catch (e) { UI.toast('لازم تسمحي للتطبيق باستخدام المايكروفون', 3500); return; }
      r.stream = stream;
      r.chunks = [];
      r.rec = new MediaRecorder(stream);
      r.rec.ondataavailable = (e) => { if (e.data.size) r.chunks.push(e.data); };
      r.rec.start(1000);
      r.t0 = Date.now();
      r.phase = 'recording';
      r.timer = setInterval(() => { const el = $('rbTime'); if (el) el.textContent = `${arNum(Math.floor((Date.now() - r.t0) / 60000))}:${arNum(String(Math.floor((Date.now() - r.t0) / 1000) % 60).padStart(2, '0'))}`; }, 500);
      reciteBar();
      $('btnTalqin').disabled = false;
    } else if (a === 'stop') {
      clearInterval(r.timer);
      await new Promise((res) => { r.rec.onstop = res; r.rec.stop(); });
      r.stream.getTracks().forEach((t) => t.stop());
      r.url = URL.createObjectURL(new Blob(r.chunks, { type: r.rec.mimeType }));
      r.phase = 'check';
      $('recAudio').src = r.url;
      reciteBar();
      applyMode();
    } else if (a === 'play') {
      const ra = $('recAudio');
      if (ra.paused) { ra.play(); $('rbPlay').textContent = '⏸ إيقاف'; ra.onended = () => { const b = $('rbPlay'); if (b) b.textContent = '▶ تسجيلي'; }; }
      else { ra.pause(); $('rbPlay').textContent = '▶ تسجيلي'; }
    } else if (a === 'finish') {
      const page = r.page;
      const mistakesNow = DB.all('mistakes').filter((m) => m.page === page && m.date === Plan.today() && !m.resolved).length;
      if (Plan.recitePages().includes(page)) await Plan.check('rec:' + page, true);
      await cancelRecite(true);
      UI.toast(mistakesNow ? `انحفظ ${arNum(mistakesNow)} ملاحظة بقائمة أخطائي` : 'ما شاء الله! تسميع بدون أخطاء 🌿', 3200);
      if (window.Screens) Screens.afterTaskChange();
    }
  }
  async function cancelRecite(silent) {
    const r = recite;
    if (!r) return;
    clearInterval(r.timer);
    try { if (r.rec && r.rec.state !== 'inactive') r.rec.stop(); } catch (e) {}
    if (r.stream) r.stream.getTracks().forEach((t) => t.stop());
    $('recAudio').pause();
    if (r.url) URL.revokeObjectURL(r.url);
    recite = null;
    closeCard();
    reciteBar();
    applyMode();
    if (!silent) UI.toast('تم إلغاء التسميع');
  }

  // ================= وضع المحفّظة: تسميع مباشر / سرد / تصحيح تسجيل =================
  // opts: {title, pages[], mistakes[], grade(bool), audioUrl, onMistake(m), onClear(key), onResult(page,res), onDone(results, ended)}
  let ext = null;
  async function startReview(opts) {
    stopPlayer();
    await cancelRecite(true);
    ext = Object.assign({ idx: 0, results: {}, mistakes: [], grade: true }, opts);
    if (ext.audioUrl) { $('recAudio').src = ext.audioUrl; }
    document.body.classList.add('reciting');
    await openPage(ext.pages[0]);
    extBar();
    applyMode();
  }
  function extBar() {
    const bar = $('reciteBar');
    const r = ext;
    const wasHidden = bar.hidden;
    bar.hidden = false;
    if (wasHidden) requestAnimationFrame(() => { fit(); goTo(current, false); });
    const i = r.pages.indexOf(current);
    const pos = i >= 0 ? `${arNum(i + 1)}/${arNum(r.pages.length)}` : '';
    const res = r.results[current];
    const nMis = r.mistakes.filter((m) => m.page === current && !m.resolved).length;
    bar.innerHTML = `<div class="rb-text"><b>${UI.esc(r.title)} · صفحة ${arNum(current)} ${pos ? `(${pos})` : ''}</b>
      <small>${res ? (res === 'mutqin' ? 'متقنة ✓' : 'إعادة ↺') + ' · ' : ''}${nMis ? `${arNum(nMis)} ملاحظة · ` : ''}اضغطي على الآية لتسجّلي خطأ</small></div>
      ${r.audioUrl ? '<button class="rb-btn ghost" data-x="play" id="xPlay">▶</button>' : ''}
      ${r.grade ? `<button class="rb-btn ok ${res === 'mutqin' ? 'on' : ''}" data-x="mutqin">متقن</button><button class="rb-btn redo ${res === 'iada' ? 'on' : ''}" data-x="iada">إعادة</button>`
        : `<button class="rb-btn ghost" data-x="next">التالية ←</button>`}
      <button class="rb-btn" data-x="done">إنهاء</button>`;
  }
  async function extAction(a) {
    const r = ext; if (!r) return;
    if (a === 'play') {
      const ra = $('recAudio');
      if (ra.paused) { ra.play(); $('xPlay').textContent = '⏸'; ra.onended = () => { const b = $('xPlay'); if (b) b.textContent = '▶'; }; }
      else { ra.pause(); $('xPlay').textContent = '▶'; }
      return;
    }
    if (a === 'mutqin' || a === 'iada') {
      r.results[current] = a;
      try { if (r.onResult) await r.onResult(current, a); } catch (e) { UI.toast(e.message); }
      const i = r.pages.indexOf(current);
      if (i >= 0 && i < r.pages.length - 1) goTo(r.pages[i + 1], true);
      else extBar();
      return;
    }
    if (a === 'next') {
      const i = r.pages.indexOf(current);
      if (i >= 0 && i < r.pages.length - 1) goTo(r.pages[i + 1], true); else goTo(current + 1, true);
      return;
    }
    if (a === 'done') endReview(true);
  }
  function endReview(byUser) {
    const r = ext;
    if (!r) return;
    ext = null;
    $('recAudio').pause();
    document.body.classList.remove('reciting');
    closeCard();
    $('reciteBar').hidden = true;
    requestAnimationFrame(() => { fit(); goTo(current, false); });
    applyMode();
    if (r.onDone) r.onDone(r.results, byUser);
  }
  // كلمات آية (للاختبار "أكملي من قوله تعالى")
  async function ayahWords(key) {
    const [s, a] = key.split(':').map(Number);
    const p = await pageOfAyah(s, a);
    const lines = await pageLines(p);
    const words = [];
    for (const ln of lines) if (ln.w) for (const w of ln.w) if (w[1] === s && w[2] === a) words.push(w);
    return { page: p, words };
  }
  // آيات صفحة (للاختيار العشوائي)
  async function pageAyahs(p) {
    const lines = await pageLines(p);
    const keys = [];
    for (const ln of lines) if (ln.w) for (const w of ln.w) { const k = w[1] + ':' + w[2]; if (!keys.includes(k)) keys.push(k); }
    return keys;
  }

  // ================= فتح المصحف من الشاشات الأخرى =================
  async function openPage(p, opts = {}) {
    if (opts.marks !== undefined) showMarks = opts.marks;
    if (window.Screens) Screens.go('mushaf', true);
    await loadJuz(juzOfPage(p)).catch(() => {});
    requestAnimationFrame(() => { fit(); goTo(p, false); repaintMarks(); });
  }
  function onShow() {
    visible = true;
    requestAnimationFrame(() => { fit(); goTo(current, false); });
  }
  function onHide() {
    visible = false;
    closeCard();
    showMarks = false;
    repaintMarks();
  }

  // ================= التشغيل =================
  let inited = false;
  function init() {
    if (inited) return;
    inited = true;
    natEm = store.get('natEm', 16.0);
    installFonts();
    buildSlides();
    applyFonts();
    $('modeChips').querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.mode === mode));
    $('fadeStage').textContent = arNum(stage);
    $('btnTalqin').disabled = mode === 'none';
    watchScroll();

    window.addEventListener('resize', () => { if (visible) { fit(); goTo(current, false); } closeCard(); });
    book.addEventListener('scroll', () => { if (!$('tafsirCard').hidden && !pickWord) closeCard(); }, { passive: true });
    book.addEventListener('click', onWordTap);
    $('btnNext').addEventListener('click', () => goTo(current + 1, true));
    $('btnPrev').addEventListener('click', () => goTo(current - 1, true));
    document.addEventListener('keydown', (e) => {
      if (!visible || e.target.closest('select,input,textarea')) return;
      if (e.key === 'ArrowLeft') goTo(current + 1, true);
      else if (e.key === 'ArrowRight') goTo(current - 1, true);
    });
    $('btnIndex').addEventListener('click', () => openIndex());
    $('btnTajweed').addEventListener('click', toggleTajweed);
    $('modeChips').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c) onModeChip(c.dataset.mode); });
    $('btnTalqin').addEventListener('click', talqin);
    $('btnPlayer').addEventListener('click', openPlayer);
    $('nowLabel').addEventListener('click', openPlayer);
    $('btnPause').addEventListener('click', togglePause);
    $('btnStop').addEventListener('click', stopPlayer);
    $('btnRecite').addEventListener('click', () => startRecite(current));
    $('reciteBar').addEventListener('click', (e) => {
      const x = e.target.closest('[data-x]'); if (x) { extAction(x.dataset.x); return; }
      const b = e.target.closest('[data-a]'); if (b) reciteAction(b.dataset.a);
    });
    $('tcClose').addEventListener('click', closeCard);
    $('tcActions').addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) onCardAction(b.dataset.a); });
    $('sheet').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) UI.closeSheet(); });

    loadJuz(juzOfPage(current)).catch(() => {});
    if (tajweed) setTimeout(() => prefetchPages([current - 1, current, current + 1].filter((p) => p >= 1 && p <= 604)), 2000);
  }

  window.Mushaf = {
    init, onShow, onHide, openPage, startRecite, cancelRecite, prefetchPages, loadJuz,
    juzAyahs, juzAudioCount, downloadJuzAudio, deleteJuzAudio, renderAudioBox, juzOfPage,
    startReview, endReview, ayahWords, pageAyahs, repaintMarks,
    get current() { return current; }, get reciting() { return !!recite; }, get reviewing() { return !!ext; }
  };
})();
