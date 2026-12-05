/* رفيقة الحفظ — المرحلة الأولى: عرض مصحف المدينة (جزء عمّ) */
(function () {
  'use strict';

  const FIRST = 582, LAST = 604;
  const M = window.MUSHAF;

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

  // ---------- الخطوط ----------
  function installFonts() {
    let css = '@font-face{font-family:"qcf_p1";src:url(fonts/p1.woff2) format("woff2");font-display:block}\n' +
              '@font-face{font-family:"sura_names";src:url(fonts/sura_names.woff2) format("woff2");font-display:block}\n';
    for (let p = FIRST; p <= LAST; p++) {
      css += `@font-face{font-family:"qcf_p${p}";src:url(fonts/p${p}.woff2) format("woff2");font-display:block}\n`;
    }
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
  }

  // ---------- بناء الصفحات ----------
  const surahStartPage = {};
  const pageSurah = {}; // السورة الظاهرة في رأس الصفحة

  function buildPage(p) {
    const slide = document.createElement('section');
    slide.className = 'slide';
    slide.dataset.page = p;

    const page = document.createElement('div');
    page.className = 'page';
    page.style.fontFamily = `"qcf_p${p}"`;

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
        const sn = document.createElement('span');
        sn.className = 'sn';
        sn.textContent = 'surah' + String(line.s).padStart(3, '0');
        h.appendChild(sn);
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
          const w = document.createElement('span');
          w.className = isEnd ? 'w end' : 'w';
          w.textContent = glyph;
          w.dataset.v = s + ':' + a;
          w.dataset.p = pos;
          if (txt) w.dataset.t = txt;
          row.appendChild(w);
        }
        page.appendChild(row);
      }
    }

    // السورة المعروضة في الأعلى: أول سورة تبدأ على الصفحة أو سورة أول كلمة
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

  // ---------- مقاس الخط حسب عرض الشاشة ----------
  let naturalMax = 0; // أعرض سطر عند مقاس 100px
  function measure() {
    const lines = book.querySelectorAll('.line');
    book.querySelectorAll('.page').forEach((pg) => pg.style.setProperty('--fs', '100px'));
    let max = 0;
    lines.forEach((ln) => {
      let wsum = 0;
      for (const w of ln.children) wsum += w.getBoundingClientRect().width;
      if (wsum > max) max = wsum;
    });
    naturalMax = max;
  }
  function fit() {
    const pg = book.querySelector('.page');
    if (!pg || !naturalMax) return;
    const slide = pg.parentElement;
    const PAD = 24; // حشوة الورقة يميناً ويساراً
    const inner = slide.clientWidth - 24 - PAD;
    const byWidth = (inner / naturalMax) * 100 * 0.94;
    // الصفحة كاملة (١٥ سطراً) تظهر على الشاشة بدون تمرير
    const avail = slide.clientHeight - 18 - 22 - 26;
    const byHeight = avail / (15 * 1.82);
    const fs = Math.floor(Math.min(byWidth, byHeight) * 10) / 10;
    const width = Math.min(inner, (naturalMax * fs) / 100 / 0.94) + PAD;
    book.querySelectorAll('.page').forEach((p) => {
      p.style.setProperty('--fs', fs + 'px');
      p.style.width = width + 'px';
    });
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
    current = p;
    $('curPage').textContent = arNum(p);
    $('curSurah').textContent = 'سورة ' + SURAHS[pageSurah[p]];
    $('btnPrev').disabled = p <= FIRST;
    $('btnNext').disabled = p >= LAST;
    try { localStorage.setItem('rafiqa.page', p); } catch (e) {}
  }
  function watchScroll() {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting && e.intersectionRatio > 0.6) setCurrent(+e.target.dataset.page);
    }, { root: book, threshold: [0.6] });
    book.querySelectorAll('.slide').forEach((s) => io.observe(s));
  }

  // ---------- الفهرس ----------
  function buildIndex() {
    const ul = $('surahList');
    for (let s = 78; s <= 114; s++) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.innerHTML = `<span>${arNum(s)}. سورة ${SURAHS[s]}</span><span class="num">صفحة ${arNum(surahStartPage[s])}</span>`;
      b.addEventListener('click', () => { closeIndex(); goTo(surahStartPage[s], false); });
      li.appendChild(b);
      ul.appendChild(li);
    }
  }
  function openIndex() {
    $('indexSheet').hidden = false;
    const cur = pageSurah[current];
    $('surahList').querySelectorAll('button').forEach((b, i) => b.classList.toggle('cur', i + 78 === cur));
  }
  function closeIndex() { $('indexSheet').hidden = true; }

  // ---------- رسالة قصيرة ----------
  let toastT;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; }, 2500);
  }

  // ---------- العمل بدون إنترنت ----------
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('sw.js').then((reg) => {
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

    const fams = ['qcf_p1', 'sura_names'];
    for (let p = FIRST; p <= LAST; p++) fams.push('qcf_p' + p);
    await Promise.all(fams.map((f) => document.fonts.load(`20px "${f}"`).catch(() => {})));

    // إذا لم يعمل خط أسماء السور، نكتب الاسم بخط عادي
    if (!document.fonts.check('20px "sura_names"')) {
      book.querySelectorAll('.sura-head .sn').forEach((sn) => {
        sn.className = 'sn-fallback';
        sn.textContent = 'سورة ' + SURAHS[sn.parentElement.dataset.surah];
      });
    }

    measure();
    fit();
    let saved = FIRST;
    try { saved = +localStorage.getItem('rafiqa.page') || FIRST; } catch (e) {}
    goTo(saved, false);
    watchScroll();

    window.addEventListener('resize', () => { fit(); goTo(current, false); });
    $('btnNext').addEventListener('click', () => goTo(current + 1, true));
    $('btnPrev').addEventListener('click', () => goTo(current - 1, true));
    $('btnIndex').addEventListener('click', openIndex);
    $('indexSheet').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeIndex(); });

    registerSW();
  }

  start();
})();
