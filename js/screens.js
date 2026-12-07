/* رفيقة الحفظ — الشاشات: الإعداد، شغل اليوم، أخطائي، تقدّمي، الإهداء، الإعدادات */
(function () {
  'use strict';

  const Q = window.QINDEX;
  const $ = (id) => document.getElementById(id);
  const { arNum, el, esc } = UI;
  const NAMES = Q.names;
  const P = Plan;

  // أسماء السور الموجودة في الصفحة
  const pageLabel = (p) => (Q.pageSurahs[p] || []).map((s) => NAMES[s]).join(' · ');
  const pagesRange = (ps) => ps.length > 1 ? `${arNum(ps[0])}–${arNum(ps[ps.length - 1])}` : arNum(ps[0]);

  // ================= التنقل بين الشاشات =================
  const VIEWS = { onboard: 'viewOnboard', today: 'viewToday', mushaf: 'viewMushaf', mistakes: 'viewMistakes', progress: 'viewProgress', settings: 'viewSettings',
    auth: 'viewAuth', teacher: 'viewTeacher', student: 'viewStudent' };
  const STUDENT_VIEWS = ['today', 'mistakes', 'progress', 'settings'];
  const NO_TABBAR = ['onboard', 'mushaf', 'settings', 'auth', 'teacher', 'student'];
  let view = null;
  function go(name, silent) {
    // المحفّظة إلها شاشاتها
    if (Cloud.role === 'teacher' && (STUDENT_VIEWS.includes(name) || name === 'onboard')) name = 'teacher';
    if (view === 'mushaf' && name !== 'mushaf') {
      if (Mushaf.reciting) Mushaf.cancelRecite(true);
      if (Mushaf.reviewing) Mushaf.endReview(false);
      Mushaf.onHide();
    }
    for (const [k, id] of Object.entries(VIEWS)) $(id).hidden = k !== name;
    $('tabbar').hidden = NO_TABBAR.includes(name);
    $('tabbar').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.go === name));
    view = name;
    if (!['onboard', 'settings', 'auth', 'student'].includes(name)) try { localStorage.setItem('rafiqa.view', name); } catch (e) {}
    if (name === 'mushaf') { if (!silent) Mushaf.onShow(); }
    else if (name === 'today') renderToday();
    else if (name === 'mistakes') renderMistakes();
    else if (name === 'progress') renderProgress();
    else if (name === 'settings') renderSettings();
    else if (name === 'onboard') renderOnboard();
    else if (name === 'auth') Account.renderAuth();
    else if (name === 'teacher') Teacher.renderList();
    else if (name === 'student') Teacher.renderStudent();
    refreshBadge();
  }
  // إعادة رسم الشاشة الحالية (بعد مزامنة جابت بيانات جديدة)
  function refresh() {
    if (['today', 'mistakes', 'progress'].includes(view)) go(view);
    else refreshBadge();
  }
  function refreshBadge() {
    const n = P.openMistakes().length;
    const b = $('misBadge');
    b.hidden = !n;
    b.textContent = arNum(n);
  }

  // ================= نموذج الإعدادات (مشترك) =================
  function settingsForm(s, withStart) {
    const days = P.DAY_NAMES;
    let startOpts = '<option value="0">لسا ببدأ، من سورة الناس</option>';
    for (let k = 113; k >= 2; k--) startOpts += `<option value="${k}">حافظة من الناس لحد سورة ${NAMES[k]}</option>`;
    const box = el(`<div class="form">
      <div class="row"><span>كم صفحة بتحفظي يومياً؟</span><div class="stepper" id="fN"><button data-d="-1">−</button><b>${arNum(s.pagesPerDay)}</b><button data-d="1">+</button></div></div>
      <div class="row col"><span>أيام التسميع <small>(بتسمّعي فيها اللي حفظتيه)</small></span><div class="seg days" id="fRecite">${days.map((d, i) => `<button data-v="${i}">${d}</button>`).join('')}</div></div>
      <div class="row col"><span>يوم المراجعة <small>(بدون حفظ جديد، فيه تقرير الأسبوع)</small></span><div class="seg days" id="fReview">${days.map((d, i) => `<button data-v="${i}">${d}</button>`).join('')}</div></div>
      <label class="row col"><span>مكافأتي لنفسي 🎁 <small>(لما تخلّصي شغل اليوم)</small></span><input id="fReward" type="text" maxlength="80" placeholder="مثلاً: فنجان قهوة بهدوء" value="${esc(s.reward)}"></label>
      ${withStart ? `<label class="row col"><span>وين وصلتي بالحفظ؟ <small>(الترتيب من الناس للبقرة، بالصفحة الكاملة)</small></span><select id="fStart">${startOpts}</select></label>` : ''}
    </div>`);
    const st = { pagesPerDay: s.pagesPerDay, reciteDays: [...s.reciteDays], reviewDay: s.reviewDay };
    const draw = () => {
      box.querySelector('#fN b').textContent = arNum(st.pagesPerDay);
      box.querySelectorAll('#fRecite button').forEach((b) => b.classList.toggle('on', st.reciteDays.includes(+b.dataset.v)));
      box.querySelectorAll('#fReview button').forEach((b) => b.classList.toggle('on', +b.dataset.v === st.reviewDay));
    };
    box.querySelector('#fN').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { st.pagesPerDay = Math.min(20, Math.max(1, st.pagesPerDay + +b.dataset.d)); draw(); } });
    box.querySelector('#fRecite').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const v = +b.dataset.v;
      st.reciteDays = st.reciteDays.includes(v) ? st.reciteDays.filter((x) => x !== v) : [...st.reciteDays, v].sort();
      draw();
    });
    box.querySelector('#fReview').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { st.reviewDay = +b.dataset.v; draw(); } });
    draw();
    box.values = () => Object.assign({}, st, { reward: box.querySelector('#fReward').value.trim(), startSurah: withStart ? +box.querySelector('#fStart').value : null });
    return box;
  }

  // ================= الإعداد أول مرة =================
  function renderOnboard() {
    const form = settingsForm(P.settings(), true);
    $('onboardForm').replaceChildren(form);
    $('obSave').onclick = async () => {
      const v = form.values();
      // الصفحات المحفوظة مسبقاً
      if (v.startSurah) {
        const [sp, atTop] = Q.surahStart[v.startSurah];
        const cutoff = atTop ? sp : sp + 1;
        for (let p = P.FIRST; p >= cutoff; p--) await DB.put('memorized', { id: p, page: p, date: '', initial: true });
      }
      const d = P.today();
      await DB.put('settings', { id: 'main', pagesPerDay: v.pagesPerDay, reciteDays: v.reciteDays, reviewDay: v.reviewDay, reward: v.reward,
        excused: [], extra: [], startDate: d, baseline: P.doneCount(), onboarded: true });
      go('today');
      UI.toast('خطتك جاهزة. الله يفتح عليكِ 🌿', 3000);
    };
  }

  // ================= شغل اليوم =================
  async function renderToday() {
    const d = P.today();
    const T = P.tasks(d);
    const s = P.settings();
    const late = P.lateness(d);
    const body = $('todayBody');
    $('todayDate').textContent = P.fmtDate(d);
    body.innerHTML = '';

    // بطاقة الحالة
    const news = T.list.filter((t) => t.kind === 'new');
    let headline;
    if (T.excused) headline = 'يوم راحة. الله يعطيكِ العافية، والخطة اتحركت لحالها 🤍';
    else if (P.dow(d) === s.reviewDay && !s.extra.includes(d)) headline = 'يوم مراجعة: بدون حفظ جديد';
    else if (news.length) headline = `حفظ اليوم: صفحة ${pagesRange(news.map((t) => t.page))}`;
    else if (P.doneCount() >= P.TOTAL) headline = 'ختمتي القرآن حفظاً! ما شاء الله 🎉';
    else headline = 'ما في حفظ جديد اليوم';
    const status = el(`<div class="card status">
      <div class="st-main">${headline}</div>
      <div class="st-row">
        <span class="chip-st ${late.days ? 'late' : 'ok'}">${late.days ? `متأخرة ${dayWord(late.days)}` : 'ماشية على الخطة ✓'}</span>
        <span class="muted">الختمة المتوقعة: ${(() => { const f = P.expectedFinish(d); return f ? P.fmtDate(f, false) : '—'; })()}</span>
      </div>
      ${T.active || T.excused ? `<button class="pill ghost" id="btnExcuse">${T.excused ? 'تراجعي عن الاعتذار' : 'اعتذار عن اليوم'}</button>` : ''}
    </div>`);
    body.appendChild(status);
    const ex = status.querySelector('#btnExcuse');
    if (ex) ex.onclick = async () => {
      await P.excuse(d, !T.excused);
      UI.toast(T.excused ? 'رجعنا شغل اليوم' : 'تمام، رحّلنا الخطة يوم. ارتاحي 🤍');
      renderToday();
    };

    // اقتراح عند التأخر أكثر من أسبوع
    if (late.days > 7) body.appendChild(lateCard(late));

    // الإهداء عند بداية جزء
    const startJuz = news.map((t) => t.page).map((p) => P.juzOfPage(p)).find((j) => P.juzPages(j)[0] && news.some((t) => t.page === P.juzPages(j)[0]));
    if (startJuz && !DB.get('dedications', 'j' + startJuz)) body.appendChild(dedicationStartCard(startJuz));

    // تقرير الأسبوع في يوم المراجعة
    if (P.dow(d) === s.reviewDay) body.appendChild(reportCard(P.weekReport(d), true));

    if (T.excused) return;

    const sec = (title, sub) => {
      const box = el(`<div class="section"><div class="sec-head"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div><div class="items"></div></div>`);
      body.appendChild(box);
      return box.querySelector('.items');
    };
    const row = (t, label, sub, actions) => {
      const r = el(`<div class="item ${t.done ? 'done' : ''}">
        <button class="it-main" data-open="${t.page || (t.pages && t.pages[0]) || ''}"><span class="tick">${t.done ? '✓' : ''}</span><span><b>${label}</b><small>${sub}</small></span></button>
        <div class="it-act">${actions}</div></div>`);
      return r;
    };

    const redo = T.list.filter((t) => t.kind === 'redo');
    if (redo.length) {
      const box = sec('إعادة من محفّظتك ↺', 'رجّعي حفظها، وبعدين علّمي عليها');
      for (const t of redo) {
        const r = row(t, `صفحة ${arNum(t.page)}`, `${pageLabel(t.page)} · ${t.redo.date ? P.fmtDate(t.redo.date, false) : ''}`,
          `<button class="pill sm" data-act="redo" data-id="${t.redo.id}">حفظتها من جديد ✓</button>`);
        r.querySelector('.it-main').dataset.marks = '1';
        box.appendChild(r);
      }
    }
    if (Account.deferredEnabled()) body.appendChild(Account.deferredCard([...T.list.filter((t) => t.kind === 'recite' || t.kind === 'new').map((t) => t.page)]));
    const mis = T.list.filter((t) => t.kind === 'mistake');
    if (mis.length) {
      const box = sec('أخطائي القديمة أولاً', 'راجعيها قبل أي شي');
      for (const t of mis) {
        const types = [...t.info.items].sort((a, b) => P.PRIORITY[b.type] - P.PRIORITY[a.type]).map((m) => ({ forgot: 'نسيان', word: 'كلمة', hesitate: 'تردد' }[m.type]));
        const r = row(t, `صفحة ${arNum(t.page)}`, `${pageLabel(t.page)} · ${[...new Set(types)].join('، ')} (${arNum(t.info.items.length)})`,
          t.done ? '' : `<button class="pill sm" data-act="mis" data-p="${t.page}">راجعتها ✓</button>`);
        r.querySelector('.it-main').dataset.marks = '1';
        box.appendChild(r);
      }
    }
    if (news.length) {
      const box = sec('الحفظ الجديد', 'كرّري كل صفحة لحتى تثبت، وبعدين علّمي عليها');
      for (const t of news) box.appendChild(row(t, `صفحة ${arNum(t.page)}`, pageLabel(t.page),
        `<button class="pill sm ${t.done ? 'ghost' : ''}" data-act="mem" data-p="${t.page}">${t.done ? 'تراجع' : 'حفظتها ✓'}</button>`));
    }
    const rec = T.list.filter((t) => t.kind === 'recite');
    if (rec.length) {
      const box = sec('تسميع اليوم 🎙', 'سمّعي لحالك وقارني التسجيل بالمصحف');
      for (const t of rec) box.appendChild(row(t, `صفحة ${arNum(t.page)}`, pageLabel(t.page),
        `<button class="pill sm" data-act="rec" data-p="${t.page}">${t.done ? 'سمّعي مرة ثانية' : 'سمّعي'}</button>`));
    }
    const rev = T.list.filter((t) => t.kind === 'review');
    if (rev.length) {
      const box = sec('مراجعة آخر ٥ أيام');
      for (const t of rev) box.appendChild(row(t, `صفحة ${arNum(t.page)}`, pageLabel(t.page),
        `<button class="pill sm ${t.done ? 'ghost' : ''}" data-act="chk" data-id="${t.id}">${t.done ? 'تراجع' : 'راجعتها ✓'}</button>`));
    }
    const fri = T.list.find((t) => t.kind === 'friday');
    if (fri) {
      const box = sec('مراجعة الأسبوع', 'جزء من محفوظك القديم بالدور');
      box.appendChild(row(fri, `الصفحات ${pagesRange(fri.pages)}`, `${arNum(fri.pages.length)} صفحة`,
        `<button class="pill sm ${fri.done ? 'ghost' : ''}" data-act="chk" data-id="fri">${fri.done ? 'تراجع' : 'راجعتها ✓'}</button>`));
    }
    const prep = T.list.find((t) => t.kind === 'prep');
    if (prep) {
      const box = sec('تحضير بكرة قبل النوم 🌙', `صفحات ${P.fmtDate(prep.forDate)}: اقرئيها ٣ مرات`);
      const r = row(prep, `صفحة ${pagesRange(prep.pages)}`, pageLabel(prep.pages[0]),
        `<span class="dots">${[0, 1, 2].map((i) => `<i class="${i < prep.count ? 'on' : ''}"></i>`).join('')}</span>` +
        (prep.done ? '' : `<button class="pill sm" data-act="prep">قرأتها مرة</button>`));
      box.appendChild(r);
    }
    if (!T.list.length) body.appendChild(el('<p class="empty">ما في مهام اليوم. استمتعي بيومك 🌿</p>'));

    body.onclick = async (e) => {
      const a = e.target.closest('[data-act]');
      if (a) {
        const act = a.dataset.act;
        if (act === 'mem') {
          const p = +a.dataset.p, on = !P.isMemorized(p);
          await P.markMemorized(p, on);
          if (on) { UI.toast('بارك الله فيكِ ✓'); await afterMemorized(p); }
        } else if (act === 'mis') { await P.reviewMistakesOnPage(+a.dataset.p); await P.check('mis:' + a.dataset.p); }
        else if (act === 'chk') { const st = P.dayState(d); await P.check(a.dataset.id, !st.checks[a.dataset.id]); }
        else if (act === 'prep') await P.addPrep();
        else if (act === 'redo') { const r = DB.get('redo', a.dataset.id); if (r) { await DB.put('redo', Object.assign({}, r, { done: true, doneDate: d })); UI.toast('بارك الله فيكِ ✓'); } }
        else if (act === 'rec') { Mushaf.startRecite(+a.dataset.p, { task: 'rec:' + a.dataset.p }); return; }
        afterTaskChange();
        return;
      }
      const o = e.target.closest('[data-open]');
      if (o && o.dataset.open) Mushaf.openPage(+o.dataset.open, { marks: o.dataset.marks === '1' });
    };

    // تجهيز خطوط صفحات اليوم وبكرة للعمل بدون نت
    const pages = new Set();
    for (const t of T.list) { if (t.page) pages.add(t.page); (t.pages || []).forEach((p) => pages.add(p)); }
    Mushaf.prefetchPages([...pages], false);

    maybeReward(T);
  }
  const dayWord = (n) => n === 1 ? 'يوم' : n === 2 ? 'يومين' : `${arNum(n)} ${n <= 10 ? 'أيام' : 'يوم'}`;

  function afterTaskChange() {
    if (view === 'today') renderToday();
    else { const T = P.tasks(); maybeReward(T); }
    refreshBadge();
  }
  async function maybeReward(T) {
    if (!T.allDone) return;
    const st = P.dayState(T.date);
    if (st.rewardShown) return;
    await DB.put('days', Object.assign({}, st, { rewardShown: true }));
    const reward = P.settings().reward;
    const box = UI.modal(`<div class="reward"><div class="gift">🎁</div><h2>استحقيتي مكافأتك!</h2>
      <p>${reward ? esc(reward) : 'خلّصتي شغل اليوم كامل. الله يتقبّل منكِ 🤍'}</p>
      <button class="primary" id="rwOk">الحمد لله</button></div>`);
    box.querySelector('#rwOk').onclick = UI.closeModal;
  }

  async function afterMemorized(p) {
    const j = P.juzOfPage(p);
    if (!P.juzProgress(j).complete) return;
    const ded = DB.get('dedications', 'j' + j) || { id: 'j' + j, juz: j, to: '' };
    if (ded.completed) return;
    await DB.put('dedications', Object.assign({}, ded, { completed: P.today() }));
    const box = UI.modal(`<div class="reward"><div class="gift">🌟</div><h2>ختمتي الجزء ${arNum(j)}!</h2>
      <p>${ded.to ? `سجّليه غيب كامل وأهديه لـ <b>${esc(ded.to)}</b>` : 'سجّليه غيب كامل وأهديه لحدا بتحبيه'}</p>
      <div class="col-actions"><button class="primary" id="ddRec">🎙 سجّلي الجزء الآن</button><button class="pill" id="ddLater">لاحقاً</button></div></div>`);
    box.querySelector('#ddLater').onclick = UI.closeModal;
    box.querySelector('#ddRec').onclick = () => { UI.closeModal(); openJuzRecorder(j); };
  }

  function lateCard(late) {
    const n = P.N();
    const c = el(`<div class="card warn">
      <b>تأخرتي ${dayWord(late.days)} عن الخطة</b>
      <p>ولا يهمك، الخطة لخدمتك. اختاري اللي بريحك:</p>
      <div class="col-actions">
        ${n > 1 ? `<button class="pill" data-o="less">خففي الكمية لـ ${n - 1 === 1 ? 'صفحة وحدة' : n - 1 === 2 ? 'صفحتين' : arNum(n - 1) + ' صفحات'} يومياً</button>` : ''}
        <button class="pill" data-o="makeup">زيدي يوم تعويض (يوم المراجعة الجاي)</button>
        <button class="pill" data-o="reset">كمّلي من وين ما وصلتي بدون تأخير</button>
      </div></div>`);
    c.onclick = async (e) => {
      const b = e.target.closest('[data-o]'); if (!b) return;
      if (b.dataset.o === 'less') { await P.rebase({ pagesPerDay: n - 1 }); UI.toast('صارت الخطة أخف'); }
      if (b.dataset.o === 'makeup') { await P.addMakeupDay(); UI.toast('انضاف يوم تعويض'); }
      if (b.dataset.o === 'reset') { await P.rebase(); UI.toast('بدينا من جديد على نفس الكمية'); }
      renderToday();
    };
    return c;
  }

  function reportCard(r, compact, third) {
    const pct = r.planned ? Math.min(100, Math.round((r.done / r.planned) * 100)) : 100;
    return el(`<div class="card report">
      <div class="rp-head"><b>تقرير الأسبوع</b><small>${P.fmtDate(r.start, false)} – ${P.fmtDate(r.end, false)}</small></div>
      <div class="rp-grid">
        <div><span>المخطط</span><b>${arNum(r.planned)}</b><small>صفحة</small></div>
        <div><span>المنجز</span><b>${arNum(r.done)}</b><small>صفحة</small></div>
        <div><span>التأخير</span><b>${arNum(r.lateDays)}</b><small>${r.lateDays === 1 ? 'يوم' : 'أيام'}</small></div>
      </div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="rp-foot">الختمة المتوقعة: <b>${r.finish ? P.fmtDate(r.finish) : '—'}</b>${compact ? '' : ` · ${third ? 'محفوظها' : 'محفوظك'}: ${arNum(r.memorized)} من ${arNum(r.total)} صفحة`}</div>
    </div>`);
  }

  // ================= الإهداء =================
  function dedicationStartCard(j) {
    const c = el(`<div class="card gift-card">
      <b>بتبدئي الجزء ${arNum(j)} 🌱</b>
      <p>لمين حابة تهدي هالجزء؟ لما تخلصيه بتسجّليه غيب وبتبعتيه إله.</p>
      <div class="inline"><input type="text" maxlength="60" placeholder="مثلاً: لأمي الغالية"><button class="pill">حفظ</button></div>
      <button class="link" data-skip>لاحقاً</button></div>`);
    c.querySelector('.inline button').onclick = async () => {
      const to = c.querySelector('input').value.trim();
      if (!to) { c.querySelector('input').focus(); return; }
      await DB.put('dedications', { id: 'j' + j, juz: j, to, started: P.today() });
      UI.toast('إهداء جميل 🤍');
      renderToday();
    };
    c.querySelector('[data-skip]').onclick = async () => { await DB.put('dedications', { id: 'j' + j, juz: j, to: '', started: P.today() }); renderToday(); };
    return c;
  }

  // مسجّل الجزء كامل
  function pickMime() {
    const types = ['audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
    return types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
  }
  const extOf = (mime) => mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm';
  function openJuzRecorder(j) {
    const ded = DB.get('dedications', 'j' + j) || { id: 'j' + j, juz: j, to: '' };
    const body = el(`<div class="recorder">
      <p class="muted">${ded.to ? `إهداء لـ <b>${esc(ded.to)}</b>. ` : ''}اقرئي الجزء ${arNum(j)} من حفظك كامل. فيكِ توقّفي مؤقتاً وتكملي.</p>
      <div class="rc-time" id="rcTime">٠:٠٠</div>
      <div class="rc-actions">
        <button class="rc-big" id="rcMain">● ابدئي</button>
        <button class="pill" id="rcPause" hidden>⏸ إيقاف مؤقت</button>
      </div>
      <div id="rcAfter" hidden>
        <audio controls id="rcPrev"></audio>
        <div class="col-actions"><button class="primary" id="rcSave">حفظ التسجيل</button><button class="pill" id="rcRedo">إعادة التسجيل</button></div>
      </div></div>`);
    let rec, stream, chunks = [], t0 = 0, acc = 0, timer, blob, mime;
    const fmt = (ms) => { const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); return (h ? arNum(h) + ':' + arNum(String(m).padStart(2, '0')) : arNum(m)) + ':' + arNum(String(s % 60).padStart(2, '0')); };
    const tick = () => { body.querySelector('#rcTime').textContent = fmt(acc + (rec && rec.state === 'recording' ? Date.now() - t0 : 0)); };
    const cleanup = () => { clearInterval(timer); try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {} if (stream) stream.getTracks().forEach((t) => t.stop()); };
    body.querySelector('#rcMain').onclick = async () => {
      if (!rec || rec.state === 'inactive') {
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { UI.toast('لازم تسمحي باستخدام المايكروفون', 3500); return; }
        mime = pickMime();
        rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        mime = rec.mimeType || mime || 'audio/webm';
        chunks = []; acc = 0;
        rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        rec.start(2000); t0 = Date.now();
        timer = setInterval(tick, 500);
        body.querySelector('#rcMain').textContent = '⏹ خلّصت';
        body.querySelector('#rcPause').hidden = false;
        body.querySelector('#rcTime').classList.add('live');
      } else {
        if (rec.state === 'recording') acc += Date.now() - t0;
        await new Promise((res) => { rec.onstop = res; rec.stop(); });
        cleanup();
        blob = new Blob(chunks, { type: mime });
        body.querySelector('#rcPrev').src = URL.createObjectURL(blob);
        body.querySelector('.rc-actions').hidden = true;
        body.querySelector('#rcAfter').hidden = false;
        body.querySelector('#rcTime').classList.remove('live');
      }
    };
    body.querySelector('#rcPause').onclick = (e) => {
      if (rec.state === 'recording') { rec.pause(); acc += Date.now() - t0; e.target.textContent = '▶ كمّلي'; }
      else { rec.resume(); t0 = Date.now(); e.target.textContent = '⏸ إيقاف مؤقت'; }
    };
    body.querySelector('#rcRedo').onclick = () => { UI.closeSheet(); openJuzRecorder(j); };
    body.querySelector('#rcSave').onclick = async () => {
      const old = ded.recordingId;
      const r = await DB.put('recordings', { juz: j, blob, mime, created: new Date().toISOString(), duration: Math.round(acc / 1000) });
      await DB.put('dedications', Object.assign({}, DB.get('dedications', 'j' + j) || ded, { recordingId: r.id }));
      if (old) await DB.remove('recordings', old);
      UI.closeSheet();
      UI.toast('انحفظ التسجيل ✓');
      openJuz(j);
    };
    UI.openSheet(`تسجيل الجزء ${arNum(j)} غيباً`, body, cleanup);
  }
  async function shareRecording(j) {
    const ded = DB.get('dedications', 'j' + j);
    const r = ded && ded.recordingId && await DB.getAsync('recordings', ded.recordingId);
    if (!r) return;
    const name = `الجزء-${j}-غيب.${extOf(r.mime)}`;
    const text = `أهديكِ تلاوتي للجزء ${j} من القرآن الكريم غيباً${ded.to ? ` — إهداء لـ ${ded.to}` : ''} 🤍`;
    const file = new File([r.blob], name, { type: r.mime.split(';')[0] });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    // بديل: تنزيل الملف ثم فتح واتساب بالنص
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name; a.click();
    UI.toast('نزل الملف على جهازك. أرفقيه بمحادثة الواتساب', 4000);
    setTimeout(() => window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'), 800);
  }

  // ================= أخطائي =================
  // بطاقة التحسن: عدد الأخطاء بكل أسبوع (آخر ٦ أسابيع) للحفظ وللمراجعة
  function trendCard(src) {
    const today = P.today();
    const all = DB.all('mistakes');
    const weeks = [];
    for (let k = 5; k >= 0; k--) weeks.push({ from: P.addDays(today, -7 * k - 6), to: P.addDays(today, -7 * k) });
    const srcs = src === 'all' ? ['hifz', 'review'] : [src];
    const LBL = { hifz: 'الحفظ', review: 'المراجعة' };
    const count = (s, w) => all.filter((m) => m.date >= w.from && m.date <= w.to && P.mistakeSource(m) === s).length;
    const data = srcs.map((s) => ({ s, vals: weeks.map((w) => count(s, w)) }));
    const max = Math.max(1, ...data.flatMap((d) => d.vals));
    const verdict = (v) => {
      const now = v[5], prev = v[4];
      if (!now && !prev) return 'ما في أخطاء آخر أسبوعين 🌿';
      if (now < prev) return `تحسّن 👏 ${arNum(prev)} ← ${arNum(now)}`;
      if (now > prev) return `زادت شوي: ${arNum(prev)} ← ${arNum(now)}`;
      return `ثابتة: ${arNum(now)} بالأسبوع`;
    };
    const rows = data.map((d) => `<div class="trend-row"><div class="tr-head"><b>${LBL[d.s]}</b><small>${verdict(d.vals)}</small></div>
      <div class="bars ${d.s}">${d.vals.map((v, i) => `<div class="bcol${i === 5 ? ' now' : ''}"><em>${arNum(v)}</em><i style="height:${Math.max(4, Math.round((v / max) * 100))}%"></i><span>${i === 5 ? 'هالأسبوع' : i === 4 ? 'الماضي' : ''}</span></div>`).join('')}</div></div>`).join('');
    return el(`<div class="card trend"><div class="sec-head"><b>هل عم تتحسّني؟</b><small>عدد الأخطاء بكل أسبوع، آخر ٦ أسابيع</small></div>${rows}</div>`);
  }
  const TYPE = { forgot: ['نسيت الآية', 'forgot'], word: ['خطأ بكلمة', 'word'], hesitate: ['تردّد', 'hes'] };
  function renderMistakes() {
    const body = $('mistakesBody');
    body.innerHTML = '';
    const SRC = { all: 'الكل', hifz: 'أخطاء الحفظ', review: 'أخطاء المراجعة' };
    let src = localStorage.getItem('rafiqa.misSrc') || 'all';
    if (!SRC[src]) src = 'all';
    const tabs = el(`<div class="seg tabs mis-tabs">${Object.entries(SRC).map(([k, v]) => `<button data-src="${k}" class="${k === src ? 'on' : ''}">${v}</button>`).join('')}</div>`);
    tabs.onclick = (e) => { const b = e.target.closest('[data-src]'); if (b) { localStorage.setItem('rafiqa.misSrc', b.dataset.src); renderMistakes(); } };
    body.appendChild(tabs);
    body.appendChild(trendCard(src));
    const match = (m) => src === 'all' || P.mistakeSource(m) === src;
    const open = P.mistakePages(1000).map((g) => Object.assign({}, g, { items: g.items.filter(match) })).filter((g) => g.items.length);
    const resolved = DB.all('mistakes').filter((m) => m.resolved && match(m)).length;
    if (!open.length) {
      body.appendChild(el(`<p class="empty">ما في أخطاء مفتوحة هون 🌿<br><small>لما تسمّعي لحالك وتضغطي على كلمة علّقتي فيها، أو تعلّمي على آية، بتظهر هون.</small></p>`));
    }
    for (const g of open) {
      const items = g.items.sort((a, b) => (P.PRIORITY[b.type] - P.PRIORITY[a.type]) || (a.verse < b.verse ? -1 : 1));
      const card = el(`<div class="card mis-card">
        <div class="mc-head"><button class="it-main" data-open="${g.page}"><b>صفحة ${arNum(g.page)}</b><small>${pageLabel(g.page)}</small></button><button class="pill sm" data-open="${g.page}">افتحي</button></div>
        <ul>${items.map((m) => { const [s, a] = m.verse.split(':'); return `<li><span class="tag ${TYPE[m.type][1]}">${m.via === 'tap' || m.via === 'talqin' ? 'لقّنتها' : TYPE[m.type][0]}</span>${m.via === 'teacher' ? '<span class="tag by-t">المحفّظة</span>' : ''}<span>${NAMES[s]} ${arNum(a)}${m.word ? ` · كلمة ${arNum(m.word)}` : ''}</span><small>${m.reviews ? `روجعت ${arNum(m.reviews)}×` : P.fmtDate(m.date, false)}</small><button class="x" data-del="${m.id}" aria-label="حذف">✕</button></li>`; }).join('')}</ul>
      </div>`);
      body.appendChild(card);
    }
    if (resolved) body.appendChild(el(`<p class="muted center">صحّحتي ${arNum(resolved)} خطأ بالمراجعة ✓</p>`));
    body.onclick = async (e) => {
      const d = e.target.closest('[data-del]');
      if (d) { await DB.remove('mistakes', d.dataset.del); renderMistakes(); refreshBadge(); return; }
      const o = e.target.closest('[data-open]');
      if (o) Mushaf.openPage(+o.dataset.open, { marks: true });
    };
  }

  // ================= تقدّمي =================
  function renderProgress() {
    const body = $('progressBody');
    const done = P.doneCount();
    const r = P.weekReport();
    $('progressSub').textContent = `${arNum(done)} من ${arNum(P.TOTAL)} صفحة`;
    body.innerHTML = '';
    const pct = Math.round((done / P.TOTAL) * 100);
    body.appendChild(el(`<div class="card summary"><div class="big">${arNum(pct)}٪</div><div><b>من الناس للبقرة</b><div class="bar"><i style="width:${pct}%"></i></div><small>الختمة المتوقعة: ${r.finish ? P.fmtDate(r.finish) : '—'}</small></div></div>`));
    const map = el('<div class="card"><div class="sec-head"><b>خريطة الأجزاء</b><small>اضغطي على الجزء للإهداء والتسجيل</small></div><div class="juz-map"></div></div>');
    const grid = map.querySelector('.juz-map');
    for (let j = 30; j >= 1; j--) {
      const pr = P.juzProgress(j);
      const f = pr.total ? pr.done / pr.total : 0;
      const ded = DB.get('dedications', 'j' + j);
      grid.appendChild(el(`<button class="juz ${pr.complete ? 'complete' : f ? 'partial' : ''}" data-j="${j}" style="--f:${f * 360}deg" aria-label="الجزء ${j}">
        <span class="ring"><span class="num">${arNum(j)}</span></span>${ded && ded.recordingId ? '<i class="heart">♥</i>' : ''}</button>`));
    }
    grid.onclick = (e) => { const b = e.target.closest('[data-j]'); if (b) openJuz(+b.dataset.j); };
    body.appendChild(map);
    body.appendChild(reportCard(r, false));
    const sc = Account.sessionsCard();
    if (sc) body.appendChild(sc);
    const deds = DB.all('dedications').filter((d) => d.to).sort((a, b) => b.juz - a.juz);
    if (deds.length) {
      body.appendChild(el(`<div class="card"><div class="sec-head"><b>إهداءاتي</b></div><ul class="ded-list">${deds.map((d) => `<li><button data-j="${d.juz}"><span>الجزء ${arNum(d.juz)} ← ${esc(d.to)}</span><small>${d.recordingId ? 'مسجّل ♥' : d.completed ? 'بانتظار التسجيل' : 'قيد الحفظ'}</small></button></li>`).join('')}</ul></div>`));
      body.querySelector('.ded-list').onclick = (e) => { const b = e.target.closest('[data-j]'); if (b) openJuz(+b.dataset.j); };
    }
  }

  async function openJuz(j) {
    const pr = P.juzProgress(j);
    const ded = DB.get('dedications', 'j' + j) || { id: 'j' + j, juz: j, to: '' };
    const rec = ded.recordingId ? await DB.getAsync('recordings', ded.recordingId) : null;
    const body = el(`<div class="form">
      <div class="row"><span>المحفوظ</span><b>${arNum(pr.done)} من ${arNum(pr.total)} صفحة</b></div>
      <label class="row col"><span>الإهداء لـ</span><div class="inline"><input type="text" maxlength="60" value="${esc(ded.to)}" placeholder="لمين بتهدي هالجزء؟"><button class="pill" data-a="save">حفظ</button></div></label>
      <div class="audio-box">
        <div class="ab-head"><strong>تسجيل الجزء غيباً</strong><span>${rec ? P.fmtDate(rec.created.slice(0, 10), false) : pr.complete ? 'جاهز للتسجيل' : 'بعد ما تخلصي الجزء'}</span></div>
        ${rec ? `<audio controls src="${URL.createObjectURL(rec.blob)}"></audio>` : ''}
        <div class="ab-actions">
          <button class="pill" data-a="rec">🎙 ${rec ? 'تسجيل جديد' : 'سجّلي الجزء'}</button>
          ${rec ? '<button class="pill wa" data-a="share">إرسال على واتساب</button>' : ''}
        </div>
      </div>
      <button class="pill" data-a="open">افتحي الجزء بالمصحف</button>
      <div class="audio-box" id="jAudio"></div>
    </div>`);
    body.onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'save') {
        await DB.put('dedications', Object.assign({}, DB.get('dedications', 'j' + j) || ded, { to: body.querySelector('input').value.trim() }));
        UI.toast('انحفظ الإهداء');
        if (view === 'progress') renderProgress();
      } else if (a === 'rec') { UI.closeSheet(); openJuzRecorder(j); }
      else if (a === 'share') shareRecording(j);
      else if (a === 'open') { UI.closeSheet(); Mushaf.openPage(Q.juzStart[j - 1]); }
    };
    UI.openSheet(`الجزء ${arNum(j)}`, body);
    Mushaf.renderAudioBox(body.querySelector('#jAudio'), j);
  }

  // ================= الإعدادات =================
  function renderSettings() {
    const body = $('settingsBody');
    body.innerHTML = '';
    body.appendChild(Account.accountCard());
    body.appendChild(el('<a class="card guide-link" href="guide.html">📘 طريقة استخدام التطبيق</a>'));
    const s = P.ownSettings();
    const form = settingsForm(s, false);
    const card = el('<div class="card"></div>');
    card.appendChild(form);
    if (P.settings().teacherDays) card.insertBefore(el('<p class="note">📌 أيام التسميع حالياً بتحددها محفّظتك.</p>'), form);
    const save = el('<button class="primary wide">حفظ التعديلات</button>');
    save.onclick = async () => {
      const v = form.values();
      const fields = { pagesPerDay: v.pagesPerDay, reciteDays: v.reciteDays, reviewDay: v.reviewDay, reward: v.reward };
      if (v.pagesPerDay !== s.pagesPerDay || v.reviewDay !== s.reviewDay) await P.rebase(fields); else await P.setSettings(fields);
      UI.toast('انحفظت الإعدادات ✓');
      go('today');
    };
    card.appendChild(save);
    body.appendChild(card);

    const off = el(`<div class="card">
      <div class="sec-head"><b>العمل بدون إنترنت</b></div>
      <p class="muted">صفحات المصحف بتنحفظ لحالها لما تفتحيها، وصفحات شغل اليوم بتتجهّز مسبقاً. الصوت بينزل جزء جزء من شاشة التكرار أو من خريطة الأجزاء.</p>
      <div class="ab-actions"><button class="pill" id="dlAll">حفظ خطوط المصحف كامل (~١٥٠ ميغا)</button></div>
      <div class="bar" hidden id="dlBar"><i></i></div>
      <div class="audio-list" id="audioList"><small class="muted">جاري حساب الصوت المحفوظ…</small></div>
    </div>`);
    body.appendChild(off);
    off.querySelector('#dlAll').onclick = async (e) => {
      e.target.disabled = true;
      const bar = off.querySelector('#dlBar'); bar.hidden = false;
      const urls = [];
      for (let p = 1; p <= 604; p++) urls.push(`fonts/p${p}.woff2`, `fonts/t${p}.woff2`);
      let i = 0, n = 0;
      const w = async () => { while (i < urls.length) { const u = urls[i++]; try { await fetch(u); } catch (x) {} n++; bar.firstChild.style.width = (n / urls.length * 100) + '%'; e.target.textContent = `جاري الحفظ… ${arNum(Math.round(n / urls.length * 100))}٪`; } };
      await Promise.all([w(), w(), w(), w()]);
      e.target.textContent = 'المصحف كامل محفوظ ✓';
    };
    (async () => {
      const rows = [];
      for (let j = 30; j >= 1; j--) { const n = await Mushaf.juzAudioCount(j); if (n) rows.push([j, n, Mushaf.juzAyahs(j).length]); }
      const list = off.querySelector('#audioList');
      list.innerHTML = rows.length ? '<b>الصوت المحفوظ</b>' + rows.map(([j, n, t]) => `<div class="row"><span>الجزء ${arNum(j)} <small>(${arNum(n)}/${arNum(t)})</small></span><button class="pill sm danger" data-del="${j}">حذف</button></div>`).join('') : '<small class="muted">ما في صوت محفوظ لسا.</small>';
      list.onclick = async (e) => { const b = e.target.closest('[data-del]'); if (b) { await Mushaf.deleteJuzAudio(+b.dataset.del); renderSettings(); } };
    })();

    const data = el(`<div class="card">
      <div class="sec-head"><b>بياناتي</b></div>
      <p class="muted">كل بياناتك محفوظة على جوالك. فيكِ تاخدي نسخة احتياطية.</p>
      <div class="ab-actions"><button class="pill" id="exp">تنزيل نسخة احتياطية</button><button class="pill danger" id="wipe">مسح كل شي والبدء من جديد</button></div>
    </div>`);
    body.appendChild(data);
    data.querySelector('#exp').onclick = async () => {
      const blob = new Blob([JSON.stringify(await DB.exportAll(), null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `rafiqa-backup-${P.today()}.json`; a.click();
    };
    let armed = null;
    data.querySelector('#wipe').onclick = async (e) => {
      if (!armed) { e.target.textContent = 'متأكدة؟ اضغطي مرة ثانية'; armed = setTimeout(() => { armed = null; e.target.textContent = 'مسح كل شي والبدء من جديد'; }, 4000); return; }
      clearTimeout(armed);
      await DB.wipe();
      location.reload();
    };
  }

  // ================= التشغيل =================
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  // المتصفح يمنع الموقع من حفظ أي بيانات: نشرح الحل خطوة خطوة
  function storageHelp() {
    const ua = navigator.userAgent;
    const browser = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /MiuiBrowser|XiaoMi/.test(ua) ? 'متصفح شاومي' : /OPR|Opera/.test(ua) ? 'Opera' : /EdgA/.test(ua) ? 'Edge' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : 'المتصفح';
    const box = UI.modal(`<div class="reward storage-help"><div class="gift">🔒</div><h2>جوالك مانع التطبيق يحفظ</h2>
      <p>إعدادات <b>${browser}</b> بتمنع هالموقع يحفظ أي شي على الجوال، فخطتك وحفظك بيروحوا كل ما تسكّري التطبيق، والصوت ما بينزل.</p>
      <ol>
        <li>افتحي <b>${browser}</b> نفسه (مش التطبيق).</li>
        <li>اضغطي الثلاث نقاط <b>⋮</b> ← <b>الإعدادات</b> ← <b>إعدادات الموقع</b>.</li>
        <li>ادخلي على <b>ملفات تعريف الارتباط</b> أو <b>بيانات الموقع على الجهاز</b> وخلّيها <b>مسموحة</b>.</li>
        <li>بنفس الصفحة، إذا شفتي <b>damagepaper-rgb.github.io</b> تحت "محظور"، احذفيه من هناك.</li>
        <li>سكّري التطبيق كلياً وافتحيه من جديد.</li>
      </ol>
      <div class="col-actions"><button class="primary" id="shOk">تمام، فهمت</button></div>
      <small class="muted">${esc(String(DB.fallbackReason || '')).slice(0, 120)}</small></div>`);
    box.querySelector('#shOk').onclick = UI.closeModal;
  }
  async function start() {
    await DB.init();
    window.__boot = 'mushaf-init';
    Mushaf.init();
    window.__boot = 'screens';
    $('tabbar').addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
    document.querySelectorAll('.vhead [data-go], .topbar [data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
    $('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') UI.closeModal(); });
    // تحديث شغل اليوم عند الرجوع للتطبيق بيوم جديد
    document.addEventListener('visibilitychange', () => { if (!document.hidden && view === 'today') renderToday(); });

    // الحساب والمزامنة
    Cloud.init();
    Cloud.on((w) => { if (w === 'data') refresh(); });
    $('obLogin').onclick = () => Account.openAuth({ mode: 'login', back: 'onboard' });

    const s = DB.get('settings', 'main');
    $('splash').remove();
    // رابط المحفّظة الخاص: ‎?m=teacher‎ بيفتح إنشاء حساب محفّظة
    let tLink = false;
    try { tLink = new URLSearchParams(location.search).get('m') === 'teacher'; if (tLink) history.replaceState(null, '', location.pathname); } catch (e) {}
    if (Cloud.role === 'teacher') go('teacher');
    else if (tLink && !Cloud.session) Account.openAuth({ mode: 'signup', role: 'teacher', back: 'onboard' });
    else if (!s || !s.onboarded) { go('onboard'); }
    else {
      let last = 'today';
      try { last = localStorage.getItem('rafiqa.view') || 'today'; } catch (e) {}
      go(['today', 'mushaf', 'mistakes', 'progress'].includes(last) ? last : 'today');
    }
    window.__boot = 'ready';
    if (DB.blocked) storageHelp();
    else if (DB.fallback) UI.toast('ملاحظة: جوالك ما سمح بقاعدة البيانات العادية، فحفظنا بطريقة بديلة. كل شي بيشتغل، بس تسجيلات الأجزاء ما بتضل بعد سكّر التطبيق.', 7000);
    registerSW();
  }

  window.Screens = { go, refresh, refreshBadge, afterTaskChange, reportCard, get view() { return view; } };
  start();
})();
