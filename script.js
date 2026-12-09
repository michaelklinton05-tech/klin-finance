/* ==========================================================================
   Klin Finance — Michael Klin's personal finance & expense tracker
   Vanilla JS (ES6+) · Chart.js · localStorage
   ========================================================================== */
'use strict';

/* ------------------------------------------------------------------ *
 * 1. Configuration
 * ------------------------------------------------------------------ */
const STORAGE_KEY = 'mk-finance-v1';
const DEFAULT_NAME = 'Michael Klin';
const LOCALE = 'en-NG';
const CURRENCY = 'NGN';
const PAGE_SIZE = 12;
const MAX_AMOUNT = 1_000_000_000_000; // ₦1 trillion sanity cap
const WARN_THRESHOLD = 0.8;           // budget warning at 80%

const CATEGORIES = [
  { id: 'salary',         name: 'Salary',         type: 'income',  icon: 'briefcase',       color: '#10b981' },
  { id: 'freelancing',    name: 'Freelancing',    type: 'income',  icon: 'laptop',          color: '#06b6d4' },
  { id: 'business',       name: 'Business',       type: 'income',  icon: 'building-2',      color: '#3b82f6' },
  { id: 'investments',    name: 'Investments',    type: 'income',  icon: 'trending-up',     color: '#8b5cf6' },
  { id: 'gifts',          name: 'Gifts',          type: 'income',  icon: 'gift',            color: '#ec4899' },
  { id: 'other-income',   name: 'Other Income',   type: 'income',  icon: 'coins',           color: '#64748b' },
  { id: 'food',           name: 'Food',           type: 'expense', icon: 'utensils',        color: '#f97316' },
  { id: 'transportation', name: 'Transportation', type: 'expense', icon: 'car',             color: '#0ea5e9' },
  { id: 'housing',        name: 'Housing',        type: 'expense', icon: 'house',           color: '#6366f1' },
  { id: 'education',      name: 'Education',      type: 'expense', icon: 'graduation-cap',  color: '#14b8a6' },
  { id: 'healthcare',     name: 'Healthcare',     type: 'expense', icon: 'heart-pulse',     color: '#ef4444' },
  { id: 'entertainment',  name: 'Entertainment',  type: 'expense', icon: 'clapperboard',    color: '#a855f7' },
  { id: 'shopping',       name: 'Shopping',       type: 'expense', icon: 'shopping-bag',    color: '#db2777' },
  { id: 'utilities',      name: 'Utilities',      type: 'expense', icon: 'zap',             color: '#eab308' },
  { id: 'subscriptions',  name: 'Subscriptions',  type: 'expense', icon: 'repeat',          color: '#22c55e' },
  { id: 'other-expenses', name: 'Other Expenses', type: 'expense', icon: 'circle-ellipsis', color: '#94a3b8' },
];
const DEMO_BUDGETS = { overall: 450000, categories: { food: 120000, transportation: 60000, entertainment: 20000, shopping: 50000, subscriptions: 15000, utilities: 50000 } };
const CATEGORY_MAP =Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
const getCategory = (id) => CATEGORY_MAP[id] || { id, name: 'Unknown', type: 'expense', icon: 'circle-help', color: '#94a3b8' };
const categoriesOf = (type) => CATEGORIES.filter((c) => c.type === type);

/* ------------------------------------------------------------------ *
 * 2. Utilities
 * ------------------------------------------------------------------ */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const toKobo = (n) => Math.round(Number(n) * 100);
const roundMoney = (n) => Math.round(Number(n) * 100) / 100;
/** Sums transaction amounts in kobo (integers) to avoid floating-point drift. */
const sumAmounts = (list) => list.reduce((acc, t) => acc + toKobo(t.amount), 0) / 100;

const moneyFmt = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY, minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactFmt = new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 1 });
const formatMoney = (n) => moneyFmt.format(n || 0).replace('NGN', '₦');
const formatCompact = (n) => `${n < 0 ? '-' : ''}₦${compactFmt.format(Math.abs(n))}`;
const formatSigned = (n, type) => `${type === 'income' ? '+' : '−'}${formatMoney(n)}`;
const formatPercent = (n) => `${Math.round(n)}%`;

const escapeHTML = (str = '') => String(str).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `tx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`);
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/* Dates are stored as local "YYYY-MM-DD" strings so comparisons are simple and timezone-safe. */
const pad = (n) => String(n).padStart(2, '0');
const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => toISODate(new Date());
const currentMonthKey = () => todayISO().slice(0, 7);
const addDays = (iso, n) => { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISODate(d); };
const shiftMonthKey = (key, n) => { const [y, m] = key.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const daysInMonth = (key) => { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const startOfWeek = (iso) => { const d = parseISO(iso); const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day); return toISODate(d); }; // Monday
const isValidISODate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && toISODate(parseISO(s)) === s;

function monthKeysBetween(fromISO, toISO) {
  const keys = [];
  let key = fromISO.slice(0, 7);
  const end = toISO.slice(0, 7);
  while (key <= end && keys.length < 600) { keys.push(key); key = shiftMonthKey(key, 1); }
  return keys;
}

const dateFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
const monthShortFmt = new Intl.DateTimeFormat(LOCALE, { month: 'short', year: '2-digit' });
const monthLongFmt = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' });
const weekdayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'short' });
const formatDate = (iso) => dateFmt.format(parseISO(iso));
const monthLabel = (key) => monthShortFmt.format(parseISO(`${key}-01`));
const monthLong = (key) => monthLongFmt.format(parseISO(`${key}-01`));
function friendlyDate(iso) {
  const today = todayISO();
  if (iso === today) return 'Today';
  if (iso === addDays(today, -1)) return 'Yesterday';
  return formatDate(iso);
}

/** Parses user-entered money ("12,500.50") → number, or NaN if invalid. */
function parseMoney(raw) {
  const cleaned = String(raw ?? '').trim().replace(/[,\s₦]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return NaN;
  return Number(cleaned);
}

function hexToRgba(hex, alpha) {
  const h = hex.replace('#', '').trim();
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function debounce(fn, ms = 200) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const icon = (name) => `<i data-lucide="${name}"></i>`;
function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons();
}
function catIcon(cat, size = '') {
  return `<span class="cat-icon ${size}" style="--c:${cat.color}">${icon(cat.icon)}</span>`;
}

/* ------------------------------------------------------------------ *
 * 3. State & persistence
 * ------------------------------------------------------------------ */
const defaultState = () => ({
  version: 1,
  transactions: [],
  budgets: { overall: 0, categories: {} },
  settings: { theme: 'system', sidebarCollapsed: false, name: DEFAULT_NAME },
  demo: { budgets: false }, // true while the budgets in use are the sample ones
});

function isValidTransaction(t) {
  return t && typeof t.id === 'string'
    && (t.type === 'income' || t.type === 'expense')
    && Number(t.amount) > 0 && Number(t.amount) <= MAX_AMOUNT
    && typeof t.date === 'string' && isValidISODate(t.date)
    && CATEGORY_MAP[t.category] && CATEGORY_MAP[t.category].type === t.type;
}

/**
 * Demo entries made before demo tagging existed are recognised by their timestamp:
 * the generator sets createdAt to local midnight of the entry's date plus a tiny offset,
 * which real entries (created at Date.now()) practically never have.
 */
function isLegacyDemo(t) {
  const offset = Number(t.createdAt) - parseISO(t.date).getTime();
  return offset >= 0 && offset < 2000;
}
const sameBudgets = (a, b) => a.overall === b.overall
  && Object.keys(a.categories).length === Object.keys(b.categories).length
  && Object.entries(b.categories).every(([k, v]) => a.categories[k] === v);

function normalizeState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;
  const budgets = raw.budgets || {};
  const cleanBudgets = {};
  Object.entries(budgets.categories || {}).forEach(([id, v]) => {
    if (CATEGORY_MAP[id]?.type === 'expense' && Number(v) > 0) cleanBudgets[id] = roundMoney(v);
  });
  const isOldSave = !raw.demo; // saved before demo tagging existed
  const transactions = (Array.isArray(raw.transactions) ? raw.transactions : [])
    .filter(isValidTransaction)
    .map((t) => ({
      id: t.id, type: t.type, amount: roundMoney(t.amount), category: t.category,
      description: String(t.description || '').slice(0, 80), date: t.date,
      createdAt: Number(t.createdAt) || Date.now(), updatedAt: Number(t.updatedAt) || Date.now(),
      ...(t.demo === true || (isOldSave && isLegacyDemo(t)) ? { demo: true } : {}),
    }));
  const cleanBudgetObj = { overall: Number(budgets.overall) > 0 ? roundMoney(budgets.overall) : 0, categories: cleanBudgets };
  const legacyDemoBudgets = isOldSave && transactions.some((t) => t.demo) && sameBudgets(cleanBudgetObj, DEMO_BUDGETS);
  return {
    version: 1,
    transactions,
    budgets: cleanBudgetObj,
    settings: { ...base.settings, ...(raw.settings || {}) },
    demo: { budgets: raw.demo?.budgets === true || legacyDemoBudgets },
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeState(JSON.parse(raw)) : defaultState();
  } catch (err) {
    console.error('Failed to load saved data', err);
    return defaultState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    console.error(err);
    toast('Could not save your changes — browser storage may be full or disabled.', 'error');
    return false;
  }
}

let state = loadState();

/** UI-only state (not persisted, except what's mirrored into the URL hash). */
const ui = {
  view: 'dashboard',
  filters: { search: '', type: 'all', category: 'all', from: '', to: '', sort: 'date-desc' },
  page: 1,
  analytics: { range: '6', from: '', to: '' },
  budgetMonth: currentMonthKey(),
  editingId: null,
  flashId: null,
};

/** Persist and re-render everything that depends on data. */
function commit() {
  saveState();
  renderShell();
  renderView(ui.view);
}

/* ------------------------------------------------------------------ *
 * 4. Financial calculations (pure functions)
 * ------------------------------------------------------------------ */
const Finance = {
  /** Total Balance = Income − Expenses; Savings = Income − Expenses. */
  totals(txs) {
    const income = sumAmounts(txs.filter((t) => t.type === 'income'));
    const expenses = sumAmounts(txs.filter((t) => t.type === 'expense'));
    const net = roundMoney(income - expenses);
    return { income, expenses, balance: net, savings: net, count: txs.length, rate: income > 0 ? (net / income) * 100 : null };
  },
  inRange: (txs, from, to) => txs.filter((t) => (!from || t.date >= from) && (!to || t.date <= to)),
  inMonth: (txs, key) => txs.filter((t) => t.date.startsWith(key)),
  expenses: (txs) => txs.filter((t) => t.type === 'expense'),

  byCategory(txs, type = 'expense') {
    const map = new Map();
    txs.filter((t) => t.type === type).forEach((t) => {
      const cur = map.get(t.category) || { kobo: 0, count: 0 };
      map.set(t.category, { kobo: cur.kobo + toKobo(t.amount), count: cur.count + 1 });
    });
    return [...map].map(([id, v]) => ({ category: getCategory(id), total: v.kobo / 100, count: v.count }))
      .sort((a, b) => b.total - a.total);
  },

  monthly(txs, keys) {
    return keys.map((key) => ({ key, ...Finance.totals(Finance.inMonth(txs, key)) }));
  },

  /** Expense totals per Monday-start week between two dates (inclusive). */
  weekly(txs, from, to) {
    const out = [];
    let start = startOfWeek(from);
    const expenses = Finance.expenses(txs);
    while (start <= to && out.length < 600) {
      const end = addDays(start, 6);
      out.push({ start, end, total: sumAmounts(Finance.inRange(expenses, start, end)) });
      start = addDays(start, 7);
    }
    return out;
  },

  /** Cumulative spending per day of a month. Days after `untilDay` are null (not yet happened). */
  cumulativeDaily(txs, key, untilDay) {
    const days = daysInMonth(key);
    const perDay = new Array(days).fill(0);
    Finance.expenses(Finance.inMonth(txs, key)).forEach((t) => { perDay[Number(t.date.slice(8, 10)) - 1] += toKobo(t.amount); });
    let running = 0;
    return perDay.map((k, i) => { running += k; return i + 1 > untilDay ? null : running / 100; });
  },

  budgetStatus(spent, limit) {
    if (!limit) return { pct: 0, level: 'none', remaining: 0 };
    const pct = (spent / limit) * 100;
    const remaining = roundMoney(limit - spent); // Budget Remaining = Limit − Actual Expenses
    const level = spent > limit ? 'over' : pct >= WARN_THRESHOLD * 100 ? 'warn' : 'ok';
    return { pct, level, remaining };
  },

  percentChange(current, previous) {
    if (!previous) return null;
    return ((current - previous) / Math.abs(previous)) * 100;
  },
};

const sortTransactions = (txs, sort = 'date-desc') => [...txs].sort((a, b) => {
  switch (sort) {
    case 'date-asc': return a.date.localeCompare(b.date) || a.createdAt - b.createdAt;
    case 'amount-desc': return b.amount - a.amount;
    case 'amount-asc': return a.amount - b.amount;
    default: return b.date.localeCompare(a.date) || b.createdAt - a.createdAt;
  }
});

/* ------------------------------------------------------------------ *
 * 5. Notifications & dialogs
 * ------------------------------------------------------------------ */
const TOAST_ICONS = { success: 'circle-check', error: 'circle-x', warning: 'triangle-alert', info: 'info' };

function toast(message, type = 'info', { actionLabel, onAction, duration } = {}) {
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `<span class="toast__icon">${icon(TOAST_ICONS[type] || 'info')}</span><p></p>
    ${actionLabel ? `<button class="toast__action" type="button">${escapeHTML(actionLabel)}</button>` : ''}
    <button class="toast__close" type="button" aria-label="Dismiss">${icon('x')}</button>`;
  $('p', el).textContent = message;
  $('#toasts').appendChild(el);
  refreshIcons();

  const remove = () => {
    if (el.classList.contains('is-leaving')) return;
    el.classList.add('is-leaving');
    el.addEventListener('animationend', () => el.remove(), { once: true });
  };
  const timer = setTimeout(remove, duration || (actionLabel ? 7000 : 4200));
  $('.toast__close', el).addEventListener('click', () => { clearTimeout(timer); remove(); });
  if (actionLabel) $('.toast__action', el).addEventListener('click', () => { clearTimeout(timer); remove(); onAction?.(); });
  // keep the stack tidy
  const toasts = $$('#toasts .toast:not(.is-leaving)');
  if (toasts.length > 4) toasts[0].remove();
}

let lastFocused = null;
function openModal(modal) {
  lastFocused = document.activeElement;
  modal.hidden = false;
  modal.classList.remove('is-closing');
  document.body.style.overflow = 'hidden';
}
function closeModal(modal) {
  if (modal.hidden) return;
  modal.classList.add('is-closing');
  setTimeout(() => {
    modal.hidden = true;
    modal.classList.remove('is-closing');
    if (!$$('.modal').some((m) => !m.hidden)) document.body.style.overflow = '';
    lastFocused?.focus?.();
  }, 180);
}

/** Promise-based confirmation dialog. Resolves true when confirmed. */
function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', danger = true } = {}) {
  const modal = $('#confirmModal');
  $('#confirmTitle').textContent = title;
  $('#confirmMessage').textContent = message;
  const okBtn = $('#confirmOk');
  okBtn.textContent = confirmText;
  okBtn.className = `btn ${danger ? 'btn--danger' : 'btn--primary'}`;
  modal.classList.toggle('is-neutral', !danger);
  openModal(modal);
  $('#confirmCancel').focus();

  return new Promise((resolve) => {
    const finish = (result) => {
      modal.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey, true);
      closeModal(modal);
      resolve(result);
    };
    const onClick = (e) => {
      const btn = e.target.closest('[data-confirm]');
      if (btn) finish(btn.dataset.confirm === 'ok');
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); finish(false); } };
    modal.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey, true);
  });
}

/* ------------------------------------------------------------------ *
 * 6. Charts
 * ------------------------------------------------------------------ */
const charts = {};
const chartsAvailable = () => typeof window.Chart !== 'undefined';

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
function chartTheme() {
  return {
    text: cssVar('--muted'), grid: cssVar('--chart-grid'), income: cssVar('--income'), expense: cssVar('--expense'),
    primary: cssVar('--primary'), muted: cssVar('--chart-muted'), surface: cssVar('--surface'), textStrong: cssVar('--text'),
  };
}

function tooltipOptions() {
  const c = chartTheme();
  return {
    backgroundColor: c.surface, titleColor: c.textStrong, bodyColor: c.text, borderColor: c.grid, borderWidth: 1,
    padding: 12, cornerRadius: 12, boxPadding: 6, usePointStyle: true,
    titleFont: { weight: '700' },
    callbacks: {
      label: (ctx) => {
        const v = typeof ctx.parsed === 'object' ? ctx.parsed.y : ctx.parsed;
        return ` ${ctx.dataset.label || ctx.label}: ${formatMoney(v)}`;
      },
    },
  };
}

function cartesianOptions(extra = {}) {
  const c = chartTheme();
  return {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 700, easing: 'easeOutQuart' },
    plugins: { legend: { display: false }, tooltip: tooltipOptions() },
    scales: {
      x: { grid: { display: false }, border: { display: false }, ticks: { color: c.text, font: { size: 11.5, weight: '600' }, maxRotation: 0, autoSkipPadding: 12 } },
      y: { beginAtZero: true, grid: { color: c.grid }, border: { display: false }, ticks: { color: c.text, font: { size: 11.5 }, maxTicksLimit: 6, callback: (v) => formatCompact(v) } },
    },
    ...extra,
  };
}

/** Vertical gradient fill for area charts (scriptable so it adapts to chart size). */
const areaGradient = (hex, top = 0.28) => (ctx) => {
  const { chart } = ctx;
  if (!chart.chartArea) return hexToRgba(hex, 0.1);
  const g = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
  g.addColorStop(0, hexToRgba(hex, top));
  g.addColorStop(1, hexToRgba(hex, 0));
  return g;
};

/** Create or update a chart in place; toggles the empty state on its wrapper. */
function renderChart(id, config, isEmpty = false) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  const wrap = canvas.closest('.chart-wrap');
  wrap?.classList.toggle('is-empty', isEmpty || !chartsAvailable());
  if (!chartsAvailable()) {
    const msg = $('.chart-empty p', wrap);
    if (msg) msg.textContent = 'Charts could not load. Check your internet connection and refresh.';
    return;
  }
  if (isEmpty) return;
  const existing = charts[id];
  if (existing && existing.config.type === config.type) {
    existing.data = config.data;
    existing.options = config.options;
    existing.update();
  } else {
    existing?.destroy();
    charts[id] = new Chart(canvas, config);
  }
}

function destroyCharts() {
  Object.keys(charts).forEach((id) => { charts[id].destroy(); delete charts[id]; });
}

function barDataset(label, data, color) {
  return { label, data, backgroundColor: color, hoverBackgroundColor: color, borderRadius: 7, borderSkipped: false, maxBarThickness: 22, categoryPercentage: 0.62, barPercentage: 0.85 };
}

function incomeExpenseBarConfig(months) {
  const c = chartTheme();
  return {
    type: 'bar',
    data: {
      labels: months.map((m) => monthLabel(m.key)),
      datasets: [barDataset('Income', months.map((m) => m.income), c.income), barDataset('Expenses', months.map((m) => m.expenses), c.expense)],
    },
    options: cartesianOptions(),
  };
}

function doughnutConfig(breakdown) {
  const c = chartTheme();
  return {
    type: 'doughnut',
    data: {
      labels: breakdown.map((b) => b.category.name),
      datasets: [{ data: breakdown.map((b) => b.total), backgroundColor: breakdown.map((b) => b.category.color), borderColor: c.surface, borderWidth: 3, hoverOffset: 8, borderRadius: 6 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '74%',
      animation: { animateRotate: true, duration: 800 },
      plugins: {
        legend: { display: false },
        tooltip: { ...tooltipOptions(), callbacks: { label: (ctx) => { const total = ctx.dataset.data.reduce((a, b) => a + b, 0); return ` ${ctx.label}: ${formatMoney(ctx.parsed)} (${formatPercent((ctx.parsed / total) * 100)})`; } } },
      },
    },
  };
}

/* ------------------------------------------------------------------ *
 * 7. Navigation, theme & shell
 * ------------------------------------------------------------------ */
const VIEWS = ['dashboard', 'transactions', 'analytics', 'budgets', 'settings'];

function setView(name, { updateHash = true } = {}) {
  if (!VIEWS.includes(name)) name = 'dashboard';
  ui.view = name;
  $$('.view').forEach((v) => v.classList.toggle('is-active', v.id === `view-${name}`));
  $$('.nav__item').forEach((n) => {
    const active = n.dataset.view === name;
    n.classList.toggle('is-active', active);
    if (active) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current');
  });
  const view = $(`#view-${name}`);
  $('#pageTitle').textContent = view.dataset.title;
  $('#pageSubtitle').textContent = view.dataset.subtitle;
  document.title = `${view.dataset.title} · Klin Finance`;
  if (updateHash && location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
  document.body.classList.remove('nav-open');
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  renderView(name);
}

function renderView(name) {
  const renderers = { dashboard: renderDashboard, transactions: renderTransactions, analytics: renderAnalytics, budgets: renderBudgets, settings: renderSettings };
  try {
    renderers[name]?.();
  } catch (err) {
    console.error(err);
    toast('Something went wrong while updating this page.', 'error');
  }
  refreshIcons();
}

function resolvedTheme() {
  const t = state.settings.theme;
  if (t === 'light' || t === 'dark') return t;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme() {
  const theme = resolvedTheme();
  document.documentElement.setAttribute('data-theme', theme);
  $('#themeBtn').innerHTML = icon(theme === 'dark' ? 'sun' : 'moon');
  $('#themeBtn').setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  $$('[data-theme-option]').forEach((b) => b.classList.toggle('is-active', b.dataset.themeOption === state.settings.theme));
  destroyCharts(); // colours are baked into chart configs, so rebuild
  if (chartsAvailable()) Chart.defaults.color = cssVar('--muted');
  renderView(ui.view);
}

function setTheme(theme) {
  state.settings.theme = theme;
  saveState();
  applyTheme();
}

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || 'MK';
}

/** Elements visible on every view: sidebar counters, budget card, profile. */
function renderShell() {
  const name = state.settings.name || DEFAULT_NAME;
  $('#profileName').textContent = name;
  $('#avatar').textContent = initials(name);
  $('#navTxCount').textContent = state.transactions.length;
  renderDemoBanner();

  const key = currentMonthKey();
  const spent = sumAmounts(Finance.expenses(Finance.inMonth(state.transactions, key)));
  const limit = state.budgets.overall;
  const anyOver = budgetAlertsFor(key).some((a) => a.level === 'over');
  $('#navBudgetDot').hidden = !anyOver;

  const card = $('#sidebarBudget');
  if (!limit) {
    card.innerHTML = `<h4>${escapeHTML(monthLong(key))}</h4><div class="big">${formatMoney(spent)}</div><span class="muted">spent so far</span>
      <button class="btn btn--outline btn--sm" data-view-link="budgets">${icon('target')} Set a budget</button>`;
  } else {
    const s = Finance.budgetStatus(spent, limit);
    card.innerHTML = `<h4>Monthly budget</h4><div class="big">${formatMoney(Math.max(s.remaining, 0))}</div>
      <span class="muted">${s.level === 'over' ? `<b style="color:var(--expense)">${formatMoney(-s.remaining)} over</b>` : 'left to spend'}</span>
      <div class="progress ${progressClass(s.level)}"><span style="width:${clamp(s.pct, 0, 100)}%"></span></div>
      <span class="muted">${formatPercent(s.pct)} of ${formatCompact(limit)} used</span>`;
  }
}

function renderDemoBanner() {
  const banner = $('#demoBanner');
  const n = demoCount();
  banner.hidden = !hasDemoData();
  if (banner.hidden) { banner.innerHTML = ''; return; }
  const own = state.transactions.length - n;
  banner.innerHTML = `<span class="demo-banner__icon">${icon('sparkles')}</span>
    <div><strong>You're viewing demo data</strong>
    <span>${n} sample transaction${n === 1 ? '' : 's'}${state.demo.budgets ? ' and sample budgets' : ''} are mixed in${own ? ` with your ${own} own` : ''}. Remove them whenever you're ready — your own entries stay.</span></div>
    <button class="btn btn--sm btn--outline" data-action="remove-sample">${icon('eraser')}Remove demo data</button>`;
}

const progressClass = (level) => (level === 'over' ? 'progress--over' : level === 'warn' ? 'progress--warn' : '');

/** Counts a number up from its previous value for a polished feel. */
function animateValue(el, to, format = formatMoney) {
  const from = Number(el.dataset.value || 0);
  el.dataset.value = to;
  const token = {};
  el._anim = token; // newer animations cancel older ones
  if (from === to || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = format(to); return; }
  const start = performance.now();
  const dur = 700;
  const step = (now) => {
    if (el._anim !== token) return;
    const p = Math.min((now - start) / dur, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = format(from + (to - from) * eased);
    if (p < 1) requestAnimationFrame(step); else el.textContent = format(to);
  };
  requestAnimationFrame(step);
  // Guarantee the exact final value even if animation frames are throttled.
  setTimeout(() => { if (el._anim === token) el.textContent = format(to); }, dur + 100);
}

function changeBadge(pct, { invert = false, suffix = 'vs last month' } = {}) {
  if (pct === null || !isFinite(pct)) return `<span class="badge badge--neutral">New</span> <span>${suffix.replace('vs ', 'no data ')}</span>`;
  const up = pct >= 0;
  const good = invert ? !up : up;
  const cls = Math.abs(pct) < 0.5 ? 'badge--neutral' : good ? 'badge--good' : 'badge--bad';
  return `<span class="badge ${cls}">${icon(up ? 'arrow-up-right' : 'arrow-down-right')}${Math.abs(pct).toFixed(1)}%</span> <span>${suffix}</span>`;
}

function emptyState({ iconName = 'inbox', title, text, actions = '' , compact = false }) {
  return `<div class="empty ${compact ? 'empty--compact' : ''}"><div class="empty__art">${icon(iconName)}</div><h3>${title}</h3><p>${text}</p>${actions}</div>`;
}

/* ------------------------------------------------------------------ *
 * 8. Dashboard
 * ------------------------------------------------------------------ */
function renderDashboard() {
  const txs = state.transactions;
  const today = todayISO();
  const cm = today.slice(0, 7);
  const pm = shiftMonthKey(cm, -1);
  const all = Finance.totals(txs);
  const cur = Finance.totals(Finance.inMonth(txs, cm));
  const prev = Finance.totals(Finance.inMonth(txs, pm));

  renderHero(all, cur);

  // Summary cards
  animateValue($('#statBalance'), all.balance);
  animateValue($('#statIncome'), all.income);
  animateValue($('#statExpenses'), all.expenses);
  animateValue($('#statSavings'), cur.savings);
  $('#statBalanceFoot').innerHTML = txs.length
    ? `<span class="badge">${icon('receipt')}${txs.length} transaction${txs.length === 1 ? '' : 's'}</span> <span>all-time net worth flow</span>`
    : 'No transactions yet';
  $('#statIncomeFoot').innerHTML = `${formatCompact(cur.income)} this month · ${changeBadge(Finance.percentChange(cur.income, prev.income), { suffix: '' })}`;
  $('#statExpensesFoot').innerHTML = `${formatCompact(cur.expenses)} this month · ${changeBadge(Finance.percentChange(cur.expenses, prev.expenses), { invert: true, suffix: '' })}`;
  $('#statSavingsFoot').innerHTML = cur.rate === null
    ? `<span class="badge badge--neutral">—</span> <span>No income recorded this month</span>`
    : `<span class="badge ${cur.savings >= 0 ? 'badge--good' : 'badge--bad'}">${formatPercent(cur.rate)}</span> <span>savings rate in ${escapeHTML(monthLong(cm).split(' ')[0])}</span>`;

  // Cash flow (6 months)
  const months = Finance.monthly(txs, monthKeysBetween(`${shiftMonthKey(cm, -5)}-01`, today));
  renderChart('chartCashflow', incomeExpenseBarConfig(months), !months.some((m) => m.income || m.expenses));

  // Expense distribution (this month, falls back to all-time if this month is empty)
  let breakdown = Finance.byCategory(Finance.inMonth(txs, cm));
  let periodLabel = `${monthLong(cm)} by category`;
  if (!breakdown.length && txs.some((t) => t.type === 'expense')) {
    breakdown = Finance.byCategory(txs);
    periodLabel = 'All time by category (no expenses this month yet)';
  }
  $('#donutPeriodLabel').textContent = periodLabel;
  renderChart('chartCategory', doughnutConfig(breakdown), !breakdown.length);
  renderDonutCenter('#donutCenter', breakdown);
  renderCategoryLegend(breakdown);

  // Cumulative spending this month vs last
  const dayNow = Number(today.slice(8, 10));
  const curSeries = Finance.cumulativeDaily(txs, cm, dayNow);
  const prevSeries = Finance.cumulativeDaily(txs, pm, 31);
  const days = Math.max(curSeries.length, prevSeries.length);
  const c = chartTheme();
  renderChart('chartSpending', {
    type: 'line',
    data: {
      labels: Array.from({ length: days }, (_, i) => `Day ${i + 1}`),
      datasets: [
        { label: 'This month', data: curSeries, borderColor: c.primary, backgroundColor: areaGradient(c.primary), fill: true, tension: 0.35, borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 5 },
        { label: 'Last month', data: prevSeries, borderColor: c.muted, borderDash: [6, 5], fill: false, tension: 0.35, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4 },
      ],
    },
    options: cartesianOptions({ scales: { ...cartesianOptions().scales, x: { ...cartesianOptions().scales.x, ticks: { ...cartesianOptions().scales.x.ticks, callback: (v, i) => ((i + 1) % 5 === 0 || i === 0 ? i + 1 : '') } } } }),
  }, cur.expenses === 0 && prev.expenses === 0);

  renderActivity(txs, cm, cur);
  renderRecent(txs);
  renderBudgetSnapshot(cm);
}

function renderHero(all, cur) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const first = (state.settings.name || DEFAULT_NAME).trim().split(/\s+/)[0];
  const dateLine = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  let message;
  let actions;
  if (!state.transactions.length) {
    message = 'Welcome to your finance hub. Add your first income or expense to start tracking — or load demo data to explore every feature.';
    actions = `<button class="btn btn--primary" data-action="add-transaction">${icon('plus')}Add first transaction</button>
      <button class="btn btn--outline" data-action="load-sample">${icon('sparkles')}Load demo data</button>`;
  } else {
    const pill = cur.income === 0 && cur.expenses === 0
      ? 'No activity recorded this month yet.'
      : cur.savings >= 0
        ? `You've saved <span class="hero__pill hero__pill--good">${formatMoney(cur.savings)}</span> so far this month.`
        : `You've spent <span class="hero__pill hero__pill--bad">${formatMoney(-cur.savings)}</span> more than you earned this month.`;
    message = `${pill} Your overall balance is <strong>${formatMoney(all.balance)}</strong>.`;
    actions = `<button class="btn btn--outline" data-action="add-transaction" data-type="income">${icon('arrow-down-left')}Add income</button>
      <button class="btn btn--primary" data-action="add-transaction" data-type="expense">${icon('arrow-up-right')}Add expense</button>`;
  }
  $('#hero').innerHTML = `<div><span class="hero__eyebrow">${icon('calendar')} ${escapeHTML(dateLine)}</span>
    <h2>${greeting}, ${escapeHTML(first)} 👋</h2><p>${message}</p></div><div class="hero__actions">${actions}</div>`;
}

function renderDonutCenter(selector, breakdown) {
  const total = breakdown.reduce((a, b) => a + b.total, 0);
  $(selector).innerHTML = `<small>Total spent</small><strong>${formatCompact(total)}</strong>`;
}

function renderCategoryLegend(breakdown) {
  const total = breakdown.reduce((a, b) => a + b.total, 0);
  const top = breakdown.slice(0, 5);
  $('#categoryLegend').innerHTML = top.map((b) => {
    const pct = total ? (b.total / total) * 100 : 0;
    return `<li>${catIcon(b.category, 'cat-icon--sm')}<span>${escapeHTML(b.category.name)}<em>${formatPercent(pct)}</em></span><b>${formatMoney(b.total)}</b>
      <div class="cat-legend__bar"><span style="width:${pct}%;background:${b.category.color}"></span></div></li>`;
  }).join('');
}

function renderActivity(txs, cm, cur) {
  const panel = $('#activityPanel');
  const today = todayISO();
  const monthTx = Finance.inMonth(txs, cm);
  const monthExpenses = Finance.expenses(monthTx);
  const daysElapsed = Number(today.slice(8, 10));
  const largest = monthExpenses.reduce((max, t) => (!max || t.amount > max.amount ? t : max), null);
  const topCat = Finance.byCategory(monthTx)[0];

  // Last 7 days spending mini-chart
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return { date, total: sumAmounts(Finance.expenses(txs).filter((t) => t.date === date)) };
  });
  const max = Math.max(...week.map((d) => d.total), 1);
  const weekTotal = week.reduce((a, d) => a + d.total, 0);

  panel.innerHTML = `
    <div class="activity-list">
      <div class="activity-item"><small>${icon('receipt')}Transactions</small><strong>${monthTx.length}</strong><span>this month</span></div>
      <div class="activity-item"><small>${icon('gauge')}Avg. daily spend</small><strong>${formatMoney(cur.expenses / daysElapsed)}</strong><span>over ${daysElapsed} day${daysElapsed === 1 ? '' : 's'}</span></div>
      <div class="activity-item"><small>${icon('flame')}Largest expense</small><strong>${largest ? formatMoney(largest.amount) : '—'}</strong><span>${largest ? escapeHTML(largest.description || getCategory(largest.category).name) : 'None yet'}</span></div>
      <div class="activity-item"><small>${icon('crown')}Top category</small><strong>${topCat ? escapeHTML(topCat.category.name) : '—'}</strong><span>${topCat ? formatMoney(topCat.total) : 'No spending yet'}</span></div>
    </div>
    <div class="week-bars">
      <div class="week-bars__head"><span>Last 7 days spending</span><span>${formatMoney(weekTotal)}</span></div>
      <div class="week-bars__cols">${week.map((d) => `
        <div class="week-bar ${d.total ? '' : 'is-zero'} ${d.date === today ? 'is-today' : ''}" title="${formatDate(d.date)}: ${formatMoney(d.total)}">
          <i style="height:${d.total ? Math.max((d.total / max) * 100, 6) : 4}%"></i><span>${weekdayFmt.format(parseISO(d.date)).slice(0, 2)}</span>
        </div>`).join('')}
      </div>
    </div>`;
}

function txListItem(t) {
  const cat = getCategory(t.category);
  return `<li class="tx-item" data-action="edit" data-id="${t.id}" tabindex="0" role="button" aria-label="Edit ${escapeHTML(t.description || cat.name)}">
    ${catIcon(cat)}
    <div class="tx-item__main"><strong>${escapeHTML(t.description || cat.name)}</strong><span>${escapeHTML(cat.name)} · ${friendlyDate(t.date)}</span></div>
    <span class="tx-amount tx-amount--${t.type}">${formatSigned(t.amount, t.type)}</span></li>`;
}

function renderRecent(txs) {
  const list = $('#recentList');
  const recent = sortTransactions(txs).slice(0, 6);
  list.innerHTML = recent.length
    ? recent.map(txListItem).join('')
    : `<li>${emptyState({ iconName: 'receipt', title: 'No transactions yet', text: 'Your latest income and expenses will show up here.', actions: `<button class="btn btn--primary btn--sm" data-action="add-transaction">${icon('plus')}Add transaction</button>`, compact: true })}</li>`;
}

function renderBudgetSnapshot(key) {
  const box = $('#budgetSnapshot');
  $('#budgetSnapshotLabel').textContent = monthLong(key);
  const monthExp = Finance.expenses(Finance.inMonth(state.transactions, key));
  const rows = [];
  if (state.budgets.overall) {
    const spent = sumAmounts(monthExp);
    rows.push({ label: 'Overall budget', iconHtml: `<span class="cat-icon cat-icon--sm" style="--c:${chartTheme().primary}">${icon('wallet')}</span>`, spent, limit: state.budgets.overall });
  }
  Object.entries(state.budgets.categories).forEach(([id, limit]) => {
    const cat = getCategory(id);
    rows.push({ label: cat.name, iconHtml: catIcon(cat, 'cat-icon--sm'), spent: sumAmounts(monthExp.filter((t) => t.category === id)), limit });
  });
  if (!rows.length) {
    box.innerHTML = emptyState({ iconName: 'target', title: 'No budgets yet', text: 'Set monthly limits to get progress tracking and overspending alerts.', actions: `<button class="btn btn--outline btn--sm" data-view-link="budgets">${icon('plus')}Create a budget</button>`, compact: true });
    return;
  }
  const [overall, ...cats] = state.budgets.overall ? rows : [null, ...rows];
  const sortedCats = cats.sort((a, b) => b.spent / b.limit - a.spent / a.limit);
  const shown = [overall, ...sortedCats].filter(Boolean).slice(0, 5);
  box.innerHTML = `<div class="budget-mini">${shown.map((r) => {
    const s = Finance.budgetStatus(r.spent, r.limit);
    const badge = s.level === 'over' ? `<span class="badge badge--bad">Over</span>` : s.level === 'warn' ? `<span class="badge badge--warn">${formatPercent(s.pct)}</span>` : '';
    return `<div class="budget-mini__row">${r.iconHtml}<div>
      <div class="budget-mini__top"><strong>${escapeHTML(r.label)} ${badge}</strong><span>${formatCompact(r.spent)} / ${formatCompact(r.limit)}</span></div>
      <div class="progress ${progressClass(s.level)}"><span style="width:${clamp(s.pct, 0, 100)}%"></span></div></div></div>`;
  }).join('')}</div>`;
}

/* ------------------------------------------------------------------ *
 * 9. Transactions view
 * ------------------------------------------------------------------ */
function populateCategoryFilter() {
  const select = $('#filterCategory');
  const type = ui.filters.type;
  const groups = type === 'all' ? ['income', 'expense'] : [type];
  select.innerHTML = `<option value="all">All categories</option>${groups.map((g) => `
    <optgroup label="${g === 'income' ? 'Income' : 'Expenses'}">${categoriesOf(g).map((c) => `<option value="${c.id}">${c.name}</option>`).join('')}</optgroup>`).join('')}`;
  if (ui.filters.category !== 'all' && !groups.includes(getCategory(ui.filters.category).type)) ui.filters.category = 'all';
  select.value = ui.filters.category;
}

function getFilteredTransactions() {
  const f = ui.filters;
  const q = f.search.trim().toLowerCase();
  const qNum = q.replace(/[,₦\s]/g, '');
  return sortTransactions(state.transactions.filter((t) => {
    if (f.type !== 'all' && t.type !== f.type) return false;
    if (f.category !== 'all' && t.category !== f.category) return false;
    if (f.from && t.date < f.from) return false;
    if (f.to && t.date > f.to) return false;
    if (!q) return true;
    return (t.description || '').toLowerCase().includes(q)
      || getCategory(t.category).name.toLowerCase().includes(q)
      || (qNum && String(t.amount).includes(qNum));
  }), f.sort);
}

const hasActiveFilters = () => { const f = ui.filters; return !!(f.search || f.type !== 'all' || f.category !== 'all' || f.from || f.to); };

function renderTransactions() {
  const filtered = getFilteredTransactions();
  const totals = Finance.totals(filtered);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  ui.page = clamp(ui.page, 1, pages);
  const startIdx = (ui.page - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  $('#txSummary').innerHTML = `
    <span class="chip">${icon('list')}<b>${filtered.length}</b> ${hasActiveFilters() ? 'matching' : 'total'}</span>
    <span class="chip chip--income">Income <b>${formatMoney(totals.income)}</b></span>
    <span class="chip chip--expense">Expenses <b>${formatMoney(totals.expenses)}</b></span>
    <span class="chip">Net <b style="color:${totals.balance >= 0 ? 'var(--income)' : 'var(--expense)'}">${formatMoney(totals.balance)}</b></span>`;

  $('#txTableBody').innerHTML = pageItems.map((t) => {
    const cat = getCategory(t.category);
    return `<tr data-id="${t.id}" class="${ui.flashId === t.id ? 'row-flash' : ''}">
      <td data-col="tx"><div class="tx-cell">${catIcon(cat)}<div><strong>${escapeHTML(t.description || cat.name)}${t.demo ? ' <span class="demo-pill">Demo</span>' : ''}</strong><small>${escapeHTML(cat.name)} · ${formatDate(t.date)}</small></div></div></td>
      <td data-col="category" class="muted">${escapeHTML(cat.name)}</td>
      <td data-col="date" class="muted">${formatDate(t.date)}</td>
      <td data-col="type"><span class="type-pill type-pill--${t.type}">${t.type === 'income' ? 'Income' : 'Expense'}</span></td>
      <td data-col="amount" class="num"><span class="tx-amount tx-amount--${t.type}">${formatSigned(t.amount, t.type)}</span></td>
      <td data-col="actions" class="num"><div class="row-actions">
        <button class="icon-btn icon-btn--sm" data-action="edit" data-id="${t.id}" aria-label="Edit transaction" title="Edit">${icon('pencil')}</button>
        <button class="icon-btn icon-btn--sm icon-btn--danger" data-action="delete" data-id="${t.id}" aria-label="Delete transaction" title="Delete">${icon('trash-2')}</button>
      </div></td></tr>`;
  }).join('');
  ui.flashId = null;

  const emptySlot = $('#txEmpty');
  if (!state.transactions.length) {
    emptySlot.innerHTML = emptyState({ iconName: 'wallet', title: 'Start tracking your money', text: 'Record your first income or expense. Everything is saved privately in this browser.', actions: `<div class="hero__actions" style="justify-content:center"><button class="btn btn--primary" data-action="add-transaction">${icon('plus')}Add transaction</button><button class="btn btn--outline" data-action="load-sample">${icon('sparkles')}Load demo data</button></div>` });
  } else if (!filtered.length) {
    emptySlot.innerHTML = emptyState({ iconName: 'search-x', title: 'No matching transactions', text: 'Try a different search term or clear your filters.', actions: `<button class="btn btn--outline" data-action="reset-filters">${icon('rotate-ccw')}Clear filters</button>` });
  } else {
    emptySlot.innerHTML = '';
  }

  $('#txPagination').innerHTML = filtered.length > PAGE_SIZE ? `
    <span>Showing <b>${startIdx + 1}–${startIdx + pageItems.length}</b> of <b>${filtered.length}</b></span>
    <div class="pagination__btns">
      <button class="icon-btn icon-btn--sm" data-action="page" data-page="${ui.page - 1}" ${ui.page === 1 ? 'disabled' : ''} aria-label="Previous page">${icon('chevron-left')}</button>
      <span style="align-self:center;padding:0 6px">Page ${ui.page} of ${pages}</span>
      <button class="icon-btn icon-btn--sm" data-action="page" data-page="${ui.page + 1}" ${ui.page === pages ? 'disabled' : ''} aria-label="Next page">${icon('chevron-right')}</button>
    </div>` : '';
  $('#exportFiltered').disabled = !filtered.length;
}

function syncFilterInputs() {
  const f = ui.filters;
  $('#filterSearch').value = f.search;
  $('#filterType').value = f.type;
  populateCategoryFilter();
  $('#filterFrom').value = f.from;
  $('#filterTo').value = f.to;
  $('#filterSort').value = f.sort;
}

function resetFilters() {
  ui.filters = { search: '', type: 'all', category: 'all', from: '', to: '', sort: 'date-desc' };
  ui.page = 1;
  syncFilterInputs();
  renderView('transactions');
}

/* ------------------------------------------------------------------ *
 * 10. Transaction form (add / edit / delete)
 * ------------------------------------------------------------------ */
const txForm = () => $('#txForm');

function renderCategoryChips(type, selected) {
  $('#categoryChips').innerHTML = categoriesOf(type).map((c) => `
    <label class="cat-chip"><input type="radio" name="category" value="${c.id}" ${c.id === selected ? 'checked' : ''}>
    <span style="--c:${c.color}">${icon(c.icon)}${c.name}</span></label>`).join('');
  refreshIcons();
}

function openTransactionModal({ id = null, type = 'expense' } = {}) {
  const form = txForm();
  form.reset();
  clearFormErrors(form);
  const tx = id ? state.transactions.find((t) => t.id === id) : null;
  if (id && !tx) { toast('That transaction no longer exists.', 'error'); return; }
  ui.editingId = tx ? tx.id : null;

  const txType = tx ? tx.type : type;
  form.elements.type.value = txType;
  renderCategoryChips(txType, tx?.category);
  $('#txAmount').value = tx ? tx.amount.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
  $('#txDescription').value = tx?.description || '';
  $('#txDate').value = tx ? tx.date : todayISO();
  $('#txDate').max = todayISO();
  $('#txModalTitle').textContent = tx ? 'Edit transaction' : 'Add transaction';
  $('#txModalSub').textContent = tx ? `Created ${formatDate(toISODate(new Date(tx.createdAt)))}` : 'Record money coming in or going out';
  $('#txSubmit span').textContent = tx ? 'Save changes' : 'Add transaction';

  openModal($('#txModal'));
  setTimeout(() => $('#txAmount').focus(), 60);
}

function readTransactionForm(form) {
  const fd = new FormData(form);
  return {
    type: fd.get('type'),
    amountRaw: fd.get('amount') || '',
    category: fd.get('category') || '',
    description: String(fd.get('description') || '').trim().replace(/\s+/g, ' '),
    date: fd.get('date') || '',
  };
}

/** Returns { errors, value } — value is a clean transaction payload when valid. */
function validateTransaction(input) {
  const errors = {};
  if (!['income', 'expense'].includes(input.type)) errors.type = 'Choose income or expense.';

  const raw = String(input.amountRaw).trim();
  const amount = parseMoney(raw);
  if (!raw) errors.amount = 'Please enter an amount.';
  else if (/^-/.test(raw)) errors.amount = 'Amount cannot be negative.';
  else if (Number.isNaN(amount)) errors.amount = 'Enter a valid number with up to 2 decimal places (e.g. 12,500.50).';
  else if (amount <= 0) errors.amount = 'Amount must be greater than ₦0.';
  else if (amount > MAX_AMOUNT) errors.amount = 'That amount is too large.';

  const cat = CATEGORY_MAP[input.category];
  if (!cat) errors.category = 'Please choose a category.';
  else if (cat.type !== input.type) errors.category = 'This category does not match the transaction type.';

  if (input.description.length > 80) errors.description = 'Keep the description under 80 characters.';
  if (/[<>]/.test(input.description)) errors.description = 'Please avoid the characters < and >.';

  if (!input.date) errors.date = 'Please pick a date.';
  else if (!isValidISODate(input.date)) errors.date = 'That date is not valid.';
  else if (input.date > todayISO()) errors.date = 'Date cannot be in the future.';
  else if (input.date < '2000-01-01') errors.date = 'Date must be from the year 2000 onwards.';

  return {
    errors,
    value: { type: input.type, amount: roundMoney(amount), category: input.category, description: input.description, date: input.date },
  };
}

function clearFormErrors(form) {
  $$('.field.has-error', form).forEach((f) => f.classList.remove('has-error'));
  $$('[data-error]', form).forEach((e) => { e.textContent = ''; });
}

function showFormErrors(form, errors) {
  clearFormErrors(form);
  Object.entries(errors).forEach(([key, msg]) => {
    const el = $(`[data-error="${key}"]`, form);
    if (!el) return;
    el.textContent = msg;
    el.closest('.field')?.classList.add('has-error');
  });
  const firstKey = Object.keys(errors)[0];
  const focusMap = { amount: '#txAmount', category: '#categoryChips input', description: '#txDescription', date: '#txDate' };
  $(focusMap[firstKey], form)?.focus();
}

function handleTransactionSubmit(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const { errors, value } = validateTransaction(readTransactionForm(form));
  if (Object.keys(errors).length) {
    showFormErrors(form, errors);
    toast('Please fix the highlighted fields.', 'error');
    return;
  }

  const now = Date.now();
  let saved;
  if (ui.editingId) {
    const idx = state.transactions.findIndex((t) => t.id === ui.editingId);
    if (idx === -1) { toast('That transaction no longer exists.', 'error'); closeModal($('#txModal')); return; }
    saved = { ...state.transactions[idx], ...value, updatedAt: now };
    state.transactions[idx] = saved;
  } else {
    saved = { id: uid(), ...value, createdAt: now, updatedAt: now };
    state.transactions.push(saved);
  }
  const wasEditing = !!ui.editingId;
  ui.editingId = null;
  ui.flashId = saved.id;
  closeModal($('#txModal'));
  commit();
  toast(`${saved.type === 'income' ? 'Income' : 'Expense'} of ${formatMoney(saved.amount)} ${wasEditing ? 'updated' : 'added'}.`, 'success');
  warnIfOverBudget(saved);
}

async function deleteTransaction(id) {
  const idx = state.transactions.findIndex((t) => t.id === id);
  if (idx === -1) return;
  const tx = state.transactions[idx];
  const ok = await confirmDialog({
    title: 'Delete this transaction?',
    message: `"${tx.description || getCategory(tx.category).name}" — ${formatSigned(tx.amount, tx.type)} on ${formatDate(tx.date)} will be removed and your totals recalculated.`,
    confirmText: 'Delete transaction',
  });
  if (!ok) return;
  const current = state.transactions.findIndex((t) => t.id === id);
  if (current === -1) return;
  const [removed] = state.transactions.splice(current, 1);
  commit();
  toast('Transaction deleted.', 'success', {
    actionLabel: 'Undo',
    onAction: () => {
      if (state.transactions.some((t) => t.id === removed.id)) return;
      state.transactions.push(removed);
      ui.flashId = removed.id;
      commit();
      toast('Transaction restored.', 'info');
    },
  });
}

/* ------------------------------------------------------------------ *
 * 11. Budgets
 * ------------------------------------------------------------------ */
/** All warn/over budget alerts for a given month. */
function budgetAlertsFor(key) {
  const exp = Finance.expenses(Finance.inMonth(state.transactions, key));
  const alerts = [];
  if (state.budgets.overall) {
    const spent = sumAmounts(exp);
    const s = Finance.budgetStatus(spent, state.budgets.overall);
    if (s.level === 'over' || s.level === 'warn') alerts.push({ name: 'Overall budget', spent, limit: state.budgets.overall, ...s });
  }
  Object.entries(state.budgets.categories).forEach(([id, limit]) => {
    const spent = sumAmounts(exp.filter((t) => t.category === id));
    const s = Finance.budgetStatus(spent, limit);
    if (s.level === 'over' || s.level === 'warn') alerts.push({ name: getCategory(id).name, spent, limit, ...s });
  });
  return alerts.sort((a, b) => b.pct - a.pct);
}

function warnIfOverBudget(tx) {
  if (tx.type !== 'expense') return;
  const key = tx.date.slice(0, 7);
  const relevant = budgetAlertsFor(key).filter((a) => a.name === 'Overall budget' || a.name === getCategory(tx.category).name);
  relevant.forEach((a) => {
    if (a.level === 'over') toast(`Overspending: ${a.name} for ${monthLong(key)} is ${formatMoney(-a.remaining)} over its ${formatMoney(a.limit)} limit.`, 'warning', { duration: 7000 });
    else toast(`Heads up: you've used ${formatPercent(a.pct)} of your ${a.name} for ${monthLong(key)}.`, 'warning', { duration: 6000 });
  });
}

function renderBudgets() {
  const key = ui.budgetMonth;
  $('#budgetMonth').value = key;
  const monthExp = Finance.expenses(Finance.inMonth(state.transactions, key));
  const spentTotal = sumAmounts(monthExp);
  const limit = state.budgets.overall;
  const isCurrent = key === currentMonthKey();

  // Alerts
  const alerts = budgetAlertsFor(key);
  $('#budgetAlerts').innerHTML = alerts.map((a) => `
    <div class="alert ${a.level === 'over' ? 'alert--danger' : 'alert--warn'}">${icon(a.level === 'over' ? 'octagon-alert' : 'triangle-alert')}
      <div><strong>${escapeHTML(a.name)} ${a.level === 'over' ? `is over budget by ${formatMoney(-a.remaining)}` : `is at ${formatPercent(a.pct)} of its limit`}</strong>
      <p>${formatMoney(a.spent)} spent of ${formatMoney(a.limit)} in ${monthLong(key)}.</p></div></div>`).join('');

  // Overall ring
  const s = Finance.budgetStatus(spentTotal, limit);
  const days = daysInMonth(key);
  const daysLeft = isCurrent ? days - Number(todayISO().slice(8, 10)) + 1 : 0;
  $('#overallBudget').innerHTML = limit ? `
    <header class="card__head" style="margin:0"><div><h2>${escapeHTML(monthLong(key))}</h2><p>Overall spending vs your limit</p></div>
      <span class="badge ${s.level === 'over' ? 'badge--bad' : s.level === 'warn' ? 'badge--warn' : 'badge--good'}">${s.level === 'over' ? 'Over budget' : s.level === 'warn' ? 'Near limit' : 'On track'}</span></header>
    <div class="ring-row">
      <div class="ring ${s.level === 'over' ? 'ring--over' : s.level === 'warn' ? 'ring--warn' : ''}" style="--p:${clamp(s.pct, 0, 100)}">
        <div class="ring__label"><strong>${formatPercent(s.pct)}</strong><small>used</small></div></div>
      <div class="budget-figures">
        <div><span>Limit</span><b>${formatMoney(limit)}</b></div>
        <div><span>Spent</span><b>${formatMoney(spentTotal)}</b></div>
        <div class="${s.remaining < 0 ? 'is-over' : ''}"><span>${s.remaining < 0 ? 'Overspent' : 'Remaining'}</span><b>${formatMoney(Math.abs(s.remaining))}</b></div>
        ${isCurrent && s.remaining > 0 ? `<div><span>Safe daily spend</span><b>${formatMoney(s.remaining / daysLeft)}</b></div>` : ''}
      </div>
    </div>` : `
    <header class="card__head" style="margin:0"><div><h2>${escapeHTML(monthLong(key))}</h2><p>You've spent ${formatMoney(spentTotal)} this month</p></div></header>
    ${emptyState({ iconName: 'target', title: 'No overall limit set', text: 'Set a monthly spending limit to see how much you have left and get warned before you overspend.', compact: true })}`;

  // Overall form
  if (document.activeElement !== $('#overallLimit')) $('#overallLimit').value = limit ? limit.toLocaleString('en-NG') : '';
  $('#clearOverall').hidden = !limit;
  const allocated = Object.values(state.budgets.categories).reduce((a, v) => a + v, 0);
  const hint = $('#allocationHint');
  hint.className = 'hint';
  if (!allocated) hint.textContent = 'Tip: add category limits below for finer control.';
  else if (limit && allocated > limit) { hint.className = 'hint hint--warn'; hint.textContent = `Category limits total ${formatMoney(allocated)}, which is ${formatMoney(allocated - limit)} more than your overall limit.`; }
  else hint.textContent = `${formatMoney(allocated)} allocated across categories${limit ? ` · ${formatMoney(limit - allocated)} unallocated` : ''}.`;

  // Category cards
  $('#budgetGrid').innerHTML = categoriesOf('expense').map((c) => {
    const spent = sumAmounts(monthExp.filter((t) => t.category === c.id));
    const lim = state.budgets.categories[c.id] || 0;
    const st = Finance.budgetStatus(spent, lim);
    const status = !lim ? 'No limit' : st.level === 'over' ? `${formatMoney(-st.remaining)} over` : `${formatMoney(st.remaining)} left`;
    return `<div class="budget-card ${st.level === 'over' ? 'is-over' : st.level === 'warn' ? 'is-warn' : ''}">
      <div class="budget-card__top">${catIcon(c)}<div><strong>${c.name}</strong><span>${formatMoney(spent)} spent</span></div>
        ${lim ? `<span class="badge ${st.level === 'over' ? 'badge--bad' : st.level === 'warn' ? 'badge--warn' : 'badge--good'}">${formatPercent(st.pct)}</span>` : ''}</div>
      <div class="progress ${progressClass(st.level)}"><span style="width:${lim ? clamp(st.pct, 0, 100) : 0}%"></span></div>
      <div class="budget-card__meta"><span>${status}</span><span>${lim ? `of ${formatCompact(lim)}` : ''}</span></div>
      <label class="field"><span class="sr-only">${c.name} monthly limit</span>
        <div class="input-money"><b>₦</b><input type="text" inputmode="decimal" name="${c.id}" value="${lim ? lim.toLocaleString('en-NG') : ''}" placeholder="No limit" autocomplete="off"></div>
        <small class="field__error" data-error="${c.id}"></small></label>
    </div>`;
  }).join('');
}

function parseLimit(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { value: 0 };
  if (/^-/.test(trimmed)) return { error: 'Limit cannot be negative.' };
  const n = parseMoney(trimmed);
  if (Number.isNaN(n)) return { error: 'Enter a valid amount.' };
  if (n > MAX_AMOUNT) return { error: 'That limit is too large.' };
  return { value: roundMoney(n) };
}

function handleOverallSubmit(e) {
  e.preventDefault();
  const input = $('#overallLimit');
  const field = input.closest('.field');
  const { value, error } = parseLimit(input.value);
  if (error || !value) {
    field.classList.add('has-error');
    $('#overallError').textContent = error || 'Enter a limit greater than ₦0, or press Remove.';
    input.focus();
    return;
  }
  field.classList.remove('has-error');
  $('#overallError').textContent = '';
  state.budgets.overall = value;
  claimBudgets();
  input.blur();
  commit();
  toast(`Monthly spending limit set to ${formatMoney(value)}.`, 'success');
}

async function clearOverallBudget() {
  const ok = await confirmDialog({ title: 'Remove overall limit?', message: 'Your overall monthly spending limit will be removed. Category limits are kept.', confirmText: 'Remove limit' });
  if (!ok) return;
  state.budgets.overall = 0;
  claimBudgets();
  commit();
  toast('Overall limit removed.', 'info');
}

function handleCategoryBudgetSubmit(e) {
  e.preventDefault();
  const form = e.currentTarget;
  clearFormErrors(form);
  const next = {};
  let hasError = false;
  categoriesOf('expense').forEach((c) => {
    const { value, error } = parseLimit(form.elements[c.id].value);
    if (error) {
      hasError = true;
      const el = $(`[data-error="${c.id}"]`, form);
      el.textContent = error;
      el.closest('.field').classList.add('has-error');
    } else if (value > 0) next[c.id] = value;
  });
  if (hasError) { toast('Some budget limits are invalid.', 'error'); return; }
  state.budgets.categories = next;
  claimBudgets();
  commit();
  toast(`Saved ${Object.keys(next).length} category budget${Object.keys(next).length === 1 ? '' : 's'}.`, 'success');
}

/* ------------------------------------------------------------------ *
 * 12. Analytics
 * ------------------------------------------------------------------ */
function getAnalyticsRange() {
  const today = todayISO();
  const r = ui.analytics.range;
  if (r === 'custom') return { from: ui.analytics.from, to: ui.analytics.to };
  if (r === 'ytd') return { from: `${today.slice(0, 4)}-01-01`, to: today };
  if (r === 'all') {
    const earliest = state.transactions.reduce((min, t) => (t.date < min ? t.date : min), today);
    const to = state.transactions.reduce((max, t) => (t.date > max ? t.date : max), today);
    return { from: `${earliest.slice(0, 7)}-01`, to };
  }
  const months = Number(r) || 6;
  return { from: `${shiftMonthKey(today.slice(0, 7), -(months - 1))}-01`, to: today };
}

function renderAnalytics() {
  $$('#rangeSegmented button').forEach((b) => b.classList.toggle('is-active', b.dataset.range === ui.analytics.range));
  $('#customRange').hidden = ui.analytics.range !== 'custom';

  const { from, to } = getAnalyticsRange();
  $('#rangeLabel').innerHTML = `${icon('calendar-range')} ${formatDate(from)} – ${formatDate(to)}`;
  const txs = Finance.inRange(state.transactions, from, to);
  const totals = Finance.totals(txs);
  const keys = monthKeysBetween(from, to);
  const months = Finance.monthly(txs, keys);
  const breakdown = Finance.byCategory(txs);
  const c = chartTheme();

  // KPIs
  const avgMonthly = keys.length ? totals.expenses / keys.length : 0;
  $('#analyticsKpis').innerHTML = [
    { label: 'Income', icon: 'trending-up', value: formatMoney(totals.income), cls: 'kpi__value--income' },
    { label: 'Expenses', icon: 'trending-down', value: formatMoney(totals.expenses), cls: 'kpi__value--expense' },
    { label: 'Net savings', icon: 'piggy-bank', value: formatMoney(totals.savings), cls: totals.savings >= 0 ? 'kpi__value--income' : 'kpi__value--expense' },
    { label: 'Savings rate', icon: 'percent', value: totals.rate === null ? '—' : formatPercent(totals.rate), cls: '' },
    { label: 'Avg. monthly spend', icon: 'calendar-days', value: formatMoney(avgMonthly), cls: '' },
  ].map((k) => `<div class="kpi"><small>${icon(k.icon)}${k.label}</small><span class="kpi__value ${k.cls}">${k.value}</span></div>`).join('');

  const noData = !txs.length;
  renderChart('chartMonthly', incomeExpenseBarConfig(months), noData);
  renderChart('chartAnalyticsDonut', doughnutConfig(breakdown), !breakdown.length);
  renderDonutCenter('#analyticsDonutCenter', breakdown);

  // Weekly (cap to the most recent 26 weeks for readability)
  const weeks = Finance.weekly(txs, from, to).slice(-26);
  renderChart('chartWeekly', {
    type: 'bar',
    data: {
      labels: weeks.map((w) => new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' }).format(parseISO(w.start))),
      datasets: [{ ...barDataset('Spent', weeks.map((w) => w.total), (ctx) => {
        const v = ctx.raw || 0; const max = Math.max(...weeks.map((w) => w.total), 1);
        return hexToRgba(c.primary, 0.35 + 0.65 * (v / max));
      }), maxBarThickness: 26 }],
    },
    options: cartesianOptions({ plugins: { legend: { display: false }, tooltip: { ...tooltipOptions(), callbacks: { title: (items) => { const w = weeks[items[0].dataIndex]; return `Week of ${formatDate(w.start)}`; }, label: (ctx) => ` Spent: ${formatMoney(ctx.parsed.y)}` } } } }),
  }, !weeks.some((w) => w.total));

  // Savings trend
  let running = 0;
  const cumulative = months.map((m) => { running = roundMoney(running + m.savings); return running; });
  renderChart('chartSavings', {
    type: 'line',
    data: {
      labels: months.map((m) => monthLabel(m.key)),
      datasets: [
        { label: 'Cumulative savings', data: cumulative, borderColor: c.primary, backgroundColor: areaGradient(c.primary), fill: true, tension: 0.35, borderWidth: 2.5, pointRadius: 3, pointBackgroundColor: c.primary, pointHoverRadius: 6 },
        { label: 'Monthly net', data: months.map((m) => m.savings), borderColor: c.income, backgroundColor: c.income, tension: 0.35, borderWidth: 2, pointRadius: 3, pointHoverRadius: 5,
          segment: { borderColor: (ctx) => (ctx.p1.parsed.y < 0 ? c.expense : c.income) } },
      ],
    },
    options: cartesianOptions({ scales: { ...cartesianOptions().scales, y: { ...cartesianOptions().scales.y, beginAtZero: false } } }),
  }, noData);

  // Top categories table
  const totalSpent = breakdown.reduce((a, b) => a + b.total, 0);
  $('#topCategoriesTable').innerHTML = breakdown.length ? `
    <thead><tr><th>Category</th><th class="num">Spent</th><th class="num">Transactions</th><th>Share</th><th class="num">Avg. per transaction</th></tr></thead>
    <tbody>${breakdown.map((b) => {
      const share = totalSpent ? (b.total / totalSpent) * 100 : 0;
      return `<tr><td><span class="cat-name">${catIcon(b.category, 'cat-icon--sm')}${escapeHTML(b.category.name)}</span></td>
        <td class="num"><b>${formatMoney(b.total)}</b></td><td class="num muted">${b.count}</td>
        <td><div class="share-bar"><div class="progress"><span style="width:${share}%;background:${b.category.color}"></span></div><span class="muted">${formatPercent(share)}</span></div></td>
        <td class="num muted">${formatMoney(b.total / b.count)}</td></tr>`;
    }).join('')}</tbody>` : `<tbody><tr><td>${emptyState({ iconName: 'chart-bar-big', title: 'No spending in this range', text: 'Choose a wider date range or add some expenses.', compact: true })}</td></tr></tbody>`;
}

function handleCustomRange(e) {
  e.preventDefault();
  const from = $('#rangeFrom').value;
  const to = $('#rangeTo').value;
  if (!isValidISODate(from) || !isValidISODate(to)) { toast('Please choose both a start and end date.', 'error'); return; }
  if (from > to) { toast('Start date must be before the end date.', 'error'); return; }
  ui.analytics.from = from;
  ui.analytics.to = to;
  renderView('analytics');
  toast('Custom date range applied.', 'success');
}

/* ------------------------------------------------------------------ *
 * 13. Settings, import / export
 * ------------------------------------------------------------------ */
function renderSettings() {
  const input = $('#profileInput');
  if (document.activeElement !== input) input.value = state.settings.name || DEFAULT_NAME;
  $$('[data-theme-option]').forEach((b) => b.classList.toggle('is-active', b.dataset.themeOption === state.settings.theme));
  const bytes = new Blob([localStorage.getItem(STORAGE_KEY) || '']).size;
  const n = state.transactions.length;
  $('#dataSummary').textContent = `${n} transaction${n === 1 ? '' : 's'} · ${(bytes / 1024).toFixed(1)} KB stored privately in this browser`;
  $('#clearAll').disabled = !n && !state.budgets.overall && !Object.keys(state.budgets.categories).length;

  // Demo row switches between "Load" and "Remove"
  const demoN = demoCount();
  $('#demoAction').innerHTML = hasDemoData()
    ? `<span class="data-action__icon">${icon('eraser')}</span>
       <div><strong>Remove demo data</strong><p>Takes out the ${demoN} demo transaction${demoN === 1 ? '' : 's'}${state.demo.budgets ? ' and sample budgets' : ''}. Your own entries are kept.</p></div>
       <button class="btn btn--outline" data-action="remove-sample">${icon('eraser')}Remove demo</button>`
    : `<span class="data-action__icon">${icon('sparkles')}</span>
       <div><strong>Load demo data</strong><p>Adds 6 months of realistic demo transactions next to your own. Remove them any time.</p></div>
       <button class="btn btn--outline" data-action="load-sample">${icon('sparkles')}Load demo</button>`;
}

function handleProfileSubmit(e) {
  e.preventDefault();
  const input = $('#profileInput');
  const name = input.value.trim().replace(/\s+/g, ' ');
  const field = input.closest('.field');
  if (name.length < 2 || /[<>]/.test(name)) {
    field.classList.add('has-error');
    $('#profileError').textContent = 'Please enter a name of at least 2 characters (no < or >).';
    return;
  }
  field.classList.remove('has-error');
  $('#profileError').textContent = '';
  state.settings.name = name;
  input.blur();
  commit();
  toast('Profile updated.', 'success');
}

function csvCell(value) {
  const s = String(value ?? '');
  // Escape quotes and neutralise spreadsheet formula injection
  const isNumber = /^-?\d+(\.\d+)?$/.test(s);
  const safe = !isNumber && /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function exportCSV(txs, label = 'all') {
  if (!txs.length) { toast('There are no transactions to export.', 'warning'); return; }
  const header = ['Date', 'Type', 'Category', 'Description', 'Amount (NGN)', 'Signed Amount (NGN)'];
  const rows = sortTransactions(txs, 'date-asc').map((t) => [
    t.date, t.type === 'income' ? 'Income' : 'Expense', getCategory(t.category).name, t.description,
    t.amount.toFixed(2), (t.type === 'income' ? t.amount : -t.amount).toFixed(2),
  ]);
  const totals = Finance.totals(txs);
  rows.push([], ['', '', '', 'Total income', totals.income.toFixed(2), ''], ['', '', '', 'Total expenses', totals.expenses.toFixed(2), ''], ['', '', '', 'Net balance', '', totals.balance.toFixed(2)]);
  const csv = [header, ...rows].map((r) => r.map((v) => (v === '' ? '' : csvCell(v))).join(',')).join('\r\n');
  downloadFile(`klin-finance-${label}-${todayISO()}.csv`, `﻿${csv}`, 'text/csv;charset=utf-8');
  toast(`Exported ${txs.length} transaction${txs.length === 1 ? '' : 's'} to CSV.`, 'success');
}

function exportJSON() {
  downloadFile(`klin-finance-backup-${todayISO()}.json`, JSON.stringify({ app: 'klin-finance', exportedAt: new Date().toISOString(), ...state }, null, 2), 'application/json');
  toast('Backup downloaded.', 'success');
}

function importJSON(file) {
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) { toast('That file is too large to be a backup.', 'error'); return; }
  const reader = new FileReader();
  reader.onload = async () => {
    let parsed;
    try { parsed = JSON.parse(reader.result); } catch { toast('That file is not valid JSON.', 'error'); return; }
    if (!parsed || !Array.isArray(parsed.transactions)) { toast('This does not look like a Klin Finance backup.', 'error'); return; }
    const next = normalizeState(parsed);
    const skipped = parsed.transactions.length - next.transactions.length;
    const ok = await confirmDialog({
      title: 'Restore this backup?',
      message: `This replaces your current data with ${next.transactions.length} transaction${next.transactions.length === 1 ? '' : 's'} from the backup${skipped ? ` (${skipped} invalid entr${skipped === 1 ? 'y' : 'ies'} will be skipped)` : ''}.`,
      confirmText: 'Replace my data',
    });
    if (!ok) return;
    state = next;
    saveState();
    applyTheme();
    renderShell();
    toast('Backup restored successfully.', 'success');
  };
  reader.onerror = () => toast('Could not read that file.', 'error');
  reader.readAsText(file);
}

async function clearAllData() {
  const ok = await confirmDialog({
    title: 'Delete all data?',
    message: `This permanently deletes ${state.transactions.length} transactions and all budgets from this browser. Export a backup first if you might need them. This cannot be undone.`,
    confirmText: 'Delete everything',
  });
  if (!ok) return;
  state = { ...defaultState(), settings: state.settings };
  ui.filters = { search: '', type: 'all', category: 'all', from: '', to: '', sort: 'date-desc' };
  syncFilterInputs();
  commit();
  toast('All data deleted.', 'success');
}

/* ---------- Sample data (deterministic so the demo looks the same each time) ---------- */
function seededRandom(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function generateSampleTransactions() {
  const rand = seededRandom(20261209);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const between = (min, max, step = 50) => Math.round((min + rand() * (max - min)) / step) * step;
  const today = todayISO();
  const txs = [];
  const add = (type, category, amount, description, key, day) => {
    const date = `${key}-${pad(clamp(day, 1, daysInMonth(key)))}`;
    if (date > today) return;
    const createdAt = parseISO(date).getTime() + txs.length;
    txs.push({ id: uid(), type, category, amount: roundMoney(amount), description, date, createdAt, updatedAt: createdAt, demo: true });
  };

  for (let m = -5; m <= 0; m += 1) {
    const key = shiftMonthKey(today.slice(0, 7), m);
    add('income', 'salary', 650000, 'Monthly salary', key, 1);
    if (rand() > 0.25) add('income', 'freelancing', between(80000, 260000, 5000), pick(['Website project — client deposit', 'UI design gig', 'Landing page build', 'Mobile app consultation']), key, between(5, 20, 1));
    if (m % 3 === 0) add('income', 'investments', between(25000, 60000, 500), pick(['Treasury bill interest', 'Stock dividend payout', 'Mutual fund returns']), key, 15);
    if (rand() > 0.7) add('income', 'gifts', between(10000, 50000, 5000), pick(['Birthday gift from family', 'Wedding thank-you gift', 'Gift from uncle']), key, between(1, 28, 1));
    if (rand() > 0.6) add('income', 'business', between(40000, 120000, 5000), 'Weekend reselling profit', key, between(8, 26, 1));

    add('expense', 'housing', 150000, 'Monthly rent', key, 1);
    add('expense', 'utilities', between(18000, 30000, 500), 'Electricity token (prepaid meter)', key, between(2, 6, 1));
    add('expense', 'utilities', 20000, 'Fibre internet', key, 3);
    if (rand() > 0.5) add('expense', 'utilities', between(4000, 9000, 500), 'Water & waste bill', key, between(10, 20, 1));
    add('expense', 'subscriptions', 7000, 'Netflix Premium', key, 5);
    add('expense', 'subscriptions', 1300, 'Spotify', key, 8);
    add('expense', 'subscriptions', between(5000, 6000, 500), 'Phone data bundle', key, 12);

    const foodCount = 6 + Math.floor(rand() * 4);
    for (let i = 0; i < foodCount; i += 1) {
      add('expense', 'food', between(3000, 38000, 100), pick(['Groceries — Shoprite', 'Market run — Mile 12', 'Lunch at the office canteen', 'Suya & drinks', 'Dinner with friends', 'Jollof & chicken takeaway', 'Weekly foodstuff restock']), key, between(1, 28, 1));
    }
    const transportCount = 4 + Math.floor(rand() * 4);
    for (let i = 0; i < transportCount; i += 1) {
      add('expense', 'transportation', between(2000, 25000, 100), pick(['Ride-hailing to work', 'Fuel top-up', 'Bus fare & keke', 'Airport ride', 'Car wash & tyre check']), key, between(1, 28, 1));
    }
    if (rand() > 0.3) add('expense', 'entertainment', between(5000, 30000, 500), pick(['Cinema tickets', 'Concert tickets', 'Bowling night', 'Beach day out']), key, between(5, 27, 1));
    if (rand() > 0.35) add('expense', 'shopping', between(12000, 85000, 500), pick(['New sneakers', 'Clothes — native wear', 'Phone accessories', 'Home decor items']), key, between(3, 27, 1));
    if (rand() > 0.6) add('expense', 'healthcare', between(6000, 40000, 500), pick(['Pharmacy — vitamins', 'Clinic consultation', 'Dental check-up']), key, between(3, 27, 1));
    if (rand() > 0.6) add('expense', 'education', between(8000, 45000, 500), pick(['Online course', 'Programming books', 'Professional certification fee']), key, between(3, 27, 1));
    if (rand() > 0.6) add('expense', 'other-expenses', between(3000, 15000, 500), pick(['Church offering', 'Barbing & grooming', 'Donation to a friend']), key, between(3, 27, 1));
  }
  return txs;
}

const demoCount = () => state.transactions.filter((t) => t.demo).length;
const hasDemoData = () => demoCount() > 0 || state.demo.budgets;

/**
 * Demo data is added *alongside* the user's own data and every demo item is tagged,
 * so "Remove demo data" can take it all back out without touching real entries.
 */
async function loadSampleData() {
  if (hasDemoData()) { toast('Demo data is already loaded. Remove it first if you want a fresh copy.', 'info'); return; }
  const own = state.transactions.length;
  if (own) {
    const ok = await confirmDialog({
      title: 'Add demo data?',
      message: `Six months of demo transactions will be added next to your ${own} own transaction${own === 1 ? '' : 's'}. Your data is kept, and you can remove the demo at any time with one click.`,
      confirmText: 'Add demo data', danger: false,
    });
    if (!ok) return;
  }
  const sample = generateSampleTransactions();
  state.transactions.push(...sample);
  // Only add sample budgets if the user has none, so we never overwrite real limits.
  const hasBudgets = state.budgets.overall > 0 || Object.keys(state.budgets.categories).length > 0;
  if (!hasBudgets) {
    state.budgets = { overall: DEMO_BUDGETS.overall, categories: { ...DEMO_BUDGETS.categories } };
    state.demo.budgets = true;
  }
  ui.flashId = null;
  commit();
  toast(`Added ${sample.length} demo transactions${hasBudgets ? '' : ' and sample budgets'}. Use "Remove demo data" to take them out again.`, 'success', { duration: 7000 });
}

async function removeSampleData() {
  const count = demoCount();
  if (!hasDemoData()) { toast('There is no demo data to remove.', 'info'); return; }
  const own = state.transactions.length - count;
  const ok = await confirmDialog({
    title: 'Remove demo data?',
    message: `This removes ${count} demo transaction${count === 1 ? '' : 's'}${state.demo.budgets ? ' and the sample budgets' : ''}. Your own ${own} transaction${own === 1 ? '' : 's'} stay exactly as they are.`,
    confirmText: 'Remove demo data',
  });
  if (!ok) return;
  const snapshot = { transactions: [...state.transactions], budgets: JSON.parse(JSON.stringify(state.budgets)), demo: { ...state.demo } };
  state.transactions = state.transactions.filter((t) => !t.demo);
  if (state.demo.budgets) state.budgets = { overall: 0, categories: {} };
  state.demo = { budgets: false };
  commit();
  toast(`Demo data removed. ${own} of your own transaction${own === 1 ? '' : 's'} kept.`, 'success', {
    actionLabel: 'Undo',
    onAction: () => { Object.assign(state, snapshot); commit(); toast('Demo data restored.', 'info'); },
  });
}

/** Called whenever the user saves their own budgets: they now own them, so removing the demo won't clear them. */
const claimBudgets = () => { state.demo.budgets = false; };

/* ------------------------------------------------------------------ *
 * 14. Event wiring
 * ------------------------------------------------------------------ */
function bindEvents() {
  // Global delegated clicks for data-action / data-view-link / nav
  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-view]');
    if (nav) { setView(nav.dataset.view); return; }
    const link = e.target.closest('[data-view-link]');
    if (link) { setView(link.dataset.viewLink); return; }
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl || actionEl.disabled) return;
    const { action, id } = actionEl.dataset;
    switch (action) {
      case 'add-transaction': openTransactionModal({ type: actionEl.dataset.type || 'expense' }); break;
      case 'edit': openTransactionModal({ id }); break;
      case 'delete': deleteTransaction(id); break;
      case 'load-sample': loadSampleData(); break;
      case 'remove-sample': removeSampleData(); break;
      case 'reset-filters': resetFilters(); break;
      case 'page': ui.page = Number(actionEl.dataset.page); renderView('transactions'); $('#view-transactions').scrollIntoView({ behavior: 'smooth' }); break;
      default: break;
    }
  });
  // Keyboard activation for list items acting as buttons
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.tx-item[data-action]')) { e.preventDefault(); e.target.click(); }
    if (e.key === 'Escape') {
      if (!$('#txModal').hidden) closeModal($('#txModal'));
      document.body.classList.remove('nav-open');
    }
  });

  // Sidebar
  $('#menuBtn').addEventListener('click', () => document.body.classList.add('nav-open'));
  $('#overlay').addEventListener('click', () => document.body.classList.remove('nav-open'));
  $('#collapseBtn').addEventListener('click', () => {
    state.settings.sidebarCollapsed = !state.settings.sidebarCollapsed;
    document.documentElement.classList.toggle('sidebar-collapsed', state.settings.sidebarCollapsed);
    $('#collapseBtn').innerHTML = `${icon(state.settings.sidebarCollapsed ? 'panel-left-open' : 'panel-left-close')}<span>Collapse</span>`;
    refreshIcons();
    saveState();
  });

  // Theme
  $('#themeBtn').addEventListener('click', () => setTheme(resolvedTheme() === 'dark' ? 'light' : 'dark'));
  $$('[data-theme-option]').forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.themeOption)));
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (state.settings.theme === 'system') applyTheme(); });

  // Transaction modal
  txForm().addEventListener('submit', handleTransactionSubmit);
  $$('input[name="type"]', txForm()).forEach((r) => r.addEventListener('change', () => {
    renderCategoryChips(r.value, null);
    const err = $('[data-error="category"]', txForm()); err.textContent = ''; err.closest('.field').classList.remove('has-error');
  }));
  txForm().addEventListener('input', (e) => { // clear a field's error as soon as the user fixes it
    const field = e.target.closest('.field');
    if (field?.classList.contains('has-error')) { field.classList.remove('has-error'); const err = $('.field__error', field); if (err) err.textContent = ''; }
  });
  $('#txAmount').addEventListener('blur', (e) => {
    const n = parseMoney(e.target.value);
    if (!Number.isNaN(n) && n > 0) e.target.value = n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  });
  $$('#txModal [data-close-modal]').forEach((el) => el.addEventListener('click', () => closeModal($('#txModal'))));

  // Filters
  $('#filterSearch').addEventListener('input', debounce((e) => { ui.filters.search = e.target.value; ui.page = 1; renderView('transactions'); }, 180));
  $('#filterType').addEventListener('change', (e) => { ui.filters.type = e.target.value; populateCategoryFilter(); ui.page = 1; renderView('transactions'); });
  $('#filterCategory').addEventListener('change', (e) => { ui.filters.category = e.target.value; ui.page = 1; renderView('transactions'); });
  const onDateFilter = () => {
    const from = $('#filterFrom').value; const to = $('#filterTo').value;
    if (from && to && from > to) { toast('The "From" date must be before the "To" date.', 'error'); $('#filterTo').value = ui.filters.to; $('#filterFrom').value = ui.filters.from; return; }
    ui.filters.from = from; ui.filters.to = to; ui.page = 1; renderView('transactions');
  };
  $('#filterFrom').addEventListener('change', onDateFilter);
  $('#filterTo').addEventListener('change', onDateFilter);
  $('#filterSort').addEventListener('change', (e) => { ui.filters.sort = e.target.value; renderView('transactions'); });
  $('#resetFilters').addEventListener('click', resetFilters);
  $('#exportFiltered').addEventListener('click', () => exportCSV(getFilteredTransactions(), hasActiveFilters() ? 'filtered' : 'all'));

  // Analytics
  $('#rangeSegmented').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-range]');
    if (!btn) return;
    ui.analytics.range = btn.dataset.range;
    if (btn.dataset.range === 'custom') {
      if (!ui.analytics.from) { ui.analytics.from = `${shiftMonthKey(currentMonthKey(), -2)}-01`; ui.analytics.to = todayISO(); }
      $('#rangeFrom').value = ui.analytics.from;
      $('#rangeTo').value = ui.analytics.to;
    }
    renderView('analytics');
  });
  $('#customRange').addEventListener('submit', handleCustomRange);

  // Budgets
  $('#budgetMonth').addEventListener('change', (e) => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { ui.budgetMonth = e.target.value; renderView('budgets'); } });
  $('#budgetPrev').addEventListener('click', () => { ui.budgetMonth = shiftMonthKey(ui.budgetMonth, -1); renderView('budgets'); });
  $('#budgetNext').addEventListener('click', () => { ui.budgetMonth = shiftMonthKey(ui.budgetMonth, 1); renderView('budgets'); });
  $('#overallForm').addEventListener('submit', handleOverallSubmit);
  $('#clearOverall').addEventListener('click', clearOverallBudget);
  $('#categoryBudgetForm').addEventListener('submit', handleCategoryBudgetSubmit);

  // Settings
  $('#profileForm').addEventListener('submit', handleProfileSubmit);
  $('#exportAllCsv').addEventListener('click', () => exportCSV(state.transactions, 'all'));
  $('#exportJson').addEventListener('click', exportJSON);
  $('#importJson').addEventListener('change', (e) => { importJSON(e.target.files[0]); e.target.value = ''; });
  $('#clearAll').addEventListener('click', clearAllData);

  // Routing & cross-tab sync
  window.addEventListener('hashchange', () => setView(location.hash.slice(1), { updateHash: false }));
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY) return;
    state = loadState();
    renderShell();
    renderView(ui.view);
    toast('Data updated from another tab.', 'info');
  });
  window.addEventListener('resize', debounce(() => { if (window.innerWidth > 1024) document.body.classList.remove('nav-open'); }, 150));
}

/* ------------------------------------------------------------------ *
 * 15. Boot
 * ------------------------------------------------------------------ */
function init() {
  if (chartsAvailable()) {
    Chart.defaults.font.family = '"Plus Jakarta Sans", system-ui, sans-serif';
    Chart.defaults.color = cssVar('--muted');
  }
  bindEvents();
  syncFilterInputs();
  $('#collapseBtn').innerHTML = `${icon(state.settings.sidebarCollapsed ? 'panel-left-open' : 'panel-left-close')}<span>Collapse</span>`;
  document.documentElement.classList.toggle('sidebar-collapsed', !!state.settings.sidebarCollapsed);
  document.documentElement.setAttribute('data-theme', resolvedTheme());
  $('#themeBtn').innerHTML = icon(resolvedTheme() === 'dark' ? 'sun' : 'moon');
  renderShell();
  setView(location.hash.slice(1) || 'dashboard', { updateHash: false });
  if (!chartsAvailable()) toast('Charts could not be loaded (offline?). Everything else works normally.', 'warning', { duration: 8000 });
}

document.addEventListener('DOMContentLoaded', init);
