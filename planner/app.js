'use strict';
/* 화면 */
const $ = (s, r = document) => r.querySelector(s);
const ICON = {
  chevL: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  chevR: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  chevD: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  grid: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r="1"/><circle cx="4.8" cy="12" r="1"/><circle cx="4.8" cy="17.5" r="1"/></svg>',
  expand: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  sync: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.6-4.5M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5M20 20v-4h-4"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

const ui = {
  tab: 'todo',
  mode: localStorage.getItem('planner.mode') || 'matrix',
  date: todayStr(),
  calMonth: null,
  recPeriod: 'week',
  focusMin: Number(localStorage.getItem('planner.focusMin')) || 25,
};
const quadOf = (id) => QUADS.find((q) => q.id === Number(id)) || QUADS[3];

function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 1800);
}

/* ---------- 공통 조각 */
function taskHTML(t, { showQuad = false, showDate = false } = {}) {
  const q = quadOf(t.quad);
  const late = !t.done && t.date < todayStr();
  const meta = [];
  if (showQuad) meta.push(`<span class="qtag">${q.name}</span>`);
  if (showDate || late) meta.push(`<span class="d">${fmtDateKo(t.date)}</span>`);
  if (t.time) meta.push(`<span>${t.time}</span>`);
  if (t.memo) meta.push(`<span class="memo-i">${esc(t.memo.split('\n')[0])}</span>`);
  return `<div class="task ${q.cls} ${t.done ? 'done' : ''} ${late ? 'overdue-t' : ''}">
    <button class="check" data-toggle="${t.id}" aria-label="완료">${ICON.check}</button>
    <button class="body" data-edit="${t.id}"><div class="t">${esc(t.title)}</div>${meta.length ? `<div class="m">${meta.join('')}</div>` : ''}</button>
  </div>`;
}
const byTime = (a, b) => (a.done - b.done) || (a.time || '99:99').localeCompare(b.time || '99:99') || (a.createdAt - b.createdAt);

function dotsFor(date, max = 4) {
  const qs = [...new Set(Store.tasksOn(date).filter((t) => !t.done).map((t) => t.quad))].sort().slice(0, max);
  return qs.map((id) => `<i class="${quadOf(id).cls}"></i>`).join('');
}

function monthHTML(monthStr, sel) {
  const first = parseYmd(monthStr.slice(0, 7) + '-01');
  const start = ymd(new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay()));
  const today = todayStr();
  let cells = WD.map((w) => `<div class="wh">${w}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i);
    const out = parseYmd(d).getMonth() !== first.getMonth();
    if (i === 35 && out) break;
    cells += `<button class="mday ${out ? 'out' : ''} ${d === sel ? 'sel' : ''} ${d === today ? 'today' : ''}" data-pick="${d}"><span class="num">${parseYmd(d).getDate()}</span><span class="dots">${dotsFor(d, 4)}</span></button>`;
  }
  return `<div class="month-head">
      <button class="icon-btn" data-month="-1">${ICON.chevL}</button>
      <div class="mt">${first.getFullYear()}년 ${first.getMonth() + 1}월</div>
      <button class="icon-btn" data-month="1">${ICON.chevR}</button>
    </div><div class="month-grid">${cells}</div>`;
}
function shiftMonth(m, n) { const d = parseYmd(m.slice(0, 7) + '-01'); d.setMonth(d.getMonth() + n); return ymd(d); }

/* ---------- 할일 (4분면 / 리스트) */
function renderTodo() {
  const sel = ui.date, today = todayStr();
  const weekStart = addDays(sel, -parseYmd(sel).getDay());
  let week = `<button class="nav" data-week="-1">${ICON.chevL}</button>`;
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i), dd = parseYmd(d);
    week += `<button class="day ${dd.getDay() === 0 ? 'sun' : ''} ${d === sel ? 'sel' : ''} ${d === today ? 'today' : ''}" data-day="${d}">
      <span class="wd">${WD[dd.getDay()]}</span><span class="num">${dd.getDate()}</span><span class="dots">${dotsFor(d, 4)}</span></button>`;
  }
  week += `<button class="nav" data-week="1">${ICON.chevR}</button>`;

  const overdue = Store.overdue();
  const tasks = Store.tasksOn(sel);
  let body;
  if (ui.mode === 'matrix') {
    body = `<div class="matrix ${overdue.length ? 'has-overdue' : ''}">` + QUADS.map((q) => {
      const items = tasks.filter((t) => t.quad === q.id).sort(byTime);
      const open = items.filter((t) => !t.done).length;
      return `<section class="cell ${q.cls}">
        <div class="cell-head"><span class="name">${q.name}</span><span class="count">${open}</span></div>
        <button class="expand" data-expand="${q.id}" aria-label="펼치기">${ICON.expand}</button>
        <div class="cell-list">${items.map((t) => taskHTML(t)).join('') || '<div class="empty">비어 있음</div>'}</div>
        <button class="plus" data-add="${q.id}" aria-label="${q.name}에 추가">${ICON.plus}</button>
      </section>`;
    }).join('') + '</div>';
  } else {
    const open = tasks.filter((t) => !t.done).sort((a, b) => byTime(a, b) || a.quad - b.quad);
    const done = tasks.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    body = open.length ? `<div class="list-card">${open.map((t) => taskHTML(t, { showQuad: true })).join('')}</div>`
      : `<div class="empty-big">이 날 할 일이 없어요</div>`;
    if (done.length) body += `<div class="section-title">완료 ${done.length}</div><div class="list-card">${done.map((t) => taskHTML(t, { showQuad: true })).join('')}</div>`;
  }

  $('#view').className = 'todo-view ' + (ui.mode === 'matrix' ? 'matrix-mode' : '');
  $('#view').innerHTML = `
    <header class="topbar">
      <div class="left">${sel !== today ? '<button class="pill" data-go-today>오늘</button>' : ''}</div>
      <button class="title-btn" data-open-cal>${fmtDateKo(sel)} ${ICON.chevD}</button>
      <div class="right"><button class="icon-btn" data-mode title="${ui.mode === 'matrix' ? '리스트형으로' : '4분면으로'}">${ui.mode === 'matrix' ? ICON.list : ICON.grid}</button></div>
    </header>
    <div class="week" id="week">${week}</div>
    ${overdue.length ? `<div class="overdue"><span>밀린 일 <b>${overdue.length}개</b></span><button data-move-overdue>오늘로 옮기기</button></div>` : ''}
    ${body}`;
  bindSwipe($('#week'), (dir) => { ui.date = addDays(ui.date, dir * 7); render(); });
}

/* ---------- 캘린더 */
function renderCalendar() {
  ui.calMonth ||= ui.date;
  const list = Store.tasksOn(ui.date).sort(byTime);
  $('#view').innerHTML = `
    <div class="page-title">캘린더</div>
    <div class="card">${monthHTML(ui.calMonth, ui.date)}</div>
    <div class="section-title"><span>${fmtDateKo(ui.date)}</span><button class="link-btn" data-add-date>+ 추가</button></div>
    ${list.length ? `<div class="list-card">${list.map((t) => taskHTML(t, { showQuad: true })).join('')}</div>` : '<div class="empty-big">일정이 없어요</div>'}`;
}

/* ---------- 기록 */
function periodRange(p) {
  const t = todayStr(), d = parseYmd(t);
  if (p === 'today') return [t, t];
  if (p === 'week') { const s = addDays(t, -d.getDay()); return [s, addDays(s, 6)]; }
  if (p === 'month') return [ymd(new Date(d.getFullYear(), d.getMonth(), 1)), ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
  return ['0000-00-00', '9999-99-99'];
}
function ringSVG(pct, color = 'var(--ink)', size = 104, w = 10) {
  const r = (size - w) / 2, c = 2 * Math.PI * r;
  return `<svg width="${size}" height="${size}" style="transform:rotate(-90deg)"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#efefec" stroke-width="${w}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}"/></svg>`;
}
function renderRecord() {
  const [s, e] = periodRange(ui.recPeriod);
  const tasks = Store.tasks().filter((t) => t.date >= s && t.date <= e);
  const done = tasks.filter((t) => t.done);
  const pct = tasks.length ? done.length / tasks.length : 0;
  const groups = {};
  done.forEach((t) => (groups[t.date] ||= []).push(t));
  const days = Object.keys(groups).sort().reverse();
  const P = [['today', '오늘'], ['week', '이번 주'], ['month', '이번 달'], ['all', '전체']];
  $('#view').innerHTML = `
    <div class="page-title">기록</div>
    <div class="seg">${P.map(([k, n]) => `<button class="${ui.recPeriod === k ? 'on' : ''}" data-period="${k}">${n}</button>`).join('')}</div>
    <div class="card">
      <div class="rate">
        <div class="ring">${ringSVG(pct)}<div class="pct">${Math.round(pct * 100)}%</div></div>
        <div class="stats">
          <div class="stat"><div class="v">${done.length}</div><div class="k">완료</div></div>
          <div class="stat"><div class="v">${tasks.length - done.length}</div><div class="k">남음</div></div>
          <div class="stat"><div class="v">${tasks.length}</div><div class="k">전체</div></div>
        </div>
      </div>
      <div class="qbars">${QUADS.map((q) => {
        const all = tasks.filter((t) => t.quad === q.id), d = all.filter((t) => t.done).length;
        return `<div class="qbar ${q.cls}"><span class="nm">${q.name}</span><span class="track"><i style="width:${all.length ? (d / all.length) * 100 : 0}%"></i></span><span class="n">${d}/${all.length}</span></div>`;
      }).join('')}</div>
    </div>
    <div class="section-title">완료한 일</div>
    ${days.length ? days.map((d) => `<div class="section-title" style="margin-top:10px">${fmtDateKo(d)}</div>
      <div class="list-card">${groups[d].sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).map((t) => taskHTML(t, { showQuad: true })).join('')}</div>`).join('')
      : '<div class="empty-big">아직 완료한 일이 없어요</div>'}`;
}

/* ---------- 공원 (집중 타이머) */
const TREE_COLORS = ['#2a9d63', '#3fae6f', '#1f8a5b', '#58b77d'];
function treeSVG(p, kind = 0, dead = false, size = 120) {
  p = Math.max(0, Math.min(1, p));
  const leaf = dead ? '#b9a98f' : TREE_COLORS[kind % 4];
  const trunkH = 8 + 30 * p, cy = 92 - trunkH;
  let crown;
  if (p < 0.2) {
    crown = `<path d="M50 ${92 - trunkH} q-10 -4 -14 -12 q10 0 14 10z M50 ${92 - trunkH} q10 -4 14 -12 q-10 0 -14 10z" fill="${leaf}"/>`;
  } else {
    const r = 10 + 24 * p;
    crown = kind % 2
      ? `<path d="M50 ${cy - r * 1.5} L${50 + r} ${cy + r * 0.4} L${50 - r} ${cy + r * 0.4}z" fill="${leaf}"/><path d="M50 ${cy - r * 0.9} L${50 + r * 1.1} ${cy + r * 1} L${50 - r * 1.1} ${cy + r * 1}z" fill="${leaf}" opacity=".85"/>`
      : `<circle cx="50" cy="${cy - r * 0.35}" r="${r}" fill="${leaf}"/><circle cx="${50 - r * 0.55}" cy="${cy + r * 0.2}" r="${r * 0.6}" fill="${leaf}" opacity=".85"/><circle cx="${50 + r * 0.55}" cy="${cy + r * 0.2}" r="${r * 0.6}" fill="${leaf}" opacity=".85"/>`;
  }
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}"><ellipse cx="50" cy="93" rx="26" ry="4" fill="#dfe9e2"/>
    <rect x="47" y="${92 - trunkH}" width="6" height="${trunkH}" rx="3" fill="${dead ? '#9b8e7c' : '#8a6a4f'}"/>${crown}</svg>`;
}
const Focus = {
  get() { return readJSON('planner.focus', null); },
  set(v) { v ? localStorage.setItem('planner.focus', JSON.stringify(v)) : localStorage.removeItem('planner.focus'); },
  start(min) { this.set({ start: Date.now(), minutes: min, kind: Math.floor(Math.random() * 4) }); },
  check() {
    const f = this.get(); if (!f) return false;
    if (Date.now() - f.start >= f.minutes * 60000) {
      this.set(null);
      Store.addTree({ date: ymd(new Date(f.start + f.minutes * 60000)), minutes: f.minutes, kind: f.kind, dead: false });
      toast('나무 한 그루를 심었어요');
      try { navigator.vibrate?.(200); } catch (_) {}
      return true;
    }
    return false;
  },
  giveUp() {
    const f = this.get(); if (!f) return;
    this.set(null);
    Store.addTree({ date: todayStr(), minutes: Math.floor((Date.now() - f.start) / 60000), kind: f.kind, dead: true });
  },
};
function renderPark() {
  const f = Focus.get();
  const trees = Store.trees();
  const today = todayStr();
  const todays = trees.filter((t) => t.date === today);
  const grown = trees.filter((t) => !t.dead);
  const minutes = grown.reduce((a, t) => a + (t.minutes || 0), 0);
  let timer;
  if (f) {
    const total = f.minutes * 60000, left = Math.max(0, total - (Date.now() - f.start)), p = 1 - left / total;
    const c = 2 * Math.PI * 92;
    timer = `<div class="stage"><svg class="progress" viewBox="0 0 190 190"><circle cx="95" cy="95" r="92" fill="none" stroke="#2a9d63" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}"/></svg>${treeSVG(p, f.kind)}</div>
      <div class="time" id="ftime">${pad(Math.floor(left / 60000))}:${pad(Math.floor((left % 60000) / 1000))}</div>
      <div class="hint">집중하는 동안 나무가 자라요</div>
      <button class="btn" style="max-width:220px;width:100%" data-giveup>포기하기</button>`;
  } else {
    timer = `<div class="stage">${treeSVG(0.05, 0)}</div>
      <div class="time">${pad(ui.focusMin)}:00</div>
      <div class="hint">시간을 고르고 나무를 심어 보세요</div>
      <div class="mins">${[15, 25, 45, 60].map((m) => `<button class="${ui.focusMin === m ? 'on' : ''}" data-min="${m}">${m}분</button>`).join('')}</div>
      <button class="btn primary" style="max-width:220px;width:100%" data-plant>심기 시작</button>`;
  }
  $('#view').innerHTML = `
    <div class="page-title">공원</div>
    <div class="card focus">${timer}</div>
    <div class="card"><div class="stat-grid">
      <div class="stat"><div class="v">${todays.filter((t) => !t.dead).length}</div><div class="k">오늘 심은 나무</div></div>
      <div class="stat"><div class="v">${grown.length}</div><div class="k">전체 나무</div></div>
      <div class="stat"><div class="v">${minutes >= 60 ? Math.floor(minutes / 60) + '시간 ' : ''}${minutes % 60}분</div><div class="k">총 집중 시간</div></div>
    </div></div>
    <div class="section-title">나의 공원</div>
    <div class="card">${trees.length ? `<div class="forest">${trees.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 120).map((t) => `<div class="tree" title="${t.date} · ${t.minutes}분${t.dead ? ' (시듦)' : ''}">${treeSVG(1, t.kind, t.dead, 50)}</div>`).join('')}</div>` : '<div class="empty-big" style="padding:24px 0">아직 심은 나무가 없어요</div>'}</div>`;
}

/* ---------- 프로필 */
function streak() {
  const days = new Set(Store.tasks().filter((t) => t.done).map((t) => t.date));
  let n = 0, d = todayStr();
  if (!days.has(d)) d = addDays(d, -1);
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
function renderProfile() {
  const p = Store.data.profile, m = Store.meta;
  const all = Store.tasks(), done = all.filter((t) => t.done);
  const trees = Store.trees().filter((t) => !t.dead);
  const mins = trees.reduce((a, t) => a + (t.minutes || 0), 0);
  const last = m.lastSync ? new Date(m.lastSync).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '없음';
  $('#view').innerHTML = `
    <div class="page-title">프로필</div>
    <div class="card me">
      <div class="avatar">${esc((p.name || '나').trim().slice(0, 1))}</div>
      <div style="flex:1;min-width:0"><div class="nm">${esc(p.name || '이름을 입력하세요')}</div><div class="mt">${esc(p.motto || '오늘의 한마디를 남겨 보세요')}</div></div>
    </div>
    <div class="card">
      <div class="field"><label>이름</label><input class="input" id="pName" maxlength="20" value="${esc(p.name)}" placeholder="이름" /></div>
      <div class="field" style="margin-bottom:0"><label>한마디</label><input class="input" id="pMotto" maxlength="60" value="${esc(p.motto)}" placeholder="나에게 하는 한마디" /></div>
    </div>
    <div class="section-title">통계</div>
    <div class="card"><div class="stat-grid">
      <div class="stat"><div class="v">${all.length}</div><div class="k">전체 일정</div></div>
      <div class="stat"><div class="v">${done.length}</div><div class="k">완료한 일</div></div>
      <div class="stat"><div class="v">${all.length ? Math.round((done.length / all.length) * 100) : 0}%</div><div class="k">완료율</div></div>
      <div class="stat"><div class="v">${streak()}일</div><div class="k">연속 완료</div></div>
      <div class="stat"><div class="v">${trees.length}</div><div class="k">심은 나무</div></div>
      <div class="stat"><div class="v">${Math.round(mins / 6) / 10}h</div><div class="k">집중 시간</div></div>
    </div></div>
    <div class="section-title"><span>PC·폰 동기화 <span class="sync-dot ${m.syncState || ''}"></span></span><span style="font-weight:500">마지막: ${last}</span></div>
    <div class="card">
      <div class="field"><label>동기화 주소 (Google Apps Script 웹 앱 URL)</label><input class="input" id="sUrl" value="${esc(m.syncUrl || '')}" placeholder="https://script.google.com/macros/s/.../exec" /></div>
      <div class="field"><label>동기화 키 (모든 기기에 같은 값)</label><input class="input" id="sKey" type="password" value="${esc(m.syncKey || '')}" placeholder="4자 이상" /></div>
      ${m.syncState === 'error' ? `<div class="small" style="color:var(--red);margin-bottom:10px">오류: ${esc(m.syncError)}</div>` : ''}
      <div class="btns"><button class="btn primary" data-sync-save>저장하고 동기화</button></div>
      <p class="small">폰과 PC에 같은 주소와 키를 넣으면 같은 일정을 보고 수정할 수 있어요. 설정 방법은 저장소의 <code>planner/README.md</code>를 보세요.</p>
    </div>
    <div class="section-title">앱</div>
    <div class="card">
      <div class="btns" style="margin-top:0">
        <button class="btn" data-install ${deferredInstall ? '' : 'disabled'}>앱으로 설치</button>
        <a class="btn" style="display:grid;place-items:center;text-decoration:none;color:inherit" href="widget.html">위젯 보기</a>
      </div>
      <div class="btns"><button class="btn" data-export>백업 저장</button><button class="btn" data-import>백업 불러오기</button></div>
      <p class="small">iPhone: Safari 공유 버튼 → 홈 화면에 추가. Android·PC: 브라우저 메뉴 → 앱 설치.</p>
    </div>`;
  const save = () => Store.setProfile({ name: $('#pName').value.trim(), motto: $('#pMotto').value.trim() });
  $('#pName').addEventListener('change', save);
  $('#pMotto').addEventListener('change', save);
}

/* ---------- 시트 */
function openSheet(html, { tall = false, onMount } = {}) {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="backdrop"><div class="sheet ${tall ? 'tall' : ''}"><div class="grab"></div>${html}</div></div>`;
  const bd = root.firstElementChild;
  bd.addEventListener('click', (e) => { if (e.target === bd) closeSheet(); });
  onMount?.(bd.firstElementChild);
}
function closeSheet() { $('#sheet-root').innerHTML = ''; sheetRefresh = null; }
let sheetRefresh = null;

function openEditor({ id, quad, date } = {}) {
  const t = id ? Store.data.tasks[id] : { title: '', quad: quad || 1, date: date || ui.date, time: '', memo: '', done: false };
  let curQuad = t.quad, done = !!t.done;
  openSheet(`
    <h3>${id ? '일정 수정' : '일정 추가'}</h3>
    <div class="field"><input class="input title-in" id="eTitle" placeholder="무엇을 할까요?" value="${esc(t.title)}" maxlength="200" /></div>
    <div class="field"><label>분류</label><div class="quad-pick">${QUADS.map((q) => `<button class="${q.cls} ${q.id === curQuad ? 'on' : ''}" data-q="${q.id}"><i></i>${q.name}</button>`).join('')}</div></div>
    <div class="row">
      <div class="field"><label>날짜</label><input class="input" id="eDate" type="date" value="${t.date}" /></div>
      <div class="field"><label>시간</label><input class="input" id="eTime" type="time" value="${t.time || ''}" /></div>
    </div>
    <div class="field"><label>메모</label><textarea class="input" id="eMemo" placeholder="메모">${esc(t.memo || '')}</textarea></div>
    ${id ? `<div class="toggle-row">완료 <button class="switch ${done ? 'on' : ''}" id="eDone"></button></div>` : ''}
    <div class="btns">${id ? '<button class="btn danger" id="eDel">삭제</button>' : ''}<button class="btn" id="eCancel">취소</button><button class="btn primary" id="eSave">저장</button></div>`, {
    onMount(sh) {
      const title = $('#eTitle', sh);
      setTimeout(() => !id && title.focus(), 60);
      sh.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => {
        curQuad = Number(b.dataset.q); sh.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('on', x === b));
      }));
      $('#eDone', sh)?.addEventListener('click', (e) => { done = !done; e.currentTarget.classList.toggle('on', done); });
      $('#eCancel', sh).addEventListener('click', closeSheet);
      $('#eDel', sh)?.addEventListener('click', () => { if (confirm('이 일정을 삭제할까요?')) { Store.deleteTask(id); closeSheet(); toast('삭제했어요'); } });
      const save = () => {
        const v = title.value.trim();
        if (!v) { title.focus(); return; }
        Store.upsertTask({ id, title: v, quad: curQuad, date: $('#eDate', sh).value || ui.date, time: $('#eTime', sh).value, memo: $('#eMemo', sh).value.trim(), done });
        closeSheet(); toast(id ? '수정했어요' : '추가했어요');
      };
      $('#eSave', sh).addEventListener('click', save);
      title.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) save(); });
    },
  });
}

function openQuad(qid) {
  const q = quadOf(qid);
  const draw = (sh) => {
    const items = Store.tasksOn(ui.date).filter((t) => t.quad === q.id).sort(byTime);
    $('#qList', sh).innerHTML = items.map((t) => taskHTML(t)).join('') || '<div class="empty-big">비어 있음</div>';
    $('#qCount', sh).textContent = items.filter((t) => !t.done).length;
  };
  openSheet(`
    <h3 class="${q.cls}"><span style="color:var(--q)">${q.name}</span><span class="count" id="qCount"></span><span style="flex:1"></span>
      <span style="font-size:13px;color:var(--sub);font-weight:600">${fmtDateKo(ui.date)}</span>
      <button class="icon-btn" data-close>${ICON.close}</button></h3>
    <div class="quick ${q.cls}"><input class="input" id="qIn" placeholder="${q.name}에 빠르게 추가" /><button id="qAdd">${ICON.plus}</button></div>
    <div class="list-card ${q.cls}" id="qList" style="flex:1;overflow-y:auto;padding:0 4px"></div>
    <button class="link-btn" style="margin-top:10px" data-add="${q.id}">시간·메모와 함께 추가</button>`, {
    tall: true,
    onMount(sh) {
      draw(sh);
      sheetRefresh = () => draw(sh);
      const add = () => { const v = $('#qIn', sh).value.trim(); if (!v) return; Store.upsertTask({ title: v, quad: q.id, date: ui.date, time: '', memo: '' }); $('#qIn', sh).value = ''; };
      $('#qAdd', sh).addEventListener('click', add);
      $('#qIn', sh).addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) add(); });
    },
  });
}

function openCalendarPicker() {
  let month = ui.date;
  openSheet('<div id="pickCal"></div><div class="btns"><button class="btn" data-pick="' + todayStr() + '">오늘로 이동</button></div>', {
    onMount(sh) {
      const draw = () => { $('#pickCal', sh).innerHTML = monthHTML(month, ui.date); };
      draw();
      sh.addEventListener('click', (e) => {
        const m = e.target.closest('[data-month]');
        if (m) { e.stopPropagation(); month = shiftMonth(month, Number(m.dataset.month)); draw(); }
      }, true);
    },
  });
}

/* ---------- 스와이프 */
function bindSwipe(el, fn) {
  let x0 = null, y0 = 0;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) fn(dx < 0 ? 1 : -1);
    x0 = null;
  });
}

/* ---------- 렌더 / 이벤트 */
function render() {
  $('#view').className = '';
  document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
  ({ todo: renderTodo, calendar: renderCalendar, record: renderRecord, park: renderPark, profile: renderProfile })[ui.tab]();
  sheetRefresh?.();
}

document.addEventListener('click', async (e) => {
  const el = e.target.closest('button, a'); if (!el) return;
  const d = el.dataset;
  if (d.tab) {
    if (d.tab === 'add') return openEditor({ quad: 1, date: ui.date });
    ui.tab = d.tab; if (d.tab === 'calendar') ui.calMonth = ui.date;
    window.scrollTo(0, 0); return render();
  }
  if (d.toggle) return Store.toggleTask(d.toggle);
  if (d.edit) return openEditor({ id: d.edit });
  if (d.add) return openEditor({ quad: Number(d.add), date: ui.date });
  if ('addDate' in d) return openEditor({ quad: 1, date: ui.date });
  if (d.expand) return openQuad(Number(d.expand));
  if ('close' in d) return closeSheet();
  if (d.day) { ui.date = d.day; return render(); }
  if (d.week) { ui.date = addDays(ui.date, Number(d.week) * 7); return render(); }
  if ('goToday' in d) { ui.date = todayStr(); return render(); }
  if ('openCal' in d) return openCalendarPicker();
  if (d.pick) {
    ui.date = d.pick; ui.calMonth = d.pick;
    if ($('#sheet-root').firstChild) closeSheet();
    return render();
  }
  if (d.month && ui.tab === 'calendar' && !el.closest('.sheet')) { ui.calMonth = shiftMonth(ui.calMonth, Number(d.month)); return render(); }
  if ('mode' in d) { ui.mode = ui.mode === 'matrix' ? 'list' : 'matrix'; localStorage.setItem('planner.mode', ui.mode); return render(); }
  if ('moveOverdue' in d) { const n = Store.moveOverdueToToday(); ui.date = todayStr(); toast(`${n}개를 오늘로 옮겼어요`); return render(); }
  if (d.period) { ui.recPeriod = d.period; return render(); }
  if (d.min) { ui.focusMin = Number(d.min); localStorage.setItem('planner.focusMin', ui.focusMin); return render(); }
  if ('plant' in d) { Focus.start(ui.focusMin); return render(); }
  if ('giveup' in d) { if (confirm('포기하면 나무가 시들어요. 포기할까요?')) { Focus.giveUp(); render(); } return; }
  if ('syncSave' in d) {
    Store.meta.syncUrl = $('#sUrl').value.trim(); Store.meta.syncKey = $('#sKey').value.trim(); Store.saveMeta();
    if (!Store.syncConfigured()) return toast('주소와 키를 입력하세요');
    const r = await Store.sync(); toast(r.ok ? '동기화 완료' : '동기화 실패: ' + (r.error || '')); return;
  }
  if ('install' in d && deferredInstall) { deferredInstall.prompt(); deferredInstall = null; return; }
  if ('export' in d) {
    const blob = new Blob([JSON.stringify(Store.data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `일정-백업-${todayStr()}.json`; a.click(); return;
  }
  if ('import' in d) {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
    inp.onchange = async () => {
      try { const data = JSON.parse(await inp.files[0].text()); Store.data = mergeData(Store.data, data); Store.persist(); toast('불러왔어요'); }
      catch (_) { toast('파일을 읽을 수 없어요'); }
    };
    inp.click();
  }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; if (ui.tab === 'profile') render(); });

Store.on(() => { if (!document.activeElement?.closest?.('#view input')) render(); else sheetRefresh?.(); });

// 타이머 / 날짜 변경 감시
let lastDay = todayStr();
setInterval(() => {
  if (Focus.check()) render();
  else if (ui.tab === 'park' && Focus.get()) {
    const f = Focus.get(), total = f.minutes * 60000, left = Math.max(0, total - (Date.now() - f.start));
    const el = $('#ftime');
    if (el && Math.floor(left / 1000) % 15) el.textContent = `${pad(Math.floor(left / 60000))}:${pad(Math.floor((left % 60000) / 1000))}`;
    else render();
  }
  if (todayStr() !== lastDay) { if (ui.date === lastDay) ui.date = todayStr(); lastDay = todayStr(); render(); }
}, 1000);

document.addEventListener('visibilitychange', () => { if (!document.hidden) { Focus.check(); Store.sync(); render(); } });
window.addEventListener('online', () => Store.sync());
setInterval(() => { if (!document.hidden) Store.sync(); }, 60000);

// 위젯 화면에서 넘어온 경우 (?quad=1 / ?tab=)
const params = new URLSearchParams(location.search);
if (params.get('tab')) ui.tab = params.get('tab');
Focus.check();
render();
Store.writeWidgetSnapshot();
Store.sync();
if (params.get('quad')) openQuad(Number(params.get('quad')));
if (params.get('add')) openEditor({ quad: Number(params.get('add')) || 1 });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
