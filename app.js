/* Мои финансы v1.2.1 · личный учёт платежей (оффлайн, PWA) */
'use strict';
const APP_VERSION = '1.2.3';
const PRE_SYNC_KEY = 'mf_pre_sync_backup_v1';
const K = { db: 'mf.db.v1', settings: 'mf.settings.v1', queue: 'mf.queue.v1', notified: 'mf.notified.v1', token: 'mf.gtoken.v1' };
const SECTIONS = { personal: 'Личное', work: 'Работа', other: 'Иное', loan: 'Займ' };
const EXP_KEYS = ['personal', 'work', 'other']; // разделы, входящие в затраты (займ сюда не входит)
const SEC_HINT = 'Если не выбрать, ставится Иное';
const LOAN_HINT = 'Возврат займа не учитывается в расходах и идёт отдельной строкой в отчёте';
const SEC_COLORS = { personal: '#0A63D6', work: '#8B5CF6', other: '#C7C7CC', loan: '#0E9F8E' };
const MONTHS = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const MONTHS_GEN = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const MONTHS_SHORT = ['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];
const WEEK = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const DRIVE_FILE = 'my-finance-db.json';
const DRIVE_FOLDER = 'Мои финансы';

/* ---------- утилиты ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const nowMs = () => Date.now();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id' + Math.random().toString(36).slice(2) + Date.now().toString(36));
const fmtNum = (n) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Math.round((+n || 0) * 100) / 100);
const rub = (n) => fmtNum(n) + ' ₽';
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const monthOf = (ds) => ds.slice(0, 7);
const curMonth = () => todayStr().slice(0, 7);
const parseDs = (ds) => { const [y, m, d] = ds.split('-').map(Number); return { y, m, d }; };
const dim = (y, m) => new Date(y, m, 0).getDate(); // m: 1..12
const shiftMonth = (mk, n) => { let [y, m] = mk.split('-').map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${pad(m)}`; };
const dateInMonth = (mk, day) => { const [y, m] = mk.split('-').map(Number); return `${mk}-${pad(Math.min(day, dim(y, m)))}`; };
const monthTitle = (mk) => { const [y, m] = mk.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
const dShort = (ds) => { const { m, d } = parseDs(ds); return `${d} ${MONTHS_SHORT[m - 1]}`; };
const dLong = (ds) => { const { m, d } = parseDs(ds); return `${d} ${MONTHS_GEN[m - 1]}`; };
const dFull = (ds) => { const { y, m, d } = parseDs(ds); return `${pad(d)}.${pad(m)}.${y}`; };
const plural = (n, a, b, c) => { const n10 = n % 10, n100 = n % 100; return n10 === 1 && n100 !== 11 ? a : (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20) ? b : c); };
const payWord = (n) => `${n} ${plural(n, 'платёж', 'платежа', 'платежей')}`;
const paidWord = (n) => `${n} ${plural(n, 'оплата', 'оплаты', 'оплат')}`;
const fmtDT = (ms) => { const d = new Date(ms); return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const parseAmount = (s) => { const v = parseFloat(String(s).replace(/\s|\u00a0/g, '').replace(',', '.')); return isFinite(v) ? Math.round(v * 100) / 100 : NaN; };
const dsOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;
const load = (k, def) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (_) { return def; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

/* ---------- состояние ---------- */
const DEFAULT_SETTINGS = {
  deviceId: uid(), driveClientId: '', driveMode: 'appdata', driveConnected: false, driveFileId: '', driveFolderId: '', lastSync: 0, lastSyncError: '',
  pushUrl: 'https://moi-finansy-push.jan5106am-h8v3bk.workers.dev', vapidKey: 'BCKzfRB3RM-fHU-VAEcgx_ixShjR9Df9AgiAOdwRm79nuaRiIEM0huEruUqgfe6gesEV9tya92gos-kEF11-KAw', pushToken: '', pushEnabled: false, pushLastUpload: 0,
  pinEnabled: false, pinHash: '', pinSalt: '',
  cloudSyncEnabled: false, cloudLastSync: 0, cloudLastError: ''
};
let db = load(K.db, null) || { schema: 1, payments: [], updatedAt: 0 };
let settings = Object.assign({}, DEFAULT_SETTINGS, load(K.settings, {}));
// Миграция 1.0.3: подставить адрес push-сервера и VAPID ключ, если они не заданы
if (!settings.pushUrl) settings.pushUrl = DEFAULT_SETTINGS.pushUrl;
if (!settings.vapidKey) settings.vapidKey = DEFAULT_SETTINGS.vapidKey;
let queue = load(K.queue, []);
save(K.settings, settings);

const ui = {
  view: 'payments', month: curMonth(), reportPeriod: 'month', filter: 'all', important: false, search: '',
  selDate: todayStr(), syncing: false, online: navigator.onLine,
  cloudSyncing: false, cloudBackups: null, cloudBackupsLoading: false, cloudBackupsError: ''
};

const live = () => db.payments.filter((p) => !p.deleted);
const byId = (id) => db.payments.find((p) => p.id === id);
function persist(changedIds = []) {
  db.updatedAt = nowMs();
  save(K.db, db);
  if (changedIds.length) {
    const ts = nowMs();
    changedIds.forEach((id) => queue.push({ id, ts }));
    // сжимаем очередь: одна запись на id
    const m = new Map(); queue.forEach((q) => m.set(q.id, q)); queue = [...m.values()];
    save(K.queue, queue);
    scheduleAutoSync();
    schedulePushUpload();
  }
  scheduleCloudSync();
  updateBadge();
}
function saveSettings() { save(K.settings, settings); }

/* ---------- модель платежей ---------- */
function makePayment(data) {
  const t = nowMs();
  return Object.assign({
    id: uid(), to: '', amount: 0, date: todayStr(), section: 'other', important: false, remind: false,
    remindBefore1: true, remindDay0: true, remindTime: '09:00', monthly: false, seriesId: null, seriesDay: null,
    comment: '', paid: false, paidAt: null, example: false, deleted: false, createdAt: t, updatedAt: t
  }, data);
}
function touch(p) { p.updatedAt = nowMs(); return p; }

// Ежемесячные: создаём копии до нужного месяца, детерминированные id защищают от дублей (в т.ч. между устройствами)
function planSeries(mk, guardMax = 24) {
  const out = [];
  const series = new Map();
  for (const p of db.payments) { if (p.seriesId) { if (!series.has(p.seriesId)) series.set(p.seriesId, []); series.get(p.seriesId).push(p); } }
  for (const [sid, items] of series) {
    const alive = items.filter((p) => !p.deleted).sort((a, b) => a.date.localeCompare(b.date));
    if (!alive.length) continue;
    const last = alive[alive.length - 1];
    if (!last.monthly) continue;
    let m = shiftMonth(monthOf(last.date), 1);
    let guard = 0;
    while (m <= mk && guard < guardMax) {
      guard++;
      const exists = items.some((p) => monthOf(p.date) === m);
      if (!exists) {
        const id = `${sid}-${m}`;
        if (!byId(id)) {
          const copy = makePayment({
            id, to: last.to, amount: last.amount, date: dateInMonth(m, last.seriesDay || parseDs(last.date).d), section: last.section,
            important: last.important, remind: last.remind, remindBefore1: last.remindBefore1, remindDay0: last.remindDay0, remindTime: last.remindTime,
            monthly: true, seriesId: sid, seriesDay: last.seriesDay, comment: last.comment, example: last.example
          });
          out.push(copy); items.push(copy);
        }
      }
      m = shiftMonth(m, 1);
    }
  }
  return out;
}
function ensureSeriesUpTo(mk) {
  const created = planSeries(mk);
  if (!created.length) return [];
  created.forEach((c) => db.payments.push(c));
  const changed = created.map((c) => c.id);
  persist(changed);
  return changed;
}
function monthPayments(mk) { return live().filter((p) => monthOf(p.date) === mk); }
function applyFilters(list, withSearch = true) {
  let r = list;
  if (ui.filter !== 'all') r = r.filter((p) => p.section === ui.filter);
  if (ui.important) r = r.filter((p) => p.important);
  if (withSearch && ui.search.trim()) {
    const q = ui.search.trim().toLowerCase();
    r = r.filter((p) => (p.to + ' ' + p.comment).toLowerCase().includes(q));
  }
  return r;
}
const costList = (list) => (ui.filter === 'loan' ? list : list.filter((p) => p.section !== 'loan'));
function loanStats(list) {
  const l = list.filter((p) => p.section === 'loan'), sum = (a) => a.reduce((s, p) => s + (+p.amount || 0), 0);
  return { total: sum(l), paidSum: sum(l.filter((p) => p.paid)), leftSum: sum(l.filter((p) => !p.paid)), count: l.length, paidCount: l.filter((p) => p.paid).length, leftCount: l.filter((p) => !p.paid).length };
}
function stats(all, withLoan = false) {
  const list = withLoan ? all : all.filter((p) => p.section !== 'loan');
  const paid = list.filter((p) => p.paid), left = list.filter((p) => !p.paid);
  const sum = (a) => a.reduce((s, p) => s + (+p.amount || 0), 0);
  const total = sum(list), paidSum = sum(paid), leftSum = sum(left);
  const bySec = {}; Object.keys(SECTIONS).forEach((k) => { const it = list.filter((p) => p.section === k); bySec[k] = { sum: sum(it), count: it.length }; });
  return { total, paidSum, leftSum, paidCount: paid.length, leftCount: left.length, pct: total ? Math.round(paidSum / total * 100) : 0, bySec, count: list.length };
}
const sortUpcoming = (a, b) => a.date.localeCompare(b.date) || (b.important - a.important) || a.to.localeCompare(b.to);
// v1.2.3: оплаты сортируются по указанной дате оплаты (p.date), а не по моменту внесения (paidAt)
const sortPaid = (a, b) => b.date.localeCompare(a.date) || (b.paidAt || 0) - (a.paidAt || 0) || a.to.localeCompare(b.to);

/* ---------- иконки ---------- */
const IC = {
  bell: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-1.7 1.7A1 1 0 0 0 4 19.4h16a1 1 0 0 0 .7-1.7z"/></svg>',
  repeat: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/></svg>',
  check: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  undo: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  trash: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  flag: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M5 21V4h11l-1.5 4L16 12H7v9z"/></svg>',
  search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  plus: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  checkSm: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  lock: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'
};

/* ---------- элементы строки ---------- */
function tagsHtml(p, { withImp = false } = {}) {
  let h = `<span class="tag ${p.section}">${SECTIONS[p.section]}</span>`;
  if (withImp && p.important) h += `<span class="tag imp">Важное</span>`;
  if (p.monthly) h += `<span class="tag month">${IC.repeat} Ежемесячно</span>`;
  if (p.example) h += `<span class="tag ex">Пример</span>`;
  return h;
}
function isOver(p) { return !p.paid && p.date < todayStr(); }
// v1.2.2: неоплаченный платёж на сегодня
function isToday(p) { return !p.paid && p.date === todayStr(); }
function rowMobile(p) {
  const over = isOver(p);
  const today = isToday(p);
  const dateTxt = over ? 'просрочен · ' + dShort(p.date) : today ? 'сегодня · ' + dShort(p.date) : dShort(p.date);
  // v1.2.3: показываем указанную дату оплаты; фактическое время внесения видно в карточке оплаты
  const paidTxt = p.paid ? 'оплачено ' + dShort(p.date) : 'оплачено';
  return `<div class="row${p.paid ? ' paid' : ''}${over ? ' overdue' : ''}${today ? ' due-today' : ''}" data-action="edit" data-id="${esc(p.id)}">
    <button class="chk${p.paid ? ' done' : ''}" data-action="toggle" data-id="${esc(p.id)}" aria-label="${p.paid ? 'Вернуть в платежи' : 'Отметить оплату'}"></button>
    <div class="r-main">
      <div class="r-top"><span class="who">${esc(p.to)}</span>${p.important ? '<span class="tag imp">Важное</span>' : ''}${p.remind && !p.paid ? `<span class="bell" title="Напоминание">${IC.bell}</span>` : ''}</div>
      <div class="r-tags">${tagsHtml(p)}</div>
      ${p.comment ? `<div class="r-cm">${esc(p.comment)}</div>` : ''}
    </div>
    <div class="r-right"><div class="amt">${rub(p.amount)}</div><div class="r-date${over ? ' over' : today ? ' today' : ''}">${p.paid && ui.view === 'paid' ? paidTxt : dateTxt}</div></div>
  </div>`;
}
function rowDesktop(p) {
  const over = isOver(p);
  const today = isToday(p);
  return `<div class="trow${p.paid ? ' paid' : ''}${over ? ' overdue' : ''}${today ? ' due-today' : ''}" data-action="edit" data-id="${esc(p.id)}">
    <div><button class="chk${p.paid ? ' done' : ''}" data-action="toggle" data-id="${esc(p.id)}" aria-label="${p.paid ? 'Вернуть в платежи' : 'Отметить оплату'}"></button></div>
    <div class="r-top"><span class="who" title="${esc(p.to)}">${esc(p.to)}</span>${p.important ? '<span class="tag imp">Важное</span>' : ''}${p.remind && !p.paid ? `<span class="bell" title="Напоминание">${IC.bell}</span>` : ''}</div>
    <div class="tags">${tagsHtml(Object.assign({}, p, { example: false }))}</div>
    <div class="cm" title="${esc(p.comment)}">${p.example ? '<span class="tag ex">Пример</span>' : ''}${esc(p.comment) || (p.example ? '' : '<span style="color:#C7C7CC">Нет</span>')}</div>
    <div class="dt${over ? ' over' : today ? ' today' : ''}" title="${over ? 'Просрочен' : today ? 'Сегодня' : (p.paid ? 'Дата оплаты: ' + dFull(p.date) : '')}">${today ? '<span class="tl">сегодня ·</span> ' : ''}${dShort(p.date)}</div>
    <div class="amt r">${rub(p.amount)}</div>
  </div>`;
}
function listHtml(items, empty) {
  if (!items.length) return `<div class="card"><div class="empty">${empty}</div></div>`;
  if (isDesktop()) return `<div class="card"><div class="thead"><div></div><div>Кому</div><div>Раздел</div><div>Комментарий</div><div>Дата</div><div class="r">Сумма</div></div>${items.map(rowDesktop).join('')}</div>`;
  return `<div class="card">${items.map(rowMobile).join('')}</div>`;
}

/* ---------- общие блоки ---------- */
function monthbar() {
  return `<div class="monthbar"><button data-action="month" data-d="-1" aria-label="Предыдущий месяц">‹</button><span class="mlabel" id="monthLabel">${monthTitle(ui.month)}</span><button data-action="month" data-d="1" aria-label="Следующий месяц">›</button></div>`;
}
function mhead(title, withMonth = true) {
  const s = syncState();
  const pill = `<button class="pill" data-action="view" data-view="settings" id="syncPill"><span class="dot ${s.dot}"></span>${esc(s.short)}</button>`;
  return withMonth ? `<div class="mhead"><h1>${title}</h1></div><div class="mhead-sub">${monthbar()}${pill}</div>` : `<div class="mhead"><h1>${title}</h1>${pill}</div>`;
}
function dtop(title, withMonth = true) { return `<div class="dtop"><h1>${title}</h1>${withMonth ? monthbar() : ''}</div>`; }
// v1.1.1: займы месяца для третьей карточки (учитывает только фильтр «Важное», не зависит от фильтра раздела и поиска)
function monthLoanKpi() {
  let list = monthPayments(ui.month);
  if (ui.important) list = list.filter((p) => p.important);
  return loanStats(list);
}
function loanKpiSub(ls) {
  if (ls.leftCount > 0 && ls.paidSum === 0) return payWord(ls.leftCount);
  if (ls.paidSum > 0) return 'возвращено ' + rub(ls.paidSum);
  return 'нет займов';
}
function kpisHtml(st, ls = monthLoanKpi()) {
  return `<div class="kpis">
    <div class="kpi g"><div class="l">Оплачено</div><div class="v" id="kpiPaid">${rub(st.paidSum)}</div><div class="s">${paidWord(st.paidCount)}</div></div>
    <div class="kpi o"><div class="l">${isDesktop() ? 'Осталось оплатить' : 'Осталось'}</div><div class="v" id="kpiLeft">${rub(st.leftSum)}</div><div class="s">${payWord(st.leftCount)}</div></div>
    <div class="kpi t" id="kpiLoanCard"><div class="l">Займ</div><div class="v" id="kpiLoan">${rub(ls.leftSum)}</div><div class="s" id="kpiLoanSub">${loanKpiSub(ls)}</div></div>
  </div>`;
}

/* ---------- экран «Платежи» ---------- */
function renderPayments() {
  const all = monthPayments(ui.month);
  const scoped = applyFilters(all, false);
  const st = stats(scoped, ui.filter === 'loan');
  const visible = applyFilters(all, true);
  const up = visible.filter((p) => !p.paid).sort(sortUpcoming);
  const paid = visible.filter((p) => p.paid).sort(sortPaid);
  const hasAny = live().length > 0;
  const hasExamples = live().some((p) => p.example);
  const chips = [['all', 'Все'], ['personal', 'Личное'], ['work', 'Работа'], ['other', 'Иное'], ['loan', 'Займ']]
    .map(([k, l]) => `<button class="chip sec-chip${ui.filter === k ? ' on' : ''}" data-action="filter" data-f="${k}">${l}</button>`).join('');
  let emptyUp = ui.search || ui.filter !== 'all' || ui.important ? 'Ничего не найдено' : (paid.length ? '<b>Все платежи за месяц оплачены</b>Оплаченные платежи во вкладке «Оплаты»' : '<b>Нет предстоящих платежей</b>Нажмите «+», чтобы добавить платёж');
  if (!hasAny) emptyUp = `<b>Пока нет ни одного платежа</b>Нажмите «+», чтобы добавить первый платёж.<div class="btns"><button class="btn primary" data-action="new">${IC.plus} Добавить платёж</button><button class="btn ghost" data-action="loadExample" id="loadExampleBtn">Загрузить пример данных</button></div>`;
  return `${mhead('Мои финансы')}${dtop('Платежи')}
    ${hasExamples ? `<div class="banner"><span>Сейчас в списке есть <b>пример данных</b> (с пометкой «Пример»).</span><button data-action="clearExample" id="clearExampleBtn">Очистить примеры</button></div>` : ''}
    ${kpisHtml(st)}
    <div class="toolbar">
      <div class="chips">${chips}<button class="chip imp${ui.important ? ' on' : ''}" data-action="importantFilter" id="impChip">Важное</button></div>
      <label class="search">${IC.search}<input id="searchInput" type="search" placeholder="Поиск по названию или комментарию" value="${esc(ui.search)}" autocomplete="off" enterkeyhint="search">${ui.search ? '<button class="clr" data-action="clearSearch" aria-label="Очистить">✕</button>' : ''}</label>
    </div>
    <div class="sec"><h2>Предстоящие</h2><span>${payWord(up.length)}${isDesktop() && up.length ? ' · ' + rub(costList(up).reduce((s, p) => s + p.amount, 0)) : ''}</span></div>
    <div class="mb" id="upcomingList">${listHtml(up, emptyUp)}</div>
    ${paid.length ? `<div class="paidlink mb" id="paidLink"><button class="linkrow" data-action="view" data-view="paid"><span class="pl-ic">${IC.checkSm}</span><span class="pl-tx">Оплачено за ${MONTHS[parseDs(ui.month + '-01').m - 1].toLowerCase()}: ${costList(paid).length ? paidWord(costList(paid).length) : 'возврат займа'}</span><b>${rub((costList(paid).length ? costList(paid) : paid).reduce((s, q) => s + q.amount, 0))}</b><span class="pl-ar">›</span></button></div>` : ''}`;
}

/* ---------- экран «Оплаты» ---------- */
// v1.2.3: подпункты по разделам в карточке «Оплачено за месяц». Набор тот же, что у суммы карточки (scoped, без займов, кроме фильтра «Займ»)
function paidKpiSplitHtml(scoped) {
  const base = (ui.filter === 'loan' ? scoped : scoped.filter((p) => p.section !== 'loan')).filter((p) => p.paid);
  const sumOf = (k) => base.filter((p) => p.section === k).reduce((s, p) => s + (+p.amount || 0), 0);
  const rows = ['personal', 'work'].map((k) => ({ k, sum: sumOf(k) }));
  ['other', 'loan'].forEach((k) => { const s = sumOf(k); if (s > 0) rows.push({ k, sum: s }); });
  return `<div class="ksplit" id="paidKpiSplit">${rows.map((x) => `<div class="ks" data-sec="${x.k}"><span class="ks-l"><i style="background:${SEC_COLORS[x.k]}"></i>${SECTIONS[x.k]}</span><b class="ks-v">${rub(x.sum)}</b></div>`).join('')}</div>`;
}
function renderPaid() {
  const all = monthPayments(ui.month);
  const list = applyFilters(all, true).filter((p) => p.paid).sort(sortPaid);
  const scoped = applyFilters(all, false);
  const st = stats(scoped, ui.filter === 'loan');
  const chips = [['all', 'Все'], ['personal', 'Личное'], ['work', 'Работа'], ['other', 'Иное'], ['loan', 'Займ']]
    .map(([k, l]) => `<button class="chip sec-chip${ui.filter === k ? ' on' : ''}" data-action="filter" data-f="${k}">${l}</button>`).join('');
  let empty = ui.search || ui.filter !== 'all' || ui.important ? 'Ничего не найдено' : '<b>Пока нет оплат за этот месяц</b>Отметьте платёж оплаченным во вкладке «Платежи» или добавьте оплату здесь';
  const bySec = Object.keys(SECTIONS).map((k) => ({ k, sum: costList(list).filter((p) => p.section === k).reduce((s, p) => s + p.amount, 0) })).filter((x) => x.sum > 0);
  return `${mhead('Оплаты')}${dtop('Оплаты')}
    <div class="kpis kpis2">
      <div class="kpi g"><div class="l">Оплачено за месяц</div><div class="v" id="paidKpiSum">${rub(st.paidSum)}</div><div class="s">${paidWord(st.paidCount)}</div>${paidKpiSplitHtml(scoped)}</div>
      <div class="kpi o"><div class="l">${isDesktop() ? 'Осталось оплатить' : 'Осталось'}</div><div class="v" id="paidKpiLeft">${rub(st.leftSum)}</div><div class="s">${payWord(st.leftCount)}</div></div>
    </div>
    <div class="btnrow mb"><button class="btn primary" data-action="newPaid" id="addPaidBtn">${IC.plus} Добавить оплату</button></div>
    <div class="toolbar">
      <div class="chips">${chips}<button class="chip imp${ui.important ? ' on' : ''}" data-action="importantFilter" id="impChip">Важное</button></div>
      <label class="search">${IC.search}<input id="searchInput" type="search" placeholder="Поиск по названию или комментарию" value="${esc(ui.search)}" autocomplete="off" enterkeyhint="search">${ui.search ? '<button class="clr" data-action="clearSearch" aria-label="Очистить">✕</button>' : ''}</label>
    </div>
    <div class="sec"><h2>Оплачено</h2><span>${costList(list).length ? paidWord(costList(list).length) + ' · ' + rub(costList(list).reduce((s, p) => s + p.amount, 0)) : ''}</span></div>
    <div class="mb" id="paidList">${listHtml(list, empty)}</div>
    ${bySec.length > 1 ? `<div class="paidsecs" id="paidSecs">${bySec.map((x) => `<span><i style="background:${SEC_COLORS[x.k]}"></i>${SECTIONS[x.k]} <b>${rub(x.sum)}</b></span>`).join('')}</div>` : ''}`;
}

/* ---------- календарь ---------- */
function calendarHtml(big = false) {
  const [y, m] = ui.month.split('-').map(Number);
  const first = new Date(y, m - 1, 1); const off = (first.getDay() + 6) % 7;
  const days = dim(y, m); const prevDays = dim(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1);
  const list = applyFilters(monthPayments(ui.month), false);
  const today = todayStr();
  let cells = '';
  for (let i = 0; i < off; i++) cells += `<div class="day out"><span class="n">${prevDays - off + 1 + i}</span><span class="dots"></span></div>`;
  for (let d = 1; d <= days; d++) {
    const ds = `${ui.month}-${pad(d)}`;
    const its = list.filter((p) => p.date === ds);
    let dots = '';
    if (its.some((p) => p.paid)) dots += '<i class="g"></i>';
    if (its.some((p) => !p.paid)) dots += '<i class="b"></i>';
    if (its.some((p) => p.important && !p.paid)) dots += '<i class="o"></i>';
    cells += `<div class="day${ds === today ? ' today' : ''}${ds === ui.selDate ? ' sel' : ''}" data-action="pickDate" data-date="${ds}"><span class="n">${d}</span><span class="dots">${dots}</span></div>`;
  }
  const tail = (7 - ((off + days) % 7)) % 7;
  for (let i = 1; i <= tail; i++) cells += `<div class="day out"><span class="n">${i}</span><span class="dots"></span></div>`;
  return `<div class="panel${big ? ' calbig' : ''}" id="calendarPanel"><div class="calh"><b>${monthTitle(ui.month)}</b><div class="ar"><button data-action="month" data-d="-1" aria-label="Предыдущий месяц">‹</button><button data-action="month" data-d="1" aria-label="Следующий месяц">›</button></div></div>
    <div class="wk">${WEEK.map((w) => `<div>${w}</div>`).join('')}</div><div class="days">${cells}</div>
    <div class="legend"><span><i style="background:var(--green)"></i>Оплачено</span><span><i style="background:var(--blue)"></i>Предстоит</span><span><i style="background:var(--orange)"></i>Важное</span></div></div>`;
}
function dayListHtml(compact = false) {
  const its = applyFilters(live().filter((p) => p.date === ui.selDate), false).sort((a, b) => a.paid - b.paid || sortUpcoming(a, b));
  const costs = costList(its), sum = costs.reduce((s, p) => s + p.amount, 0), loanSum = its.filter((p) => p.section === 'loan' && ui.filter !== 'loan').reduce((s, p) => s + p.amount, 0);
  const head = `${dLong(ui.selDate)} · ${its.length ? payWord(its.length) + ' на ' + rub(sum) + (loanSum ? ' + займ ' + rub(loanSum) : '') : 'платежей нет'}`;
  const rows = its.map((p) => `<div class="row${p.paid ? ' paid' : ''}${isOver(p) ? ' overdue' : ''}${isToday(p) ? ' due-today' : ''}" data-action="edit" data-id="${esc(p.id)}">
      <button class="chk${p.paid ? ' done' : ''}" data-action="toggle" data-id="${esc(p.id)}" aria-label="Отметить"></button>
      <div class="r-main"><div class="r-top"><span class="who">${esc(p.to)}</span>${p.important ? '<span class="tag imp">Важное</span>' : ''}${p.remind && !p.paid ? `<span class="bell">${IC.bell}</span>` : ''}</div>
      <div class="r-cm">${SECTIONS[p.section]}${p.monthly ? ' · Ежемесячно' : ''}${p.paid ? ' · Оплачено' : ''}${p.comment && !compact ? ' · ' + esc(p.comment) : ''}</div></div>
      <div class="r-right"><div class="amt">${rub(p.amount)}</div></div></div>`).join('');
  return `<div id="dayList"><div class="dayhead"><b>${head}</b><button data-action="newOnDate" id="addOnDateBtn">+ Добавить на эту дату</button></div>
    ${its.length ? `<div class="card">${rows}</div>` : `<div class="card"><div class="empty" style="padding:16px">На эту дату платежей нет</div></div>`}</div>`;
}
function renderCalendar() {
  return `${mhead('Календарь', false)}${dtop('Календарь', false)}
    <div class="split"><div>${calendarHtml(true)}</div><div>${dayListHtml()}</div></div>`;
}

/* ---------- отчёт ---------- */
function donutSvg(st, size = 128, stroke = 18) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r; let acc = 0; let segs = '';
  const keys = EXP_KEYS;
  if (st.total > 0) {
    keys.forEach((k) => {
      const v = st.bySec[k].sum; if (!v) return;
      const len = v / st.total * c;
      segs += `<circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${SEC_COLORS[k]}" stroke-width="${stroke}" stroke-dasharray="${Math.max(len - 2, 0.01)} ${c}" stroke-dashoffset="${-acc}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
      acc += len;
    });
  }
  return `<div class="donut" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}"><circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="#ECECF0" stroke-width="${stroke}"/>${segs}</svg>
    <div class="c"><b>${rub(st.total)}</b><small>всего</small></div></div>`;
}
function sectionsPanel(st) {
  const keys = EXP_KEYS;
  return `<div class="panel" id="sectionsPanel"><div class="ptitle"><b>По разделам</b><span>${monthTitle(ui.month)}</span></div>
    <div class="donutwrap">${donutSvg(st)}
      <div class="dleg">${keys.map((k) => `<div data-sec="${k}"><span class="sq" style="background:${SEC_COLORS[k]}"></span>${SECTIONS[k]}<b>${rub(st.bySec[k].sum)}</b></div>`).join('')}</div></div>
    <div class="progress" style="margin-top:16px"><i style="width:${st.pct}%"></i></div>
    <div class="rep-row" style="border:0;padding:4px 0 0;font-size:13px"><span>Оплачено ${rub(st.paidSum)}</span><b>${st.pct}%</b></div></div>`;
}
/* ---------- отчёт: периоды (месяц / квартал / год) ---------- */
const REP_STEP = { month: 1, quarter: 3, year: 12 };
const quarterStart = (mk) => { const [y, m] = mk.split('-').map(Number); return `${y}-${pad(Math.floor((m - 1) / 3) * 3 + 1)}`; };
// Плановые копии ежемесячных платежей считаются «на лету» и не записываются в базу (запись делает только ensureSeriesUpTo при открытии месяца)
function reportInfo() {
  const kind = ui.reportPeriod;
  const [y, m] = ui.month.split('-').map(Number);
  const q = Math.floor((m - 1) / 3) + 1;
  let first, n, label, sub, file;
  if (kind === 'year') { first = `${y}-01`; n = 12; label = `${y} год`; sub = '12 месяцев'; file = `moi-finansy-${y}.csv`; }
  else if (kind === 'quarter') { first = quarterStart(ui.month); n = 3; label = `${q} квартал ${y}`; sub = Array.from({ length: 3 }, (_, i) => MONTHS_SHORT[(q - 1) * 3 + i]).join(', '); file = `moi-finansy-${y}-Q${q}.csv`; }
  else { first = ui.month; n = 1; label = monthTitle(ui.month); sub = ''; file = `moi-finansy-${ui.month}.csv`; }
  const mks = Array.from({ length: n }, (_, i) => shiftMonth(first, i));
  const plan = planSeries(mks[n - 1], 600);
  const byMonth = {};
  mks.forEach((mk) => { byMonth[mk] = monthPayments(mk).concat(plan.filter((p) => monthOf(p.date) === mk)); });
  const list = mks.flatMap((mk) => byMonth[mk]);
  return { kind, mks, byMonth, list, label, title: label.toLowerCase(), sub, file };
}
function repMonthRow(mk, list) {
  const st = stats(list), ln = loanStats(list);
  return `<button class="mrow${list.length ? '' : ' zero'}" data-action="rdrill" data-mk="${mk}" id="repM-${mk}" aria-label="Открыть ${MONTHS[Number(mk.slice(5)) - 1].toLowerCase()}">
    <span class="mn">${MONTHS[Number(mk.slice(5)) - 1]}${ln.count ? `<i class="lbadge">+ займ ${rub(ln.total)}</i>` : ''}</span>
    <span class="mp"><small>Оплачено</small> <b>${rub(st.paidSum)}</b></span>
    <span class="mo"><small>К оплате</small> <b>${rub(st.leftSum)}</b></span>
    <span class="mt"><small>Затраты</small> <b>${rub(st.total)}</b></span></button>`;
}
function renderReport() {
  const info = reportInfo();
  const st = stats(info.list), ln = loanStats(info.list);
  const keys = EXP_KEYS;
  const pctOf = (v) => st.total ? Math.round(v / st.total * 100) : 0;
  const seg = [['month', 'Месяц'], ['quarter', 'Квартал'], ['year', 'Год']].map(([k, l]) => `<button data-action="rmode" data-p="${k}" class="${ui.reportPeriod === k ? 'on' : ''}">${l}</button>`).join('');
  const bar = `<div class="repbar" id="repBar"><div class="seg repseg" id="repSeg">${seg}</div>
    <div class="monthbar"><button data-action="rnav" data-d="-1" aria-label="Назад">‹</button><span class="mlabel"><b id="monthLabel">${info.label}</b>${info.sub ? `<small id="repSub">${info.sub}</small>` : ''}</span><button data-action="rnav" data-d="1" aria-label="Вперёд">›</button></div></div>`;
  const tot = stats(info.list), totLn = loanStats(info.list);
  const months = info.kind === 'month' ? '' : `<div class="sec"><h2>По месяцам</h2><span>нажмите на месяц, чтобы открыть</span></div>
    <div class="panel mb" id="repMonths"><div class="mhd"><span>Месяц</span><span>Оплачено</span><span>К оплате</span><span>Затраты</span></div>
      <div class="mrows">${info.mks.map((mk) => repMonthRow(mk, info.byMonth[mk])).join('')}
      <div class="mrow tot" id="repMonthsTotal"><span class="mn">Итого</span><span class="mp"><small>Оплачено</small> <b>${rub(tot.paidSum)}</b></span><span class="mo"><small>К оплате</small> <b>${rub(tot.leftSum)}</b></span><span class="mt"><small>Затраты</small> <b>${rub(tot.total)}</b></span></div></div>
    </div>`;
  return `${mhead('Отчёт', false)}${dtop('Отчёт', false)}${bar}
  <div class="split"><div>
    <div class="sec"><h2>Отчёт за ${info.title}</h2><span>без займа</span></div>
    <div class="panel mb" id="reportPanel">
      <div class="rep-row" style="border:0;padding:0 0 2px;font-size:14px"><span>Оплата периода</span><b id="repPct">Оплачено ${st.pct}%</b></div>
      <div class="progress"><i style="width:${st.pct}%"></i></div>
      <div class="rep-row"><span>Оплачено<small id="repPaidN">${paidWord(st.paidCount)}</small></span><b style="color:var(--green-t)" id="repPaid">${rub(st.paidSum)}</b></div>
      <div class="rep-row"><span>К оплате (план)<small id="repLeftN">${payWord(st.leftCount)}</small></span><b style="color:var(--orange-t)" id="repLeft">${rub(st.leftSum)}</b></div>
      <div class="rep-row"><span>Затраты за период<small id="repTotalN">всего ${payWord(st.count)}</small></span><b id="repTotal">${rub(st.total)}</b></div>
    </div>
    <div class="sec"><h2>Возврат займа</h2><span>не учитывается в затратах</span></div>
    <div class="panel mb loanpanel" id="repLoan">
      <div class="rep-row"><span>Возврат займа<small id="repLoanN">${ln.count ? payWord(ln.count) : 'за период займов нет'}</small></span><b id="repLoanTotal" style="color:var(--loan-t)">${rub(ln.total)}</b></div>
      <div class="rep-row"><span>Возвращено<small id="repLoanPaidN">${paidWord(ln.paidCount)}</small></span><b id="repLoanPaid" style="color:var(--green-t)">${rub(ln.paidSum)}</b></div>
      <div class="rep-row"><span>Осталось вернуть<small id="repLoanLeftN">${payWord(ln.leftCount)}</small></span><b id="repLoanLeft" style="color:var(--orange-t)">${rub(ln.leftSum)}</b></div>
      <div class="loansub dim">Эта сумма не входит в затраты и в разбивку по разделам</div>
    </div>
    ${months}
  </div><div>
    <div class="sec"><h2>По разделам</h2><span>без займа</span></div>
    <div class="panel mb" id="repSections">
      <div class="donutwrap">${donutSvg(st, 120, 16)}
      <div class="dleg">${keys.map((k) => `<div data-sec="${k}"><span class="sq" style="background:${SEC_COLORS[k]}"></span>${SECTIONS[k]}<b>${rub(st.bySec[k].sum)}</b><small>${pctOf(st.bySec[k].sum)}%</small></div>`).join('')}</div></div>
      <div class="stack">${keys.map((k) => st.bySec[k].sum ? `<i style="width:${pctOf(st.bySec[k].sum)}%;background:${SEC_COLORS[k]}"></i>` : '').join('')}</div>
      <div class="secgrid">${keys.map((k) => `<div><span class="sq" style="background:${SEC_COLORS[k]}"></span>${SECTIONS[k]}<b>${rub(st.bySec[k].sum)}</b><small>${payWord(st.bySec[k].count)} · ${pctOf(st.bySec[k].sum)}%</small></div>`).join('')}</div>
    </div>
    <div class="sec"><h2>Экспорт и копии</h2></div>
    <div class="panel mb">
      <div class="btnrow"><button class="btn primary" data-action="exportCsv" id="exportCsvBtn">Скачать Excel (CSV)</button></div>
      <p class="hint" id="exportHint" style="margin:8px 2px 14px">Платежи за ${info.title} (${payWord(info.list.length)}, с займом). Файл ${info.file} открывается в Excel и Numbers.</p>
      <div class="btnrow"><button class="btn" data-action="exportJson" id="exportJsonBtn">Резервная копия (JSON)</button><button class="btn ghost" data-action="importJson" id="importJsonBtn">Восстановить из JSON</button></div>
      <p class="hint" style="margin:8px 2px 0">Копия содержит все платежи за все месяцы.</p>
    </div>
  </div></div>`;
}

/* ---------- настройки ---------- */
function syncState(driveOnly = false) {
  const pend = queue.length;
  if (cloudReady() && !driveOnly) {
    if (!ui.online) return { dot: 'orange', short: 'Оффлайн · Локально', title: 'Оффлайн · Локально', sub: pend ? `${pend} ${plural(pend, 'изменение', 'изменения', 'изменений')} отправятся, когда появится сеть` : 'Данные сохранены локально' };
    if (ui.cloudSyncing) return { dot: 'blue', short: 'Синхронизация…', title: 'Синхронизация…', sub: 'Облако' };
    if (settings.cloudLastError) return { dot: 'red', short: 'Ошибка синхронизации', title: 'Ошибка синхронизации', sub: settings.cloudLastError };
    return { dot: '', short: 'Облако · синхронизировано', title: 'Облако · синхронизировано', sub: settings.cloudLastSync ? fmtDT(settings.cloudLastSync) : 'iPhone и ПК' };
  }
  if (!ui.online) return { dot: 'orange', short: 'Оффлайн · ждёт сеть', title: 'Оффлайн · ждёт сеть', sub: pend ? `${pend} ${plural(pend, 'изменение', 'изменения', 'изменений')} в очереди` : 'Данные сохранены локально' };
  if (settings.driveConnected) {
    if (ui.syncing) return { dot: 'blue', short: 'Синхронизация…', title: 'Синхронизация…', sub: 'Google Диск' };
    if (settings.lastSyncError) return { dot: 'red', short: 'Ошибка синхронизации', title: 'Ошибка синхронизации', sub: settings.lastSyncError };
    if (pend) return { dot: 'orange', short: 'Ждёт синхронизации', title: 'Ждёт синхронизации', sub: `${pend} ${plural(pend, 'изменение', 'изменения', 'изменений')} в очереди` };
    return { dot: '', short: 'Синхронизировано', title: 'Синхронизировано с Google Диском', sub: settings.lastSync ? fmtDT(settings.lastSync) : 'Google Диск' };
  }
  return { dot: '', short: 'Оффлайн готов · Локально', title: 'Оффлайн готов · Локально', sub: 'Google Диск не подключён' };
}
function renderSettings() {
  const s = syncState(true);
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  const notifTxt = { granted: 'разрешены', denied: 'запрещены в настройках браузера', default: 'не запрошены', unsupported: 'не поддерживаются в этом браузере' }[notif];
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const cs = cloudStatus();
  return `${mhead('Настройки', false)}${dtop('Настройки', false)}<div class="settings-wrap">
  <div class="sec"><h2>Синхронизация iPhone и ПК (Облако)</h2></div>
  <div class="set-group" id="cloudGroup">
    <div class="set-item"><div class="set-line"><div class="t" id="cloudStatus"><span class="dot ${cs.dot}" style="margin-right:6px"></span>${esc(cs.title)}<small>${esc(cs.sub)}</small></div></div></div>
    <div class="set-item"><label class="f" for="cloudToken">Ключ доступа к облаку</label><input type="password" id="cloudToken" placeholder="ключ вашего личного сервера" value="${esc(settings.pushToken)}" autocomplete="off">
      <p class="h">Ваш приватный сервер Cloudflare. Каждое изменение само сохраняется на сервере и появляется на iPhone и компьютере. Тот же ключ используется для push-уведомлений.</p>
      <div class="btnrow">${settings.cloudSyncEnabled ? `<button class="btn primary" data-action="cloudSync" id="cloudSyncBtn">Синхронизировать сейчас</button><button class="btn" data-action="cloudBackupNow" id="cloudBackupNowBtn">Создать копию сейчас</button><button class="btn ghost" data-action="cloudOff" id="cloudOffBtn">Отключить</button>` : `<button class="btn primary" data-action="cloudOn" id="cloudOnBtn">Включить синхронизацию</button>`}</div></div>
    ${cloudReady() ? `<div class="set-item" id="cloudBackupsBox"><div class="set-line"><div class="t">Автоматические копии на сервере<small>Сервер сам сохраняет копию каждые 4 часа (хранятся последние 30).</small></div></div>
      <div class="btnrow"><button class="btn ghost" data-action="cloudBackupsRefresh" id="cloudBackupsRefreshBtn">Обновить список</button></div>
      <div class="bk-list" id="cloudBackupList">${backupsListHtml()}</div></div>` : ''}
  </div>

  <div class="sec"><h2>Google Диск</h2></div>
  <div class="set-group" id="driveGroup">
    <div class="set-item"><div class="set-line"><div class="t"><span class="dot ${s.dot}" style="margin-right:6px"></span>${esc(s.title)}<small>${esc(s.sub)}</small></div></div></div>
    <div class="set-item"><label class="f" for="gClientId">Google Client ID</label><input type="text" id="gClientId" placeholder="xxxxxxxx.apps.googleusercontent.com" value="${esc(settings.driveClientId)}" autocomplete="off" spellcheck="false">
      <p class="h">Создаётся бесплатно в Google Cloud Console (OAuth клиент типа «Веб-приложение», в «Authorized JavaScript origins» указать адрес приложения). Это не секрет, пароль здесь не нужен.</p></div>
    <div class="set-item"><label class="f" for="gMode">Где хранить базу</label><select id="gMode"><option value="appdata"${settings.driveMode === 'appdata' ? ' selected' : ''}>Скрытая папка приложения (appDataFolder)</option><option value="folder"${settings.driveMode === 'folder' ? ' selected' : ''}>Папка «Мои финансы» (видна на Диске)</option></select>
      <p class="h">Файл <b>${DRIVE_FILE}</b> приватный, доступ только у вашего аккаунта Google.</p>
      <div class="btnrow">${settings.driveConnected ? `<button class="btn primary" data-action="syncNow" id="syncNowBtn">Синхронизировать сейчас</button><button class="btn ghost" data-action="driveDisconnect">Отключить</button>` : `<button class="btn primary" data-action="driveConnect" id="driveConnectBtn">Подключить Google Диск</button>`}</div></div>
  </div>

  <div class="sec"><h2>Уведомления</h2></div>
  <div class="set-group" id="pushGroup">
    <div class="set-item"><div class="set-line"><div class="t">Системные уведомления<small>Сейчас: ${notifTxt}${!standalone && /iPhone|iPad/.test(navigator.userAgent) ? '. На iPhone сначала добавьте приложение на экран «Домой»' : ''}</small></div></div>
      <div class="btnrow"><button class="btn" data-action="testNotify" id="testNotifyBtn">Проверить уведомление</button></div></div>
    <div class="set-item"><label class="f" for="pushUrl">URL push-сервера (Cloudflare Worker)</label><input type="url" id="pushUrl" placeholder="https://moi-finansy-push.ваш-аккаунт.workers.dev" value="${esc(settings.pushUrl)}" autocomplete="off" spellcheck="false"></div>
    <div class="set-item"><label class="f" for="vapidKey">VAPID Public Key</label><input type="text" id="vapidKey" placeholder="B..." value="${esc(settings.vapidKey)}" autocomplete="off" spellcheck="false"></div>
    <div class="set-item"><label class="f" for="pushToken">Ключ доступа к push-серверу</label><input type="password" id="pushToken" placeholder="задаётся при развёртывании сервера" value="${esc(settings.pushToken)}" autocomplete="off">
      <p class="h">Напоминания по платежам отправляются сервером по расписанию, даже когда приложение закрыто. Пока приложение открыто, оно напоминает и само.</p>
      <div class="btnrow">${settings.pushEnabled ? `<button class="btn primary" data-action="pushResend" id="pushResendBtn">Обновить расписание</button><button class="btn" data-action="pushTest">Тест через сервер</button><button class="btn ghost" data-action="pushOff">Отключить push</button>` : `<button class="btn primary" data-action="pushOn" id="pushOnBtn">Включить push-уведомления</button>`}</div></div>
  </div>

  <div class="sec"><h2>Безопасность</h2></div>
  <div class="set-group">
    <div class="set-item"><div class="set-line"><div class="t">PIN-код при входе<small>4 цифры, хранится только на этом устройстве в виде хеша</small></div>
      <label class="tgl"><input type="checkbox" id="pinToggle" ${settings.pinEnabled ? 'checked' : ''}><span></span></label></div></div>
  </div>

  <div class="sec"><h2>Данные</h2></div>
  <div class="set-group">
    <div class="set-item"><div class="kv">Всего записей: <b>${live().length}</b> · в очереди синхронизации: <b id="queueCount">${queue.length}</b></div>
      <div class="btnrow"><button class="btn" data-action="exportJson">Резервная копия (JSON)</button><button class="btn ghost" data-action="importJson">Восстановить из JSON</button></div>
      <div class="btnrow"><button class="btn ghost" data-action="exportCsvAll">Все платежи (CSV)</button>${live().some((p) => p.example) ? '<button class="btn ghost" data-action="clearExample">Очистить примеры</button>' : '<button class="btn ghost" data-action="loadExample">Загрузить пример данных</button>'}</div>
      <div class="btnrow"><button class="btn danger" data-action="wipe">Удалить все данные на этом устройстве</button></div></div>
  </div>
  <p class="hint" style="text-align:center;margin:6px 0 8px">Мои финансы · версия ${APP_VERSION} · работает оффлайн</p>
  <div class="upd-row"><button class="btn ghost sm" data-action="checkUpdate" id="checkUpdateBtn">Проверить обновления</button></div>
  </div>`;
}

/* ---------- правая колонка (десктоп) и сайдбар ---------- */
function renderRight() {
  const right = $('#right');
  const showRight = ui.view === 'payments';
  $('#app').classList.toggle('no-right', !showRight);
  if (!showRight || !isDesktop()) { right.innerHTML = ''; return; }
  right.innerHTML = `${calendarHtml()}<div class="panel" style="padding-top:2px">${dayListHtml(true).replace('<div class="dayhead">', '<div class="dayhead" style="margin:12px 0 8px">').replace(/<div class="card">/g, '<div class="card" style="box-shadow:none">')}</div>${sectionsPanel(stats(monthPayments(ui.month)))}`;
}
function renderSide() {
  const all = monthPayments(ui.month);
  const items = [['all', 'Все', '#1C1C1E'], ['personal', 'Личное', SEC_COLORS.personal], ['work', 'Работа', SEC_COLORS.work], ['other', 'Иное', SEC_COLORS.other], ['loan', 'Займ', SEC_COLORS.loan]];
  $('#sideFilters').innerHTML = items.map(([k, l, c]) => `<button class="${ui.filter === k ? 'on' : ''}" data-action="filter" data-f="${k}"><i style="background:${c}"></i>${l}<span class="cnt">${k === 'all' ? all.length : all.filter((p) => p.section === k).length}</span></button>`).join('');
  document.querySelectorAll('[data-view]').forEach((b) => { if (b.closest('.nav') || b.closest('.tabbar')) b.classList.toggle('on', b.dataset.view === ui.view); });
  const nb = $('#newBtnSide');
  if (nb) nb.innerHTML = nb.innerHTML.replace(/(Новый платёж|Новая оплата)$/, ui.view === 'paid' ? 'Новая оплата' : 'Новый платёж');
  renderSyncBadges();
}
function renderSyncBadges() {
  const s = syncState();
  $('#syncSide').innerHTML = `<div class="t"><span class="dot ${s.dot}"></span>${esc(s.title)}</div><small>${esc(s.sub)}</small>`;
  const pill = $('#syncPill'); if (pill) pill.innerHTML = `<span class="dot ${s.dot}"></span>${esc(s.short)}`;
}

/* ---------- рендер ---------- */
// v1.1.1: если сумма или подпись не помещается в карточку (узкий экран, крупные суммы), шрифт чуть уменьшается без обрезки
function fitKpis() {
  document.querySelectorAll('#main .kpis .kpi .v, #main .kpis .kpi .s').forEach((el) => {
    el.style.fontSize = '';
    let size = parseFloat(getComputedStyle(el).fontSize);
    for (let i = 0; i < 16 && el.clientWidth > 0 && el.scrollWidth > el.clientWidth; i++) { size -= 0.5; el.style.fontSize = size + 'px'; }
  });
}
function render() {
  ensureSeriesUpTo(ui.month);
  const main = $('#main');
  const focusSearch = document.activeElement && document.activeElement.id === 'searchInput';
  const caret = focusSearch ? document.activeElement.selectionStart : 0;
  main.innerHTML = ({ payments: renderPayments, paid: renderPaid, calendar: renderCalendar, report: renderReport, settings: renderSettings }[ui.view] || renderPayments)();
  fitKpis();
  if (ui.view === 'settings' && cloudReady() && ui.cloudBackups === null && !ui.cloudBackupsLoading && !ui.cloudBackupsError) setTimeout(() => loadCloudBackups(), 0);
  $('#fab').classList.toggle('hidden', ui.view === 'settings');
  renderRight(); renderSide();
  if (focusSearch) { const i = $('#searchInput'); if (i) { i.focus(); try { i.setSelectionRange(caret, caret); } catch (_) {} } }
}

/* ---------- модальные окна ---------- */
function closeModal() { $('#modalRoot').innerHTML = ''; document.body.style.overflow = ''; }
function dialog({ icon = 'check', tone = '', title, text, okText = 'Да', okClass = 'ok', cancelText = 'Отмена' }) {
  return new Promise((resolve) => {
    $('#modalRoot').innerHTML = `<div class="overlay center" id="dlgOverlay"><div class="dialog" role="alertdialog" aria-modal="true" id="confirmDialog">
      <div class="dbody"><div class="dic ${tone}">${IC[icon] || ''}</div><h3>${esc(title)}</h3><p>${text}</p></div>
      <div class="dacts"><button id="dlgCancel">${esc(cancelText)}</button><button class="${okClass}" id="dlgOk">${esc(okText)}</button></div></div></div>`;
    const done = (v) => { closeModal(); resolve(v); };
    $('#dlgCancel').onclick = () => done(false);
    $('#dlgOk').onclick = () => done(true);
    $('#dlgOverlay').onclick = (e) => { if (e.target.id === 'dlgOverlay') done(false); };
  });
}
function toast(msg, ms = 2200, action = null) {
  const r = $('#toastRoot');
  r.innerHTML = `<div class="toast${action ? ' with-act' : ''}" id="toast"><span>${esc(msg)}</span>${action ? `<button type="button" class="tact" id="toastAct">${esc(action.label)}</button>` : ''}</div>`;
  if (action) $('#toastAct').onclick = () => { clearTimeout(toast._t); r.innerHTML = ''; action.fn(); };
  clearTimeout(toast._t); toast._t = setTimeout(() => { r.innerHTML = ''; }, ms);
}

/* ---------- ежемесячный платёж: область применения изменений (v1.0.8) ---------- */
function monthlyScheduleChanged(ex, data) {
  if (data.date !== ex.date) return true;
  if (!!data.remind !== !!ex.remind) return true;
  if (!data.remind) return false;
  return !!data.remindBefore1 !== !!ex.remindBefore1 || !!data.remindDay0 !== !!ex.remindDay0 || data.remindTime !== ex.remindTime;
}
function remindText(p) {
  if (!p.remind) return 'выключено';
  const parts = [];
  if (p.remindBefore1) parts.push('за 1 день');
  if (p.remindDay0) parts.push('в день оплаты');
  return `${parts.join(' и ') || 'без срока'} в ${p.remindTime || '09:00'}`;
}
function askMonthlyScope(ex, data) {
  return new Promise((resolve) => {
    const lines = [];
    if (data.date !== ex.date) lines.push(`Дата: ${dShort(ex.date)} → ${dShort(data.date)}`);
    if (monthlyScheduleChanged({ date: ex.date, remind: ex.remind, remindBefore1: ex.remindBefore1, remindDay0: ex.remindDay0, remindTime: ex.remindTime }, { date: ex.date, remind: data.remind, remindBefore1: data.remindBefore1, remindDay0: data.remindDay0, remindTime: data.remindTime })) lines.push(`Напоминание: ${remindText(data)}`);
    const el = document.createElement('div');
    el.className = 'overlay center'; el.id = 'scopeOverlay';
    el.innerHTML = `<div class="dialog" role="alertdialog" aria-modal="true" id="scopeDialog">
      <div class="dbody"><div class="dic blue">${IC.bell || ''}</div><h3>Изменить ежемесячный платёж</h3>
      <p>Это ежемесячный платёж. Применить изменение только к этому платежу или ко всем следующим тоже?</p>
      ${lines.length ? `<p class="scope-changes">${lines.map(esc).join('<br>')}</p>` : ''}</div>
      <div class="dacts col"><button type="button" class="ok" id="scopeSingle" data-scope="single">Только этот платёж</button><button type="button" class="ok" id="scopeAll" data-scope="all">Этот и все следующие</button><button type="button" id="scopeCancel" data-scope="cancel">Отмена</button></div></div>`;
    document.body.appendChild(el);
    const done = (v) => { el.remove(); resolve(v); };
    el.querySelectorAll('button[data-scope]').forEach((b) => { b.onclick = () => done(b.dataset.scope === 'cancel' ? null : b.dataset.scope); });
    el.onclick = (e) => { if (e.target === el) done(null); };
  });
}

/* ---------- форма платежа ---------- */
function openForm(id = null, presetDate = null, opts = {}) {
  const ex = id ? byId(id) : null;
  const asPaid = !ex && (opts.paid === true || (opts.paid !== false && ui.view === 'paid'));
  const f = ex ? Object.assign({}, ex) : makePayment({ date: asPaid ? todayStr() : (presetDate || (ui.month === curMonth() ? todayStr() : `${ui.month}-01`)), section: null, remind: false });
  const secBtns = Object.entries(SECTIONS).map(([k, l]) => `<button type="button" data-sec="${k}" class="${f.section === k ? 'on' : ''}">${l}</button>`).join('');
  $('#modalRoot').innerHTML = `<div class="overlay" id="formOverlay"><div class="sheet" role="dialog" aria-modal="true" id="paymentForm">
    <div class="sheet-h"><button type="button" id="fCancel">Отмена</button><b>${ex ? (ex.paid ? 'Оплата' : 'Платёж') : (asPaid ? 'Новая оплата' : 'Новый платёж')}</b><button type="button" class="done" id="fDone">Готово</button></div>
    <div class="sheet-b">
      <div class="fgroup">
        <div class="fi" id="fiTo"><label class="l" for="fTo">Кому</label><input id="fTo" type="text" placeholder="Например, Парковка" value="${esc(f.to)}" autocomplete="off" enterkeyhint="next"></div>
        <div class="fi" id="fiAmt"><label class="l" for="fAmt">Сумма</label><div class="amtwrap"><input id="fAmt" type="text" inputmode="decimal" placeholder="0" value="${f.amount ? esc(fmtNum(f.amount)) : ''}" autocomplete="off"><span>₽</span></div></div>
        <div class="fi"><label class="l" for="fDate">Дата оплаты</label><input id="fDate" type="date" value="${esc(f.date)}"></div>
        ${ex || asPaid ? `<div class="fi"><label class="l">Статус</label><div class="seg" id="fStatus"><button type="button" data-st="pending" class="${ex ? (ex.paid ? '' : 'on') : ''}">Не оплачен</button><button type="button" data-st="paid" class="${ex ? (ex.paid ? 'on' : '') : 'on'}">Оплачен</button></div></div>` : ''}
        <div class="fi"><label class="l">Раздел</label><div class="seg" id="fSec">${secBtns}</div><div class="hint" id="fSecHint">${f.section === 'loan' ? LOAN_HINT : SEC_HINT}</div></div>
      </div>
      <div class="fgroup">
        <div class="fi"><div class="swrow"><span class="ic" style="background:#FF6B2C">${IC.flag}</span><div class="tx"><b>Важное</b><small>Отметка важности, напоминание включается отдельно</small></div><label class="tgl orange"><input type="checkbox" id="fImp" ${f.important ? 'checked' : ''}><span></span></label></div></div>
        <div class="fi"><div class="swrow"><span class="ic" style="background:var(--blue)">${IC.bell.replace('width="13" height="13"', 'width="16" height="16"')}</span><div class="tx"><b>Напомнить о платеже</b><small>Push-уведомление на iPhone и компьютер</small></div><label class="tgl"><input type="checkbox" id="fRem" ${f.remind ? 'checked' : ''}><span></span></label></div>
          <div class="rchips${f.remind ? '' : ' hidden'}" id="fRemOpts"><button type="button" class="rchip${f.remindBefore1 ? ' on' : ''}" id="fB1">За 1 день</button><button type="button" class="rchip${f.remindDay0 ? ' on' : ''}" id="fD0">В день оплаты</button><label class="rchip on">Время <input type="time" id="fTime" value="${esc(f.remindTime || '09:00')}"></label></div></div>
        <div class="fi"><div class="swrow"><div class="tx"><b>Ежемесячный платёж</b><small id="fMonHint">Повторять ${parseDs(f.date).d} числа каждого месяца</small></div><label class="tgl"><input type="checkbox" id="fMon" ${f.monthly ? 'checked' : ''}><span></span></label></div></div>
        <div class="fi"><label class="l" for="fCm">Комментарий</label><textarea id="fCm" rows="2" placeholder="Необязательно">${esc(f.comment)}</textarea></div>
      </div>
      ${ex && ex.paid ? `<p class="hint" style="margin:-4px 4px 12px">Внесено и отмечено оплаченным ${fmtDT(ex.paidAt || ex.updatedAt)}</p>` : ''}
      <div class="form-actions"><button class="btn primary" id="fSave">${ex ? 'Сохранить' : (asPaid ? 'Сохранить оплату' : 'Добавить платёж')}</button>${ex ? `<button class="btn danger" id="fDel">Удалить платёж</button>` : ''}</div>
    </div></div></div>`;
  document.body.style.overflow = 'hidden';
  let section = f.section, b1 = f.remindBefore1, d0 = f.remindDay0;
  let stPaid = ex ? !!ex.paid : asPaid;
  if ($('#fStatus')) $('#fStatus').onclick = (e) => { const b = e.target.closest('button[data-st]'); if (!b) return; stPaid = b.dataset.st === 'paid'; $('#fStatus').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); };
  const imp = $('#fImp'), rem = $('#fRem');
  $('#fSec').onclick = (e) => { const b = e.target.closest('button[data-sec]'); if (!b) return; section = section === b.dataset.sec ? null : b.dataset.sec; $('#fSec').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.sec === section)); $('#fSecHint').textContent = section === 'loan' ? LOAN_HINT : SEC_HINT; };
  // v1.0.7: «Важное» и «Напомнить о платеже» независимы, напоминание включается только вручную
  rem.onchange = () => { $('#fRemOpts').classList.toggle('hidden', !rem.checked); if (rem.checked && !b1 && !d0) { d0 = true; $('#fD0').classList.add('on'); } };
  $('#fB1').onclick = () => { b1 = !b1; $('#fB1').classList.toggle('on', b1); };
  $('#fD0').onclick = () => { d0 = !d0; $('#fD0').classList.toggle('on', d0); };
  $('#fDate').onchange = () => { const v = $('#fDate').value; if (v) $('#fMonHint').textContent = `Повторять ${parseDs(v).d} числа каждого месяца`; };
  const amt = $('#fAmt');
  amt.oninput = () => { const raw = amt.value.replace(/[^\d.,]/g, '').replace('.', ','); const [i, d] = raw.split(','); const iv = (i || '').replace(/^0+(?=\d)/, ''); amt.value = iv.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (raw.includes(',') ? ',' + (d || '').slice(0, 2) : ''); };
  const close = () => closeModal();
  $('#fCancel').onclick = close;
  $('#formOverlay').onclick = (e) => { if (e.target.id === 'formOverlay') close(); };
  const submit = async () => {
    const to = $('#fTo').value.trim(); const amount = parseAmount(amt.value); const date = $('#fDate').value || todayStr();
    let ok = true;
    $('#fiTo').classList.toggle('err', !to); if (!to) ok = false;
    $('#fiAmt').classList.toggle('err', !(amount > 0)); if (!(amount > 0)) ok = false;
    if (!ok) { toast(!to ? 'Укажите, кому платёж' : 'Укажите сумму'); (!to ? $('#fTo') : amt).focus(); return; }
    const data = { to, amount, date, section: section || 'other', important: imp.checked, remind: rem.checked, remindBefore1: b1, remindDay0: d0, remindTime: $('#fTime').value || '09:00', monthly: $('#fMon').checked, comment: $('#fCm').value.trim() };
    if ($('#fStatus')) data.paid = stPaid;
    if (asPaid) data.paid = stPaid;
    // v1.0.8: у ежемесячного платежа при смене даты или напоминания спрашиваем, на что распространить изменение
    if (ex && ex.monthly && data.monthly && monthlyScheduleChanged(ex, data)) {
      const scope = await askMonthlyScope(ex, data);
      if (!scope) return;
      savePayment(ex, data, { asPaid, scope }); close(); return;
    }
    savePayment(ex, data, { asPaid }); close();
  };
  $('#fSave').onclick = submit; $('#fDone').onclick = submit;
  if (ex) $('#fDel').onclick = async () => { const p = ex; const ok = await dialog({ icon: 'trash', tone: 'red', title: 'Удалить платёж?', text: `${esc(p.to)} · ${rub(p.amount)} · ${dShort(p.date)}`, okText: 'Удалить', okClass: 'del' }); if (ok) { deletePayment(p.id); toast('Платёж удалён'); } else openForm(p.id); };
  if (!ex && !isDesktop()) setTimeout(() => $('#fTo') && $('#fTo').focus(), 250); else if (!ex) $('#fTo').focus();
}
function savePayment(ex, data, opts = {}) {
  const changed = [];
  if (!ex) {
    const p = makePayment(data);
    if (p.monthly) { p.seriesId = p.id; p.seriesDay = parseDs(p.date).d; }
    if (p.paid) { p.paid = true; p.paidAt = nowMs(); }
    db.payments.push(p); changed.push(p.id);
    if (p.paid && p.monthly && p.seriesId) ensureSeriesUpTo(shiftMonth(monthOf(p.date), 1));
    toast(p.paid ? 'Оплата добавлена во вкладку «Оплаты»' : 'Платёж добавлен');
  } else {
    const wasMonthly = ex.monthly;
    const wasPaid = !!ex.paid;
    const oldDate = ex.date;
    const scope = opts.scope || null; // 'single' | 'all' | null (дата и напоминание не менялись)
    Object.assign(ex, data); touch(ex);
    if (ex.monthly && !ex.seriesId) { ex.seriesId = ex.id; }
    if (ex.monthly) {
      // день серии: меняется только при «Этот и все следующие» с новой датой (или если у серии его ещё нет)
      if (!wasMonthly || !ex.seriesDay || (scope === 'all' && ex.date !== oldDate)) ex.seriesDay = parseDs(ex.date).d;
    }
    changed.push(ex.id);
    if (ex.seriesId && scope !== 'single') {
      // будущие неоплаченные копии серии
      const future = db.payments.filter((p) => p.seriesId === ex.seriesId && p.id !== ex.id && !p.deleted && !p.paid && monthOf(p.date) > monthOf(ex.date));
      future.forEach((p) => {
        if (!ex.monthly && wasMonthly) { p.deleted = true; }
        else if (ex.monthly) {
          Object.assign(p, { to: ex.to, amount: ex.amount, section: ex.section, important: ex.important, comment: ex.comment });
          if (scope === 'all') Object.assign(p, { remind: ex.remind, remindBefore1: ex.remindBefore1, remindDay0: ex.remindDay0, remindTime: ex.remindTime, seriesDay: ex.seriesDay, date: dateInMonth(monthOf(p.date), ex.seriesDay) });
        }
        touch(p); changed.push(p.id);
      });
    }
    if (typeof data.paid === 'boolean' && data.paid !== wasPaid) {
      ex.paid = data.paid; ex.paidAt = data.paid ? nowMs() : null;
      toast(data.paid ? 'Оплата перенесена во вкладку «Оплаты»' : 'Возвращено во вкладку «Платежи»');
    } else toast('Сохранено');
    if (ex.paid && ex.monthly && ex.seriesId) ensureSeriesUpTo(shiftMonth(monthOf(ex.date), 1));
  }
  persist(changed);
  if (monthOf(data.date) !== ui.month && !ex) { ui.month = monthOf(data.date); }
  ui.selDate = data.date;
  render();
}
function deletePayment(id) {
  const p = byId(id); if (!p) return;
  p.deleted = true; touch(p); persist([id]); render();
}
async function togglePaid(id) {
  const p = byId(id); if (!p) return;
  if (!p.paid) {
    const ok = await dialog({ icon: 'check', title: 'Подтвердить оплату?', text: `${esc(p.to)} · ${rub(p.amount)} · ${dShort(p.date)}`, okText: 'Да, оплачено' });
    if (!ok) return;
    p.paid = true; p.paidAt = nowMs(); touch(p);
    const changed = [p.id];
    persist(changed);
    let extra = '';
    if (p.monthly && p.seriesId) {
      const next = shiftMonth(monthOf(p.date), 1);
      const created = ensureSeriesUpTo(next);
      if (created.length) extra = `. Следующий платёж: ${dShort(dateInMonth(next, p.seriesDay || parseDs(p.date).d))}`;
    }
    const pid = p.id, paidAt = p.paidAt;
    toast('Оплата перенесена во вкладку «Оплаты»' + extra, 4500, { label: 'Отменить', fn: () => {
      const q = byId(pid); if (!q || !q.paid || q.paidAt !== paidAt) return;
      q.paid = false; q.paidAt = null; touch(q); persist([pid]); toast('Оплата отменена'); render();
    } });
  } else {
    const ok = await dialog({ icon: 'undo', tone: 'blue', title: 'Вернуть в платежи?', text: `${esc(p.to)} · ${rub(p.amount)}. Отметка об оплате будет снята, запись вернётся во вкладку «Платежи».`, okText: 'Вернуть' });
    if (!ok) return;
    p.paid = false; p.paidAt = null; touch(p); persist([p.id]); toast('Возвращено во вкладку «Платежи»');
  }
  render();
}

/* ---------- пример данных ---------- */
function loadExample() {
  const mk = ui.month; const prev = shiftMonth(mk, -1);
  const d = (day) => dateInMonth(mk, day);
  const items = [
    { to: 'Парковка', amount: 8500, date: d(15), section: 'personal', monthly: true, important: true, remind: true, comment: 'Подземный паркинг, место 42' },
    { to: 'Квартира', amount: 12000, date: d(15), section: 'personal', monthly: true, remind: true, comment: 'Коммунальные услуги' },
    { to: 'Иван (займ)', amount: 10000, date: d(18), section: 'other', comment: 'Возврат части долга' },
    { to: 'ГСМ и сервис', amount: 6500, date: d(20), section: 'work', comment: 'Оплата за месяц' },
    { to: 'Интернет и связь', amount: 1800, date: d(5), section: 'personal', monthly: true, paid: true, comment: 'Домашний интернет' },
    { to: 'Сергей (займ)', amount: 5000, date: d(7), section: 'other', paid: true, comment: 'Возврат долга' }
  ];
  const ids = [];
  items.forEach((it) => {
    const p = makePayment(Object.assign({ example: true }, it));
    if (p.paid) p.paidAt = new Date(p.date + 'T12:00:00').getTime();
    if (p.monthly) { p.seriesId = p.id; p.seriesDay = parseDs(p.date).d; }
    db.payments.push(p); ids.push(p.id);
  });
  void prev;
  persist(ids); toast('Загружен пример данных'); render();
}
async function clearExample() {
  const ok = await dialog({ icon: 'trash', tone: 'red', title: 'Очистить примеры?', text: 'Будут удалены только записи с пометкой «Пример». Ваши данные останутся.', okText: 'Очистить', okClass: 'del' });
  if (!ok) return;
  const ids = []; db.payments.forEach((p) => { if (p.example && !p.deleted) { p.deleted = true; touch(p); ids.push(p.id); } });
  persist(ids); toast('Примеры удалены'); render();
}

/* ---------- экспорт / импорт ---------- */
function download(name, content, type) {
  const blob = new Blob([content], { type }); const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
}
function csvOf(list) {
  const q = (v) => { const s = String(v ?? ''); return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const head = ['Дата оплаты', 'Кому', 'Сумма, ₽', 'Раздел', 'Статус', 'Дата и время оплаты', 'Важное', 'Напоминание', 'Ежемесячно', 'Комментарий'];
  const rows = list.sort((a, b) => a.date.localeCompare(b.date)).map((p) => [dFull(p.date), p.to, String(p.amount).replace('.', ','), SECTIONS[p.section], p.paid ? 'Оплачено' : 'Не оплачено',
    p.paidAt ? (() => { const d = new Date(p.paidAt); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; })() : '',
    p.important ? 'Да' : 'Нет', p.remind ? 'Да' : 'Нет', p.monthly ? 'Да' : 'Нет', p.comment]);
  return '\uFEFF' + [head, ...rows].map((r) => r.map(q).join(';')).join('\r\n');
}
function exportCsv(all = false) {
  if (all) { download('moi-finansy-vse.csv', csvOf(live().slice()), 'text/csv;charset=utf-8'); toast('Файл CSV сохранён'); return; }
  const info = reportInfo();
  download(info.file, csvOf(info.list.slice()), 'text/csv;charset=utf-8');
  toast('Файл CSV сохранён');
}
function backupObj() { return { app: 'moi-finansy', version: APP_VERSION, exportedAt: new Date().toISOString(), payments: db.payments }; }
function exportJson() { download(`moi-finansy-backup-${todayStr()}.json`, JSON.stringify(backupObj(), null, 2), 'application/json'); toast('Резервная копия сохранена'); }
// Замена данных копией: записи, которых нет в копии, помечаются удалёнными (tombstone), записи копии получают новое время изменения,
// поэтому восстановление корректно расходится по облаку на все устройства. Перед заменой сохраняется локальная страховочная копия.
function restorePayments(arr) {
  try { localStorage.setItem('mf_pre_restore_backup', JSON.stringify(backupObj())); } catch (_) {}
  const t = nowMs(); const ids = new Set(arr.map((p) => p.id)); const changed = [];
  db.payments.forEach((p) => { if (!ids.has(p.id) && !p.deleted) { p.deleted = true; p.updatedAt = t; changed.push(p.id); } });
  const keep = db.payments.filter((p) => !ids.has(p.id));
  const secKey = (v) => (SECTIONS[v] ? v : (Object.keys(SECTIONS).find((k) => SECTIONS[k].toLowerCase() === String(v || '').trim().toLowerCase()) || 'other'));
  const incoming = arr.map((p) => Object.assign(makePayment({}), p, { section: secKey(p.section), updatedAt: t }));
  db.payments = keep.concat(incoming); incoming.forEach((p) => changed.push(p.id));
  persist(changed);
}
const validPayments = (arr) => Array.isArray(arr) && !arr.some((p) => !p || !p.id || !p.date || typeof p.to !== 'string');
function importJsonFile(file) {
  const r = new FileReader();
  r.onload = async () => {
    let data; try { data = JSON.parse(r.result); } catch (_) { toast('Файл не похож на резервную копию'); return; }
    const arr = Array.isArray(data) ? data : data.payments;
    if (!validPayments(arr)) { toast('В файле нет корректных платежей'); return; }
    const n = arr.filter((p) => !p.deleted).length;
    const ok = await dialog({ icon: 'undo', tone: 'blue', title: 'Восстановить из копии?', text: `В файле ${payWord(n)}. Текущие данные будут заменены данными из файла.`, okText: 'Восстановить' });
    if (!ok) return;
    restorePayments(arr); toast('Данные восстановлены'); render();
  };
  r.readAsText(file);
}

/* ---------- PIN ---------- */
async function sha(text) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
function pinPad({ title, sub = '', onDone, cancellable = false, forgot = false }) {
  let val = '';
  const root = $('#lockRoot');
  root.innerHTML = `<div class="lock" id="lockScreen"><div class="logo-m">₽</div><h2>${esc(title)}</h2><p id="pinMsg">${esc(sub)}</p>
    <div class="pindots" id="pinDots"><i></i><i></i><i></i><i></i></div>
    <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-k="${n}">${n}</button>`).join('')}<button class="fn" data-k="c">${cancellable ? 'Отмена' : ''}</button><button data-k="0">0</button><button class="fn" data-k="b">Стереть</button></div>
    ${forgot ? '<button class="forgot" id="pinForgot">Забыли PIN?</button>' : ''}</div>`;
  const dots = () => $('#pinDots').querySelectorAll('i').forEach((d, i) => d.classList.toggle('f', i < val.length));
  const api = { fail(msg) { val = ''; dots(); $('#pinMsg').textContent = msg; const pd = $('#pinDots'); pd.classList.remove('shake'); void pd.offsetWidth; pd.classList.add('shake'); }, close() { root.innerHTML = ''; } };
  root.querySelector('.keypad').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k;
    if (k === 'c') { if (cancellable) { api.close(); onDone(null, api); } return; }
    if (k === 'b') { val = val.slice(0, -1); dots(); return; }
    if (val.length < 4) { val += k; dots(); }
    if (val.length === 4) setTimeout(() => onDone(val, api), 120);
  };
  const keyH = (e) => { if (!$('#lockScreen')) { document.removeEventListener('keydown', keyH); return; } if (/^\d$/.test(e.key)) root.querySelector(`[data-k="${e.key}"]`).click(); else if (e.key === 'Backspace') root.querySelector('[data-k="b"]').click(); };
  document.addEventListener('keydown', keyH);
  if (forgot) $('#pinForgot').onclick = async () => {
    const ok = await dialog({ icon: 'lock', tone: 'red', title: 'Сбросить PIN?', text: 'PIN и все данные на этом устройстве будут удалены. Если был подключён Google Диск, данные можно будет загрузить обратно после повторного подключения.', okText: 'Сбросить', okClass: 'del' });
    if (ok) { localStorage.removeItem(K.db); localStorage.removeItem(K.queue); settings.pinEnabled = false; settings.pinHash = ''; settings.driveConnected = false; settings.driveFileId = ''; saveSettings(); location.reload(); }
  };
  return api;
}
function lockIfNeeded() {
  if (!settings.pinEnabled || !settings.pinHash) return;
  pinPad({ title: 'Введите PIN-код', forgot: true, onDone: async (v, api) => { if (await sha(settings.pinSalt + v) === settings.pinHash) api.close(); else api.fail('Неверный PIN-код'); } });
}
function setupPin() {
  let first = null;
  pinPad({ title: 'Придумайте PIN-код', sub: '4 цифры', cancellable: true, onDone: async (v, api) => {
    if (v === null) { render(); return; }
    if (!first) { first = v; api.fail(''); $('#lockScreen h2').textContent = 'Повторите PIN-код'; $('#pinDots').classList.remove('shake'); return; }
    if (v !== first) { first = null; $('#lockScreen h2').textContent = 'Придумайте PIN-код'; api.fail('Коды не совпали, попробуйте ещё раз'); return; }
    settings.pinSalt = uid(); settings.pinHash = await sha(settings.pinSalt + v); settings.pinEnabled = true; saveSettings(); api.close(); toast('PIN-код включён'); render();
  } });
}
function disablePin() {
  pinPad({ title: 'Текущий PIN-код', sub: 'для отключения', cancellable: true, onDone: async (v, api) => {
    if (v === null) { render(); return; }
    if (await sha(settings.pinSalt + v) === settings.pinHash) { settings.pinEnabled = false; settings.pinHash = ''; saveSettings(); api.close(); toast('PIN-код отключён'); render(); } else api.fail('Неверный PIN-код');
  } });
}

/* ---------- Google Диск (Drive API v3 + Google Identity Services) ---------- */
const Drive = {
  scope: 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/drive.file',
  tokenClient: null,
  token() { const t = load(K.token, null); return t && t.exp > nowMs() + 60000 ? t.access : null; },
  loadGis() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res(); s.onerror = () => rej(new Error('Не удалось загрузить Google вход (нет сети?)'));
      document.head.appendChild(s);
    });
  },
  async requestToken(prompt) {
    await this.loadGis();
    return new Promise((res, rej) => {
      this.tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: settings.driveClientId, scope: this.scope,
        callback: (r) => { if (r.error) return rej(new Error(r.error_description || r.error)); save(K.token, { access: r.access_token, exp: nowMs() + (r.expires_in || 3600) * 1000 }); res(r.access_token); },
        error_callback: (e) => rej(new Error(e && e.type === 'popup_closed' ? 'Окно входа закрыто' : 'Ошибка входа Google'))
      });
      this.tokenClient.requestAccessToken({ prompt });
    });
  },
  async api(url, opts = {}, retry = true) {
    const tok = this.token(); if (!tok) throw Object.assign(new Error('Нужен вход в Google'), { needAuth: true });
    const r = await fetch(url, Object.assign({}, opts, { headers: Object.assign({ Authorization: 'Bearer ' + tok }, opts.headers || {}) }));
    if (r.status === 401) { localStorage.removeItem(K.token); throw Object.assign(new Error('Нужен вход в Google'), { needAuth: true }); }
    if (!r.ok) { const t = await r.text(); throw new Error(`Google Диск: ошибка ${r.status}${t ? ' ' + t.slice(0, 120) : ''}`); }
    void retry; return r;
  },
  async folderId() {
    if (settings.driveFolderId) return settings.driveFolderId;
    const q = encodeURIComponent(`name='${DRIVE_FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const r = await (await this.api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`)).json();
    let id = r.files && r.files[0] && r.files[0].id;
    if (!id) {
      const c = await (await this.api('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: DRIVE_FOLDER, mimeType: 'application/vnd.google-apps.folder' }) })).json();
      id = c.id;
    }
    settings.driveFolderId = id; saveSettings(); return id;
  },
  async findFile() {
    if (settings.driveMode === 'appdata') {
      const q = encodeURIComponent(`name='${DRIVE_FILE}' and trashed=false`);
      const r = await (await this.api(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)`)).json();
      return r.files && r.files[0] ? r.files[0].id : null;
    }
    const fid = await this.folderId();
    const q = encodeURIComponent(`name='${DRIVE_FILE}' and '${fid}' in parents and trashed=false`);
    const r = await (await this.api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,modifiedTime)&spaces=drive`)).json();
    return r.files && r.files[0] ? r.files[0].id : null;
  },
  async read(id) { return (await this.api(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`)).json(); },
  async create(content) {
    const parents = settings.driveMode === 'appdata' ? ['appDataFolder'] : [await this.folderId()];
    const boundary = 'mf' + Math.random().toString(36).slice(2);
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: DRIVE_FILE, parents, mimeType: 'application/json' })}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
    const r = await (await this.api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body })).json();
    return r.id;
  },
  async update(id, content) { await this.api(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: content }); }
};
// Слияние по id (v1.2.0): побеждает запись со строго большим updatedAt; при равенстве не удалённая, иначе пришедшая.
// Локальные записи никогда не выбрасываются: удаление приходит только как tombstone (deleted: true) с более новым временем.
function mergePayments(local, remote) {
  const m = new Map(); (local || []).forEach((p) => { if (p && p.id) m.set(p.id, p); });
  let fromRemote = 0;
  (remote || []).forEach((r) => {
    if (!r || !r.id) return;
    const l = m.get(r.id);
    if (!l) { m.set(r.id, r); fromRemote++; return; }
    const a = +l.updatedAt || 0, b = +r.updatedAt || 0;
    const take = b > a || (b === a && ((!!l.deleted && !r.deleted) || (!!l.deleted === !!r.deleted)));
    if (take && JSON.stringify(l) !== JSON.stringify(r)) { m.set(r.id, r); fromRemote++; }
  });
  return { list: [...m.values()], fromRemote };
}
async function syncNow({ interactive = false } = {}) {
  if (!settings.driveConnected || ui.syncing) return;
  if (!navigator.onLine) { ui.online = false; renderSyncBadges(); return; }
  ui.syncing = true; renderSyncBadges();
  try {
    if (!Drive.token()) { if (!interactive) throw Object.assign(new Error('Нужен вход в Google: нажмите «Синхронизировать сейчас»'), { needAuth: true }); await Drive.requestToken(''); }
    let fileId = settings.driveFileId || await Drive.findFile();
    let remote = null;
    if (fileId) { try { remote = await Drive.read(fileId); } catch (e) { if (String(e.message).includes('404')) { fileId = await Drive.findFile(); remote = fileId ? await Drive.read(fileId) : null; } else throw e; } }
    const sentQueue = queue.length;
    const { list, fromRemote } = mergePayments(db.payments, remote && remote.payments);
    db.payments = list; db.updatedAt = nowMs(); save(K.db, db);
    const content = JSON.stringify({ app: 'moi-finansy', schema: 1, version: APP_VERSION, updatedAt: nowMs(), updatedBy: settings.deviceId, payments: db.payments });
    if (fileId) await Drive.update(fileId, content); else fileId = await Drive.create(content);
    settings.driveFileId = fileId; settings.lastSync = nowMs(); settings.lastSyncError = '';
    queue = queue.slice(sentQueue); save(K.queue, queue); saveSettings();
    if (fromRemote) render();
    if (interactive) toast('Синхронизировано с Google Диском');
  } catch (e) {
    settings.lastSyncError = e.message || 'Ошибка'; saveSettings();
    if (interactive) toast(settings.lastSyncError, 3200);
  } finally { ui.syncing = false; renderSyncBadges(); if (ui.view === 'settings') render(); }
}
let syncTimer = null;
function scheduleAutoSync() { if (!settings.driveConnected) { renderSyncBadges(); return; } clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(), 2500); }
async function driveConnect() {
  readSettingsInputs();
  if (!/\.apps\.googleusercontent\.com$/.test(settings.driveClientId)) { toast('Укажите Google Client ID (оканчивается на .apps.googleusercontent.com)', 3200); return; }
  if (!navigator.onLine) { toast('Нет сети. Подключите Google Диск, когда появится интернет', 3000); return; }
  try {
    await Drive.requestToken('consent');
    settings.driveConnected = true; settings.driveFileId = ''; settings.driveFolderId = ''; saveSettings();
    await syncNow({ interactive: true });
  } catch (e) { toast(e.message || 'Не удалось подключить Google Диск', 3200); }
  render();
}

/* ---------- Облачная синхронизация iPhone и ПК (v1.2.0, личный сервер Cloudflare) ---------- */
const cloudReady = () => !!(settings.cloudSyncEnabled && settings.pushToken && settings.pushUrl);
async function cloudFetch(path, opts = {}) {
  if (!settings.pushUrl || !settings.pushToken) throw new Error('Укажите ключ доступа к облаку');
  const headers = { 'X-App-Token': settings.pushToken };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  let r;
  try { r = await fetch(settings.pushUrl + path, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, cache: 'no-store' }); }
  catch (_) { throw new Error('Нет связи с сервером'); }
  if (r.status === 401) throw new Error('Неверный ключ доступа к облаку');
  if (r.status === 404) throw new Error('На сервере нет данных');
  if (!r.ok) throw new Error('Сервер: ошибка ' + r.status);
  try { return await r.json(); } catch (_) { throw new Error('Сервер вернул неверный ответ'); }
}
let cloudBusy = false, cloudAgain = false, cloudTimer = null;
function scheduleCloudSync() { if (!cloudReady()) return; clearTimeout(cloudTimer); cloudTimer = setTimeout(() => cloudSyncNow({ silent: true }), 1500); }
async function cloudSyncNow({ silent = false } = {}) {
  if (!cloudReady()) { if (!silent) toast('Введите ключ доступа к облаку и включите синхронизацию', 3200); return false; }
  if (cloudBusy) { cloudAgain = true; return false; }
  if (!navigator.onLine) { ui.online = false; renderSyncBadges(); if (!silent) toast('Нет сети. Данные сохранены на устройстве и отправятся, когда появится интернет', 3200); return false; }
  cloudBusy = true; ui.cloudSyncing = true; renderSyncBadges();
  const started = nowMs(); let ok = false; let needRender = false;
  try {
    // Страховочная копия перед самой первой синхронизацией на этом устройстве
    if (!localStorage.getItem(PRE_SYNC_KEY) && db.payments.length > 0) localStorage.setItem(PRE_SYNC_KEY, JSON.stringify(backupObj()));
    const res = await cloudFetch('/sync', { method: 'POST', body: { payments: db.payments, updatedAt: db.updatedAt || nowMs(), updatedBy: settings.deviceId, version: APP_VERSION } });
    if (!res || !res.ok || !res.data || !Array.isArray(res.data.payments)) throw new Error('Сервер вернул неверный ответ');
    const { list, fromRemote } = mergePayments(db.payments, res.data.payments); // ни одна локальная запись не теряется
    db.payments = list; if (fromRemote) db.updatedAt = nowMs(); save(K.db, db);
    queue = queue.filter((q) => q.ts > started); save(K.queue, queue);
    settings.cloudLastSync = nowMs(); settings.cloudLastError = ''; saveSettings();
    ok = true;
    if (fromRemote) { schedulePushUpload(); updateBadge(); }
    needRender = fromRemote > 0 || ui.view === 'settings';
    if (!silent) toast('Синхронизировано · ' + live().length + ' ' + plural(live().length, 'запись', 'записи', 'записей'));
  } catch (e) {
    settings.cloudLastError = e.message || 'Ошибка синхронизации'; saveSettings();
    if (!silent) toast(settings.cloudLastError, 3200);
    needRender = ui.view === 'settings';
  } finally {
    cloudBusy = false; ui.cloudSyncing = false;
    const typing = ui.view === 'settings' && document.activeElement && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
    if (needRender && !typing) render(); else renderSyncBadges();
    if (cloudAgain) { cloudAgain = false; setTimeout(() => cloudSyncNow({ silent: true }), 300); }
  }
  return ok;
}
async function cloudOn() {
  readSettingsInputs();
  if (!settings.pushToken) { toast('Введите ключ доступа к облаку', 3000); const i = $('#cloudToken'); if (i) i.focus(); return; }
  if (!navigator.onLine) { toast('Нет сети. Включите синхронизацию, когда появится интернет', 3200); return; }
  try { await cloudFetch('/sync'); } catch (e) { settings.cloudLastError = e.message; saveSettings(); toast(e.message, 3500); render(); return; }
  settings.cloudSyncEnabled = true; settings.cloudLastError = ''; saveSettings();
  const ok = await cloudSyncNow({ silent: true });
  toast(ok ? 'Синхронизация включена · ' + live().length + ' ' + plural(live().length, 'запись', 'записи', 'записей') + ' в облаке' : (settings.cloudLastError || 'Не удалось синхронизировать'), 3200);
  ui.cloudBackups = null; render();
  loadCloudBackups();
}
function cloudOff() {
  settings.cloudSyncEnabled = false; settings.cloudLastError = ''; saveSettings();
  ui.cloudBackups = null; clearTimeout(cloudTimer);
  toast('Синхронизация отключена. Данные остались на устройстве', 3000); render();
}
async function loadCloudBackups(manual = false) {
  if (!cloudReady() || ui.cloudBackupsLoading) return;
  ui.cloudBackupsLoading = true; ui.cloudBackupsError = ''; renderCloudBackups();
  try { const r = await cloudFetch('/backups'); ui.cloudBackups = Array.isArray(r.backups) ? r.backups : []; if (manual) toast('Список копий обновлён'); }
  catch (e) { ui.cloudBackupsError = e.message; if (manual) toast(e.message, 3200); }
  ui.cloudBackupsLoading = false; renderCloudBackups();
}
async function cloudBackupNow() {
  if (!cloudReady()) return;
  try {
    await cloudSyncNow({ silent: true });
    const r = await cloudFetch('/backups/now', { method: 'POST' });
    toast('Копия на сервере создана · ' + payWord(r.backup ? (r.backup.liveCount ?? r.backup.count) : live().length));
    ui.cloudBackups = null; await loadCloudBackups();
  } catch (e) { toast(e.message, 3200); }
}
async function cloudBackupGet(id) { const snap = await cloudFetch('/backups/' + encodeURIComponent(id)); if (!snap || !validPayments(snap.payments)) throw new Error('Копия повреждена'); return snap; }
async function cloudBackupDownload(id) {
  try { const snap = await cloudBackupGet(id); download('moi-finansy-server-' + id + '.json', JSON.stringify(snap, null, 2), 'application/json'); toast('Копия скачана'); }
  catch (e) { toast(e.message, 3200); }
}
async function cloudBackupRestore(id) {
  let snap; try { snap = await cloudBackupGet(id); } catch (e) { toast(e.message, 3200); return; }
  const meta = (ui.cloudBackups || []).find((b) => b.id === id);
  const n = snap.payments.filter((p) => !p.deleted).length;
  const ok = await dialog({ icon: 'undo', tone: 'blue', title: 'Восстановить копию с сервера?', text: 'Копия от ' + esc(meta ? fmtDT(meta.createdAt) : id) + ', в ней ' + payWord(n) + '. Текущие данные будут заменены на всех устройствах. Перед заменой на этом устройстве сохранится страховочная копия.', okText: 'Восстановить' });
  if (!ok) return;
  restorePayments(snap.payments); render();
  const synced = await cloudSyncNow({ silent: true });
  toast(synced ? 'Данные восстановлены из копии и синхронизированы' : 'Данные восстановлены. Синхронизация пройдёт, когда появится связь', 3200);
}
function backupsListHtml() {
  if (ui.cloudBackupsError) return '<p class="h bk-msg">Не удалось загрузить список: ' + esc(ui.cloudBackupsError) + '</p>';
  if (!ui.cloudBackups) return '<p class="h bk-msg">Загрузка списка…</p>';
  if (!ui.cloudBackups.length) return '<p class="h bk-msg">Копий пока нет. Первая появится в течение 4 часов после синхронизации, или нажмите «Создать копию сейчас».</p>';
  return ui.cloudBackups.map((b) => {
    const n = b.liveCount ?? b.count ?? 0;
    return '<div class="bk-row"><div class="bk-t">' + esc(fmtDT(b.createdAt)) + '<small>' + payWord(n) + ' · ' + (b.kind === 'manual' ? 'Вручную' : 'Авто') + '</small></div>'
      + '<div class="bk-a"><button class="btn sm" data-action="cloudBackupDownload" data-id="' + esc(b.id) + '">Скачать</button><button class="btn sm ghost" data-action="cloudBackupRestore" data-id="' + esc(b.id) + '">Восстановить</button></div></div>';
  }).join('');
}
function renderCloudBackups() { const el = $('#cloudBackupList'); if (el) el.innerHTML = backupsListHtml(); }
function cloudStatus() {
  if (!settings.cloudSyncEnabled) return { dot: 'gray', title: 'Выключена', sub: 'Данные хранятся только на этом устройстве' };
  if (!settings.pushToken) return { dot: 'orange', title: 'Нужен ключ доступа', sub: 'Введите ключ доступа к облаку' };
  if (!ui.online) return { dot: 'orange', title: 'Включена · оффлайн', sub: 'Изменения сохранены на устройстве и отправятся, когда появится сеть' };
  if (ui.cloudSyncing) return { dot: 'blue', title: 'Синхронизация…', sub: 'Записей: ' + live().length };
  if (settings.cloudLastError) return { dot: 'red', title: 'Ошибка: ' + settings.cloudLastError, sub: 'Данные на устройстве не тронуты' };
  return { dot: '', title: settings.cloudLastSync ? 'Включена · синхронизировано' : 'Включена · ждёт синхронизации', sub: (settings.cloudLastSync ? 'Последняя синхронизация ' + fmtDT(settings.cloudLastSync) + ' · ' : '') + 'записей: ' + live().length };
}

/* ---------- обновление приложения (Service Worker) ---------- */
let swRegistration = null;
async function checkUpdate() {
  if (!('serviceWorker' in navigator)) { toast('Обновления недоступны в этом браузере'); return; }
  try {
    const reg = swRegistration || await navigator.serviceWorker.getRegistration();
    if (!reg) { toast('Приложение ещё не установлено, обновите страницу'); return; }
    toast('Проверка обновлений…', 4000);
    await reg.update();
    if (reg.installing || reg.waiting) { toast('Найдено обновление, приложение перезапустится', 4000); if (reg.waiting) reg.waiting.postMessage({ type: 'skipWaiting' }); }
    else toast('У вас последняя версия ' + APP_VERSION);
  } catch (_) { toast('Не удалось проверить обновления. Проверьте интернет', 3200); }
}

/* ---------- Web Push ---------- */
function urlB64ToUint8(b64) { const p = '='.repeat((4 - b64.length % 4) % 4); const s = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...s].map((c) => c.charCodeAt(0))); }
async function swReg() { if (!('serviceWorker' in navigator)) throw new Error('Service Worker не поддерживается'); return navigator.serviceWorker.ready; }
async function askNotify() {
  if (!('Notification' in window)) throw new Error('Уведомления не поддерживаются. На iPhone добавьте приложение на экран «Домой»');
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (p !== 'granted') throw new Error('Уведомления не разрешены');
}
async function testNotify() {
  try {
    await askNotify(); const reg = await swReg();
    await reg.showNotification('Мои финансы', { body: 'Проверка: уведомления работают', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'mf-test' });
    toast('Тестовое уведомление отправлено');
  } catch (e) { toast(e.message, 3200); }
  if (ui.view === 'settings') render();
}
function readSettingsInputs() {
  const v = (id) => { const el = $('#' + id); return el ? el.value.trim() : null; };
  const map = { gClientId: 'driveClientId', pushUrl: 'pushUrl', vapidKey: 'vapidKey', pushToken: 'pushToken' };
  Object.entries(map).forEach(([id, key]) => { const x = v(id); if (x !== null) settings[key] = key === 'pushUrl' ? x.replace(/\/+$/, '') : x; });
  // Единый ключ: поля «Ключ доступа к облаку» и push-ключа выравнивает обработчик input, облачное поле главное
  const ct = v('cloudToken'); if (ct !== null) settings.pushToken = ct;
  const mode = $('#gMode'); if (mode && mode.value !== settings.driveMode) { settings.driveMode = mode.value; settings.driveFileId = ''; }
  saveSettings();
}
async function pushFetch(path, body) {
  const r = await fetch(settings.pushUrl + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App-Token': settings.pushToken }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Push-сервер: ошибка ${r.status}`);
  return r.json().catch(() => ({}));
}
async function pushOn() {
  readSettingsInputs();
  try {
    if (!settings.pushUrl || !settings.vapidKey || !settings.pushToken) throw new Error('Заполните URL сервера, VAPID ключ и ключ доступа');
    await askNotify(); const reg = await swReg();
    if (!reg.pushManager) throw new Error('Push не поддерживается. На iPhone откройте приложение с экрана «Домой»');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8(settings.vapidKey) });
    await pushFetch('/subscribe', { subscription: sub.toJSON(), device: navigator.userAgent.slice(0, 120) });
    settings.pushEnabled = true; saveSettings();
    await uploadSchedule();
    toast('Push-уведомления включены');
  } catch (e) { toast(e.message, 3500); }
  render();
}
async function pushOff() {
  try { const reg = await swReg(); const sub = await reg.pushManager.getSubscription(); if (sub) { await pushFetch('/unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); } } catch (_) {}
  settings.pushEnabled = false; saveSettings(); toast('Push-уведомления отключены'); render();
}
function reminderList(days = 60) {
  const out = []; const now = nowMs(); const until = now + days * 864e5;
  live().filter((p) => p.remind && !p.paid).forEach((p) => {
    const [hh, mm] = (p.remindTime || '09:00').split(':').map(Number);
    const base = new Date(p.date + 'T00:00:00'); base.setHours(hh, mm, 0, 0);
    const slots = [];
    if (p.remindDay0) slots.push({ at: base.getTime(), kind: 'day0' });
    if (p.remindBefore1) slots.push({ at: base.getTime() - 864e5, kind: 'before1' });
    slots.forEach((s) => {
      if (s.at < now - 6 * 36e5 || s.at > until) return;
      const when = s.kind === 'day0' ? 'сегодня' : 'завтра';
      out.push({
        id: `${p.id}:${s.kind}:${p.date}:${p.remindTime}`, at: s.at, important: !!p.important, tag: p.id,
        title: `${p.important ? 'Важный платёж' : 'Напоминание'} · ${p.to}`,
        body: `${rub(p.amount)} · ${SECTIONS[p.section]}${p.comment ? ' · ' + p.comment : ''}, ${when}`
      });
    });
  });
  return out.sort((a, b) => a.at - b.at);
}
let pushTimer = null;
function schedulePushUpload() { if (!settings.pushEnabled) return; clearTimeout(pushTimer); pushTimer = setTimeout(() => uploadSchedule().catch(() => {}), 3000); }
async function uploadSchedule(manual = false) {
  if (!settings.pushEnabled || !navigator.onLine) return;
  try { await pushFetch('/schedule', { reminders: reminderList() }); settings.pushLastUpload = nowMs(); saveSettings(); if (manual) toast('Расписание напоминаний обновлено'); }
  catch (e) { if (manual) toast(e.message, 3200); }
}
// Локальные напоминания, пока приложение открыто
async function checkLocalReminders() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const sent = load(K.notified, {}); const now = nowMs(); let changed = false;
  for (const r of reminderList(2)) {
    if (r.at <= now && r.at > now - 6 * 36e5 && !sent[r.id]) {
      sent[r.id] = now; changed = true;
      try { const reg = await swReg(); await reg.showNotification(r.title, { body: r.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: r.tag, requireInteraction: r.important }); } catch (_) {}
    }
  }
  Object.keys(sent).forEach((k) => { if (sent[k] < now - 10 * 864e5) { delete sent[k]; changed = true; } });
  if (changed) save(K.notified, sent);
}
function updateBadge() {
  if (!('setAppBadge' in navigator)) return;
  const n = live().filter((p) => !p.paid && p.date <= todayStr()).length;
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

/* ---------- события ---------- */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]'); if (!el) return;
  const a = el.dataset.action;
  if (a === 'toggle') { e.stopPropagation(); togglePaid(el.dataset.id); return; }
  switch (a) {
    case 'view': if (ui.view === 'settings') readSettingsInputs(); ui.view = el.dataset.view; render(); $('#main').scrollTop = 0; window.scrollTo(0, 0); break;
    case 'month': ui.month = shiftMonth(ui.month, +el.dataset.d); ui.selDate = ui.month === curMonth() ? todayStr() : `${ui.month}-01`; render(); break;
    case 'rmode': ui.reportPeriod = el.dataset.p; render(); break;
    case 'rnav': ui.month = shiftMonth(ui.month, (+el.dataset.d) * REP_STEP[ui.reportPeriod]); ui.selDate = ui.month === curMonth() ? todayStr() : `${ui.month}-01`; render(); break;
    case 'rdrill': ui.month = el.dataset.mk; ui.reportPeriod = 'month'; ui.selDate = ui.month === curMonth() ? todayStr() : `${ui.month}-01`; render(); $('#main').scrollTop = 0; window.scrollTo(0, 0); break;
    case 'filter': ui.filter = el.dataset.f; render(); break;
    case 'importantFilter': ui.important = !ui.important; render(); break;
    case 'clearSearch': ui.search = ''; render(); break;
    case 'new': openForm(null, ui.view === 'calendar' ? ui.selDate : null, { paid: ui.view === 'paid' }); break;
    case 'newPaid': openForm(null, null, { paid: true }); break;
    case 'newOnDate': openForm(null, ui.selDate); break;
    case 'edit': openForm(el.dataset.id); break;
    case 'pickDate': ui.selDate = el.dataset.date; render(); break;
    case 'loadExample': loadExample(); break;
    case 'clearExample': clearExample(); break;
    case 'exportCsv': exportCsv(false); break;
    case 'exportCsvAll': exportCsv(true); break;
    case 'exportJson': exportJson(); break;
    case 'importJson': $('#fileInput').click(); break;
    case 'driveConnect': driveConnect(); break;
    case 'driveDisconnect': settings.driveConnected = false; settings.driveFileId = ''; settings.lastSyncError = ''; localStorage.removeItem(K.token); saveSettings(); toast('Google Диск отключён. Данные остались на устройстве'); render(); break;
    case 'syncNow': readSettingsInputs(); syncNow({ interactive: true }); break;
    case 'testNotify': testNotify(); break;
    case 'pushOn': pushOn(); break;
    case 'pushOff': pushOff(); break;
    case 'pushResend': readSettingsInputs(); uploadSchedule(true); break;
    case 'pushTest': readSettingsInputs(); pushFetch('/test', {}).then(() => toast('Сервер отправил тестовое уведомление')).catch((er) => toast(er.message, 3200)); break;
    case 'cloudOn': cloudOn(); break;
    case 'cloudOff': cloudOff(); break;
    case 'cloudSync': readSettingsInputs(); cloudSyncNow({ silent: false }); break;
    case 'cloudBackupNow': readSettingsInputs(); cloudBackupNow(); break;
    case 'cloudBackupsRefresh': loadCloudBackups(true); break;
    case 'cloudBackupDownload': cloudBackupDownload(el.dataset.id); break;
    case 'cloudBackupRestore': cloudBackupRestore(el.dataset.id); break;
    case 'checkUpdate': checkUpdate(); break;
    case 'wipe': {
      const ok = await dialog({ icon: 'trash', tone: 'red', title: 'Удалить все данные?', text: 'Все платежи на этом устройстве будут удалены. Сначала рекомендуем сохранить резервную копию.', okText: 'Удалить', okClass: 'del' });
      if (ok) { const ids = []; db.payments.forEach((p) => { if (!p.deleted) { p.deleted = true; touch(p); ids.push(p.id); } }); persist(ids); toast('Данные удалены'); render(); }
      break;
    }
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'searchInput') { ui.search = e.target.value; render(); }
  if (e.target.id === 'cloudToken' || e.target.id === 'pushToken') { const other = $(e.target.id === 'cloudToken' ? '#pushToken' : '#cloudToken'); if (other) other.value = e.target.value; }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'pinToggle') { e.target.checked ? setupPin() : disablePin(); }
  if (['gClientId', 'pushUrl', 'vapidKey', 'pushToken', 'cloudToken', 'gMode'].includes(e.target.id)) readSettingsInputs();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ($('#scopeOverlay') || $('#modalRoot').innerHTML)) { const c = $('#scopeCancel') || $('#dlgCancel') || $('#fCancel'); if (c) c.click(); }
  if (e.key === 'Enter' && e.target.id === 'fTo') { e.preventDefault(); $('#fAmt').focus(); }
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && $('#fSave')) $('#fSave').click();
});
$('#fileInput').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) importJsonFile(f); e.target.value = ''; });
window.addEventListener('online', () => { ui.online = true; renderSyncBadges(); syncNow(); uploadSchedule(); if (cloudReady()) cloudSyncNow({ silent: true }); });
window.addEventListener('offline', () => { ui.online = false; renderSyncBadges(); });
let lastHidden = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { lastHidden = nowMs(); return; }
  if (settings.pinEnabled && lastHidden && nowMs() - lastHidden > 5 * 60000 && !$('#lockScreen')) lockIfNeeded();
  if (ui.view !== 'settings') render();
  if (queue.length) syncNow();
  if (cloudReady()) cloudSyncNow({ silent: true });
  if (swRegistration) swRegistration.update().catch(() => {});
});
let lastBp = isDesktop();
window.addEventListener('resize', () => { const d = isDesktop(); if (d !== lastBp) { lastBp = d; render(); } else fitKpis(); });

/* ---------- старт ---------- */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // v1.2.0: sw.js всегда проверяется по сети (updateViaCache: 'none'); новая версия сама активируется и страница один раз перезагружается
  const hadController = !!navigator.serviceWorker.controller;
  let swReloaded = false;
  const modalOpen = () => !!($('#modalRoot').innerHTML || $('#lockScreen') || $('#scopeOverlay'));
  const reloadForUpdate = () => {
    if (swReloaded) return;
    if (modalOpen()) { setTimeout(reloadForUpdate, 3000); return; } // не мешаем, пока открыта форма или окно
    swReloaded = true;
    try { if (ui.view === 'settings') readSettingsInputs(); } catch (_) {}
    location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || swReloaded) return; // первая установка: перезагрузка не нужна
    let n = 0; try { n = +sessionStorage.getItem('mf_sw_reloads') || 0; } catch (_) {}
    if (n >= 2) return; // защита от зацикливания в пределах сеанса
    try { sessionStorage.setItem('mf_sw_reloads', String(n + 1)); } catch (_) {}
    reloadForUpdate();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((reg) => { swRegistration = reg; setInterval(() => reg.update().catch(() => {}), 30 * 60000); })
    .catch((err) => console.warn('SW:', err));
}
render();
lockIfNeeded();
updateBadge();
setInterval(checkLocalReminders, 30000); setTimeout(checkLocalReminders, 3000);
setInterval(() => { if (todayStr() !== render._day) { render._day = todayStr(); if (!$('#modalRoot').innerHTML) render(); } }, 60000); render._day = todayStr();
if (settings.driveConnected && navigator.onLine) setTimeout(() => syncNow(), 1200);
if (settings.pushEnabled) setTimeout(() => uploadSchedule(), 4000);
if (cloudReady()) setTimeout(() => cloudSyncNow({ silent: true }), 600);
window.MF = { version: APP_VERSION, get db() { return db; }, get queue() { return queue; }, get settings() { return settings; }, syncState, reminderList, csvOf, mergePayments, cloudSyncNow };
