import './desk-theme.css';
import './style.css';
import { monthGrid, shiftMonth, tradeDay } from './calendar.js';
import { connectJournal } from './store.js';
import { emptyFinance, mergeFinance } from './finance.js';
import { escape, financeForm, financeView, saveFinanceForm } from './finance-ui.js';
import { backupData, mergeTrades, readTrades, tradeKey } from './import.js';
import { equityByDay, monteCarlo, summary, weekdayStats } from './stats.js';
import templateBackdropUrl from './assets/backdrop-template.jpg?inline';
import {
  colorPresets,
  compressPhotoFile,
  contrastInk,
  defaultIntro,
  introGreeting,
  loadIntro,
  normalizeHexColor,
  normalizeIntro,
  resolvePhotoUrl,
  saveIntro,
  templatePhotoToken,
} from './intro.js';

const storageKey = 'trade-journal-v1';
const host = document.querySelector('#app');
const fmt = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const rate = new Intl.NumberFormat('nl-NL', { style: 'percent', maximumFractionDigits: 1 });
const number = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 });
const dayLabel = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short', timeZone: 'UTC' });

const icons = {
  overview: '<path d="M3.3 18a8.7 8.7 0 1 1 17.4 0M12 18l4.3-5.3"/><circle cx="12" cy="18" r="1" fill="currentColor"/>',
  journal: '<rect x="3.3" y="4.7" width="17.4" height="16" rx="2.7"/><path d="M3.3 10h17.4M8 2.7v4M16 2.7v4M8 14.7h2.7m2.6 0H16"/>',
  accounts: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18m-14 5h4"/>',
  stats: '<path d="M4 20h16M8 16v-4m4 4V8m4 8V4"/>',
  simulation: '<path d="M3 18h18M4 16l5-6 4 2 6-7M4 15l5-2 4 2 6-3"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  download: '<path d="M12 4v12m-5-5 5 5 5-5M4 17v3h16v-3"/>',
  shield: '<path d="M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10z"/><path d="m9 12 2 2 4-4"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  note: '<path d="m14 5 5 5M5 19l4-1L20 7l-4-4L5 14v5Z"/>',
  filter: '<path d="M4 6h16M7 12h10m-7 6h4"/>',
  sparkle: '<path d="M12 3l1.8 4.9L18.7 9.7l-4.9 1.8L12 16.4l-1.8-4.9-4.9-1.8 4.9-1.8L12 3Z"/><path d="M5 17v4M3 19h4M19 3v4M17 5h4"/>',
};
const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;

const cash = (value, signed = false) => value === null ? '—' : (signed && value > 0 ? '+' : '') + fmt.format(value);
const percent = (value) => value === null ? '—' : rate.format(value);
const tone = (value) => value > 0 ? 'positive' : value < 0 ? 'negative' : '';
const date = (value) => dayLabel.format(new Date(value.slice(0, 10)));
const displayTime = (value) => value ? value.slice(0, 10).split('-').reverse().join('-') + ' ' + value.slice(11, 16) : '—';

const tabs = [
  ['overview', 'Overzicht', 'overview'],
  ['journal', 'Dagjournaal', 'journal'],
  ['finance', 'Accounts', 'accounts'],
  ['analysis', 'Statistieken', 'stats'],
  ['simulation', 'Monte Carlo', 'simulation'],
];
const themes = [
  ['kobalt', 'Kobalt', '#060A13', '#4F86FF', '#FFFFFF'],
  ['noir', 'Noir', '#08080A', '#E6E6EC', '#08080A'],
  ['rood', 'Rood', '#0B0607', '#F0364F', '#FFFFFF'],
];
let theme = 'kobalt';
let intro = loadIntro();
let introDraft = null;
let introPreviewing = false;
let introOverlayActive = false;
let pendingCountUp = false;
let countUpFrame = 0;
let trades = [];
let journalStore;
let ledger = emptyFinance();
let financeAccount = '';
let storageWarning = '';
let loading = true;
let calendarMonth = '';
let calendarDay = '';
const today = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short' }).format(new Date());
const monthName = new Intl.DateTimeFormat('nl-NL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const compact = new Intl.NumberFormat('nl-NL', { notation: 'compact', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
let demo = false;
let demoTrades = [];
let page = 1;
let sim = null;
let chartObserver;
let importFile = null;
const importHints = {
  tradovate: 'Gebruik in Tradovate <strong>Reports → Performance</strong> en exporteer als CSV.',
  topstepx: 'Gebruik in TopstepX <strong>Trades → Export</strong> (met kosten) of <strong>Orders → Export</strong>. Bij Orders berekent het journaal de bruto P&L uit de fills.',
};
let importPlatform = 'tradovate';
try { if (importHints[localStorage.getItem('trade-journal-import-platform')]) importPlatform = localStorage.getItem('trade-journal-import-platform'); } catch { /* Optional preference. */ }
let stagedImport = null;
let stagedLedger = null;
let noteKey = null;

const defaultFilters = () => ({ from: '', to: '', account: '', symbol: '', side: '' });
let filters = defaultFilters();

const currentTab = () => tabs.some(([id]) => id === location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
const source = () => demo ? demoTrades : trades;
const ordered = (items) => [...items].sort((a, b) => a.exitTime.localeCompare(b.exitTime));
const selected = () => ordered(source().filter((t) =>
  (!filters.from || tradeDay(t) >= filters.from)
  && (!filters.to || tradeDay(t) <= filters.to)
  && (!filters.account || t.account === (filters.account === 'default' ? '' : filters.account.slice(2)))
  && (!filters.symbol || t.symbol === filters.symbol)
  && (!filters.side || t.side === filters.side)));

function setTheme(next) {
  if (!themes.some(([id]) => id === next)) return;
  theme = next;
  document.documentElement.dataset.theme = theme;
}

try { setTheme(localStorage.getItem('account-desk-theme') ?? 'kobalt'); } catch { /* Optional display preference. */ }

function ensureBackdrop() {
  let backdrop = document.querySelector('.custom-backdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.className = 'custom-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    const img = document.createElement('div');
    img.className = 'custom-backdrop-img';
    backdrop.append(img);
    document.body.prepend(backdrop);
  }
  return backdrop;
}

function applyBackdrop(config) {
  const root = document.documentElement;
  if (config.backgroundColor) {
    root.style.setProperty('--custom-bg', config.backgroundColor);
    root.dataset.customBg = 'true';
  } else {
    root.style.removeProperty('--custom-bg');
    delete root.dataset.customBg;
  }

  const backdrop = ensureBackdrop();
  const img = backdrop.querySelector('.custom-backdrop-img');
  const photoUrl = resolvePhotoUrl(config.photo, templateBackdropUrl);
  if (photoUrl) {
    root.dataset.hasPhoto = 'true';
    root.style.setProperty('--backdrop-opacity', String(config.photoOpacity));
    root.style.setProperty('--backdrop-fit', config.photoFit === 'contain' ? 'contain' : 'cover');
    img.style.backgroundImage = `url("${photoUrl}")`;
    backdrop.classList.add('has-photo');
  } else {
    delete root.dataset.hasPhoto;
    root.style.removeProperty('--backdrop-opacity');
    root.style.removeProperty('--backdrop-fit');
    img.style.backgroundImage = '';
    backdrop.classList.remove('has-photo');
  }
}

function animateHeroNumbers() {
  const targets = [...host.querySelectorAll('[data-pnl-animate]')];
  if (!targets.length) return;
  pendingCountUp = false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  if (countUpFrame) cancelAnimationFrame(countUpFrame);

  const items = targets.map((el) => ({ el, value: Number(el.dataset.pnlAnimate) })).filter(({ value }) => Number.isFinite(value) && value !== 0);
  if (!items.length) return;

  const duration = 1050;
  const start = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = progress === 1 ? 1 : 1 - 2 ** (-10 * progress);
    for (const { el, value } of items) {
      if (!el.isConnected) continue;
      const current = progress === 1 ? value : value * eased;
      el.textContent = cash(current, true);
    }
    if (progress < 1) {
      countUpFrame = requestAnimationFrame(step);
    } else {
      countUpFrame = 0;
    }
  };
  for (const { el } of items) el.textContent = cash(0, true);
  countUpFrame = requestAnimationFrame(step);
}

function playIntro(config, { force = false, onFinished = null } = {}) {
  const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  if (!force && (!config.enabled || reduced)) return;

  document.querySelector('#intro-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'intro-overlay';
  overlay.className = 'intro-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Openingsanimatie');
  if (config.backgroundColor) {
    overlay.dataset.customBg = 'true';
    overlay.style.setProperty('--intro-bg', config.backgroundColor);
    overlay.style.setProperty('--intro-ink', contrastInk(config.backgroundColor));
  }

  const introPhotoUrl = resolvePhotoUrl(config.photo, templateBackdropUrl);
  if (introPhotoUrl && config.photoOnIntro) {
    const photoLayer = document.createElement('div');
    photoLayer.className = 'intro-overlay-photo';
    photoLayer.style.setProperty('--intro-photo-opacity', String(config.photoOpacity));
    photoLayer.style.setProperty('--intro-photo-fit', config.photoFit === 'contain' ? 'contain' : 'cover');
    photoLayer.style.backgroundImage = `url("${introPhotoUrl}")`;
    overlay.append(photoLayer);
  }

  const stage = document.createElement('div');
  stage.className = 'intro-stage';
  if (config.kicker) {
    const kickerEl = document.createElement('span');
    kickerEl.className = 'intro-kicker';
    kickerEl.textContent = config.kicker;
    stage.append(kickerEl);
  }
  const titleText = config.title || (config.kicker ? '' : defaultIntro.title);
  if (titleText) {
    const titleEl = document.createElement('h2');
    titleEl.className = 'intro-title';
    titleEl.textContent = titleText;
    stage.append(titleEl);
  }
  const skipEl = document.createElement('span');
  skipEl.className = 'intro-skip';
  skipEl.textContent = 'Klik om over te slaan';
  overlay.append(stage, skipEl);
  document.body.append(overlay);

  introOverlayActive = true;
  pendingCountUp = true;

  let leaving = false;
  let holdTimer = 0;
  const onKey = (event) => {
    if (event.key === 'Escape' || event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      leave();
    }
  };
  const leave = () => {
    if (leaving) return;
    leaving = true;
    clearTimeout(holdTimer);
    window.removeEventListener('keydown', onKey);
    overlay.classList.add('is-leaving');
    const shell = host.querySelector('.shell');
    if (shell) {
      shell.classList.remove('intro-reveal');
      void shell.offsetWidth;
      shell.classList.add('intro-reveal');
    }
    animateHeroNumbers();
    setTimeout(() => {
      overlay.remove();
      introOverlayActive = false;
      onFinished?.();
    }, reduced ? 40 : 640);
  };

  overlay.addEventListener('click', leave);
  window.addEventListener('keydown', onKey);
  holdTimer = setTimeout(leave, reduced ? 900 : 1750);
}

function themeBgColor() {
  return themes.find(([id]) => id === theme)?.[2] ?? '#060A13';
}

function introDialogContent(draft) {
  const pickerColor = draft.backgroundColor || themeBgColor();
  const opacityPct = Math.round(draft.photoOpacity * 100);
  const photoUrl = resolvePhotoUrl(draft.photo, templateBackdropUrl);
  const isTemplate = draft.photo === templatePhotoToken;
  const previewSrc = photoUrl || templateBackdropUrl;
  const previewBadge = isTemplate ? 'Standaard template' : (photoUrl ? 'Eigen foto' : 'Placeholder (uit)');
  return `<form id="intro-form" class="intro-form">
    <div class="dialog-top">
      <h2 id="intro-title">Opening &amp; achtergrond</h2>
      <button type="button" class="icon-btn" data-action="close-intro" aria-label="Sluiten">${icon('close')}</button>
    </div>
    <p>Personaliseer de openingsanimatie met je eigen tekst, achtergrondkleur en achtergrondfoto.</p>
    <label class="intro-check">
      <input type="checkbox" name="enabled"${draft.enabled ? ' checked' : ''}>
      <span>Openingsanimatie tonen bij starten</span>
    </label>
    <div class="intro-grid">
      <label class="intro-field">Bovenste tekst (klein)
        <input type="text" name="kicker" maxlength="60" placeholder="WELCOME BACK" value="${escape(draft.kicker)}">
      </label>
      <label class="intro-field">Hoofdtekst / naam
        <input type="text" name="title" maxlength="60" placeholder="Bijv. Abuzar" value="${escape(draft.title)}">
      </label>
    </div>
    <div class="intro-field">
      <span>Achtergrondkleur</span>
      <div class="intro-color-row">
        <input id="intro-color-picker" class="intro-color-picker" type="color" value="${escape(pickerColor)}" aria-label="Kies achtergrondkleur">
        <input id="intro-color-hex" class="intro-hex" type="text" name="backgroundColor" maxlength="7" placeholder="Volgt thema" value="${escape(draft.backgroundColor)}" aria-label="Hex-kleurcode">
        <div class="intro-presets">${colorPresets.map(([hex, label]) => `<button type="button" class="intro-preset" data-intro-color="${hex}" aria-pressed="${draft.backgroundColor === hex}"${hex ? ` style="--preset-bg:${hex}"` : ''}><i></i>${label}</button>`).join('')}</div>
      </div>
    </div>
    <div class="intro-photo-box" id="intro-photo-drop">
      <div class="intro-photo-preview${photoUrl ? '' : ' is-placeholder'}">
        <img src="${previewSrc}" alt="Voorbeeld achtergrondfoto" style="object-fit:${draft.photoFit === 'contain' ? 'contain' : 'cover'}">
        <span class="intro-photo-badge">${previewBadge}</span>
      </div>
      <div class="intro-photo-actions">
        <div class="intro-footer-group">
          <label class="button secondary intro-upload-btn">${icon('upload', 15)} ${photoUrl && !isTemplate ? 'Andere foto kiezen' : 'Eigen foto kiezen'}
            <input id="intro-photo-input" type="file" accept="image/*">
          </label>
          ${!isTemplate ? '<button type="button" class="button secondary" data-action="use-template-photo">Gebruik template</button>' : ''}
        </div>
        ${photoUrl ? '<button type="button" class="text-btn" data-action="remove-intro-photo">Geen foto</button>' : '<small>JPG, PNG of WebP · lokaal opgeslagen</small>'}
      </div>
      <div class="intro-photo-controls">
        <div>
          <div class="intro-slider-head"><span>Foto-zichtbaarheid achter dashboard</span><strong id="intro-opacity-label">${opacityPct}%</strong></div>
          <input class="intro-range" type="range" name="photoOpacity" min="10" max="100" step="1" value="${opacityPct}"${photoUrl ? '' : ' disabled'}>
        </div>
        <div class="intro-fit-toggle" role="group" aria-label="Foto-weergave">
          <button type="button" data-intro-fit="cover" aria-pressed="${draft.photoFit !== 'contain'}"${photoUrl ? '' : ' disabled'}>Vullend</button>
          <button type="button" data-intro-fit="contain" aria-pressed="${draft.photoFit === 'contain'}"${photoUrl ? '' : ' disabled'}>Volledig</button>
        </div>
      </div>
      <label class="intro-check">
        <input type="checkbox" name="photoOnIntro"${draft.photoOnIntro ? ' checked' : ''}${photoUrl ? '' : ' disabled'}>
        <span>Foto ook op het openingsscherm tonen</span>
      </label>
    </div>
    <p id="intro-error" role="status"></p>
    <div class="intro-dialog-footer">
      <div class="intro-footer-group">
        <button type="button" class="button secondary" data-action="preview-intro">${icon('sparkle', 15)} Test animatie</button>
        <button type="button" class="text-btn" data-action="reset-intro">Herstel standaard</button>
      </div>
      <div class="intro-footer-group">
        <button type="button" class="button secondary" data-action="close-intro">Annuleer</button>
        <button type="submit" class="button primary">Opslaan</button>
      </div>
    </div>
  </form>`;
}

function openIntroDialog(initialDraft = null) {
  introDraft = normalizeIntro(initialDraft ?? intro);
  introPreviewing = false;
  const dialog = host.querySelector('#intro-dialog');
  if (!dialog) return;
  dialog.innerHTML = introDialogContent(introDraft);
  applyBackdrop(introDraft);
  if (!dialog.open) dialog.showModal();
}

function refreshIntroDialog() {
  const dialog = host.querySelector('#intro-dialog');
  if (!dialog || !introDraft) return;
  dialog.innerHTML = introDialogContent(introDraft);
  applyBackdrop(introDraft);
}

applyBackdrop(intro);

function themePicker() {
  const name = themes.find(([id]) => id === theme)[1];
  return `<div class="theme-picker" role="group" aria-label="Thema">
    <span class="theme-picker-label">Thema <strong>${name}</strong></span>
    <div class="theme-swatches">${themes.map(([id, label, bg, accent, dot]) => `<button type="button" class="theme-swatch" data-theme-choice="${id}" title="${label}" aria-label="${label}" aria-pressed="${id === theme}" style="--sw-a:${bg};--sw-b:${accent};--sw-dot:${dot}"></button>`).join('')}</div>
  </div>`;
}

const deskLogo = `<svg class="logo" viewBox="0 0 36 36" aria-hidden="true">
  <defs><linearGradient id="mark-bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#6FA8FF"/><stop offset="1" stop-color="#2F5BEA"/></linearGradient></defs>
  <rect width="36" height="36" rx="10" fill="url(#mark-bg)"/>
  <rect x="7.5" y="15" width="21" height="11" rx="2" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.5" stroke-dasharray="2.5 2"/>
  <line x1="13" y1="17" x2="13" y2="24" stroke="#fff" stroke-opacity=".7" stroke-width="1.5" stroke-linecap="round"/>
  <rect x="11.2" y="18.5" width="3.6" height="4" rx=".8" fill="#fff" fill-opacity=".7"/>
  <line x1="23" y1="7" x2="23" y2="21" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>
  <rect x="20.8" y="9.5" width="4.4" height="8.5" rx="1" fill="#fff"/>
</svg>`;
function announce(text, error = false) {
  const region = host.querySelector('#notice');
  region.textContent = text;
  region.className = text ? 'notice' + (error ? ' error' : '') : '';
}

function selectOptions(items, active) {
  return items.map(([value, name]) => `<option value="${escape(value)}"${value === active ? ' selected' : ''}>${escape(name)}</option>`).join('');
}

function filterBar() {
  const symbols = [...new Set(source().map((t) => t.symbol))].sort().map((value) => [value, value]);
  const accounts = [...new Set(source().map((t) => t.account))].sort().map((value) => [value ? 'a:' + value : 'default', value || 'Standaard']);
  return `<form id="filters" class="filters" aria-label="Trades filteren">
    <span class="filter-label">${icon('filter', 16)} Filters</span>
    <label>Van <input name="from" type="date" value="${escape(filters.from)}"></label>
    <label>Tot en met <input name="to" type="date" value="${escape(filters.to)}"></label>
    <label><span class="sr-only">Account</span><select name="account">${selectOptions([['', 'Alle accounts'], ...accounts], filters.account)}</select></label>
    <label><span class="sr-only">Contract</span><select name="symbol">${selectOptions([['', 'Alle contracten'], ...symbols], filters.symbol)}</select></label>
    <label><span class="sr-only">Richting</span><select name="side">${selectOptions([['', 'Alle richtingen'], ['Long', 'Long'], ['Short', 'Short'], ['Onbekend', 'Onbekend']], filters.side)}</select></label>
    ${Object.values(filters).some(Boolean) ? '<button type="button" class="text-btn" data-action="reset-filters">Wis filters</button>' : ''}
  </form>`;
}

function tile(label, value, caption, color = '') {
  return `<article class="metric"><div>${label}</div><strong class="${color}">${value}</strong><small>${caption}</small></article>`;
}

function tradeTable(items, full = false) {
  return `<div class="table-wrap"><table>
    <thead><tr><th>Gesloten</th><th>Contract</th><th>Richting</th><th class="num">Aantal</th>${full ? '<th>Account</th><th>Entry → exit</th>' : ''}<th class="num">P&L</th>${full && !demo ? '<th class="num">Notitie</th>' : ''}</tr></thead>
    <tbody>${items.map((trade) => `<tr>
      <td><time datetime="${escape(trade.exitTime)}">${displayTime(trade.exitTime)}</time></td>
      <td><strong>${escape(trade.symbol)}</strong></td>
      <td><span class="side ${trade.side.toLowerCase()}">${trade.side}</span></td>
      <td class="num">${trade.quantity === null ? '—' : number.format(trade.quantity)}</td>
      ${full ? `<td>${escape(trade.account || 'Standaard')}</td><td>${trade.entryPrice === null ? '—' : number.format(trade.entryPrice)} → ${trade.exitPrice === null ? '—' : number.format(trade.exitPrice)}</td>` : ''}
      <td class="num ${tone(trade.pnl)}"><strong>${cash(trade.pnl, true)}</strong></td>
      ${full && !demo ? `<td class="num"><button class="note-btn" data-note="${escape(tradeKey(trade))}" aria-label="Notitie bewerken" title="${escape(trade.note || 'Notitie toevoegen')}">${icon('note', 15)}${trade.note ? 'Bewerk' : 'Voeg toe'}</button></td>` : ''}
    </tr>`).join('')}</tbody>
  </table></div>`;
}

function empty() {
  if (source().length) {
    return '<section class="panel empty"><h2>Geen trades binnen deze selectie</h2><p>Pas de periode of filters aan.</p><button class="button secondary" data-action="reset-filters">Wis filters</button></section>';
  }
  return `<section class="panel empty">
    <div class="empty-icon">${icon('upload', 25)}</div>
    <h2>Importeer je eerste trades</h2>
    <p>Exporteer gesloten trades uit Tradovate of TopstepX en kies het bestand hier.</p>
    <div class="empty-actions"><button class="button primary" data-action="import" ${!journalStore ? 'disabled' : ''}>${icon('upload', 17)} Importeer bestand</button>
    <button class="button secondary" data-action="demo">Toon fictief voorbeeld ${icon('arrow', 16)}</button></div>
    <small>CSV, JSON, XLSX of XLS</small>
  </section>`;
}

function overview(items) {
  const s = summary(items);
  const recent = summary(items.filter((trade) => tradeDay(trade) === today));
  return `<section class="panel session-overview" aria-label="Vandaag en geselecteerde trades">
    <div class="today-summary">
      <div class="today-heading"><h2>Vandaag</h2><time datetime="${today}">${date(today)}</time></div>
      <div class="value ${tone(recent.pnl)}"${recent.total ? ` data-pnl-animate="${recent.pnl}"` : ''}>${cash(recent.total ? recent.pnl : null, true)}</div>
      <div class="label">Gerealiseerde P&L</div>
      <div class="hint">${recent.total ? recent.wins + ' winst · ' + recent.losses + ' verlies' : 'Geen gesloten trades vandaag'}</div>
      <button class="button today-link" data-action="today-journal">Trades van vandaag ${icon('arrow', 15)}</button>
    </div>
    <div class="account-numbers">
      <div><div class="label">Totale P&L</div><div class="value ${tone(s.pnl)}"${items.length ? ` data-pnl-animate="${s.pnl}"` : ''}>${cash(s.pnl, true)}</div><div class="hint">${s.total} gesloten trades in de selectie</div></div>
      <div><div class="label">Winrate</div><div class="value">${percent(s.winRate)}</div><div class="hint">${s.wins} winst · ${s.losses} verlies${s.flat ? ' · ' + s.flat + ' vlak' : ''}</div></div>
    </div>
  </section>
  ${items.length ? `<div class="overview-workspace">
    <section class="panel chart-panel"><div class="panel-head"><div><h2>P&L-verloop</h2><p>Gerealiseerd per handelsdag</p></div><span class="legend"><i></i> Totaal in USD</span></div>
      <div class="plot"><canvas id="chart" role="img" aria-label="Cumulatieve P&L per handelsdag. Eindresultaat ${cash(s.pnl, true)}."></canvas></div></section>
    <section class="panel"><div class="panel-head"><div><h2>Recente trades</h2><p>Laatst gesloten posities</p></div>
    <a class="text-btn" href="#journal">Dagjournaal ${icon('arrow', 16)}</a></div>
    ${tradeTable(items.slice(-5).reverse())}</section>
  </div><div class="metrics">
    ${tile('Verwachting per trade', cash(s.expectancy, true), 'Gemiddelde P&L per trade', tone(s.expectancy))}
    ${tile('Langste verliesreeks', number.format(s.losingStreak), 'Gesloten trades op rij')}
    ${tile('Gemiddelde winst', cash(s.averageWin, true), s.wins + ' winnende trades', 'positive')}
    ${tile('Gemiddeld verlies', cash(s.averageLoss), s.losses + ' verliezende trades', 'negative')}
  </div>` : empty()}`;
}

const latestMonth = (items) => items.reduce((latest, trade) => {
  const day = tradeDay(trade);
  return day > latest ? day : latest;
}, '').slice(0, 7) || today.slice(0, 7);

function calendar(items) {
  const activeMonth = calendarMonth || latestMonth(items);
  const { offsets, days } = monthGrid(activeMonth, items);
  const peak = Math.max(1, ...days.map(({ pnl }) => Math.abs(pnl)));

  return `<div class="calendar-host">
    <div class="calendar-toolbar"><div class="calendar-navigation">
      <button type="button" data-month-shift="-1" aria-label="Vorige maand">←</button>
      <strong>${monthName.format(new Date(activeMonth + '-01T00:00:00Z'))}</strong>
      <button type="button" data-month-shift="1" aria-label="Volgende maand">→</button>
      ${activeMonth !== today.slice(0, 7) ? '<button data-action="current-month">Deze maand</button>' : ''}
    </div></div>
    <div class="calendar-weekdays" aria-hidden="true"><span>ma</span><span>di</span><span>wo</span><span>do</span><span>vr</span><span>za</span><span>zo</span></div>
    <div class="calendar-grid">${'<div aria-hidden="true"></div>'.repeat(offsets)}${days.map(({ day, number, pnl, count }) => {
      const state = pnl > 0 ? 'profit' : pnl < 0 ? 'loss' : '';
      const detail = count ? cash(pnl, true) + ' · ' + count + ' trades' : 'Geen trades';
      return `<button type="button" class="calendar-day ${state} ${day === today ? 'today' : ''} ${day === calendarDay ? 'selected' : ''}" data-calendar-day="${day}" data-visible-month="${activeMonth}" aria-label="${date(day)} · ${detail}" aria-pressed="${day === calendarDay}" title="${detail}" style="--heat:${Math.abs(pnl) / peak}">
        <span class="calendar-date">${number}</span>${count ? `<span class="calendar-amount">${compact.format(pnl)}</span>` : ''}
      </button>`;
    }).join('')}</div>
    <div class="calendar-selection"><span>${calendarDay ? date(calendarDay) + ' geselecteerd' : 'Klik op een dag om de trades te bekijken'}</span>
    ${calendarDay ? '<button data-action="all-days">Alle dagen</button>' : ''}</div>
  </div>`;
}

function journal(items) {
  const matching = calendarDay ? items.filter((trade) => tradeDay(trade) === calendarDay) : items;
  const s = summary(matching);
  const length = Math.max(1, Math.ceil(matching.length / 30));
  page = Math.min(page, length);
  const recent = [...matching].reverse().slice((page - 1) * 30, page * 30);
  return `<div class="journal-layout">
    <section class="panel">
      <div class="panel-head"><div><h2>Handelskalender</h2><p>Gesloten trades · USD</p></div></div>
      <div class="journal-cards">
        <div><div class="label">Gerealiseerde P&L</div><div class="value ${tone(s.pnl)}">${cash(s.total ? s.pnl : null, true)}</div><div class="hint">${s.total} gesloten trades</div></div>
        <div><div class="label">Winrate</div><div class="value">${percent(s.winRate)}</div><div class="hint">Drawdown · ${cash(s.drawdown)}</div></div>
      </div>
      ${calendar(items)}
    </section>
    <section class="panel">
      <div class="panel-head"><div><h2>Accounttrades</h2><p>${calendarDay ? date(calendarDay) : 'Alle dagen'} · ${matching.length} gesloten</p></div>
      ${demo || !trades.length ? '' : `<button class="button secondary" data-action="backup">${icon('download', 16)} JSON-back-up</button>`}</div>
      ${matching.length ? tradeTable(recent, true) : '<div class="empty table-empty">Geen gesloten trades in deze selectie.</div>'}
      ${length > 1 ? `<div class="pagination"><button class="button secondary" data-action="prev" ${page === 1 ? 'disabled' : ''}>Vorige</button><span>${page} / ${length}</span><button class="button secondary" data-action="next" ${page === length ? 'disabled' : ''}>Volgende</button></div>` : ''}
    </section>
  </div>`;
}
function analysis(items) {
  if (!items.length) return empty();
  const s = summary(items);
  const long = summary(items.filter((t) => t.side === 'Long'));
  const short = summary(items.filter((t) => t.side === 'Short'));
  return `<div class="metrics">
    ${tile('Gemiddelde winst', cash(s.averageWin, true), s.wins + ' winnende trades', 'positive')}
    ${tile('Gemiddeld verlies', cash(s.averageLoss), s.losses + ' verliezende trades', 'negative')}
    ${tile('Long winrate', percent(long.winRate), long.total + ' longtrades')}
    ${tile('Short winrate', percent(short.winRate), short.total + ' shorttrades')}
  </div>
  <section class="panel">
    <div class="panel-head"><div><h2>Resultaat per weekdag</h2><p>Op basis van de sluitdatum · ${s.drawdown ? cash(s.drawdown) : cash(0)} maximale drawdown na gesloten trades</p></div></div>
    <div class="table-wrap"><table>
    <thead><tr><th>Weekdag</th><th class="num">Winst</th><th class="num">Verlies</th><th class="num">Vlak</th><th class="num">Winrate</th><th class="num">Long winrate</th><th class="num">Short winrate</th><th class="num">P&L</th></tr></thead><tbody>
    ${weekdayStats(items).map(({ name, all, long: l, short: sh }) => `<tr><th scope="row">${name}</th>
      <td class="num">${all.wins}</td><td class="num">${all.losses}</td><td class="num">${all.flat}</td>
      <td class="num">${percent(all.winRate)}</td><td class="num">${percent(l.winRate)} ${l.total ? `<small>(${l.total})</small>` : ''}</td>
      <td class="num">${percent(sh.winRate)} ${sh.total ? `<small>(${sh.total})</small>` : ''}</td>
      <td class="num ${tone(all.pnl)}">${all.total ? cash(all.pnl, true) : '—'}</td></tr>`).join('')}
    </tbody></table></div>
  </section>`;
}

let simInputs = { balance: 500000, horizon: 100 };
function simulation(items) {
  if (!items.length) return empty();
  const result = sim;
  const last = result?.bands.at(-1);
  return `<section class="panel simulation-panel">
    <div class="panel-head"><div><h2>Simuleer een reeks trades</h2><p>1.000 steekproeven uit de ${items.length} trades in deze selectie. Bedragen per trade blijven gelijk.</p></div></div>
    <form id="sim-form" class="sim-form">
      <label>Startsaldo (USD)<input name="balance" type="number" min="1" max="1000000000" required value="${simInputs.balance}"></label>
      <label>Aantal trades<input name="horizon" type="number" min="1" max="500" required value="${simInputs.horizon}"></label>
      <button class="button primary" type="submit">Simuleer</button>
    </form>
  </section>
  ${result ? `<div class="metrics">
    ${tile('Mediaan eindsaldo', cash(last[1]), 'P50')}
    ${tile('Eindsaldo P5 – P95', cash(last[0]) + ' – ' + cash(last[2]), 'Middelste 90% van de simulaties')}
    ${tile('Onder startsaldo', percent(result.belowStart), 'Aandeel van de simulaties')}
    ${tile('Max. drawdown', cash(result.drawdown), 'P95 · na gesloten trades')}
  </div>
  <section class="panel chart-panel"><div class="panel-head"><div><h2>Gesimuleerd saldo</h2><p>Mediaan en P5–P95 per trade</p></div><span class="legend"><i></i> USD</span></div>
    <canvas id="chart" role="img" aria-label="Gesimuleerde P5- tot P95-band met een mediaan eindsaldo van ${cash(last[1])}"></canvas></section>` : ''}
  <p class="footnote">Uitkomsten worden onafhankelijk getrokken. De simulatie gebruikt de P&L uit je bestand en modelleert geen intraday-drawdown of accountregels.</p>`;
}

function statusFor(items) {
  if (!items.length) return '';
  const count = items.filter((trade) => trade.net).length;
  return count === items.length ? 'P&L na kosten volgens bestand'
    : count === 0 ? 'P&L uit bestand · kosten niet apart verrekend'
    : 'Gemengde P&L · een deel van de trades bevat kosten';
}

function render() {
  const tab = currentTab();
  const items = selected();
  const title = tabs.find(([id]) => id === tab)[1];
  const description = {
    overview: introGreeting(intro) || 'Je trades en resultaat in één overzicht.',
    journal: 'Handelskalender en accounttrades.',
    finance: 'Gekochte accounts, kosten en payouts.',
    analysis: 'Bekijk hoe je long- en shorttrades per weekdag uitpakken.',
    simulation: 'Verken mogelijke saldopaden op basis van je eigen trade-uitkomsten.',
  }[tab];
  host.innerHTML = `<div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div><div class="shell">
    <aside class="desk-sidebar">
      <a class="brand" href="#overview" aria-label="Account Desk · Overzicht">${deskLogo}<div><strong>Account Desk</strong><span class="sub">Tradovate · TopstepX</span></div></a>
      <nav class="nav" aria-label="Dashboard"><span class="nav-group" aria-hidden="true">Trading</span>${tabs.map(([id, label, name]) => `<a href="#${id}" class="nav-link ${id === tab ? 'active' : ''}" aria-label="${label}" ${id === tab ? 'aria-current="page"' : ''}><span class="nav-icon">${icon(name, 18)}</span><span class="nav-label">${label}</span></a>`).join('')}</nav>
      ${themePicker()}
      <button type="button" class="intro-trigger" data-action="open-intro" title="Opening & achtergrond aanpassen" aria-label="Opening en achtergrond aanpassen">${icon('sparkle', 15)} <span>Opening &amp; achtergrond</span></button>
      <div class="sidebar-note">${icon('shield', 18)} <div><strong>Lokaal journaal</strong><small>Gegevens in deze browser</small></div></div>
    </aside>
    <main class="desk-main">
      <header class="heading"><div class="page-identity"><h1>${title}</h1><p class="page-meta">${description}</p></div><div class="top tools">${tab === 'finance' && (ledger.accounts.length || ledger.entries.length) ? `<button class="button secondary" data-action="backup">${icon('download', 16)} JSON-back-up</button>` : ''}<button class="button primary" data-action="import" ${!journalStore ? 'disabled' : ''}>${icon('upload', 17)} Importeer trades</button></div></header>
      <div id="notice" role="status" aria-live="polite"></div>
      ${demo && tab !== 'finance' ? '<div class="demo-banner"><span>Je bekijkt fictieve trades.</span><button class="text-btn" data-action="close-demo">Sluit voorbeeld</button></div>' : ''}
      ${tab !== 'finance' && source().length ? filterBar() : ''}
      ${tab === 'finance' ? financeView(ledger, financeAccount, Boolean(journalStore)) : ({ overview, journal, analysis, simulation })[tab](items)}
      ${tab !== 'finance' && items.length ? `<footer>${statusFor(items)}<span>${displayTime(items[0].exitTime).slice(0, 10)} — ${displayTime(items.at(-1).exitTime).slice(0, 10)}</span></footer>` : ''}
    </main>
  </div>
  <dialog id="import-dialog" aria-labelledby="import-title">
    <div class="dialog-top"><h2 id="import-title">Importeer trades</h2><button class="icon-btn" data-action="close-dialog" aria-label="Sluiten">${icon('close')}</button></div>
    <label class="account-field">Platform<select id="import-platform"><option value="tradovate">Tradovate</option><option value="topstepx">TopstepX</option></select></label>
    <p><span id="import-hint">${importHints[importPlatform]}</span> Controleer het resultaat voor je trades toevoegt.</p>
    <label class="account-field">Accountnaam (optioneel)<input id="import-account" maxlength="80" list="known-import-accounts" placeholder="Bijv. Sim of Evaluatie"><small>Gebruik dezelfde naam bij overlappende exports van dit account.</small></label>
    <label id="drop-zone" class="drop-zone">${icon('upload', 25)}<strong>Kies een bestand of sleep het hierheen</strong><small>CSV, JSON, XLSX of XLS · max. 10 MB</small>
      <input id="file-input" type="file" accept=".csv,.json,.xlsx,.xls"></label>
    <datalist id="known-import-accounts">${[...new Set(ledger.accounts.map((account) => account.name))].map((name) => `<option value="${escape(name)}"></option>`).join('')}</datalist>
    <div id="file-report" role="status" aria-live="polite"></div>
    <div class="dialog-buttons"><button class="button secondary" data-action="close-dialog">Annuleer</button><button class="button primary" data-action="commit-import" disabled>Voeg trades toe</button></div>
  </dialog>
  <dialog id="note-dialog" aria-labelledby="note-title">
    <form id="note-form"><div class="dialog-top"><h2 id="note-title">Trade-notitie</h2><button type="button" class="icon-btn" data-action="close-note" aria-label="Sluiten">${icon('close')}</button></div>
      <label for="note-text">Wat wil je onthouden over deze trade?</label><textarea id="note-text" name="note" rows="5" maxlength="2000"></textarea>
      <p id="note-error" role="status"></p><div class="dialog-buttons"><button type="button" class="button secondary" data-action="close-note">Annuleer</button><button class="button primary">Sla notitie op</button></div>
    </form>
  </dialog>
  <dialog id="finance-dialog" aria-labelledby="finance-title"></dialog>
  <dialog id="intro-dialog" aria-labelledby="intro-title"></dialog>`;

  if (loading) announce('Lokale database wordt geopend…');
  if (storageWarning) announce(storageWarning, true);
  if (pendingCountUp && !introOverlayActive && tab === 'overview' && items.length) animateHeroNumbers();
  host.querySelector('#intro-dialog')?.addEventListener('close', () => {
    if (!introPreviewing) {
      introDraft = null;
      applyBackdrop(intro);
    }
  });
  chartObserver?.disconnect();
  const canvas = host.querySelector('#chart');
  if (canvas) {
    const graph = tab === 'overview'
      ? (() => {
        const points = equityByDay(items);
        return { values: [0, ...points.map((point) => point.value)], labels: ['', ...points.map((point) => date(point.day))] };
      })()
      : { values: sim.bands.map((band) => band[1]), range: sim.bands, labels: sim.bands.map((_, i) => String(i)) };
    chartObserver = new ResizeObserver(() => draw(canvas, graph));
    chartObserver.observe(canvas);
  }
  wireDrop();
}

function draw(canvas, { values, range, labels }) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const dpr = devicePixelRatio || 1;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const bounds = range?.flat() ?? values;
  const min = Math.min(...bounds);
  const max = Math.max(...bounds);
  const padding = (max - min || Math.max(10, Math.abs(min) * 0.0005)) * 0.13;
  const low = min - padding;
  const high = max + padding;
  const left = width > 480 ? 84 : 63;
  const right = width - 18;
  const bottom = height - 31;
  const top = 14;
  const x = (i) => left + i * (right - left) / Math.max(1, values.length - 1);
  const y = (v) => bottom - (v - low) * (bottom - top) / (high - low);

  const colors = getComputedStyle(canvas);
  const accent = colors.getPropertyValue('--accent').trim();
  const line = range ? accent : colors.getPropertyValue(values.at(-1) < 0 ? '--red' : '--positive').trim();
  ctx.font = '12px Archivo, system-ui, sans-serif';
  ctx.textAlign = 'right';
  const axisMoney = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'USD', maximumFractionDigits: max - min < 5 ? 2 : 0 });
  for (let i = 0; i <= 4; i += 1) {
    const v = low + (high - low) * i / 4;
    ctx.strokeStyle = colors.getPropertyValue('--border-strong').trim();
    ctx.fillStyle = colors.getPropertyValue('--muted').trim();
    ctx.beginPath();
    ctx.moveTo(left, y(v));
    ctx.lineTo(right, y(v));
    ctx.stroke();
    ctx.fillText(axisMoney.format(v), left - 12, y(v) + 4);
  }
  const ticks = Math.min(width > 590 ? 7 : 4, labels.length);
  for (let i = 0; i < ticks; i += 1) {
    const index = Math.round(i * (labels.length - 1) / Math.max(1, ticks - 1));
    ctx.textAlign = i === ticks - 1 ? 'right' : i === 0 ? 'left' : 'center';
    ctx.fillText(labels[index], x(index), height - 8);
  }

  if (range) {
    ctx.beginPath();
    range.forEach(([lower], i) => i === 0 ? ctx.moveTo(x(i), y(lower)) : ctx.lineTo(x(i), y(lower)));
    for (let i = range.length - 1; i >= 0; i -= 1) ctx.lineTo(x(i), y(range[i][2]));
    ctx.closePath();
    ctx.fillStyle = accent + '27';
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(left, y(0));
    values.forEach((value, i) => ctx.lineTo(x(i), y(value)));
    ctx.lineTo(right, y(0));
    ctx.closePath();
    const fill = ctx.createLinearGradient(0, top, 0, bottom);
    fill.addColorStop(0, line + '34');
    fill.addColorStop(1, line + '06');
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.beginPath();
  values.forEach((value, i) => i === 0 ? ctx.moveTo(x(i), y(value)) : ctx.lineTo(x(i), y(value)));
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = line;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(right, y(values.at(-1)), 4, 0, Math.PI * 2);
  ctx.fillStyle = line;
  ctx.fill();
}

function wireDrop() {
  const zone = host.querySelector('#drop-zone');
  for (const type of ['dragenter', 'dragover']) zone.addEventListener(type, (event) => {
    event.preventDefault();
    zone.classList.add('dragging');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragging'));
  zone.addEventListener('drop', (event) => {
    event.preventDefault();
    zone.classList.remove('dragging');
    if (event.dataTransfer.files[0]) previewImport(event.dataTransfer.files[0]);
  });
}

let previewVersion = 0;
async function previewImport(file) {
  const version = ++previewVersion;
  importFile = file;
  stagedImport = null;
  stagedLedger = null;
  const report = host.querySelector('#file-report');
  const button = host.querySelector('[data-action="commit-import"]');
  button.disabled = true;
  report.textContent = 'Bezig met lezen…';
  try {
    const account = host.querySelector('#import-account').value.trim();
    const parsed = await readTrades(file, account, importPlatform);
    if (version !== previewVersion || !report.isConnected) return;
    const merged = mergeTrades(trades, parsed.trades);
    const finance = parsed.ledger ? mergeFinance(ledger, parsed.ledger) : null;
    stagedImport = parsed.trades;
    stagedLedger = parsed.ledger;
    const unknown = parsed.trades.filter((trade) => trade.side === 'Onbekend').length;
    report.innerHTML = `<strong>${escape(file.name)}</strong><p>${merged.added} nieuw · ${merged.duplicates} dubbel · ${parsed.rejected} overgeslagen</p>
      ${finance ? `<p>Accounts en boekingen · ${finance.added} nieuw · ${finance.duplicates} dubbel</p>` : ''}
      ${unknown ? `<p>${unknown} met onbekende richting. Ze tellen mee voor het totaal.</p>` : ''}
      ${parsed.errors.length ? `<ul>${parsed.errors.map((error) => `<li>${escape(error)}</li>`).join('')}</ul>` : ''}`;
    button.disabled = merged.added === 0 && !finance?.added;
  } catch (error) {
    if (version === previewVersion && report.isConnected) report.textContent = error.message;
  }
}

function sample() {
  const outcomes = [82, -41, 106, 57, -84, 125, -55, 62, 114, -112, -94, 135, 80, -28, 173, 64, -69, 92, 48, 132, -78, 64, -53, 144, 71, -98, 102, 74, -64, 148];
  return outcomes.map((pnl, i) => {
    const day = new Date(Date.UTC(2026, 8, 7 + i % 20 + 2 * Math.floor((i % 20) / 5))).toISOString().slice(0, 10);
    return {
      account: 'Voorbeeld', symbol: i % 3 === 0 ? 'MESU6' : 'MNQU6', quantity: i % 4 === 0 ? 2 : 1,
      side: i % 3 === 1 ? 'Short' : 'Long', pnl,
      entryTime: day + 'T09:32:00.000Z', exitTime: day + (i < 20 ? 'T10:06:00.000Z' : 'T14:41:00.000Z'),
      entryPrice: null, exitPrice: null, buyFillId: '', sellFillId: '', net: false, note: '',
    };
  });
}

function updateFilters(next) {
  filters = next;
  page = 1;
  sim = null;
  render();
}

function downloadBackup() {
  const url = URL.createObjectURL(new Blob([backupData(trades, ledger)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'trade-journal-backup.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

host.addEventListener('input', (event) => {
  const target = event.target;
  if (!target.closest('#intro-form') || !introDraft) return;
  if (target.name === 'kicker') introDraft.kicker = target.value.slice(0, 60);
  if (target.name === 'title') introDraft.title = target.value.slice(0, 60);
  if (target.id === 'intro-color-picker') {
    introDraft.backgroundColor = normalizeHexColor(target.value);
    const hexInput = host.querySelector('#intro-color-hex');
    if (hexInput) hexInput.value = introDraft.backgroundColor;
    host.querySelectorAll('[data-intro-color]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.introColor === introDraft.backgroundColor)));
    applyBackdrop(introDraft);
  }
  if (target.id === 'intro-color-hex') {
    const raw = target.value.trim();
    if (!raw) {
      introDraft.backgroundColor = '';
      const picker = host.querySelector('#intro-color-picker');
      if (picker) picker.value = themeBgColor();
      host.querySelectorAll('[data-intro-color]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.introColor === '')));
      applyBackdrop(introDraft);
    } else {
      const normalized = normalizeHexColor(raw);
      if (normalized) {
        introDraft.backgroundColor = normalized;
        const picker = host.querySelector('#intro-color-picker');
        if (picker) picker.value = normalized;
        host.querySelectorAll('[data-intro-color]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.introColor === normalized)));
        applyBackdrop(introDraft);
      }
    }
  }
  if (target.name === 'photoOpacity') {
    introDraft.photoOpacity = Math.round(Math.min(100, Math.max(10, Number(target.value) || 55))) / 100;
    const label = host.querySelector('#intro-opacity-label');
    if (label) label.textContent = Math.round(introDraft.photoOpacity * 100) + '%';
    applyBackdrop(introDraft);
  }
});

host.addEventListener('change', async (event) => {
  const target = event.target;
  if (target.closest('#intro-form') && introDraft) {
    if (target.name === 'enabled') introDraft.enabled = target.checked;
    if (target.name === 'photoOnIntro') introDraft.photoOnIntro = target.checked;
    if (target.id === 'intro-photo-input' && target.files?.[0]) {
      const errorBox = host.querySelector('#intro-error');
      if (errorBox) errorBox.textContent = 'Foto verwerken…';
      try {
        introDraft.photo = await compressPhotoFile(target.files[0]);
        introDraft.photoFit = 'cover';
        refreshIntroDialog();
      } catch (error) {
        if (errorBox) errorBox.textContent = error.message || 'Foto kon niet worden geladen.';
      }
    }
    return;
  }
  if (target.closest('#filters')) {
    const name = target.name;
    updateFilters(Object.fromEntries(new FormData(target.form)));
    host.querySelector('[name="' + name + '"]')?.focus({ preventScroll: true });
  }
  if (target.id === 'finance-account-filter') {
    financeAccount = target.value;
    render();
    host.querySelector('#finance-account-filter')?.focus({ preventScroll: true });
  }
  if (target.id === 'file-input' && target.files[0]) previewImport(target.files[0]);
  if (target.id === 'import-account' && importFile) previewImport(importFile);
  if (target.id === 'import-platform') {
    importPlatform = importHints[target.value] ? target.value : 'tradovate';
    try { localStorage.setItem('trade-journal-import-platform', importPlatform); } catch { /* Optional preference. */ }
    host.querySelector('#import-hint').innerHTML = importHints[importPlatform];
    if (importFile) previewImport(importFile);
  }
});

host.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (event.target.id === 'sim-form') {
    const data = new FormData(event.target);
    simInputs = { balance: Number(data.get('balance')), horizon: Number(data.get('horizon')) };
    sim = monteCarlo(selected(), simInputs);
    render();
  }
  if (event.target.id === 'finance-form') {
    const form = event.target;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await saveFinanceForm(journalStore, form);
      ledger = await journalStore.finance();
      render();
      announce('Opgeslagen in de lokale database.');
      host.querySelector(`[data-finance-kind="${form.dataset.kind}"]`)?.focus({ preventScroll: true });
    } catch (error) {
      form.querySelector('#finance-error').textContent = error.message || 'Opslaan is mislukt.';
      button.disabled = false;
    }
  }
  if (event.target.id === 'intro-form' && introDraft) {
    const form = event.target;
    const hexInput = form.querySelector('#intro-color-hex');
    const rawHex = hexInput?.value.trim() ?? '';
    if (rawHex && !normalizeHexColor(rawHex)) {
      form.querySelector('#intro-error').textContent = 'Gebruik een geldige hex-kleur zoals #060A13 of laat het veld leeg.';
      return;
    }
    const nextConfig = normalizeIntro({
      ...introDraft,
      backgroundColor: rawHex ? normalizeHexColor(rawHex) : '',
    });
    const saved = saveIntro(nextConfig);
    if (!saved.ok) {
      form.querySelector('#intro-error').textContent = saved.error;
      return;
    }
    intro = saved.config;
    introDraft = null;
    applyBackdrop(intro);
    host.querySelector('#intro-dialog')?.close();
    render();
    announce('Opening en achtergrond opgeslagen.');
    return;
  }
  if (event.target.id === 'note-form') {
    const form = event.target;
    const note = new FormData(form).get('note').trim();
    const button = form.querySelector('button.primary');
    button.disabled = true;
    try {
      if (!await journalStore.note(noteKey, note)) throw new Error('Trade niet gevonden.');
      [trades, ledger] = await Promise.all([journalStore.list(), journalStore.finance()]);
      render();
      announce('Notitie opgeslagen.');
    } catch {
      form.querySelector('#note-error').textContent = 'Notitie kon niet lokaal worden opgeslagen.';
      button.disabled = false;
    }
  }
});

host.addEventListener('click', async (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const dialog = host.querySelector('#import-dialog');
  if (button.dataset.themeChoice) {
    setTheme(button.dataset.themeChoice);
    try { localStorage.setItem('account-desk-theme', theme); } catch { /* Optional display preference. */ }
    render();
    host.querySelector('[data-theme-choice="' + theme + '"]')?.focus({ preventScroll: true });
    return;
  }
  if (button.hasAttribute('data-intro-fit') && introDraft) {
    introDraft.photoFit = button.dataset.introFit === 'contain' ? 'contain' : 'cover';
    host.querySelectorAll('[data-intro-fit]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.introFit === introDraft.photoFit)));
    applyBackdrop(introDraft);
    return;
  }
  if (button.hasAttribute('data-intro-color') && introDraft) {
    introDraft.backgroundColor = normalizeHexColor(button.dataset.introColor);
    const picker = host.querySelector('#intro-color-picker');
    const hexInput = host.querySelector('#intro-color-hex');
    if (picker) picker.value = introDraft.backgroundColor || themeBgColor();
    if (hexInput) hexInput.value = introDraft.backgroundColor;
    host.querySelectorAll('[data-intro-color]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.introColor === introDraft.backgroundColor)));
    applyBackdrop(introDraft);
    return;
  }
  if (button.dataset.monthShift) {
    calendarMonth = shiftMonth(calendarMonth || latestMonth(selected()), Number(button.dataset.monthShift));
    calendarDay = '';
    page = 1;
    render();
    host.querySelector('[data-month-shift="' + button.dataset.monthShift + '"]')?.focus({ preventScroll: true });
    return;
  }
  if (button.dataset.calendarDay) {
    calendarMonth = button.dataset.visibleMonth;
    calendarDay = calendarDay === button.dataset.calendarDay ? '' : button.dataset.calendarDay;
    page = 1;
    render();
    host.querySelector('[data-calendar-day="' + button.dataset.calendarDay + '"]')?.focus({ preventScroll: true });
    return;
  }
  if (button.dataset.financeKind) {
    const { financeKind, financeId } = button.dataset;
    const records = financeKind === 'account' ? ledger.accounts : ledger.entries;
    const record = records.find(({ id }) => id === financeId);
    const financeDialog = host.querySelector('#finance-dialog');
    financeDialog.innerHTML = financeForm(financeKind, record, ledger.accounts, financeAccount, today);
    financeDialog.showModal();
    return;
  }
  if (button.hasAttribute('data-note')) {
    noteKey = button.dataset.note;
    host.querySelector('#note-text').value = trades.find((trade) => tradeKey(trade) === noteKey)?.note ?? '';
    host.querySelector('#note-error').textContent = '';
    host.querySelector('#note-dialog').showModal();
  }
  switch (button.dataset.action) {
    case 'import':
      importFile = null;
      stagedImport = null;
      stagedLedger = null;
      previewVersion += 1;
      dialog.querySelector('#file-input').value = '';
      dialog.querySelector('#import-account').value = '';
      dialog.querySelector('#import-platform').value = importPlatform;
      dialog.querySelector('#import-hint').innerHTML = importHints[importPlatform];
      dialog.querySelector('#file-report').textContent = '';
      dialog.querySelector('[data-action="commit-import"]').disabled = true;
      dialog.showModal();
      break;
    case 'close-dialog': dialog.close(); break;
    case 'close-finance': host.querySelector('#finance-dialog').close(); break;
    case 'close-note': host.querySelector('#note-dialog').close(); break;
    case 'open-intro': openIntroDialog(); break;
    case 'close-intro': host.querySelector('#intro-dialog')?.close(); break;
    case 'use-template-photo':
      if (introDraft) {
        introDraft.photo = templatePhotoToken;
        introDraft.photoFit = 'contain';
        if (!introDraft.backgroundColor) introDraft.backgroundColor = '#000000';
        refreshIntroDialog();
      }
      break;
    case 'remove-intro-photo':
      if (introDraft) {
        introDraft.photo = '';
        refreshIntroDialog();
      }
      break;
    case 'reset-intro':
      introDraft = normalizeIntro(defaultIntro);
      refreshIntroDialog();
      break;
    case 'preview-intro': {
      if (!introDraft) break;
      const previewConfig = normalizeIntro(introDraft);
      introPreviewing = true;
      host.querySelector('#intro-dialog')?.close();
      applyBackdrop(previewConfig);
      playIntro(previewConfig, {
        force: true,
        onFinished: () => {
          setTimeout(() => {
            if (!introPreviewing) return;
            introPreviewing = false;
            openIntroDialog(previewConfig);
          }, 1150);
        },
      });
      break;
    }
    case 'commit-import': {
      if (!journalStore || !stagedImport) break;
      button.disabled = true;
      try {
        const merged = await journalStore.add(stagedImport, stagedLedger);
        if (stagedLedger) ledger = await journalStore.finance();
        trades = merged.trades;
        demo = false;
        calendarDay = '';
        calendarMonth = '';
        updateFilters(defaultFilters());
        const financeMessage = stagedLedger ? ' ' + merged.financeAdded + ' accounts en boekingen toegevoegd. ' + merged.financeDuplicates + ' dubbel.' : '';
        announce(merged.added + ' trades toegevoegd. ' + merged.duplicates + ' dubbele trades overgeslagen.' + financeMessage);
      } catch {
        dialog.querySelector('#file-report').textContent = 'Opslaan is mislukt. Controleer de toegang tot de lokale database.';
        button.disabled = false;
      }
      break;
    }
    case 'today-journal':
      calendarMonth = today.slice(0, 7);
      calendarDay = today;
      location.hash = 'journal';
      break;
    case 'current-month':
      calendarMonth = today.slice(0, 7);
      calendarDay = '';
      page = 1;
      render();
      break;
    case 'all-days':
      calendarDay = '';
      page = 1;
      render();
      break;
    case 'demo':
      calendarDay = '';
      calendarMonth = '';
      demoTrades = sample();
      demo = true;
      updateFilters(defaultFilters());
      break;
    case 'close-demo':
      calendarDay = '';
      calendarMonth = '';
      demo = false;
      updateFilters(defaultFilters());
      break;
    case 'reset-filters': updateFilters(defaultFilters()); break;
    case 'backup': downloadBackup(); break;
    case 'prev': page -= 1; render(); break;
    case 'next': page += 1; render(); break;
  }
});

window.addEventListener('hashchange', () => { page = 1; render(); });
async function loadJournal() {
  try {
    journalStore = await connectJournal(() => announce('Sluit andere tabbladen met dit dashboard om de lokale database bij te werken.', true));
    let legacy = null;
    try {
      if (!localStorage.getItem('trade-journal-idb-migrated')) legacy = localStorage.getItem(storageKey);
    } catch { /* A browser may disable access to the previous store. */ }
    if (legacy) {
      try {
        const parsed = JSON.parse(legacy);
        if (!Array.isArray(parsed)) throw new Error('Onbekend formaat');
        await journalStore.add(parsed);
        try { localStorage.setItem('trade-journal-idb-migrated', '1'); } catch { /* Reimport is idempotent. */ }
      } catch {
        storageWarning = 'Bestaande gegevens konden niet naar de database worden overgezet.';
      }
    }
    [trades, ledger] = await Promise.all([journalStore.list(), journalStore.finance()]);
  } catch {
    journalStore = null;
    storageWarning = 'Lokale database niet beschikbaar. Open het dashboard via localhost in een gewone browser.';
  } finally {
    loading = false;
    render();
  }
}

render();
playIntro(intro);
void loadJournal();
