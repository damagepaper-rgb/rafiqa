/* رفيقة الحفظ — الربط مع Supabase: الحساب + المزامنة
 *
 * بدون مكتبات: طلبات fetch مباشرة على Auth و REST و Storage.
 * المفتاح هون هو المفتاح العام (publishable) وهو آمن بالتطبيق؛ الحماية من RLS بالسيرفر.
 *
 * المزامنة (للطالبة):
 *  - كل كتابة محلية بتعلّم السجل _dirty، وبعد ثواني (أو أول ما يرجع النت) بنرفع السجلات المعلّمة.
 *  - بعدين بنسحب كل اللي تغيّر بالسيرفر من آخر مرة (حسب synced_at)، والأحدث بيربح.
 *  - بدون نت كل شي بيضل شغّال محلياً، وما بيضيع إشي لأنه العلامة بتنمسح بس بعد نجاح الرفع.
 */
(function () {
  'use strict';

  const BASE = 'https://cxzaqcapzrsryepryzpq.supabase.co';
  const KEY = 'sb_publishable_0QHLCoMCeezcTqMLVx_ojw_vfD0FnrB';
  const PHONE_DOMAIN = 'phone.rafiqa.invalid'; // نطاق محجوز لا يستقبل بريد: للدخول برقم الجوال بدون رسائل
  const LS_AUTH = 'rafiqa.auth', LS_PROFILE = 'rafiqa.profile';
  const SYNC_COLS = ['settings', 'memorized', 'days', 'mistakes', 'dedications', 'sessions', 'redo', 'texcuse', 'tsettings', 'deferred'];
  const STUDENT_READONLY = ['tsettings', 'texcuse'];

  const ls = {
    get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
    set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  let session = ls.get(LS_AUTH);     // {access_token, refresh_token, expires_at, user:{id,email}}
  let profile = ls.get(LS_PROFILE);  // {id, role, name, phone, teacher_id, teacher_name}
  const listeners = new Set();
  const emit = (what) => listeners.forEach((f) => { try { f(what); } catch (e) {} });

  // ---------- أخطاء مفهومة ----------
  function niceError(j, status) {
    const code = (j && (j.error_code || j.code || j.error)) || '';
    const msg = (j && (j.msg || j.message || j.error_description || j.error)) || '';
    const map = {
      invalid_credentials: 'الرقم/الإيميل أو كلمة السر غلط',
      user_already_exists: 'في حساب بهالرقم/الإيميل. جرّبي "دخول"',
      email_exists: 'في حساب بهالرقم/الإيميل. جرّبي "دخول"',
      weak_password: 'كلمة السر لازم تكون ٦ أحرف أو أرقام على الأقل',
      email_address_invalid: 'الإيميل مش صحيح',
      email_not_confirmed: 'الحساب بحاجة تأكيد إيميل. (لازم إيقاف "Confirm email" بإعدادات Supabase)',
      over_request_rate_limit: 'محاولات كتير. استني دقيقة وجرّبي',
      over_email_send_rate_limit: 'محاولات كتير. استني دقيقة وجرّبي',
      signup_disabled: 'التسجيل مقفول حالياً'
    };
    if (map[code]) return map[code];
    if (/invalid_code/.test(msg)) return 'الكود مش صحيح. تأكدي منه مع محفّظتك';
    if (/not_student/.test(msg)) return 'هاد الحساب حساب محفّظة، مش طالبة';
    if (/not_teacher/.test(msg)) return 'هاد الحساب مش حساب محفّظة';
    if (/row-level security|permission denied/i.test(msg)) return 'ما عندك صلاحية لهالعملية';
    if (status === 0) return 'ما في إنترنت';
    return msg || ('خطأ ' + status);
  }
  async function readJson(res) { const t = await res.text(); try { return t ? JSON.parse(t) : null; } catch (e) { return t; } }
  async function raw(url, opts) {
    let res;
    try { res = await fetch(url, opts); } catch (e) { const er = new Error('ما في إنترنت'); er.offline = true; throw er; }
    return res;
  }

  // ---------- الحساب ----------
  const isEmail = (s) => /@/.test(s);
  function normPhone(s) { return String(s).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '').replace(/^00/, ''); }
  function loginEmail(idf) {
    idf = String(idf || '').trim();
    if (isEmail(idf)) return idf.toLowerCase();
    const d = normPhone(idf);
    if (d.length < 7) throw new Error('اكتبي رقم جوال صحيح أو إيميل');
    return `p${d}@${PHONE_DOMAIN}`;
  }
  async function authPost(path, body) {
    const res = await raw(`${BASE}/auth/v1/${path}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await readJson(res);
    if (!res.ok) throw new Error(niceError(j, res.status));
    return j;
  }
  function setSession(j) {
    if (!j || !j.access_token) return;
    session = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || (Math.floor(Date.now() / 1000) + (j.expires_in || 3600)), user: { id: j.user.id, email: j.user.email } };
    ls.set(LS_AUTH, session);
  }
  async function signUp({ idf, password, name, role }) {
    const email = loginEmail(idf);
    const j = await authPost('signup', { email, password, data: { role, name, phone: isEmail(idf) ? null : normPhone(idf) } });
    if (!j.access_token) throw new Error('انعمل الحساب بس بحاجة تأكيد إيميل. لازم إيقاف "Confirm email" بإعدادات Supabase');
    setSession(j);
    await loadProfile();
    emit('auth');
    return profile;
  }
  async function signIn({ idf, password }) {
    const j = await authPost('token?grant_type=password', { email: loginEmail(idf), password });
    setSession(j);
    await loadProfile();
    emit('auth');
    return profile;
  }
  let refreshing = null;
  async function refresh() {
    if (!session) throw new Error('مش مسجّلة دخول');
    if (!refreshing) refreshing = authPost('token?grant_type=refresh_token', { refresh_token: session.refresh_token })
      .then(setSession)
      .catch((e) => { if (!e.offline && /refresh|invalid|not found/i.test(e.message)) { signOutLocal(); emit('auth'); } throw e; })
      .finally(() => { refreshing = null; });
    return refreshing;
  }
  async function token() {
    if (!session) throw new Error('مش مسجّلة دخول');
    if (session.expires_at - 60 < Date.now() / 1000) await refresh();
    return session.access_token;
  }
  function signOutLocal() {
    session = null; profile = null;
    ls.set(LS_AUTH, null); ls.set(LS_PROFILE, null);
  }
  async function signOut() {
    try { if (session) await raw(`${BASE}/auth/v1/logout`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + session.access_token } }); } catch (e) {}
    signOutLocal();
    emit('auth');
  }

  // ---------- REST ----------
  async function api(path, { method = 'GET', body, headers = {}, retry = true } = {}) {
    const t = await token();
    const res = await raw(BASE + path, {
      method,
      headers: Object.assign({ apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, headers),
      body: body === undefined ? undefined : (body instanceof Blob ? body : JSON.stringify(body))
    });
    if (res.status === 401 && retry) { await refresh(); return api(path, { method, body, headers, retry: false }); }
    const j = await readJson(res);
    if (!res.ok) { const e = new Error(niceError(j, res.status)); e.status = res.status; throw e; }
    return j;
  }
  const rpc = (fn, args = {}) => api('/rest/v1/rpc/' + fn, { method: 'POST', body: args });

  async function loadProfile() {
    const uid = session && session.user.id;
    if (!uid) return null;
    const rows = await api(`/rest/v1/profiles?id=eq.${uid}&select=id,role,name,phone,teacher_id`);
    const p = rows && rows[0];
    if (!p) throw new Error('ما لقيت ملف الحساب. تأكدي إنه أوامر SQL انشغلت');
    if (p.teacher_id) {
      try { const t = await api(`/rest/v1/profiles?id=eq.${p.teacher_id}&select=name`); p.teacher_name = t && t[0] ? t[0].name : ''; } catch (e) {}
    }
    profile = p;
    ls.set(LS_PROFILE, profile);
    return profile;
  }

  // ---------- المزامنة (الطالبة) ----------
  const cursorKey = () => 'rafiqa.cursor.' + (session ? session.user.id : '');
  const isoTs = (s) => { const d = new Date(s); return isNaN(d) ? s : d.toISOString(); };
  let state = { syncing: false, last: ls.get('rafiqa.lastSync'), error: '', pending: 0 };
  let timer = null, running = null;

  function strip(r) { const d = Object.assign({}, r); delete d._dirty; return d; }
  async function push() {
    const uid = session.user.id;
    const batch = [];
    for (const col of SYNC_COLS) {
      if (STUDENT_READONLY.includes(col)) continue;
      for (const r of (await DB.dirty(col)) || []) {
        batch.push({ col, id: String(r.id), updated_at: r.updated_at, row: { user_id: uid, col, id: String(r.id), data: strip(r), updated_at: r.updated_at, deleted: !!r.deleted } });
      }
    }
    state.pending = batch.length;
    for (let i = 0; i < batch.length; i += 200) {
      const part = batch.slice(i, i + 200);
      await rpc('push_records', { rows: part.map((b) => b.row) });
      for (const b of part) await DB.markCleanIf(b.col, b.id, b.updated_at);
      state.pending = Math.max(0, batch.length - i - part.length);
    }
    return batch.length;
  }
  async function pullRows(uid, since) {
    const out = [];
    let cur = since;
    for (let k = 0; k < 50; k++) {
      const rows = await api(`/rest/v1/records?user_id=eq.${uid}&synced_at=gt.${encodeURIComponent(cur)}&order=synced_at.asc&limit=1000&select=col,id,data,updated_at,deleted,synced_at`);
      out.push(...rows);
      if (rows.length < 1000) break;
      cur = rows[rows.length - 1].synced_at;
    }
    return out;
  }
  async function pull() {
    const uid = session.user.id;
    const since = ls.get(cursorKey()) || '1970-01-01T00:00:00Z';
    const rows = await pullRows(uid, since);
    let changed = 0;
    for (const r of rows) {
      const row = Object.assign({}, r.data || {}, { id: r.id, updated_at: isoTs(r.updated_at), deleted: !!r.deleted });
      if (await DB.applyRemote(r.col, row)) changed++;
    }
    if (rows.length) ls.set(cursorKey(), rows[rows.length - 1].synced_at);
    return changed;
  }
  async function sync() {
    if (!session || !profile || profile.role !== 'student') return;
    if (running) return running;
    running = (async () => {
      state.syncing = true; state.error = ''; emit('sync');
      try {
        await push();
        const changed = await pull();
        await flushDeferred();
        state.last = new Date().toISOString(); ls.set('rafiqa.lastSync', state.last);
        // نحدّث اسم المحفّظة والربط من وقت لوقت
        try { await loadProfile(); } catch (e) {}
        if (changed) emit('data');
      } catch (e) {
        state.error = e.offline ? 'بدون نت: رح نرفع لما يرجع' : e.message;
      } finally {
        state.syncing = false; running = null; emit('sync');
      }
    })();
    return running;
  }
  function schedule(ms = 2500) {
    if (!session) return;
    clearTimeout(timer);
    timer = setTimeout(sync, ms);
  }

  // ---------- التسجيلات (Storage) ----------
  async function upload(path, blob, mime) {
    const t = await token();
    const res = await raw(`${BASE}/storage/v1/object/recordings/${path}`, {
      method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': mime.split(';')[0], 'x-upsert': 'true' }, body: blob
    });
    if (!res.ok) throw new Error(niceError(await readJson(res), res.status));
  }
  async function download(path) {
    const t = await token();
    const res = await raw(`${BASE}/storage/v1/object/authenticated/recordings/${path}`, { cache: 'no-store', headers: { apikey: KEY, Authorization: 'Bearer ' + t } });
    if (!res.ok) throw new Error(niceError(await readJson(res), res.status));
    return res.blob();
  }
  async function removeFile(path) {
    const t = await token();
    const res = await raw(`${BASE}/storage/v1/object/recordings`, {
      method: 'DELETE', headers: { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [path] })
    });
    if (!res.ok) throw new Error(niceError(await readJson(res), res.status));
  }
  // التسجيلات المؤجّلة اللي انعملت بدون نت: نرفعها لما يرجع
  async function flushDeferred() {
    for (const d of DB.all('deferred').filter((x) => x.status === 'local' && x.recId)) {
      const rec = await DB.getAsync('recordings', d.recId);
      if (!rec) { await DB.put('deferred', Object.assign({}, d, { status: 'lost' })); continue; }
      const path = `${session.user.id}/${d.id}.${d.ext || 'webm'}`;
      await upload(path, rec.blob, rec.mime);
      await DB.put('deferred', Object.assign({}, d, { status: 'sent', path, recId: null, sent: new Date().toISOString() }));
      await DB.remove('recordings', d.recId);
    }
  }

  // ---------- المحفّظة ----------
  const myStudents = () => api(`/rest/v1/profiles?teacher_id=eq.${session.user.id}&select=id,name,phone,created_at&order=name.asc`);
  async function studentRecords(sid) {
    const rows = await pullRows(sid, '1970-01-01T00:00:00Z');
    return rows.map((r) => ({ col: r.col, row: Object.assign({}, r.data || {}, { id: r.id, updated_at: isoTs(r.updated_at), deleted: !!r.deleted }) }));
  }
  // كتابة المحفّظة على بيانات طالبة (أخطاء، جلسات، إعادة، إعدادات، اعتذار)
  const OUTBOX = 'rafiqa.outbox';
  async function teacherPut(sid, col, obj) {
    const row = Object.assign({}, obj, { id: String(obj.id || DB.uuid()), updated_at: new Date().toISOString(), deleted: !!obj.deleted });
    const rec = { user_id: sid, col, id: row.id, data: row, updated_at: row.updated_at, deleted: row.deleted };
    try { await rpc('push_records', { rows: [rec] }); }
    catch (e) {
      if (!e.offline) throw e;
      const box = ls.get(OUTBOX) || []; box.push(rec); ls.set(OUTBOX, box);
    }
    return row;
  }
  async function flushOutbox() {
    const box = ls.get(OUTBOX) || [];
    if (!box.length || !session) return;
    try { await rpc('push_records', { rows: box }); ls.set(OUTBOX, []); } catch (e) {}
  }

  // ---------- التشغيل ----------
  function init() {
    DB.onWrite = () => { if (session && profile && profile.role === 'student') schedule(); };
    window.addEventListener('online', () => { sync(); flushOutbox(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { sync(); flushOutbox(); } });
    setInterval(() => { if (!document.hidden) sync(); }, 60000);
    if (session) { sync(); flushOutbox(); }
  }

  window.Cloud = {
    init, signUp, signIn, signOut, loadProfile, sync, schedule, rpc, api,
    upload, download, removeFile, myStudents, studentRecords, teacherPut, flushOutbox,
    normPhone, isEmail,
    on(f) { listeners.add(f); return () => listeners.delete(f); },
    get session() { return session; },
    get profile() { return profile; },
    get uid() { return session ? session.user.id : null; },
    get role() { return profile ? profile.role : null; },
    get state() { return state; },
    PHONE_DOMAIN
  };
})();
