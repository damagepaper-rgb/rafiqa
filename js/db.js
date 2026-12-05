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
  const DB_VER = 1;
  const COLLECTIONS = ['settings', 'memorized', 'days', 'mistakes', 'dedications', 'recordings'];
  const IN_MEMORY = ['settings', 'memorized', 'days', 'mistakes', 'dedications']; // recordings تبقى على القرص فقط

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

  function tx(col, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = idb.transaction(col, mode);
      const st = t.objectStore(col);
      let result;
      const r = fn(st);
      if (r) r.onsuccess = () => { result = r.result; };
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
    });
  }

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    }));

  const DB = {
    uuid,
    async init() {
      idb = await open();
      for (const c of IN_MEMORY) {
        const rows = await tx(c, 'readonly', (st) => st.getAll());
        mem[c] = new Map(rows.filter((r) => !r.deleted).map((r) => [r.id, r]));
      }
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    },
    // قراءة متزامنة
    get(col, id) { return mem[col].get(String(id)) || null; },
    all(col) { return [...mem[col].values()]; },
    // كتابة
    async put(col, obj) {
      const row = Object.assign({}, obj, { id: String(obj.id || uuid()), updated_at: new Date().toISOString(), deleted: false, _dirty: 1 });
      if (mem[col]) mem[col].set(row.id, row);
      await tx(col, 'readwrite', (st) => st.put(row));
      return row;
    },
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
