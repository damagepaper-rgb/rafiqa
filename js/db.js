/* رفيقة الحفظ — طبقة البيانات
 *
 * كل البيانات تُحفظ على الجهاز في IndexedDB وتعمل بدون إنترنت.
 * مصمّمة لتُربط لاحقاً مع Supabase:
 *  - كل سجل له id نصي ثابت (uuid أو مفتاح طبيعي)، وحقل updated_at بتوقيت ISO، وحقل deleted للحذف الناعم.
 *  - كل كتابة تضع _dirty = 1، فيكفي لاحقاً رفع السجلات التي عليها _dirty ثم تصفيرها (outbox).
 *  - أسماء المجموعات تطابق أسماء الجداول المقترحة في Supabase:
 *      settings, memorized, days, mistakes, dedications, recordings
 *  - التسجيلات الصوتية (recordings) فيها blob؛ عند الربط تُرفع إلى Supabase Storage ويُحفظ رابطها.
 *
 * الواجهة متزامنة للقراءة (من نسخة في الذاكرة) وغير متزامنة للكتابة.
 */
(function () {
  'use strict';

  const DB_NAME = 'rafiqa';
  const DB_VER = 2;
  const COLLECTIONS = ['settings', 'memorized', 'days', 'mistakes', 'dedications', 'recordings', 'sessions', 'redo', 'texcuse', 'tsettings', 'deferred'];
  const IN_MEMORY = ['settings', 'memorized', 'days', 'mistakes', 'dedications', 'sessions', 'redo', 'texcuse', 'tsettings', 'deferred']; // recordings تبقى على القرص فقط

  let idb = null;
  const mem = {};

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const d = req.result;
        for (const c of COLLECTIONS) {
          if (!d.objectStoreNames.contains(c)) {
            const st = d.createObjectStore(c, { keyPath: 'id' });
            st.createIndex('_dirty', '_dirty');
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
      req.onblocked = () => reject(new Error('IndexedDB blocked: سكّري التطبيق من كل النوافذ وافتحيه مرة ثانية'));
      setTimeout(() => reject(new Error('IndexedDB timeout')), 6000);
    });
  }

  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + ' timeout')), ms))]);

  // ---------- خطة بديلة: إذا IndexedDB معطّل على الجهاز نحفظ في localStorage ----------
  let fallback = false;
  const LS_KEY = 'rafiqa.lsdb';
  const lsMem = { recordings: new Map() }; // التسجيلات كبيرة على localStorage، تبقى في الذاكرة فقط
  // إذا حتى localStorage محظور (إعدادات المتصفح تمنع حفظ بيانات المواقع) نحفظ بالذاكرة فقط
  const lsWorks = (() => { try { localStorage.setItem('rafiqa.__t', '1'); localStorage.removeItem('rafiqa.__t'); return true; } catch (e) { return false; } })();
  let memAll = {};
  function lsLoad() { if (!lsWorks) return memAll; try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch (e) { return {}; } }
  function lsSave(all) { if (!lsWorks) { memAll = all; return; } try { localStorage.setItem(LS_KEY, JSON.stringify(all)); } catch (e) {} }
  function lsTx(col, op, arg) {
    if (col === 'recordings') {
      const m = lsMem.recordings;
      if (op === 'getAll') return [...m.values()];
      if (op === 'get') return m.get(arg);
      if (op === 'put') { m.set(arg.id, arg); return; }
      if (op === 'clear') { m.clear(); return; }
    }
    const all = lsLoad();
    const t = all[col] || {};
    if (op === 'getAll') return Object.values(t);
    if (op === 'get') return t[arg];
    if (op === 'put') { t[arg.id] = arg; all[col] = t; lsSave(all); return; }
    if (op === 'clear') { delete all[col]; lsSave(all); }
  }

  function tx(col, mode, fn) {
    if (fallback) {
      // نحاكي واجهة IndexedDB البسيطة المستخدمة هنا
      let out;
      fn({
        getAll: () => { out = lsTx(col, 'getAll'); },
        get: (id) => { out = lsTx(col, 'get', id); },
        put: (row) => { lsTx(col, 'put', row); },
        clear: () => { lsTx(col, 'clear'); },
        index: () => ({ getAll: () => { out = lsTx(col, 'getAll').filter((r) => r._dirty === 1); } })
      });
      return Promise.resolve(out);
    }
    return new Promise((resolve, reject) => {
      const t = idb.transaction(col, mode);
      const st = t.objectStore(col);
      let result;
      const r = fn(st);
      if (r) r.onsuccess = () => { result = r.result; };
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error || new Error('IndexedDB error'));
      t.onabort = () => reject(t.error || new Error('IndexedDB aborted'));
    });
  }

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    }));

  const DB = {
    uuid,
    async init() {
      const load = async () => {
        for (const c of IN_MEMORY) {
          window.__boot = 'db-read:' + c;
          const rows = (await tx(c, 'readonly', (st) => st.getAll())) || [];
          mem[c] = new Map(rows.filter((r) => !r.deleted).map((r) => [r.id, r]));
        }
      };
      try {
        if (!window.indexedDB || /[?&]noidb\b/.test(location.search)) throw new Error('no IndexedDB');
        if (/[?&]blocked\b/.test(location.search)) throw new Error('SecurityError (test)');
        window.__boot = 'db-open';
        idb = await withTimeout(open(), 5000, 'IndexedDB open');
        await withTimeout(load(), 5000, 'IndexedDB read');
      } catch (e) {
        // قاعدة البيانات لا تستجيب: نكمل بالخطة البديلة حتى يفتح التطبيق
        console.warn('IndexedDB unavailable, using localStorage', e);
        DB.fallbackReason = String(e && e.message || e);
        fallback = true;
        await load();
      }
      window.__boot = 'db-ok';
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    },
    get fallback() { return fallback; },
    // المتصفح يمنع أي حفظ: لا IndexedDB ولا localStorage
    get blocked() { return fallback && (!lsWorks || /security|SecurityError/i.test(DB.fallbackReason || '')); },
    get lsWorks() { return lsWorks; },
    // قراءة متزامنة
    get(col, id) { return mem[col].get(String(id)) || null; },
    all(col) { return [...mem[col].values()]; },
    // كتابة
    async put(col, obj) {
      const row = Object.assign({}, obj, { id: String(obj.id || uuid()), updated_at: new Date().toISOString(), deleted: false, _dirty: 1 });
      if (mem[col]) mem[col].set(row.id, row);
      await tx(col, 'readwrite', (st) => st.put(row));
      if (DB.onWrite) DB.onWrite(col);
      return row;
    },
    // سجل جاي من السيرفر: نحفظه كما هو بدون ما نعلّمه للرفع
    async applyRemote(col, row) {
      if (!COLLECTIONS.includes(col) || col === 'recordings') return false;
      const cur = mem[col] ? (mem[col].get(String(row.id)) || null) : null;
      const local = cur || (mem[col] ? null : await tx(col, 'readonly', (st) => st.get(String(row.id))));
      // إذا عنا نسخة محلية أحدث ما بنلمسها
      if (local && local.updated_at && row.updated_at && local.updated_at >= row.updated_at) return false;
      // نسخة محلية مش مرفوعة ومحذوفة؟ الأحدث بيربح (فوق)
      const r = Object.assign({}, row, { id: String(row.id), _dirty: 0 });
      if (mem[col]) { if (r.deleted) mem[col].delete(r.id); else mem[col].set(r.id, r); }
      await tx(col, 'readwrite', (st) => st.put(r));
      return true;
    },
    // بعد الرفع: نصفّر علامة الرفع بس إذا السجل ما تغيّر خلال الرفع
    async markCleanIf(col, id, updated_at) {
      const r = await tx(col, 'readonly', (st) => st.get(String(id)));
      if (!r || r.updated_at !== updated_at) return;
      r._dirty = 0;
      await tx(col, 'readwrite', (st) => st.put(r));
      if (mem[col] && mem[col].has(String(id))) mem[col].get(String(id))._dirty = 0;
    },
    COLLECTIONS,
    async patch(col, id, fields) {
      const cur = col in mem ? DB.get(col, id) : await DB.getAsync(col, id);
      return DB.put(col, Object.assign({}, cur || { id }, fields));
    },
    async remove(col, id) {
      // حذف ناعم حتى تعرف المزامنة لاحقاً أن السجل حُذف
      const cur = col in mem ? DB.get(col, id) : await DB.getAsync(col, id);
      if (!cur) return;
      const row = Object.assign({}, cur, { deleted: true, updated_at: new Date().toISOString(), _dirty: 1 });
      if (col === 'recordings') delete row.blob;
      if (mem[col]) mem[col].delete(String(id));
      await tx(col, 'readwrite', (st) => st.put(row));
      if (DB.onWrite) DB.onWrite(col);
    },
    // للمجموعات غير المحمّلة في الذاكرة (التسجيلات)
    async getAsync(col, id) {
      const r = await tx(col, 'readonly', (st) => st.get(String(id)));
      return r && !r.deleted ? r : null;
    },
    // تجهيز المزامنة: السجلات التي تغيّرت ولم تُرفع بعد
    async dirty(col) { return tx(col, 'readonly', (st) => st.index('_dirty').getAll(1)); },
    async markClean(col, ids) {
      for (const id of ids) {
        const r = await tx(col, 'readonly', (st) => st.get(id));
        if (r) { r._dirty = 0; await tx(col, 'readwrite', (st) => st.put(r)); if (mem[col] && mem[col].has(id)) mem[col].get(id)._dirty = 0; }
      }
    },
    async exportAll() {
      const out = {};
      for (const c of IN_MEMORY) out[c] = DB.all(c);
      return out;
    },
    async wipe() {
      for (const c of COLLECTIONS) { await tx(c, 'readwrite', (st) => st.clear()); if (mem[c]) mem[c].clear(); }
    }
  };

  window.DB = DB;
})();
