/* رفيقة الحفظ — المرحلة الأولى: مصحف جزء عمّ + تجويد + تفسير + تكرار + إخفاء */
(function () {
  'use strict';

  const FIRST = 582, LAST = 604;
  const M = window.MUSHAF;
  const TAFSIR = window.TAFSIR || {};
  const COUNTS = window.AYAH_COUNTS || {};

  const SURAHS = {
    78: 'النبأ', 79: 'النازعات', 80: 'عبس', 81: 'التكوير', 82: 'الانفطار', 83: 'المطففين',
    84: 'الانشقاق', 85: 'البروج', 86: 'الطارق', 87: 'الأعلى', 88: 'الغاشية', 89: 'الفجر',
    90: 'البلد', 91: 'الشمس', 92: 'الليل', 93: 'الضحى', 94: 'الشرح', 95: 'التين',
    96: 'العلق', 97: 'القدر', 98: 'البينة', 99: 'الزلزلة', 100: 'العاديات', 101: 'القارعة',
    102: 'التكاثر', 103: 'العصر', 104: 'الهمزة', 105: 'الفيل', 106: 'قريش', 107: 'الماعون',
    108: 'الكوثر', 109: 'الكافرون', 110: 'النصر', 111: 'المسد', 112: 'الإخلاص', 113: 'الفلق', 114: 'الناس'
  };

  const $ = (id) => document.getElementById(id);
  const book = $('book');
  const arNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- حفظ الإعدادات ----------
  const store = {
    get(k, def) { try { const v = localStorage.getItem('rafiqa.' + k); return v === null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem('rafiqa.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  // ---------- الخطوط ----------
  function installFonts() {
    let css = '@font-face{font-family:"qcf_p1";src:url(fonts/p1.woff2) format("woff2");font-display:block}\n' +
              '@font-face{font-family:"sura_names";src:url(fonts/sura_names.woff2) format("woff2");font-display:block}\n' +
              '@font-face{font-family:"hafs";src:url(fonts/hafs.woff2) format("woff2");font-display:swap}\n';
    for (let p = FIRST; p <= LAST; p++) {
      css += `@font-face{font-family:"qcf_p${p}";src:url(fonts/p${p}.woff2) format("woff2");font-display:block}\n`;
      css += `@font-face{font-family:"qcf_t${p}";src:url(fonts/t${p}.woff2) format("woff2");font-display:block}\n`;
    }
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
  }

  // ---------- أول حرف من الكلمة ----------
  const MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭ]/;
  const NON_JOIN = 'اأإآٱدذرزوؤءة';
  function firstLetter(t) {
    if (!t) return '';
    const ch = [...t];
    let out = ch[0];
    let i = 1;
    while (i < ch.length && MARKS.test(ch[i])) out += ch[i++];
    const hasMore = ch.slice(i).some((c) => !MARKS.test(c));
    return out + (hasMore && !NON_JOIN.includes(ch[0]) ? 'ـ' : '');
  }

  // رتبة ثابتة لكل كلمة (٠-٣) للإخفاء التدريجي
  function rank(s, a, pos) {
    let h = (s * 73856093) ^ (a * 19349663) ^ (pos * 83492791);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    return ((h ^ (h >>> 16)) >>> 0) % 4;
  }

  // ---------- بناء الصفحات ----------
  const surahStartPage = {};
  const pageSurah = {};
  const ayahPage = {}; // "s:a" -> الصفحة التي تبدأ فيها الآية

  function buildPage(p) {
    const slide = document.createElement('section');
    slide.className = 'slide';
    slide.dataset.page = p;

    const page = document.createElement('div');
    page.className = 'page';
    page.dataset.page = p;

    for (const line of M.pages[p]) {
      if (!line) {
        const empty = document.createElement('div');
        empty.className = 'line';
        page.appendChild(empty);
      } else if (line.s) {
        if (!(line.s in surahStartPage)) surahStartPage[line.s] = p;
        const h = document.createElement('div');
        h.className = 'sura-head';
        h.dataset.surah = line.s;
        // خط أسماء السور: "surah" = كلمة سورة، و"078" = اسم السورة. نضعهما منفصلين ليأتيا بالترتيب الصحيح
        for (const txt of ['surah', String(line.s).padStart(3, '0')]) {
          const sn = document.createElement('span');
          sn.className = 'sn';
          sn.textContent = txt;
          h.appendChild(sn);
        }
        page.appendChild(h);
      } else if (line.b) {
        const b = document.createElement('div');
        b.className = 'bsml';
        b.textContent = M.bsml;
        page.appendChild(b);
      } else {
        const row = document.createElement('div');
        row.className = 'line';
        for (const [glyph, s, a, pos, isEnd, txt] of line.w) {
          const key = s + ':' + a;
          if (!(key in ayahPage)) ayahPage[key] = p;
          const w = document.createElement('span');
          w.className = isEnd ? 'w end' : 'w';
          w.dataset.v = key;
          w.dataset.p = pos;
          if (!isEnd) {
            w.dataset.r = rank(s, a, pos);
            w.dataset.fl = firstLetter(txt);
          }
          const g = document.createElement('span');
          g.className = 'g';
          g.textContent = glyph;
          w.appendChild(g);
          row.appendChild(w);
        }
        page.appendChild(row);
      }
    }

    const first = M.pages[p][0];
    pageSurah[p] = first.s || first.b || first.w[0][1];

    const num = document.createElement('div');
    num.className = 'page-num';
    num.textContent = arNum(p);
    page.appendChild(num);

    slide.appendChild(page);
    return slide;
  }

  function buildBook() {
    const frag = document.createDocumentFragment();
    for (let p = FIRST; p <= LAST; p++) frag.appendChild(buildPage(p));
    book.appendChild(frag);
  }

  // ---------- مقاس الخط حسب الشاشة ----------
  let naturalMax = 0; // أعرض سطر عند مقاس 100px
  function measure() {
    book.querySelectorAll('.page').forEach((pg) => pg.style.setProperty('--fs', '100px'));
    let max = 0;
    book.querySelectorAll('.line').forEach((ln) => {
      let wsum = 0;
      for (const w of ln.children) wsum += w.getBoundingClientRect().width;
      if (wsum > max) max = wsum;
    });
    naturalMax = max;
  }
  function fit() {
    const slide = book.querySelector('.slide');
    if (!slide || !naturalMax) return;
    const PAD = 24;
    const inner = slide.clientWidth - 24 - PAD;
    const byWidth = (inner / naturalMax) * 100 * 0.94;
    const avail = slide.clientHeight - 12 - 18 - 22;
    const byHeight = avail / (15 * 1.82);
    const fs = Math.floor(Math.min(byWidth, byHeight) * 10) / 10;
    const width = Math.min(inner, (naturalMax * fs) / 100 / 0.94) + PAD;
    book.querySelectorAll('.page').forEach((p) => {
      p.style.setProperty('--fs', fs + 'px');
      p.style.width = width + 'px';
    });
  }

  // ---------- التجويد ----------
  let tajweed = store.get('tajweed', false);
  function applyFonts() {
    book.querySelectorAll('.page').forEach((pg) => {
      pg.style.fontFamily = `"${tajweed ? 'qcf_t' : 'qcf_p'}${pg.dataset.page}"`;
    });
    $('btnTajweed').setAttribute('aria-pressed', tajweed);
  }
  async function toggleTajweed() {
    tajweed = !tajweed;
    store.set('tajweed', tajweed);
    if (tajweed) {
      // تحميل خطوط الصفحة الحالية وما حولها أولاً لتجنّب الوميض
      const near = [current, current - 1, current + 1].filter((p) => p >= FIRST && p <= LAST);
      await Promise.all(near.map((p) => document.fonts.load(`20px "qcf_t${p}"`).catch(() => {})));
    }
    applyFonts();
    toast(tajweed ? 'تلوين التجويد: يعمل' : 'تلوين التجويد: متوقف');
  }

  // ---------- التنقل ----------
  let current = FIRST;
  function goTo(p, smooth) {
    p = Math.max(FIRST, Math.min(LAST, p));
    const el = book.querySelector(`.slide[data-page="${p}"]`);
    if (el) el.scrollIntoView({ behavior: smooth ? 'smooth' : 'instant', inline: 'center', block: 'nearest' });
    setCurrent(p);
  }
  function setCurrent(p) {
    if (p !== current) closeTafsir();
    current = p;
    $('curPage').textContent = arNum(p);
    $('curSurah').textContent = 'سورة ' + SURAHS[pageSurah[p]];
    $('btnPrev').disabled = p <= FIRST;
    $('btnNext').disabled = p >= LAST;
    store.set('page', p);
  }
  function watchScroll() {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting && e.intersectionRatio > 0.6) setCurrent(+e.target.dataset.page);
    }, { root: book, threshold: [0.6] });
    book.querySelectorAll('.slide').forEach((s) => io.observe(s));
  }
  const curPageEl = () => book.querySelector(`.page[data-page="${current}"]`);

  // ---------- أوضاع الإخفاء ----------
  let mode = store.get('mode', 'none');   // none | letter | word | fade
  let stage = store.get('stage', 1);      // ١-٤ للإخفاء التدريجي

  function applyMode() {
    book.querySelectorAll('.w.rev').forEach((w) => w.classList.remove('rev', 'flash'));
    book.querySelectorAll('.w:not(.end)').forEach((w) => {
      let hide = false;
      if (mode === 'letter') hide = true;
      else if (mode === 'word') hide = w.dataset.p !== '1';
      else if (mode === 'fade') hide = +w.dataset.r < stage;
      w.classList.toggle('hid', hide);
      w.classList.toggle('fl', hide && mode === 'letter');
    });
    $('modeChips').querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.mode === mode));
    $('fadeStage').textContent = arNum(stage);
    $('btnTalqin').disabled = mode === 'none';
    store.set('mode', mode);
    store.set('stage', stage);
  }
  function onModeChip(m) {
    if (m === 'fade' && mode === 'fade') stage = stage >= 4 ? 1 : stage + 1;
    else if (m === 'fade') stage = 1;
    mode = m;
    applyMode();
    if (m === 'fade') toast(['', 'المرحلة ١: ربع الكلمات مخفية', 'المرحلة ٢: نصف الكلمات مخفية', 'المرحلة ٣: ثلاثة أرباع الكلمات مخفية', 'المرحلة ٤: الصفحة فاضية، سمّع من حفظك'][stage]);
  }
  function reveal(w) {
    w.classList.add('rev', 'flash');
    setTimeout(() => w.classList.remove('flash'), 1300);
  }
  // لقّنّي: يكشف الكلمة المخفية التالية في الصفحة الحالية
  function talqin() {
    const pg = curPageEl();
    const next = pg && pg.querySelector('.w.hid:not(.rev)');
    if (next) reveal(next);
    else toast('ما في كلمات مخفية باقية بهالصفحة');
  }

  // ---------- التفسير ----------
  let selKey = null;
  function markAyah(cls, key) {
    book.querySelectorAll('.w.' + cls).forEach((w) => w.classList.remove(cls));
    if (key) book.querySelectorAll(`.w[data-v="${key}"]`).forEach((w) => w.classList.add(cls));
  }
  function openTafsir(key) {
    selKey = key;
    markAyah('sel', key);
    const [s, a] = key.split(':');
    $('tcRef').textContent = `سورة ${SURAHS[s]} · الآية ${arNum(a)}`;
    $('tcText').textContent = TAFSIR[key] || 'التفسير غير متوفر لهذه الآية.';
    const card = $('tafsirCard');
    card.hidden = false;
    // نضع البطاقة تحت الآية، وإذا ما في مكان نضعها فوقها
    const words = [...curPageEl().querySelectorAll(`.w[data-v="${key}"]`)];
    const bottom = Math.max(...words.map((w) => w.getBoundingClientRect().bottom));
    const top = Math.min(...words.map((w) => w.getBoundingClientRect().top));
    const h = card.offsetHeight;
    const y = bottom + 6 + h < window.innerHeight - 8 ? bottom + 6 : Math.max(8, top - 6 - h);
    card.style.top = y + 'px';
  }
  function closeTafsir() {
    $('tafsirCard').hidden = true;
    selKey = null;
    markAyah('sel', null);
  }
  function onWordTap(e) {
    const w = e.target.closest('.w');
    if (!w) { closeTafsir(); return; }
    if (w.classList.contains('hid') && !w.classList.contains('rev')) { reveal(w); return; }
    const key = w.dataset.v;
    if (selKey === key) closeTafsir(); else openTafsir(key);
  }

  // ---------- الصوت والتكرار ----------
  const AUDIO_CACHE = 'rafiqa-audio-husary64';
  const audioUrl = (s, a) => `https://everyayah.com/data/Husary_64kbps/${String(s).padStart(3, '0')}${String(a).padStart(3, '0')}.mp3`;
  const audio = $('audio');
  let blobUrl = null;

  const P = Object.assign({ surah: 78, from: 1, to: 5, repAyah: 3, repRange: 1, speed: 1, gap: 4 }, store.get('player', {}));
  const LIMITS = { repAyah: [1, 50], repRange: [1, 50] };

  async function srcFor(s, a) {
    const url = audioUrl(s, a);
    try {
      const c = await caches.open(AUDIO_CACHE);
      const hit = await c.match(url);
      if (hit) {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        blobUrl = URL.createObjectURL(await hit.blob());
        return blobUrl;
      }
    } catch (e) {}
    return url;
  }

  let run = null; // جلسة التشغيل الحالية
  let paused = false;

  async function waitWhilePaused(r) { while (paused && run === r) await sleep(150); }
  async function pauseAwareSleep(ms, r) {
    let left = ms;
    while (left > 0 && run === r) {
      await waitWhilePaused(r);
      await sleep(100);
      left -= 100;
    }
  }
  function playOne(s, a, r) {
    return new Promise(async (resolve) => {
      audio.src = await srcFor(s, a);
      audio.playbackRate = P.speed;
      const done = () => { audio.onended = audio.onerror = null; resolve(); };
      audio.onended = done;
      audio.onerror = () => {
        done();
        if (run === r) { toast('تعذّر تشغيل الصوت. تأكد من الإنترنت أو نزّل صوت الجزء'); stopPlayer(); }
      };
      r.stopCurrent = done;
      try { await audio.play(); } catch (e) { done(); if (run === r) stopPlayer(); }
    });
  }

  async function startPlayer(opts) {
    stopPlayer();
    const o = Object.assign({}, P, opts || {});
    const r = {};
    run = r;
    paused = false;
    setPlayingUI(true);
    for (let rr = 1; rr <= o.repRange && run === r; rr++) {
      for (let a = o.from; a <= o.to && run === r; a++) {
        const key = o.surah + ':' + a;
        markAyah('play', key);
        if (ayahPage[key] && ayahPage[key] !== current) goTo(ayahPage[key], true);
        for (let k = 1; k <= o.repAyah && run === r; k++) {
          $('nowLabel').textContent = `${SURAHS[o.surah]} ${arNum(a)} · ${arNum(k)}/${arNum(o.repAyah)}` + (o.repRange > 1 ? ` · مقطع ${arNum(rr)}/${arNum(o.repRange)}` : '');
          await waitWhilePaused(r);
          await playOne(o.surah, a, r);
          if (run !== r) break;
          const last = rr === o.repRange && a === o.to && k === o.repAyah;
          if (!last) {
            const gap = o.gap === -1 ? (audio.duration || 3) / o.speed * 1000 : o.gap * 1000;
            await pauseAwareSleep(gap, r);
          }
        }
      }
    }
    if (run === r) { stopPlayer(); toast('انتهى التكرار ✓'); }
  }
  function stopPlayer() {
    const r = run;
    run = null;
    paused = false;
    audio.pause();
    if (r && r.stopCurrent) r.stopCurrent();
    markAyah('play', null);
    setPlayingUI(false);
  }
  function togglePause() {
    if (!run) return;
    paused = !paused;
    if (paused) audio.pause(); else if (audio.src && !audio.ended && audio.currentTime > 0) audio.play().catch(() => {});
    $('icoPause').innerHTML = paused
      ? '<path d="M7 5l12 7-12 7z" fill="currentColor"/>'
      : '<path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor"/>';
  }
  function setPlayingUI(on) {
    $('btnPlayer').hidden = on;
    $('nowPlaying').hidden = !on;
    $('icoPause').innerHTML = '<path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor"/>';
  }

  // نموذج إعدادات التكرار
  function fillAyahSelects() {
    const n = COUNTS[P.surah] || 1;
    P.from = Math.min(Math.max(1, P.from), n);
    P.to = Math.min(Math.max(P.from, P.to), n);
    const opts = (sel, min, val) => {
      sel.innerHTML = '';
      for (let a = min; a <= n; a++) sel.add(new Option(arNum(a), a, false, a === val));
    };
    opts($('pFrom'), 1, P.from);
    opts($('pTo'), P.from, P.to);
  }
  function renderPlayerForm() {
    $('pSurah').value = P.surah;
    fillAyahSelects();
    document.querySelectorAll('.stepper').forEach((st) => { st.querySelector('b').textContent = arNum(P[st.dataset.key]); });
    $('pSpeed').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.v === P.speed));
    $('pGap').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.v === P.gap));
    store.set('player', P);
  }
  function initPlayerForm() {
    for (let s = 78; s <= 114; s++) $('pSurah').add(new Option(`${arNum(s)}. ${SURAHS[s]}`, s));
    $('pSurah').addEventListener('change', (e) => { P.surah = +e.target.value; P.from = 1; P.to = COUNTS[P.surah]; renderPlayerForm(); });
    $('pFrom').addEventListener('change', (e) => { P.from = +e.target.value; if (P.to < P.from) P.to = P.from; renderPlayerForm(); });
    $('pTo').addEventListener('change', (e) => { P.to = +e.target.value; renderPlayerForm(); });
    document.querySelectorAll('.stepper').forEach((st) => st.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const k = st.dataset.key, [lo, hi] = LIMITS[k];
      P[k] = Math.min(hi, Math.max(lo, P[k] + +b.dataset.d));
      renderPlayerForm();
    }));
    $('pSpeed').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { P.speed = +b.dataset.v; audio.playbackRate = P.speed; renderPlayerForm(); } });
    $('pGap').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { P.gap = +b.dataset.v; renderPlayerForm(); } });
    $('pStart').addEventListener('click', () => { closeSheet('playerSheet'); startPlayer(); });
  }
  function openPlayer() {
    // اقتراح: السورة الظاهرة في الصفحة الحالية إذا تغيّرت الصفحة
    if (ayahPage[P.surah + ':' + P.from] !== current) {
      const firstWord = curPageEl().querySelector('.w');
      if (firstWord) {
        const [s, a] = firstWord.dataset.v.split(':').map(Number);
        if (s !== P.surah || a > P.to || a < P.from) { P.surah = s; P.from = a; P.to = Math.min(COUNTS[s], a + 4); }
      }
    }
    renderPlayerForm();
    openSheet('playerSheet');
    refreshAudioStatus();
  }

  // ---------- تنزيل صوت الجزء ----------
  const ALL_AYAHS = [];
  for (let s = 78; s <= 114; s++) for (let a = 1; a <= (COUNTS[s] || 0); a++) ALL_AYAHS.push([s, a]);
  let downloading = false;

  async function refreshAudioStatus() {
    let n = 0;
    try { n = (await (await caches.open(AUDIO_CACHE)).keys()).length; } catch (e) {}
    const total = ALL_AYAHS.length;
    $('abBar').style.width = (n / total * 100) + '%';
    if (!downloading) {
      $('abStatus').textContent = n >= total ? 'محفوظ بالكامل ✓' : n ? `محفوظ ${arNum(n)} من ${arNum(total)}` : 'غير محفوظ';
      $('abDownload').textContent = n >= total ? 'محفوظ ✓' : n ? 'أكمل التنزيل' : 'تنزيل صوت الجزء (~٤٠ ميغا)';
      $('abDownload').disabled = n >= total;
      $('abDelete').disabled = n === 0;
    }
    return n;
  }
  async function downloadAudio() {
    if (downloading) return;
    downloading = true;
    $('abDownload').disabled = true;
    $('abDelete').disabled = true;
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
    const c = await caches.open(AUDIO_CACHE);
    const have = new Set((await c.keys()).map((r) => r.url));
    const todo = ALL_AYAHS.filter(([s, a]) => !have.has(audioUrl(s, a)));
    let done = ALL_AYAHS.length - todo.length, failed = 0;
    const total = ALL_AYAHS.length;
    const show = () => {
      $('abStatus').textContent = `جاري التنزيل… ${arNum(done)} / ${arNum(total)}`;
      $('abBar').style.width = (done / total * 100) + '%';
    };
    show();
    let i = 0;
    async function worker() {
      while (i < todo.length) {
        const [s, a] = todo[i++];
        const url = audioUrl(s, a);
        let ok = false;
        for (let t = 0; t < 3 && !ok; t++) {
          try {
            const res = await fetch(url, { mode: 'cors' });
            if (res.ok) { await c.put(url, res); ok = true; }
          } catch (e) { await sleep(800); }
        }
        if (ok) done++; else failed++;
        show();
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    downloading = false;
    await refreshAudioStatus();
    toast(failed ? `تنزّل ${arNum(done)} وفشل ${arNum(failed)}. اضغط "أكمل التنزيل" لإعادة المحاولة` : 'صوت الجزء محفوظ للاستخدام بدون إنترنت ✓');
  }
  let deleteArmed = null;
  async function deleteAudio() {
    const btn = $('abDelete');
    // ضغطة أولى للتنبيه، وضغطة ثانية خلال ٤ ثواني للحذف
    if (!deleteArmed) {
      btn.textContent = 'اضغط مرة ثانية للتأكيد';
      deleteArmed = setTimeout(() => { deleteArmed = null; btn.textContent = 'حذف الصوت'; }, 4000);
      return;
    }
    clearTimeout(deleteArmed);
    deleteArmed = null;
    btn.textContent = 'حذف الصوت';
    await caches.delete(AUDIO_CACHE);
    await refreshAudioStatus();
    toast('تم حذف الصوت');
  }

  // ---------- الفهرس والألواح ----------
  function buildIndex() {
    const ul = $('surahList');
    for (let s = 78; s <= 114; s++) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.innerHTML = `<span>${arNum(s)}. سورة ${SURAHS[s]}</span><span class="num">صفحة ${arNum(surahStartPage[s])}</span>`;
      b.addEventListener('click', () => { closeSheet('indexSheet'); goTo(surahStartPage[s], false); });
      li.appendChild(b);
      ul.appendChild(li);
    }
  }
  function openIndex() {
    openSheet('indexSheet');
    const cur = pageSurah[current];
    $('surahList').querySelectorAll('button').forEach((b, i) => b.classList.toggle('cur', i + 78 === cur));
  }
  function openSheet(id) { closeTafsir(); $(id).hidden = false; }
  function closeSheet(id) { $(id).hidden = true; }

  // ---------- رسالة قصيرة ----------
  let toastT;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // ---------- العمل بدون إنترنت ----------
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('sw.js').then(() => {
      if (!navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready.then(() => toast('المصحف جاهز للعمل بدون إنترنت ✓'));
      }
    }).catch(() => {});
  }

  // ---------- التشغيل ----------
  async function start() {
    installFonts();
    buildBook();
    buildIndex();
    initPlayerForm();

    const fams = ['qcf_p1', 'sura_names', 'hafs'];
    for (let p = FIRST; p <= LAST; p++) fams.push('qcf_p' + p);
    await Promise.all(fams.map((f) => document.fonts.load(`20px "${f}"`).catch(() => {})));

    // إذا لم يعمل خط أسماء السور، نكتب الاسم بخط عادي
    if (!document.fonts.check('20px "sura_names"')) {
      book.querySelectorAll('.sura-head').forEach((h) => {
        h.innerHTML = `<span class="sn-fallback">سورة ${SURAHS[h.dataset.surah]}</span>`;
      });
    }

    applyFonts();
    measure();
    fit();
    applyMode();
    goTo(store.get('page', FIRST), false);
    watchScroll();

    window.addEventListener('resize', () => { fit(); goTo(current, false); closeTafsir(); });
    book.addEventListener('scroll', () => { if (!$('tafsirCard').hidden) closeTafsir(); }, { passive: true });
    book.addEventListener('click', onWordTap);
    $('btnNext').addEventListener('click', () => goTo(current + 1, true));
    $('btnPrev').addEventListener('click', () => goTo(current - 1, true));
    document.addEventListener('keydown', (e) => {
      if (e.target.closest('select')) return;
      if (e.key === 'ArrowLeft') goTo(current + 1, true);
      else if (e.key === 'ArrowRight') goTo(current - 1, true);
    });
    $('btnIndex').addEventListener('click', openIndex);
    $('btnTajweed').addEventListener('click', toggleTajweed);
    $('modeChips').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c) onModeChip(c.dataset.mode); });
    $('btnTalqin').addEventListener('click', talqin);
    $('btnPlayer').addEventListener('click', openPlayer);
    $('nowLabel').addEventListener('click', openPlayer);
    $('btnPause').addEventListener('click', togglePause);
    $('btnStop').addEventListener('click', stopPlayer);
    $('tcClose').addEventListener('click', closeTafsir);
    $('tcPlay').addEventListener('click', () => {
      const [s, a] = selKey.split(':').map(Number);
      closeTafsir();
      startPlayer({ surah: s, from: a, to: a, repAyah: 1, repRange: 1, gap: 0 });
    });
    $('tcRepeat').addEventListener('click', () => {
      const [s, a] = selKey.split(':').map(Number);
      P.surah = s; P.from = a; P.to = a;
      closeTafsir();
      renderPlayerForm();
      openSheet('playerSheet');
      refreshAudioStatus();
    });
    $('abDownload').addEventListener('click', downloadAudio);
    $('abDelete').addEventListener('click', deleteAudio);
    document.querySelectorAll('.sheet').forEach((sh) => sh.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) closeSheet(sh.id);
    }));

    // تحميل خطوط التجويد في الخلفية لتكون جاهزة
    const loadTajweed = () => { for (let p = FIRST; p <= LAST; p++) document.fonts.load(`20px "qcf_t${p}"`).catch(() => {}); };
    if (tajweed) loadTajweed(); else setTimeout(loadTajweed, 3000);

    registerSW();
  }

  start();
})();
