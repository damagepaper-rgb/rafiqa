/* رفيقة الحفظ — الحساب من جهة الطالبة: دخول/تسجيل، كود المحفّظة، حالة المزامنة، التسميع المؤجّل، جلساتي */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const { arNum, el, esc } = UI;
  const P = Plan;

  // ================= شاشة الدخول / التسجيل =================
  let authOpts = { role: 'student', mode: 'signup', back: 'settings' };
  function openAuth(opts = {}) {
    authOpts = Object.assign({ role: 'student', mode: 'signup', back: 'settings' }, opts);
    Screens.go('auth');
  }
  function renderAuth() {
    const o = authOpts;
    const body = $('authBody');
    $('authBack').onclick = () => Screens.go(o.back);
    const box = el(`<div class="card form auth">
      <div class="seg tabs" id="aMode"><button data-m="signup">حساب جديد</button><button data-m="login">دخول</button></div>
      <div class="row col" id="aRoleRow"><span>الحساب لـ</span><div class="seg" id="aRole"><button data-r="student">طالبة</button><button data-r="teacher">محفّظة</button></div></div>
      <label class="row col" id="aNameRow"><span>الاسم</span><input id="aName" type="text" maxlength="40" autocomplete="name" placeholder="مثلاً: مريم"></label>
      <label class="row col"><span>رقم الجوال أو الإيميل</span><input id="aId" type="text" inputmode="email" autocomplete="username" dir="ltr" placeholder="0599 123 456"></label>
      <label class="row col"><span>كلمة السر <small>(٦ أحرف أو أرقام على الأقل)</small></span><input id="aPass" type="password" autocomplete="current-password" dir="ltr"></label>
      <p class="err" id="aErr" hidden></p>
      <button class="primary wide" id="aGo"></button>
      <small class="muted">برقم الجوال ما في رسالة تأكيد: احفظي الرقم وكلمة السر عندك، ولازم تكتبي الرقم بنفس الطريقة كل مرة.</small>
    </div>`);
    body.replaceChildren(box);
    const draw = () => {
      box.querySelectorAll('#aMode button').forEach((b) => b.classList.toggle('on', b.dataset.m === o.mode));
      box.querySelectorAll('#aRole button').forEach((b) => b.classList.toggle('on', b.dataset.r === o.role));
      box.querySelector('#aRoleRow').hidden = true; // الدور بيتحدد من الرابط (المحفّظة إلها رابط خاص)
      box.querySelector('#aNameRow').hidden = o.mode !== 'signup';
      box.querySelector('#aGo').textContent = o.mode === 'signup' ? (o.role === 'teacher' ? 'إنشاء حساب محفّظة' : 'إنشاء حساب') : 'دخول';
      box.querySelector('#aPass').autocomplete = o.mode === 'signup' ? 'new-password' : 'current-password';
    };
    box.querySelector('#aMode').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { o.mode = b.dataset.m; draw(); } };
    box.querySelector('#aRole').onclick = (e) => { const b = e.target.closest('[data-r]'); if (b) { o.role = b.dataset.r; draw(); } };
    box.querySelector('#aGo').onclick = async (e) => {
      const btn = e.target, err = box.querySelector('#aErr');
      const idf = box.querySelector('#aId').value.trim(), password = box.querySelector('#aPass').value, name = box.querySelector('#aName').value.trim();
      err.hidden = true;
      if (o.mode === 'signup' && !name) { err.textContent = 'اكتبي الاسم'; err.hidden = false; return; }
      if (!idf || !password) { err.textContent = 'اكتبي الرقم/الإيميل وكلمة السر'; err.hidden = false; return; }
      btn.disabled = true; btn.textContent = 'لحظة…';
      try {
        const prof = o.mode === 'signup' ? await Cloud.signUp({ idf, password, name, role: o.role }) : await Cloud.signIn({ idf, password });
        await afterLogin(prof);
      } catch (x) {
        err.textContent = x.message; err.hidden = false;
      } finally { btn.disabled = false; draw(); }
    };
    draw();
  }
  async function afterLogin(prof) {
    if (prof.role === 'teacher') { UI.toast(`أهلاً ${prof.name} 🌿`); Screens.go('teacher'); return; }
    UI.toast('جاري جلب بياناتك…', 1500);
    await Cloud.sync();
    const s = DB.get('settings', 'main');
    UI.toast(`أهلاً ${prof.name} 🌿`);
    if (s && s.onboarded) Screens.go('today'); else Screens.go('onboard');
  }

  // ================= بطاقة "حسابي ومحفّظتي" بالإعدادات =================
  function ago(iso) {
    if (!iso) return 'لسا ما صارت';
    const m = Math.round((Date.now() - new Date(iso)) / 60000);
    if (m < 1) return 'هلّق';
    if (m < 60) return `قبل ${arNum(m)} دقيقة`;
    const h = Math.round(m / 60);
    if (h < 24) return `قبل ${arNum(h)} ساعة`;
    return P.fmtDate(iso.slice(0, 10), false);
  }
  function accountCard() {
    const c = el('<div class="card account"></div>');
    const draw = () => {
      const pr = Cloud.profile, st = Cloud.state;
      if (!Cloud.session || !pr) {
        c.innerHTML = `<div class="sec-head"><b>حسابي ومحفّظتي</b></div>
          <p class="muted">اعملي حساب لتربطي التطبيق مع محفّظتك. حفظك بيضل يشتغل بدون نت، وبيترفع لحاله أول ما يجي نت.</p>
          <div class="ab-actions"><button class="pill" data-a="signup">إنشاء حساب</button><button class="pill ghost" data-a="login">عندي حساب</button></div>`;
        return;
      }
      const who = pr.phone ? pr.phone : (Cloud.session.user.email || '');
      c.innerHTML = `<div class="sec-head"><b>حسابي ومحفّظتي</b><small>${esc(pr.name)} · <span dir="ltr">${esc(who)}</span></small></div>
        <div class="sync-line ${st.error ? 'bad' : ''}">${st.syncing ? '⟳ جاري المزامنة…' : st.error ? '⚠ ' + esc(st.error) : '✓ آخر مزامنة: ' + ago(st.last)}</div>
        ${pr.teacher_id
          ? `<div class="row"><span>محفّظتي</span><b>${esc(pr.teacher_name || '—')}</b></div>`
          : `<label class="row col"><span>كود المحفّظة <small>(اطلبيه منها)</small></span><div class="inline"><input id="acCode" type="text" maxlength="8" dir="ltr" placeholder="ABC123" style="text-transform:uppercase"><button class="pill" data-a="join">ارتباط</button></div></label>`}
        <div class="ab-actions"><button class="pill ghost" data-a="sync">مزامنة الآن</button>${pr.teacher_id ? '<button class="pill ghost" data-a="leave">فك الارتباط</button>' : ''}<button class="pill danger" data-a="out">خروج</button></div>`;
    };
    let armed = null;
    c.onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'signup') openAuth({ mode: 'signup', role: 'student', back: 'settings' });
      else if (a === 'login') openAuth({ mode: 'login', back: 'settings' });
      else if (a === 'sync') { await Cloud.sync(); }
      else if (a === 'join') {
        const code = c.querySelector('#acCode').value.trim();
        if (!code) return;
        b.disabled = true;
        try {
          const name = await Cloud.rpc('join_teacher', { p_code: code });
          await Cloud.loadProfile();
          UI.toast(`ارتبطتي مع ${name || 'محفّظتك'} 🤍 صارت تشوف تقدّمك`, 3500);
          Cloud.sync();
        } catch (x) { UI.toast(x.message, 3500); }
        draw();
      } else if (a === 'leave' || a === 'out') {
        if (armed !== a) { armed = a; b.textContent = 'متأكدة؟ اضغطي كمان مرة'; setTimeout(() => { armed = null; draw(); }, 4000); return; }
        armed = null;
        if (a === 'leave') { try { await Cloud.rpc('leave_teacher'); await Cloud.loadProfile(); UI.toast('انفك الارتباط'); } catch (x) { UI.toast(x.message); } }
        else { await Cloud.sync().catch(() => {}); await Cloud.signOut(); UI.toast('طلعتي من الحساب. بياناتك ضلّت على الجوال'); }
        draw();
      }
    };
    const off = Cloud.on((w) => { if (!c.isConnected) { off(); return; } if (w === 'sync' || w === 'auth') draw(); });
    draw();
    return c;
  }

  // ================= التسميع المؤجّل (لما تفعّله المحفّظة) =================
  function pickMime() {
    const types = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
    return types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
  }
  const extOf = (mime) => mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm';
  function deferredEnabled() { const ts = DB.get('tsettings', 'main'); return !!(ts && ts.deferred && Cloud.profile && Cloud.profile.teacher_id); }
  function deferredCard(suggest) {
    const mine = DB.all('deferred').sort((a, b) => (b.created || '').localeCompare(a.created || ''));
    const waiting = mine.filter((d) => d.status === 'sent' || d.status === 'local');
    const graded = mine.filter((d) => d.status === 'graded').slice(0, 2);
    const c = el(`<div class="card deferred">
      <div class="sec-head"><b>تسميع مؤجّل للمحفّظة 🎙</b><small>سجّلي وابعتي، وهي بتسمعك وقت ما تفضى</small></div>
      ${waiting.length ? `<p class="muted">بانتظار المحفّظة: ${waiting.map((d) => 'صفحة ' + pagesTxt(d.pages)).join('، ')}</p>` : ''}
      ${graded.map((d) => `<p class="muted">✓ قيّمت صفحة ${pagesTxt(d.pages)}: ${resultsTxt(d.results)}</p>`).join('')}
      <button class="pill" data-a="rec">سجّلي تسميع جديد</button></div>`);
    c.querySelector('[data-a="rec"]').onclick = () => openDeferredRecorder(suggest);
    return c;
  }
  const pagesTxt = (ps) => (ps || []).map(arNum).join('، ');
  function resultsTxt(res) {
    const v = Object.values(res || {});
    const m = v.filter((x) => x === 'mutqin').length, r = v.filter((x) => x === 'iada').length;
    return [m ? `${arNum(m)} متقنة` : '', r ? `${arNum(r)} إعادة` : ''].filter(Boolean).join(' · ') || 'تم';
  }
  function openDeferredRecorder(suggest = []) {
    let pages = [...new Set(suggest)].slice(0, 5);
    if (!pages.length) { const last = P.memorized().filter((m) => !m.initial).sort((a, b) => (b.date || '').localeCompare(a.date || '')); pages = last.slice(0, 1).map((m) => m.page); }
    const body = el(`<div class="recorder">
      <label class="row col"><span>الصفحات اللي رح تسمّعيها</span><input id="dPages" type="text" inputmode="numeric" dir="ltr" value="${pages.join(', ')}"></label>
      <p class="muted">اقرئي الصفحات من حفظك بالترتيب. التسجيل مضغوط وصغير، وبينمسح لحاله بعد ما تقيّمه المحفّظة.</p>
      <div class="rc-time" id="dTime">٠:٠٠</div>
      <div class="rc-actions"><button class="rc-big" id="dMain">● ابدئي</button></div>
      <div id="dAfter" hidden><audio controls id="dPrev"></audio>
        <div class="col-actions"><button class="primary" id="dSend">ابعتي للمحفّظة</button><button class="pill" id="dRedo">إعادة التسجيل</button></div></div>
    </div>`);
    let rec, stream, chunks = [], t0, timer, blob, mime;
    const fmt = (ms) => { const s = Math.floor(ms / 1000); return arNum(Math.floor(s / 60)) + ':' + arNum(String(s % 60).padStart(2, '0')); };
    const cleanup = () => { clearInterval(timer); try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {} if (stream) stream.getTracks().forEach((t) => t.stop()); };
    body.querySelector('#dMain').onclick = async (e) => {
      if (!rec || rec.state === 'inactive') {
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }); }
        catch (x) { UI.toast('لازم تسمحي باستخدام المايكروفون', 3500); return; }
        mime = pickMime();
        // ضغط عالي: صوت بشري واضح بحجم صغير جداً (~١٠٠ كيلو للدقيقة)
        const o = { audioBitsPerSecond: 12000 }; if (mime) o.mimeType = mime;
        rec = new MediaRecorder(stream, o);
        mime = rec.mimeType || mime || 'audio/webm';
        chunks = [];
        rec.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
        rec.start(2000); t0 = Date.now();
        timer = setInterval(() => { body.querySelector('#dTime').textContent = fmt(Date.now() - t0); }, 500);
        e.target.textContent = '⏹ خلّصت';
        body.querySelector('#dTime').classList.add('live');
      } else {
        await new Promise((res) => { rec.onstop = res; rec.stop(); });
        cleanup();
        blob = new Blob(chunks, { type: mime });
        body.querySelector('#dPrev').src = URL.createObjectURL(blob);
        body.querySelector('.rc-actions').hidden = true;
        body.querySelector('#dAfter').hidden = false;
        body.querySelector('#dTime').classList.remove('live');
        body.querySelector('#dTime').textContent += ` · ${arNum(Math.max(1, Math.round(blob.size / 1024)))} كيلو`;
      }
    };
    body.querySelector('#dRedo').onclick = () => { UI.closeSheet(); openDeferredRecorder(pages); };
    body.querySelector('#dSend').onclick = async (e) => {
      const ps = body.querySelector('#dPages').value.split(/[^\d٠-٩]+/).map((x) => +Cloud.normPhone(x)).filter((p) => p >= 1 && p <= 604);
      if (!ps.length) { UI.toast('اكتبي أرقام الصفحات'); return; }
      e.target.disabled = true; e.target.textContent = 'جاري الإرسال…';
      const id = DB.uuid();
      const ext = extOf(mime);
      const base = { id, pages: ps, mime: mime.split(';')[0], ext, size: blob.size, duration: Math.round((Date.now() - t0) / 1000), created: new Date().toISOString() };
      try {
        const path = `${Cloud.uid}/${id}.${ext}`;
        await Cloud.upload(path, blob, mime);
        await DB.put('deferred', Object.assign(base, { status: 'sent', path, sent: new Date().toISOString() }));
        UI.toast('انبعت للمحفّظة ✓ رح يوصلك تقييمها هون', 3500);
      } catch (x) {
        if (!x.offline) { UI.toast('ما انبعت: ' + x.message, 4000); e.target.disabled = false; e.target.textContent = 'ابعتي للمحفّظة'; return; }
        const r = await DB.put('recordings', { kind: 'deferred', blob, mime, created: base.created });
        await DB.put('deferred', Object.assign(base, { status: 'local', recId: r.id }));
        UI.toast('ما في نت: انحفظ وبينبعت لحاله أول ما يجي نت', 4000);
      }
      UI.closeSheet();
      Screens.refresh();
    };
    UI.openSheet('تسميع مؤجّل', body, cleanup);
  }

  // ================= جلساتي مع المحفّظة (بتقدّمي) =================
  const KIND = { live: 'تسميع مباشر', test: 'اختبار', sard: 'سرد', deferred: 'تسميع مؤجّل' };
  function sessionsCard() {
    const ss = DB.all('sessions').sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 8);
    if (!ss.length) return null;
    return el(`<div class="card"><div class="sec-head"><b>جلساتي مع المحفّظة</b></div><ul class="sess-list">${ss.map(sessionLine).join('')}</ul></div>`);
  }
  function sessionLine(s) {
    let info = '';
    if (s.kind === 'test') info = `العلامة ${arNum(s.score ?? 0)}٪ (${arNum(s.count || 0)} سؤال)`;
    else if (s.kind === 'sard') info = `${(s.juz || []).map((j) => 'الجزء ' + arNum(j)).join('، ')} · ${arNum(s.mistakes || 0)} خطأ · ${arNum(s.hesitations || 0)} تردد`;
    else info = resultsTxt(s.results) + (s.mistakes ? ` · ${arNum(s.mistakes)} ملاحظة` : '');
    return `<li><b>${KIND[s.kind] || 'جلسة'}</b><span>${info}</span><small>${s.date ? P.fmtDate(s.date, false) : ''}</small></li>`;
  }

  window.Account = { openAuth, renderAuth, accountCard, deferredCard, deferredEnabled, sessionsCard, sessionLine, resultsTxt, KIND, afterLogin };
})();
