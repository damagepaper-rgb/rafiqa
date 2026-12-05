/* رفيقة الحفظ — محرّك الخطة المتحرّكة (منطق فقط، بدون واجهة)
 *
 * الحفظ بالصفحة الكاملة، من الناس (صفحة ٦٠٤) إلى البقرة (صفحة ٢). الفاتحة (صفحة ١) خارج الخطة.
 * الخطة لا تخزّن تواريخ ثابتة: تُحسب من الإعدادات وما حُفظ فعلاً، فتتحرك تلقائياً عند الاعتذار أو التأخير.
 */
(function () {
  'use strict';

  const FIRST = 604, LAST = 2, TOTAL = FIRST - LAST + 1; // ٦٠٣ صفحة
  const DAY = 86400000;
  const PRIORITY = { forgot: 3, word: 2, hesitate: 1 };
  const RESOLVE_AFTER = { forgot: 3, word: 2, hesitate: 1 }; // كم مراجعة صحيحة حتى يُغلق الخطأ
  const FRI_CHUNK = 20;

  // ---------- التواريخ (بتوقيت الجهاز) ----------
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const dow = (s) => parse(s).getDay(); // ٠ الأحد … ٦ السبت
  const today = () => iso(new Date());
  const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / DAY);

  const DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
  const arNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  function fmtDate(s, withDay = true) {
    const d = parse(s);
    return (withDay ? DAY_NAMES[d.getDay()] + ' ' : '') + arNum(d.getDate()) + ' ' + MONTHS[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + arNum(d.getFullYear()) : '');
  }

  // ---------- الإعدادات ----------
  const DEFAULTS = { pagesPerDay: 3, reciteDays: [0, 4], reviewDay: 5, reward: '', excused: [], extra: [] };
  const ownSettings = () => Object.assign({}, DEFAULTS, DB.get('settings', 'main') || {});
  // الإعدادات الفعلية = إعداداتها + اللي حددته المحفّظة (أيام التسميع، اعتذار المحفّظة)
  function settings() {
    const s = ownSettings();
    const ts = DB.get('tsettings', 'main');
    if (ts && ts.reciteMode === 'daily') s.reciteDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== s.reviewDay);
    else if (ts && ts.reciteMode === 'days' && Array.isArray(ts.days)) s.reciteDays = ts.days;
    else if (ts && ts.reciteMode === 'free') s.reciteDays = [];
    const tex = DB.all('texcuse').map((r) => r.date).filter(Boolean);
    if (tex.length) s.excused = [...new Set([...s.excused, ...tex])];
    s.teacherDays = !!(ts && ts.reciteMode);
    return s;
  }
  const teacherExcused = (date) => DB.all('texcuse').some((r) => r.date === date);
  // صفحات رجّعتها المحفّظة "إعادة" ولسا ما انحفظت من جديد
  const redoPages = () => DB.all('redo').filter((r) => !r.done);
  const N = () => Math.max(1, settings().pagesPerDay | 0);

  // ---------- الترتيب ----------
  const pageAt = (i) => FIRST - i;              // الصفحة رقم i في الترتيب (من ٠)
  const indexOf = (p) => FIRST - p;
  const inPlan = (p) => p >= LAST && p <= FIRST;

  // ---------- المحفوظ ----------
  const memorized = () => DB.all('memorized').filter((m) => inPlan(m.page));
  const isMemorized = (p) => !!DB.get('memorized', p);
  const doneCount = () => memorized().length;
  const doneBefore = (date) => memorized().filter((m) => m.initial || m.date < date).length;
  const memorizedOn = (from, to) => memorized().filter((m) => !m.initial && m.date >= from && m.date <= to).map((m) => m.page);
  // أول صفحة لم تُحفظ بعد في الترتيب
  function nextIndex() {
    let i = 0;
    while (i < TOTAL && isMemorized(pageAt(i))) i++;
    return i;
  }

  // ---------- الأيام ----------
  function isActive(date, s = settings()) {
    if (s.extra.includes(date)) return true;
    return dow(date) !== s.reviewDay && !s.excused.includes(date);
  }
  function countActive(from, to, s = settings()) {
    let n = 0;
    for (let d = from; d <= to; d = addDays(d, 1)) if (isActive(d, s)) n++;
    return n;
  }
  function planned(through) {
    const s = settings();
    if (!s.startDate || through < s.startDate) return s.baseline || 0;
    return Math.min(TOTAL, (s.baseline || 0) + N() * countActive(s.startDate, through, s));
  }
  // أيام التأخير حتى نهاية أمس
  function lateness(date = today()) {
    const behind = planned(addDays(date, -1)) - doneBefore(date);
    return { pages: Math.max(0, behind), days: behind > 0 ? Math.ceil(behind / N()) : 0 };
  }

  // ---------- مهام اليوم ----------
  function newPages(date = today()) {
    if (!isActive(date)) return [];
    // الصفحات المطلوبة اليوم: أول N صفحات لم تُحفظ قبل اليوم (بما فيها ما حُفظ اليوم)
    const out = [];
    for (let idx = 0; idx < TOTAL && out.length < N(); idx++) {
      const p = pageAt(idx);
      const m = DB.get('memorized', p);
      if (!m || (!m.initial && m.date >= date)) out.push(p);
    }
    return out;
  }
  function nextActiveDay(after) {
    let d = addDays(after, 1);
    for (let k = 0; k < 14 && !isActive(d); k++) d = addDays(d, 1);
    return d;
  }
  // صفحات اليوم الفعّال التالي (تحضير قبل النوم)
  function tomorrowPages(date = today()) {
    const todays = newPages(date);
    const skip = new Set(todays);
    const out = [];
    for (let idx = 0; idx < TOTAL && out.length < N(); idx++) {
      const p = pageAt(idx);
      if (isMemorized(p) || skip.has(p)) continue;
      out.push(p);
    }
    return { date: nextActiveDay(date), pages: out };
  }
  const recentPages = (date = today()) => memorizedOn(addDays(date, -5), addDays(date, -1)).sort((a, b) => b - a);
  function recitePages(date = today()) {
    const s = settings();
    if (!s.reciteDays.includes(dow(date))) return [];
    let prev = addDays(date, -1);
    for (let k = 0; k < 7 && !s.reciteDays.includes(dow(prev)); k++) prev = addDays(prev, -1);
    return memorizedOn(addDays(prev, 1), date).sort((a, b) => b - a);
  }
  // مراجعة يوم المراجعة: جزء دوّار من المحفوظ القديم
  function fridayReview(date = today()) {
    const s = settings();
    if (dow(date) !== s.reviewDay) return [];
    const old = memorized().filter((m) => m.initial || m.date < addDays(date, -6)).map((m) => m.page).sort((a, b) => b - a);
    if (!old.length) return [];
    const week = Math.floor(diffDays(s.startDate || date, date) / 7);
    const chunks = Math.ceil(old.length / FRI_CHUNK);
    const c = ((week % chunks) + chunks) % chunks;
    return old.slice(c * FRI_CHUNK, c * FRI_CHUNK + FRI_CHUNK);
  }

  // ---------- الأخطاء ----------
  const openMistakes = () => DB.all('mistakes').filter((m) => !m.resolved);
  // مصدر الخطأ: حفظ جديد (الصفحة لسا ما انحفظت أو انحفظت آخر ٧ أيام) أو مراجعة
  function sourceOf(page, date = today(), taskId) {
    if (taskId && /^(new|rec):/.test(taskId)) return 'hifz';      // حفظ جديد وتسميع حفظ الأسبوع
    if (taskId && /^(rev|fri|mis)/.test(taskId)) return 'review';
    const m = DB.get('memorized', page);
    if (!m) return 'hifz';
    return !m.initial && m.date >= addDays(date, -6) ? 'hifz' : 'review';
  }
  const mistakeSource = (m) => m.source || sourceOf(m.page, m.date);
  function mistakePages(limit = 5) {
    const byPage = new Map();
    for (const m of openMistakes()) {
      const e = byPage.get(m.page) || { page: m.page, score: 0, items: [], oldest: m.date };
      e.score += PRIORITY[m.type] || 1;
      e.items.push(m);
      if (m.date < e.oldest) e.oldest = m.date;
      byPage.set(m.page, e);
    }
    return [...byPage.values()].sort((a, b) => b.score - a.score || (a.oldest < b.oldest ? -1 : 1)).slice(0, limit);
  }
  async function reviewMistakesOnPage(page, date = today()) {
    for (const m of openMistakes().filter((x) => x.page === page && x.lastReview !== date)) {
      const reviews = (m.reviews || 0) + 1;
      await DB.put('mistakes', Object.assign({}, m, { reviews, lastReview: date, resolved: reviews >= (RESOLVE_AFTER[m.type] || 1) }));
    }
  }

  // ---------- قائمة مهام اليوم ----------
  function dayState(date = today()) { return DB.get('days', date) || { id: date, checks: {}, prep: 0 }; }
  function tasks(date = today()) {
    const s = settings();
    const st = dayState(date);
    const list = [];
    const excused = s.excused.includes(date);
    for (const r of redoPages()) list.push({ id: 'redo:' + r.id, kind: 'redo', page: r.page, redo: r, done: false });
    for (const e of mistakePages()) list.push({ id: 'mis:' + e.page, kind: 'mistake', page: e.page, info: e, done: !!st.checks['mis:' + e.page] });
    for (const p of newPages(date)) list.push({ id: 'new:' + p, kind: 'new', page: p, done: isMemorized(p) });
    for (const p of recitePages(date)) list.push({ id: 'rec:' + p, kind: 'recite', page: p, done: !!st.checks['rec:' + p] });
    for (const p of recentPages(date)) list.push({ id: 'rev:' + p, kind: 'review', page: p, done: !!st.checks['rev:' + p] });
    const fri = fridayReview(date);
    if (fri.length) list.push({ id: 'fri', kind: 'friday', pages: fri, done: !!st.checks.fri });
    const tm = tomorrowPages(date);
    if (tm.pages.length) list.push({ id: 'prep', kind: 'prep', pages: tm.pages, forDate: tm.date, count: st.prep || 0, done: (st.prep || 0) >= 3 });
    return { date, excused, active: isActive(date), list, allDone: !excused && list.length > 0 && list.every((t) => t.done) };
  }
  async function check(id, on = true, date = today()) {
    const st = dayState(date);
    st.checks = Object.assign({}, st.checks, { [id]: on });
    return DB.put('days', st);
  }
  async function addPrep(date = today()) {
    const st = dayState(date);
    st.prep = Math.min(3, (st.prep || 0) + 1);
    return DB.put('days', st);
  }
  async function markMemorized(p, on = true, date = today()) {
    if (on) await DB.put('memorized', { id: p, page: p, date, initial: false });
    else await DB.remove('memorized', p);
  }

  // ---------- الاعتذار وتعديل الخطة ----------
  async function setSettings(fields) {
    const own = Object.assign({ id: 'main' }, ownSettings(), fields);
    delete own.teacherDays;
    return DB.put('settings', own);
  }
  async function excuse(date = today(), on = true) {
    const s = ownSettings();
    const set = new Set(s.excused);
    if (on) set.add(date); else set.delete(date);
    return setSettings({ excused: [...set] });
  }
  // إعادة بدء الحساب من اليوم بالواقع الحالي (تُستخدم عند تغيير الكمية)
  async function rebase(fields = {}) {
    const d = today();
    return setSettings(Object.assign({ startDate: d, baseline: doneBefore(d) }, fields));
  }
  async function addMakeupDay() {
    const s = settings();
    let d = today();
    for (let k = 0; k < 14; k++) { d = addDays(d, 1); if (!isActive(d)) break; }
    return setSettings({ extra: [...new Set([...s.extra, d])] });
  }

  // ---------- التقرير والختمة ----------
  function expectedFinish(date = today()) {
    let remaining = TOTAL - doneCount();
    if (remaining <= 0) return date;
    let d = date;
    const todayLeft = newPages(date).filter((p) => !isMemorized(p)).length;
    if (!isActive(date) || todayLeft === 0) d = addDays(d, 1);
    const s = settings();
    for (let k = 0; k < 4000; k++) {
      if (isActive(d, s)) { remaining -= N(); if (remaining <= 0) return d; }
      d = addDays(d, 1);
    }
    return null;
  }
  function weekReport(date = today()) {
    const s = settings();
    // الأسبوع الحالي: ينتهي بيوم المراجعة القادم (أو اليوم إذا كان يوم المراجعة)
    let end = date;
    for (let k = 0; k < 7 && dow(end) !== s.reviewDay; k++) end = addDays(end, 1);
    const start = addDays(end, -6);
    const from = s.startDate && s.startDate > start ? s.startDate : start;
    const plannedPages = from <= end ? N() * countActive(from, end, s) : 0;
    const done = memorizedOn(start, end).length;
    const late = lateness(date);    return { start, end, planned: plannedPages, done, lateDays: late.days, latePages: late.pages, finish: expectedFinish(date), total: TOTAL, memorized: doneCount() };
  }

  // ---------- الأجزاء ----------
  function juzPages(j) {
    const st = QINDEX.juzStart;
    const a = st[j - 1], b = j < 30 ? st[j] - 1 : 604;
    const out = [];
    for (let p = b; p >= a; p--) if (inPlan(p)) out.push(p);
    return out;
  }
  function juzProgress(j) {
    const ps = juzPages(j);
    const done = ps.filter(isMemorized).length;
    return { done, total: ps.length, complete: done === ps.length };
  }
  const juzOfPage = (p) => { const st = QINDEX.juzStart; let j = 1; for (let k = 0; k < 30; k++) if (p >= st[k]) j = k + 1; return j; };

  window.Plan = {
    FIRST, LAST, TOTAL, DAY_NAMES, arNum, fmtDate, today, addDays, dow, iso, parse, diffDays,
    settings, setSettings, N, pageAt, indexOf, isMemorized, doneCount, memorized, nextIndex,
    isActive, lateness, newPages, tomorrowPages, recentPages, recitePages, fridayReview,
    mistakePages, openMistakes, reviewMistakesOnPage, PRIORITY, sourceOf, mistakeSource,
    ownSettings, teacherExcused, redoPages, memorizedOn,
    dayState, tasks, check, addPrep, markMemorized, excuse, rebase, addMakeupDay,
    expectedFinish, weekReport, juzPages, juzProgress, juzOfPage
  };
})();
