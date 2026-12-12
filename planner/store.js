/* 데이터 저장 + 동기화 (앱과 위젯 화면이 함께 사용) */
'use strict';

const QUADS = [
  { id: 1, name: '중요 + 긴급', cls: 'q1' },
  { id: 2, name: '중요', cls: 'q2' },
  { id: 3, name: '긴급', cls: 'q3' },
  { id: 4, name: '둘 다 아님', cls: 'q4' },
];

const LS_DATA = 'planner.data.v1';
const LS_META = 'planner.meta.v1';
const WD = ['일', '월', '화', '수', '목', '금', '토'];

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const todayStr = () => ymd(new Date());
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const fmtDateKo = (s) => { const d = parseYmd(s); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`; };

function readJSON(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch (_) { return fallback; }
}

const Store = {
  data: null,
  meta: null,
  listeners: [],
  syncing: false,
  syncTimer: null,

  init() {
    this.data = readJSON(LS_DATA, null) || { tasks: {}, trees: {}, profile: { name: '', motto: '', updatedAt: 0 } };
    this.data.tasks ||= {}; this.data.trees ||= {};
    this.data.profile ||= { name: '', motto: '', updatedAt: 0 };
    this.meta = readJSON(LS_META, {}) || {};
    window.addEventListener('storage', (e) => {
      if (e.key === LS_DATA) { this.data = readJSON(LS_DATA, this.data); this.emit(); }
    });
  },

  on(fn) { this.listeners.push(fn); },
  emit() { this.listeners.forEach((fn) => fn()); },

  persist({ sync = true } = {}) {
    localStorage.setItem(LS_DATA, JSON.stringify(this.data));
    this.writeWidgetSnapshot();
    this.emit();
    if (sync) this.scheduleSync();
  },
  saveMeta() { localStorage.setItem(LS_META, JSON.stringify(this.meta)); },

  // ----- 일정
  tasks() { return Object.values(this.data.tasks).filter((t) => !t.deleted); },
  tasksOn(date) { return this.tasks().filter((t) => t.date === date); },
  overdue() { const t = todayStr(); return this.tasks().filter((x) => !x.done && x.date < t); },

  upsertTask(t) {
    const now = Date.now();
    const prev = t.id ? this.data.tasks[t.id] : null;
    const task = { ...(prev || { id: uid(), createdAt: now, done: false }), ...t, updatedAt: now };
    if (!task.id) task.id = uid();
    if (task.done && !task.doneAt) task.doneAt = now;
    if (!task.done) task.doneAt = null;
    this.data.tasks[task.id] = task;
    this.persist();
    return task;
  },
  toggleTask(id) {
    const t = this.data.tasks[id]; if (!t) return;
    this.upsertTask({ id, done: !t.done, doneAt: !t.done ? Date.now() : null });
  },
  deleteTask(id) {
    const t = this.data.tasks[id]; if (!t) return;
    this.data.tasks[id] = { id, deleted: true, updatedAt: Date.now() };
    this.persist();
  },
  moveOverdueToToday() {
    const t = todayStr(); const now = Date.now();
    const list = this.overdue();
    list.forEach((x) => { this.data.tasks[x.id] = { ...x, date: t, updatedAt: now }; });
    this.persist();
    return list.length;
  },

  // ----- 나무
  trees() { return Object.values(this.data.trees).filter((t) => !t.deleted); },
  addTree(tree) {
    const t = { id: uid(), ...tree, updatedAt: Date.now() };
    this.data.trees[t.id] = t; this.persist(); return t;
  },

  // ----- 프로필
  setProfile(p) { this.data.profile = { ...this.data.profile, ...p, updatedAt: Date.now() }; this.persist(); },

  // ----- 위젯용 요약 (Windows 위젯이 서비스워커를 통해 읽음)
  widgetSnapshot(date = todayStr()) {
    const list = this.tasksOn(date);
    const out = { date: fmtDateKo(date) };
    QUADS.forEach((q) => {
      const items = list.filter((t) => t.quad === q.id && !t.done)
        .sort((a, b) => (a.time || '99') .localeCompare(b.time || '99'));
      out['q' + q.id] = {
        name: q.name,
        count: items.length,
        items: items.slice(0, 4).map((t) => ({ title: (t.time ? t.time + ' ' : '') + t.title })),
        more: items.length > 4 ? `+${items.length - 4}개 더` : '',
      };
    });
    return out;
  },
  writeWidgetSnapshot() {
    if (!('caches' in window)) return;
    const url = new URL('widgets/data.json', location.href).href;
    caches.open('planner-widget').then((c) => c.put(url, new Response(JSON.stringify(this.widgetSnapshot()), { headers: { 'content-type': 'application/json' } })))
      .then(() => navigator.serviceWorker?.controller?.postMessage({ type: 'widget-refresh' }))
      .catch(() => {});
  },

  // ----- 동기화 (Google Apps Script 웹 앱)
  syncConfigured() { return !!(this.meta.syncUrl && this.meta.syncKey); },
  scheduleSync(delay = 1200) {
    if (!this.syncConfigured()) return;
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => this.sync(), delay);
  },
  async sync() {
    if (!this.syncConfigured() || this.syncing) return { ok: false, skipped: true };
    if (!navigator.onLine) return { ok: false, error: '오프라인' };
    this.syncing = true; this.meta.syncState = 'syncing'; this.emit();
    try {
      const res = await fetch(this.meta.syncUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'sync', key: this.meta.syncKey, data: this.data }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || '동기화 실패');
      this.data = mergeData(this.data, json.data || {});
      localStorage.setItem(LS_DATA, JSON.stringify(this.data));
      this.writeWidgetSnapshot();
      this.meta.lastSync = Date.now(); this.meta.syncState = 'ok'; this.meta.syncError = '';
      return { ok: true };
    } catch (err) {
      this.meta.syncState = 'error'; this.meta.syncError = String(err.message || err);
      return { ok: false, error: this.meta.syncError };
    } finally {
      this.syncing = false; this.saveMeta(); this.emit();
    }
  },
};

function mergeMap(a = {}, b = {}) {
  const out = { ...a };
  Object.values(b).forEach((item) => {
    if (!item || !item.id) return;
    const cur = out[item.id];
    if (!cur || (item.updatedAt || 0) > (cur.updatedAt || 0)) out[item.id] = item;
  });
  return out;
}
function mergeData(a, b) {
  const pa = a.profile || {}, pb = b.profile || {};
  return {
    tasks: mergeMap(a.tasks, b.tasks),
    trees: mergeMap(a.trees, b.trees),
    profile: (pb.updatedAt || 0) > (pa.updatedAt || 0) ? pb : pa,
  };
}

Store.init();
