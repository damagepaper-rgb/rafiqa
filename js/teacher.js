/* رفيقة الحفظ — لوحة المحفّظة
 * طالباتي، صفحة الطالبة، التسميع المباشر، الاختبار، السرد، التسجيلات المؤجّلة، إعدادات كل طالبة.
 * بيانات الطالبة بتنقرأ من Supabase، وبنحسب عليها نفس منطق الخطة (Plan) بتبديل مؤقت لمصدر البيانات.
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const { arNum, el, esc } = UI;
  const P = Plan;
  const Q = window.QINDEX;
  const NAMES = Q.names;
  const pageLabel = (p) => (Q.pageSurahs[p] || []).map((s) => NAMES[s]).join(' · ');
  const TYPE = { forgot: ['نسيت الآية', 'forgot'], word: ['خطأ بكلمة', 'word'], hesitate: ['تردّد', 'hes'] };
  // العدد مع المعدود بالعامية الصحيحة
  const count = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : arNum(n) + ' ' + (n <= 10 ? few : many);
  const nPages = (n) => count(n, 'صفحة وحدة', 'صفحتين', 'صفحات', 'صفحة');
  const nDays = (n) => count(n, 'يوم', 'يومين', 'أيام', 'يوم');
  const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // ================= بيانات طالبة بالذاكرة =================
  const students = new Map(); // id -> {id, name, phone, recs: {col: Map}}
  function makeDB(recs) {
    const m = (c) => recs[c] || (recs[c] = new Map());
    return {
      get: (c, id) => m(c).get(String(id)) || null,
      all: (c) => [...m(c).values()],
      uuid: DB.uuid
    };
  }
  // نشغّل منطق الخطة على بيانات الطالبة (دوال متزامنة فقط)
  function withStudent(sd, fn) {
    const real = window.DB;
    window.DB = sd.db;
    try { return fn(); } finally { window.DB = real; }
  }
  async function loadStudent(p) {
    const rows = await Cloud.studentRecords(p.id);
    const recs = {};
    for (const { col, row } of rows) {
      if (row.deleted) continue;
      (recs[col] || (recs[col] = new Map())).set(String(row.id), row);
    }
    const sd = { id: p.id, name: p.name || 'طالبة', phone: p.phone, recs };
    sd.db = makeDB(recs);
    sd.lastSeen = rows.reduce((mx, r) => (r.row.updated_at > mx ? r.row.updated_at : mx), '');
    students.set(p.id, sd);
    return sd;
  }
  // كتابة على بيانات الطالبة + تحديث النسخة المحلية فوراً
  async function put(sd, col, obj) {
    const row = await Cloud.teacherPut(sd.id, col, obj);
    const map = sd.recs[col] || (sd.recs[col] = new Map());
    if (row.deleted) map.delete(row.id); else map.set(row.id, row);
    return row;
  }
  function summary(sd) {
    return withStudent(sd, () => {
      const s = P.settings();
      const done = P.doneCount();
      const nextIdx = P.nextIndex();
      const nextPage = nextIdx < P.TOTAL ? P.pageAt(nextIdx) : null;
      const late = s.onboarded ? P.lateness() : { days: 0, pages: 0 };
      const mp = P.mistakePages(1000);
      const open = P.openMistakes();
      const sev = { forgot: open.filter((m) => m.type === 'forgot').length, word: open.filter((m) => m.type === 'word').length, hesitate: open.filter((m) => m.type === 'hesitate').length };
      const deferred = P.memorized && sd.db.all('deferred').filter((d) => d.status === 'sent');
      return { s, done, nextPage, late, mp, open, sev, deferred, onboarded: !!s.onboarded, report: s.onboarded ? P.weekReport() : null, reviewDay: P.dow(P.today()) === s.reviewDay };
    });
  }

  // ================= طالباتي =================
  let current = null; // id الطالبة المفتوحة
  async function renderList() {
    const body = $('teacherBody');
    const pr = Cloud.profile;
    $('teacherSub').textContent = pr ? 'المحفّظة ' + pr.name : '';
    $('tMushaf').onclick = () => Screens.go('mushaf');
    body.innerHTML = '';
    // كود الدعوة
    const inv = el(`<div class="card invite"><div class="sec-head"><b>كود الدعوة</b><small>الطالبة بتدخله من إعداداتها لترتبط فيكِ</small></div>
      <div class="code-row"><span class="code" id="invCode">…</span><button class="pill sm" data-a="share">مشاركة</button><button class="pill sm ghost" data-a="new">كود جديد</button></div></div>`);
    body.appendChild(inv);
    const showCode = (c) => { inv.querySelector('#invCode').textContent = c || '—'; inv.dataset.code = c || ''; };
    (async () => {
      try {
        const r = await Cloud.api(`/rest/v1/teacher_codes?teacher_id=eq.${Cloud.uid}&select=code`);
        showCode(r[0] ? r[0].code : await Cloud.rpc('make_invite_code'));
      } catch (e) { showCode(''); UI.toast(e.message); }
    })();
    inv.onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'new') { try { showCode(await Cloud.rpc('make_invite_code')); UI.toast('انعمل كود جديد. القديم ما بيشتغل بعد هيك'); } catch (x) { UI.toast(x.message); } }
      if (b.dataset.a === 'share' && inv.dataset.code) {
        const link = location.origin + location.pathname;
        const text = `السلام عليكم 🌿\nحمّلي تطبيق رفيقة الحفظ: ${link}\nوبعد ما تعملي حساب، ادخلي كود المحفّظة: ${inv.dataset.code}`;
        if (navigator.share) { try { await navigator.share({ text }); return; } catch (x) { if (x.name === 'AbortError') return; } }
        window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
      }
    };

    const list = el('<div class="section"><div class="sec-head"><b>الطالبات</b><button class="link" id="tRefresh">تحديث ⟳</button></div><div class="items" id="tList"><p class="muted">جاري التحميل…</p></div></div>');
    body.appendChild(list);
    list.querySelector('#tRefresh').onclick = () => renderList();
    const acc = el(`<div class="card"><div class="row"><span>${esc(pr ? pr.name : '')}</span><button class="pill sm danger" id="tOut">خروج</button></div></div>`);
    body.appendChild(acc);
    body.appendChild(el('<a class="card guide-link" href="guide.html#teacher">📘 طريقة استخدام التطبيق</a>'));
    let armed = false;
    acc.querySelector('#tOut').onclick = async (e) => {
      if (!armed) { armed = true; e.target.textContent = 'متأكدة؟'; setTimeout(() => { armed = false; e.target.textContent = 'خروج'; }, 4000); return; }
      await Cloud.signOut(); Screens.go('onboard');
    };

    let profs;
    try { profs = await Cloud.myStudents(); } catch (e) { list.querySelector('#tList').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
    const box = list.querySelector('#tList');
    if (!profs.length) { box.innerHTML = '<p class="empty">لسا ما في طالبات. ابعتي كود الدعوة للطالبة لترتبط فيكِ 🌿</p>'; return; }
    box.innerHTML = '';
    const sds = await Promise.all(profs.map((p) => loadStudent(p).catch(() => null)));
    // الأكثر حاجة للمتابعة أولاً: التأخير ثم الأخطاء الخطيرة
    const rows = sds.filter(Boolean).map((sd) => ({ sd, sm: summary(sd) }))
      .sort((a, b) => (b.sm.late.days - a.sm.late.days) || (b.sm.sev.forgot * 3 + b.sm.sev.word * 2 + b.sm.sev.hesitate) - (a.sm.sev.forgot * 3 + a.sm.sev.word * 2 + a.sm.sev.hesitate));
    for (const { sd, sm } of rows) {
      const where = !sm.onboarded ? 'لسا ما جهّزت خطتها' : sm.nextPage ? `واصلة صفحة ${arNum(sm.nextPage)} · ${pageLabel(sm.nextPage)}` : 'ختمت 🎉';
      box.appendChild(el(`<button class="item st-item" data-sid="${sd.id}">
        <span class="it-main"><span><b>${esc(sd.name)}</b><small>${where}</small>
          <small>${sm.done ? 'حافظة ' + nPages(sm.done) : 'لسا ما حفظت'}${sm.deferred.length ? ` · 🎙 ${arNum(sm.deferred.length)} تسجيل بانتظارك` : ''}${sm.reviewDay ? ' · 📊 تقرير الأسبوع' : ''}</small></span></span>
        <span class="st-badges">
          <span class="chip-st ${sm.late.days ? 'late' : 'ok'}">${sm.late.days ? `متأخرة ${nDays(sm.late.days)}` : 'على الخطة'}</span>
          ${sm.open.length ? `<span class="chip-st mis">${count(sm.open.length, 'خطأ واحد', 'خطأين', 'أخطاء', 'خطأ')}</span>` : ''}
        </span></button>`));
    }
    box.onclick = (e) => { const b = e.target.closest('[data-sid]'); if (b) { current = b.dataset.sid; Screens.go('student'); } };
  }

  // ================= صفحة الطالبة =================
  function renderStudent() {
    const sd = students.get(current);
    if (!sd) { Screens.go('teacher'); return; }
    const sm = summary(sd);
    $('stName').textContent = sd.name;
    $('stSub').textContent = sm.nextPage ? `واصلة صفحة ${arNum(sm.nextPage)} · محفوظها ${arNum(sm.done)} من ${arNum(P.TOTAL)}` : nPages(sm.done);
    $('stBack').onclick = () => Screens.go('teacher');
    const body = $('studentBody');
    body.innerHTML = '';
    const today = P.today();
    const texcused = !!sd.db.get('texcuse', today);

    // الحالة
    body.appendChild(el(`<div class="card status">
      <div class="st-main">${sm.nextPage ? `حفظها الجاي: صفحة ${arNum(sm.nextPage)} (${pageLabel(sm.nextPage)})` : 'ختمت حفظاً 🎉'}</div>
      <div class="st-row"><span class="chip-st ${sm.late.days ? 'late' : 'ok'}">${sm.late.days ? `متأخرة ${nDays(sm.late.days)} (${nPages(sm.late.pages)})` : 'ماشية على الخطة ✓'}</span>
      <span class="muted">${sm.report && sm.report.finish ? 'الختمة المتوقعة: ' + P.fmtDate(sm.report.finish, false) : ''}</span></div>
      <small class="muted">آخر نشاط: ${sd.lastSeen ? P.fmtDate(sd.lastSeen.slice(0, 10), false) : '—'}</small>
    </div>`));

    // الأزرار
    const acts = el(`<div class="t-actions">
      <button class="t-act" data-a="live"><b>🎙 تسميع مباشر</b><small>وقت المكالمة</small></button>
      <button class="t-act" data-a="test"><b>📝 اختبار</b><small>أكملي من قوله تعالى</small></button>
      <button class="t-act" data-a="sard"><b>📖 سرد</b><small>جزء أو أكتر</small></button>
      <button class="t-act" data-a="deferred"><b>🎧 التسجيلات</b><small>${sm.deferred.length ? arNum(sm.deferred.length) + ' بانتظارك' : 'ما في جديد'}</small></button>
      <button class="t-act" data-a="settings"><b>⚙ إعداداتها</b><small>أيام وكمية التسميع</small></button>
      <button class="t-act ${texcused ? 'on' : ''}" data-a="excuse"><b>${texcused ? '↺ إلغاء الاعتذار' : '🤍 اعتذار اليوم'}</b><small>بيرحّل خطتها يوم</small></button>
    </div>`);
    body.appendChild(acts);
    acts.onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'live') liveSetup(sd);
      else if (a === 'test') testSetup(sd);
      else if (a === 'sard') sardSetup(sd);
      else if (a === 'deferred') deferredList(sd);
      else if (a === 'settings') settingsSheet(sd);
      else if (a === 'excuse') {
        try {
          await put(sd, 'texcuse', texcused ? Object.assign({}, sd.db.get('texcuse', today), { deleted: true }) : { id: today, date: today });
          UI.toast(texcused ? 'انلغى الاعتذار' : 'تمام، رحّلنا خطتها يوم 🤍');
        } catch (x) { UI.toast(x.message); }
        renderStudent();
      }
    };

    // تقرير الأسبوع
    if (sm.report) body.appendChild(Screens.reportCard(sm.report, false, true));

    // إعادة بانتظارها
    const redo = sd.db.all('redo').filter((r) => !r.done);
    if (redo.length) body.appendChild(el(`<div class="card"><div class="sec-head"><b>صفحات رجّعتيها "إعادة"</b></div><p class="muted">${redo.map((r) => 'صفحة ' + arNum(r.page)).join('، ')}</p></div>`));

    // الأخطاء من الأخطر للأسهل
    const mis = el(`<div class="section"><div class="sec-head"><b>أخطاءها</b><small>من الأخطر للأسهل: نسيان ← كلمة ← تردد</small></div><div class="items"></div></div>`);
    const mbox = mis.querySelector('.items');
    if (!sm.mp.length) mbox.appendChild(el('<p class="empty">ما في أخطاء مفتوحة 🌿</p>'));
    for (const g of sm.mp.slice(0, 30)) {
      const items = g.items.sort((x, y) => (P.PRIORITY[y.type] - P.PRIORITY[x.type]) || (x.verse < y.verse ? -1 : 1));
      mbox.appendChild(el(`<div class="card mis-card">
        <div class="mc-head"><button class="it-main" data-p="${g.page}"><b>صفحة ${arNum(g.page)}</b><small>${pageLabel(g.page)}</small></button><button class="pill sm" data-p="${g.page}">افتحي</button></div>
        <ul>${items.map((m) => { const [s, a] = m.verse.split(':'); return `<li><span class="tag ${TYPE[m.type][1]}">${TYPE[m.type][0]}</span><span>${NAMES[s]} ${arNum(a)}${m.word ? ` · كلمة ${arNum(m.word)}` : ''}</span><small>${m.via === 'teacher' ? 'منك' : 'منها'} · ${m.date ? P.fmtDate(m.date, false) : ''}</small></li>`; }).join('')}</ul></div>`));
    }
    mis.onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) reviewPages(sd, [+b.dataset.p], 'أخطاء ' + sd.name, false); };
    body.appendChild(mis);

    // الجلسات
    const ss = sd.db.all('sessions').sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 10);
    if (ss.length) body.appendChild(el(`<div class="card"><div class="sec-head"><b>الجلسات</b></div><ul class="sess-list">${ss.map(Account.sessionLine).join('')}</ul></div>`));

    // فك الارتباط
    const rm = el('<button class="link danger-link">إزالة الطالبة من قائمتي</button>');
    let armed = false;
    rm.onclick = async () => {
      if (!armed) { armed = true; rm.textContent = 'متأكدة؟ اضغطي كمان مرة (بياناتها ما بتنمسح)'; setTimeout(() => { armed = false; rm.textContent = 'إزالة الطالبة من قائمتي'; }, 4000); return; }
      try { await Cloud.rpc('remove_student', { sid: sd.id }); students.delete(sd.id); UI.toast('انشالت من القائمة'); Screens.go('teacher'); } catch (x) { UI.toast(x.message); }
    };
    body.appendChild(rm);
  }

  // ================= مراجعة صفحات بالمصحف (مشترك) =================
  // grade=true: كل صفحة "متقن" أو "إعادة"
  function reviewPages(sd, pages, title, grade, extra = {}) {
    const list = withStudent(sd, () => P.openMistakes()).map((m) => Object.assign({}, m));
    const added = [];
    const opts = {
      title, pages, grade, mistakes: list, audioUrl: extra.audioUrl,
      onMistake: async (m) => {
        const source = withStudent(sd, () => P.sourceOf(m.page, P.today()));
        const row = await put(sd, 'mistakes', Object.assign({}, m, { date: P.today(), source, via: 'teacher', reviews: 0, resolved: false }));
        list.push(row); added.push(row);
      },
      onClear: async (key) => {
        for (const m of list.filter((x) => x.verse === key && !x.resolved)) {
          await put(sd, 'mistakes', Object.assign({}, m, { deleted: true }));
          list.splice(list.indexOf(m), 1);
          const i = added.indexOf(m); if (i >= 0) added.splice(i, 1);
        }
      },
      onResult: async (page, res) => {
        const open = sd.db.all('redo').find((r) => r.page === page && !r.done);
        if (res === 'iada' && !open) await put(sd, 'redo', { page, date: P.today(), done: false, by: 'teacher' });
        if (res === 'mutqin' && open && open.date === P.today()) await put(sd, 'redo', Object.assign({}, open, { deleted: true }));
      },
      onDone: async (results, byUser) => {
        try { if (extra.onDone) await extra.onDone(results, added, byUser); } catch (x) { UI.toast(x.message, 4000); }
        Screens.go('student');
      }
    };
    current = sd.id;
    Mushaf.startReview(opts);
  }

  // ================= التسميع المباشر =================
  const TS_DEFAULT = { reciteMode: '', days: [], what: 'both', amount: 'all', sample: 3, deferred: false };
  function sessionPages(sd) {
    return withStudent(sd, () => {
      const ts = Object.assign({}, TS_DEFAULT, sd.db.get('tsettings', 'main') || {});
      const today = P.today();
      const lastLive = sd.db.all('sessions').filter((s) => s.kind === 'live').map((s) => s.date).sort().pop();
      const from = lastLive ? P.addDays(lastLive, 1) : P.addDays(today, -7);
      const fresh = P.memorizedOn(from, today).sort((a, b) => b - a);
      const all = P.memorized().map((m) => m.page);
      const mis = P.mistakePages(1000).map((g) => g.page).filter((p) => !fresh.includes(p));
      const recent = P.memorizedOn(P.addDays(today, -30), P.addDays(from, -1)).filter((p) => !mis.includes(p));
      let review = [...mis, ...recent];
      let pick = ts.what === 'new' ? fresh : ts.what === 'review' ? review : [...fresh, ...review];
      if (ts.amount === 'sample') pick = shuffle(pick).slice(0, Math.max(1, ts.sample | 0)).sort((a, b) => b - a);
      const old = shuffle(all.filter((p) => !pick.includes(p) && !fresh.includes(p))).slice(0, 2);
      return { pick, old, ts };
    });
  }
  function liveSetup(sd) {
    const { pick, old } = sessionPages(sd);
    const pages = [...pick];
    const olds = [...old];
    const body = el(`<div class="form">
      <p class="muted">افتحي هالشاشة وقت مكالمة الواتساب. اضغطي على الآية لتسجّلي خطأ (بينزل عندها لحاله)، وآخر كل صفحة "متقن" أو "إعادة".</p>
      <div class="row col"><span>الصفحات</span><div class="page-chips" id="lsPages"></div></div>
      <div class="row col"><span>صفحتين عشوائيات من القديم 🎲</span><div class="page-chips" id="lsOld"></div></div>
      <label class="row col"><span>زيدي صفحة</span><div class="inline"><input id="lsAdd" type="number" min="2" max="604" inputmode="numeric"><button class="pill" data-a="add">إضافة</button></div></label>
      <button class="primary" data-a="go">ابدئي الجلسة</button>
    </div>`);
    const draw = () => {
      body.querySelector('#lsPages').innerHTML = pages.length ? pages.map((p) => `<button class="pchip" data-rm="${p}">${arNum(p)} ✕</button>`).join('') : '<small class="muted">ما في صفحات جديدة حسب الإعدادات. زيدي صفحة.</small>';
      body.querySelector('#lsOld').innerHTML = olds.length ? olds.map((p) => `<button class="pchip old" data-rmo="${p}">${arNum(p)} ✕</button>`).join('') : '<small class="muted">لسا ما في محفوظ قديم</small>';
    };
    body.onclick = (e) => {
      const r = e.target.closest('[data-rm]'); if (r) { pages.splice(pages.indexOf(+r.dataset.rm), 1); draw(); return; }
      const ro = e.target.closest('[data-rmo]'); if (ro) { olds.splice(olds.indexOf(+ro.dataset.rmo), 1); draw(); return; }
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'add') { const v = +body.querySelector('#lsAdd').value; if (v >= 1 && v <= 604 && !pages.includes(v)) { pages.push(v); draw(); } body.querySelector('#lsAdd').value = ''; }
      if (b.dataset.a === 'go') {
        const all = [...pages, ...olds];
        if (!all.length) { UI.toast('زيدي صفحة وحدة على الأقل'); return; }
        UI.closeSheet();
        reviewPages(sd, all, 'تسميع ' + sd.name, true, {
          onDone: async (results, added) => {
            if (!Object.keys(results).length && !added.length) return;
            await put(sd, 'sessions', { kind: 'live', date: P.today(), pages: all, results, mistakes: added.length, random: olds });
            UI.toast('انحفظت الجلسة ووصلت للطالبة ✓', 3000);
          }
        });
      }
    };
    draw();
    UI.openSheet('تسميع مباشر · ' + sd.name, body);
  }

  // ================= الاختبار: أكملي من قوله تعالى =================
  function memorizedJuz(sd) {
    return withStudent(sd, () => { const js = new Set(P.memorized().map((m) => P.juzOfPage(m.page))); return [...js].sort((a, b) => b - a); });
  }
  function juzChips(js, sel) {
    return js.map((j) => `<button class="pchip ${sel.has(j) ? 'on' : ''}" data-j="${j}">${arNum(j)}</button>`).join('');
  }
  function testSetup(sd) {
    const js = memorizedJuz(sd);
    if (!js.length) { UI.toast('لسا ما في محفوظ للاختبار'); return; }
    const sel = new Set(js.slice(0, 3));
    let count = 5;
    const body = el(`<div class="form">
      <div class="row"><span>عدد الأسئلة</span><div class="stepper" id="tsN"><button data-d="-1">−</button><b></b><button data-d="1">+</button></div></div>
      <div class="row col"><span>من الأجزاء</span><div class="page-chips" id="tsJ"></div></div>
      <button class="primary" id="tsGo">ابدئي الاختبار</button></div>`);
    const draw = () => { body.querySelector('#tsN b').textContent = arNum(count); body.querySelector('#tsJ').innerHTML = juzChips(js, sel); };
    body.querySelector('#tsN').onclick = (e) => { const b = e.target.closest('button'); if (b) { count = Math.min(30, Math.max(1, count + +b.dataset.d)); draw(); } };
    body.querySelector('#tsJ').onclick = (e) => { const b = e.target.closest('[data-j]'); if (b) { const j = +b.dataset.j; sel.has(j) ? sel.delete(j) : sel.add(j); draw(); } };
    body.querySelector('#tsGo').onclick = async (e) => {
      if (!sel.size) { UI.toast('اختاري جزء'); return; }
      e.target.disabled = true; e.target.textContent = 'جاري التحضير…';
      try { const qs = await makeQuestions(sd, [...sel], count); if (!qs.length) throw new Error('ما لقيت آيات بهالأجزاء'); runTest(sd, qs, [...sel]); }
      catch (x) { UI.toast(x.message); e.target.disabled = false; e.target.textContent = 'ابدئي الاختبار'; }
    };
    draw();
    UI.openSheet('اختبار · ' + sd.name, body);
  }
  async function makeQuestions(sd, juz, count) {
    const pages = withStudent(sd, () => P.memorized().map((m) => m.page).filter((p) => juz.includes(P.juzOfPage(p))));
    const out = [], used = new Set();
    for (const p of shuffle(pages)) {
      if (out.length >= count) break;
      const keys = shuffle(await Mushaf.pageAyahs(p));
      for (const k of keys) {
        if (used.has(k)) continue;
        const { page, words } = await Mushaf.ayahWords(k);
        const real = words.filter((w) => !w[4]);
        if (page !== p || real.length < 3) continue;
        used.add(k);
        out.push({ key: k, page, words });
        break;
      }
    }
    // إذا الصفحات أقل من عدد الأسئلة: آية تانية من نفس الصفحات
    for (let k = 0; out.length < count && k < 3; k++) {
      for (const p of shuffle(pages)) {
        if (out.length >= count) break;
        for (const key of shuffle(await Mushaf.pageAyahs(p))) {
          if (used.has(key)) continue;
          const { page, words } = await Mushaf.ayahWords(key);
          if (page !== p || words.filter((w) => !w[4]).length < 3) continue;
          used.add(key); out.push({ key, page, words }); break;
        }
      }
    }
    return out;
  }
  const glyphs = (page, words) => `<span class="q-glyphs" style="font-family:'qcf_p${page}'">${words.map((w) => `<span>${w[0]}</span>`).join('')}</span>`;
  function runTest(sd, qs, juz) {
    let i = 0;
    const res = [];
    const body = el('<div class="quiz"></div>');
    const show = (full) => {
      const q = qs[i];
      const real = q.words.filter((w) => !w[4]);
      const n = Math.min(4, Math.max(2, Math.ceil(real.length / 3)));
      const [s, a] = q.key.split(':');
      body.innerHTML = `<div class="q-head"><span>سؤال ${arNum(i + 1)} من ${arNum(qs.length)}</span><small>${NAMES[s]} · صفحة ${arNum(q.page)}</small></div>
        <p class="q-lead">أكملي من قوله تعالى:</p>
        <div class="q-text">${glyphs(q.page, full ? q.words : real.slice(0, n))}${full ? '' : ' …'}</div>
        ${full ? `<small class="muted">${NAMES[s]} ${arNum(a)}</small>` : '<button class="pill ghost" data-g="show">اظهري الآية كاملة</button>'}
        <div class="q-grade"><button class="pill ok" data-g="1">صح ✓</button><button class="pill hes" data-g="0.5">بتردد</button><button class="pill bad" data-g="0">ما عرفت</button></div>`;
      document.fonts.load(`20px "qcf_p${q.page}"`).catch(() => {});
    };
    body.onclick = async (e) => {
      const b = e.target.closest('[data-g]'); if (!b) return;
      if (b.dataset.g === 'show') { show(true); return; }
      const g = +b.dataset.g;
      const q = qs[i];
      res.push({ key: q.key, page: q.page, grade: g });
      if (g < 1) {
        const type = g === 0 ? 'forgot' : 'hesitate';
        const source = withStudent(sd, () => P.sourceOf(q.page, P.today()));
        put(sd, 'mistakes', { page: q.page, verse: q.key, word: null, type, date: P.today(), source, via: 'teacher', reviews: 0, resolved: false }).catch((x) => UI.toast(x.message));
      }
      i++;
      if (i < qs.length) { show(false); return; }
      const score = Math.round((res.reduce((t, r) => t + r.grade, 0) / res.length) * 100);
      try { await put(sd, 'sessions', { kind: 'test', date: P.today(), juz, count: res.length, score, items: res }); } catch (x) { UI.toast(x.message); }
      const right = res.filter((r) => r.grade === 1).length, hes = res.filter((r) => r.grade === 0.5).length, wrong = res.filter((r) => r.grade === 0).length;
      body.innerHTML = `<div class="q-result"><div class="score">${arNum(score)}٪</div>
        <p>${arNum(right)} صح · ${arNum(hes)} بتردد · ${arNum(wrong)} ما عرفت</p>
        <small class="muted">الأخطاء انضافت لقائمة أخطاءها، والعلامة بتوصلها.</small>
        <button class="primary" data-close>تمام</button></div>`;
      renderStudentIfOpen();
    };
    show(false);
    UI.openSheet('اختبار · ' + sd.name, body);
  }
  function renderStudentIfOpen() { if (!$('viewStudent').hidden) renderStudent(); }

  // ================= السرد =================
  function sardSetup(sd) {
    const js = memorizedJuz(sd);
    if (!js.length) { UI.toast('لسا ما في محفوظ للسرد'); return; }
    const sel = new Set([js[0]]);
    const body = el(`<div class="form">
      <p class="muted">الطالبة بتسرد غيباً، وإنتِ بتتابعي بالمصحف وبتعلّمي الأخطاء والتردد. آخر السرد بيطلع تقرير.</p>
      <div class="row col"><span>الأجزاء</span><div class="page-chips" id="sdJ"></div></div>
      <button class="primary" id="sdGo">ابدئي السرد</button></div>`);
    const draw = () => { body.querySelector('#sdJ').innerHTML = juzChips(js, sel); };
    body.querySelector('#sdJ').onclick = (e) => { const b = e.target.closest('[data-j]'); if (b) { const j = +b.dataset.j; sel.has(j) ? sel.delete(j) : sel.add(j); draw(); } };
    body.querySelector('#sdGo').onclick = () => {
      if (!sel.size) { UI.toast('اختاري جزء'); return; }
      const juz = [...sel].sort((a, b) => b - a);
      const pages = withStudent(sd, () => juz.flatMap((j) => P.juzPages(j).filter((p) => P.isMemorized(p)).sort((a, b) => a - b)));
      if (!pages.length) { UI.toast('ما في صفحات محفوظة بهالأجزاء'); return; }
      UI.closeSheet();
      reviewPages(sd, pages, 'سرد ' + sd.name, false, {
        onDone: async (results, added) => {
          const words = added.filter((m) => m.type === 'word').length, forgot = added.filter((m) => m.type === 'forgot').length, hes = added.filter((m) => m.type === 'hesitate').length;
          const items = added.map((m) => ({ verse: m.verse, page: m.page, type: m.type }));
          await put(sd, 'sessions', { kind: 'sard', date: P.today(), juz, pages: pages.length, mistakes: words + forgot, hesitations: hes, items });
          const where = items.sort((a, b) => a.page - b.page).map((m) => { const [s, a] = m.verse.split(':'); return `<li><span class="tag ${TYPE[m.type][1]}">${TYPE[m.type][0]}</span><span>${NAMES[s]} ${arNum(a)}</span><small>صفحة ${arNum(m.page)}</small></li>`; }).join('');
          const box = UI.modal(`<div class="reward sard-report"><h2>تقرير السرد</h2>
            <p>${juz.map((j) => 'الجزء ' + arNum(j)).join('، ')} · ${nPages(pages.length)}</p>
            <div class="rp-grid"><div><span>أخطاء</span><b>${arNum(words + forgot)}</b></div><div><span>تردد</span><b>${arNum(hes)}</b></div><div><span>نسيان آية</span><b>${arNum(forgot)}</b></div></div>
            ${where ? `<ul class="mis-where">${where}</ul>` : '<p>سرد بدون أخطاء، ما شاء الله 🌿</p>'}
            <button class="primary" id="srOk">تمام</button></div>`);
          box.querySelector('#srOk').onclick = UI.closeModal;
        }
      });
    };
    draw();
    UI.openSheet('سرد · ' + sd.name, body);
  }

  // ================= التسجيلات المؤجّلة =================
  function deferredList(sd) {
    const list = sd.db.all('deferred').filter((d) => d.status === 'sent').sort((a, b) => (a.created || '').localeCompare(b.created || ''));
    const body = el(`<div class="form">
      ${list.length ? list.map((d) => `<button class="item" data-id="${d.id}"><span class="it-main"><span><b>صفحة ${d.pages.map(arNum).join('، ')}</b><small>${d.created ? P.fmtDate(d.created.slice(0, 10), false) : ''} · ${arNum(Math.round((d.duration || 0) / 60) || 1)} دقيقة · ${arNum(Math.max(1, Math.round((d.size || 0) / 1024)))} كيلو</small></span></span><span class="pill sm">اسمعي وقيّمي</span></button>`).join('')
        : '<p class="empty">ما في تسجيلات بانتظارك 🌿</p>'}
      <small class="muted">التسميع المؤجّل للطوارئ بس: فعّليه من "إعداداتها". التسجيل بينمسح من السيرفر لحاله بعد ما تقيّميه.</small></div>`);
    body.onclick = async (e) => {
      const b = e.target.closest('[data-id]'); if (!b) return;
      const d = list.find((x) => x.id === b.dataset.id);
      b.disabled = true; b.querySelector('.pill').textContent = 'جاري التحميل…';
      let url;
      try { url = URL.createObjectURL(await Cloud.download(d.path)); }
      catch (x) { UI.toast('ما قدرت أحمّل التسجيل: ' + x.message, 4000); b.disabled = false; return; }
      UI.closeSheet();
      reviewPages(sd, d.pages, 'تسجيل ' + sd.name, true, {
        audioUrl: url,
        onDone: async (results, added) => {
          URL.revokeObjectURL(url);
          if (!Object.keys(results).length) { UI.toast('ما قيّمتي ولا صفحة، فضلّ التسجيل بانتظارك'); return; }
          await put(sd, 'deferred', Object.assign({}, d, { status: 'graded', results, graded: new Date().toISOString(), path: null, mistakes: added.length }));
          await put(sd, 'sessions', { kind: 'deferred', date: P.today(), pages: d.pages, results, mistakes: added.length });
          try { await Cloud.removeFile(d.path); } catch (x) { /* بنحاول مرة تانية لاحقاً */ }
          UI.toast('انحفظ التقييم ووصل للطالبة، وانمسح التسجيل ✓', 3500);
        }
      });
    };
    UI.openSheet('تسجيلات ' + sd.name, body);
  }

  // ================= إعدادات المحفّظة لكل طالبة =================
  function settingsSheet(sd) {
    const ts = Object.assign({}, TS_DEFAULT, sd.db.get('tsettings', 'main') || {});
    if (!Array.isArray(ts.days)) ts.days = [];
    const days = P.DAY_NAMES;
    const body = el(`<div class="form">
      <div class="row col"><span>أيام التسميع</span><div class="seg wrap" id="ssMode">
        <button data-v="">حسب خطتها</button><button data-v="daily">كل يوم</button><button data-v="days">أيام محددة</button><button data-v="free">بدون أيام ثابتة</button></div>
        <div class="seg days" id="ssDays">${days.map((d, i) => `<button data-v="${i}">${d}</button>`).join('')}</div></div>
      <div class="row col"><span>شو بتسمّع بالجلسة</span><div class="seg" id="ssWhat"><button data-v="new">الجديد</button><button data-v="review">المراجعة</button><button data-v="both">الاتنين</button></div></div>
      <div class="row col"><span>الكمية</span><div class="seg" id="ssAmt"><button data-v="all">الكل</button><button data-v="sample">عيّنة</button></div>
        <div class="row" id="ssSampleRow"><span>كم صفحة بالعيّنة</span><div class="stepper" id="ssSample"><button data-d="-1">−</button><b></b><button data-d="1">+</button></div></div></div>
      <label class="row toggle"><span>التسميع المؤجّل (طوارئ)<small>الطالبة بتسجّل وبتبعت، وإنتِ بتسمعي وقت ما تفضي</small></span><input type="checkbox" id="ssDef"></label>
      <button class="primary" id="ssSave">حفظ</button></div>`);
    const draw = () => {
      body.querySelectorAll('#ssMode button').forEach((b) => b.classList.toggle('on', b.dataset.v === (ts.reciteMode || '')));
      body.querySelector('#ssDays').hidden = ts.reciteMode !== 'days';
      body.querySelectorAll('#ssDays button').forEach((b) => b.classList.toggle('on', ts.days.includes(+b.dataset.v)));
      body.querySelectorAll('#ssWhat button').forEach((b) => b.classList.toggle('on', b.dataset.v === ts.what));
      body.querySelectorAll('#ssAmt button').forEach((b) => b.classList.toggle('on', b.dataset.v === ts.amount));
      body.querySelector('#ssSampleRow').hidden = ts.amount !== 'sample';
      body.querySelector('#ssSample b').textContent = arNum(ts.sample);
      body.querySelector('#ssDef').checked = !!ts.deferred;
    };
    body.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const grp = b.parentElement.id;
      if (grp === 'ssMode') ts.reciteMode = b.dataset.v;
      else if (grp === 'ssDays') { const v = +b.dataset.v; ts.days = ts.days.includes(v) ? ts.days.filter((x) => x !== v) : [...ts.days, v].sort(); }
      else if (grp === 'ssWhat') ts.what = b.dataset.v;
      else if (grp === 'ssAmt') ts.amount = b.dataset.v;
      else if (grp === 'ssSample') ts.sample = Math.min(20, Math.max(1, ts.sample + +b.dataset.d));
      else return;
      draw();
    };
    body.querySelector('#ssDef').onchange = (e) => { ts.deferred = e.target.checked; };
    body.querySelector('#ssSave').onclick = async (e) => {
      e.target.disabled = true;
      try { await put(sd, 'tsettings', Object.assign({}, ts, { id: 'main' })); UI.toast('انحفظت إعداداتها ✓ وبتوصلها لحالها'); UI.closeSheet(); renderStudent(); }
      catch (x) { UI.toast(x.message); e.target.disabled = false; }
    };
    draw();
    UI.openSheet('إعدادات ' + sd.name, body);
  }

  window.Teacher = { renderList, renderStudent, get current() { return current; } };
})();
