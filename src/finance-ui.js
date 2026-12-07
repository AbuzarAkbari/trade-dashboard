import { accountStatuses, costCategories, currencies, parseAmount, payoutStatuses, phases, totalsByCurrency } from './finance.js';

export const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

const date = (value) => value.split('-').reverse().join('-');
const money = (cents, currency) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency }).format(cents / 100);
const sign = (value) => value < 0 ? 'negative' : value > 0 ? 'positive' : '';
const amountField = (cents) => cents ? (cents / 100).toFixed(2).replace('.', ',') : '';
const options = (values, selected) => values.map(([value, name]) =>
  `<option value="${escape(value)}"${value === selected ? ' selected' : ''}>${escape(name)}</option>`).join('');
const choices = (values, current) => options(values.map((value) => [value, value]), current);
const sortedAccounts = (accounts) => [...accounts].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
const accountLabel = (record) => record.name + (record.firm ? ' · ' + record.firm : '');
const accountOptions = (accounts, active, emptyLabel) => options([
  ['', emptyLabel], ...sortedAccounts(accounts).map((account) => [account.id, accountLabel(account)]),
], active);

function amountList(totals, field, tone = () => '') {
  return totals.length ? totals.map((row) =>
    `<span class="finance-amount ${tone(row[field])}">${money(row[field], row.currency)}</span>`).join('') : '—';
}

function entryList(ledger, entries, type, enabled) {
  const title = type === 'cost' ? 'Kosten' : 'Payouts';
  const emptyLabel = type === 'cost' ? 'Nog geen kosten in dit overzicht.' : 'Nog geen payouts in dit overzicht.';
  const names = new Map(ledger.accounts.map((account) => [account.id, account.name]));
  const rows = entries.filter((entry) => entry.type === type).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const isPayout = type === 'payout';
  return `<section class="panel finance-panel">
    <div class="panel-head"><div><h2>${title}</h2><p>${isPayout ? 'Aangevraagd, ontvangen of afgewezen' : 'Aankopen, resets en overige kosten'}</p></div>
      <button class="button secondary" data-finance-kind="${type}" ${!enabled || (isPayout && !ledger.accounts.length) ? 'disabled' : ''}>${isPayout ? 'Payout toevoegen' : 'Kosten toevoegen'}</button>
    </div>
    ${rows.length ? `<div class="table-wrap"><table class="finance-table">
      <thead><tr><th>Datum</th><th>Account</th><th>${isPayout ? 'Status' : 'Categorie'}</th><th class="num">Bedrag</th><th>Notitie</th><th><span class="sr-only">Bewerken</span></th></tr></thead>
      <tbody>${rows.map((entry) => `<tr><td>${date(entry.date)}</td><td>${escape(names.get(entry.accountId) || 'Algemeen')}</td>
      <td><span class="side ${entry.status === 'Ontvangen' ? 'long' : entry.status === 'Afgewezen' ? 'short' : ''}">${escape(entry.status ?? entry.category)}</span></td>
      <td class="num"><strong>${money(entry.amountCents, entry.currency)}</strong></td><td class="finance-memo">${escape(entry.note || '—')}</td>
      <td class="num"><button class="text-btn" data-finance-kind="${type}" data-finance-id="${entry.id}" aria-label="${isPayout ? 'Payout' : 'Kostenpost'} bewerken">Bewerk</button></td></tr>`).join('')}</tbody>
    </table></div>` : `<p class="finance-empty">${isPayout && !ledger.accounts.length ? 'Voeg eerst een account toe om een payout te boeken.' : emptyLabel}</p>`}
  </section>`;
}

export function financeView(ledger, activeAccount, enabled) {
  const visibleAccounts = sortedAccounts(ledger.accounts).filter((account) => !activeAccount || account.id === activeAccount);
  const visibleEntries = ledger.entries.filter((entry) => !activeAccount || entry.accountId === activeAccount);
  const totals = totalsByCurrency(visibleEntries);

  return `${ledger.accounts.length ? `<label class="finance-filter">Account
    <select id="finance-account-filter">${accountOptions(ledger.accounts, activeAccount, 'Alle accounts')}</select>
  </label>` : ''}
  <div class="metrics">
    <article class="metric"><div>Accounts</div><strong>${visibleAccounts.length}</strong><small>${visibleAccounts.filter(({ status }) => status === 'Actief').length} actief</small></article>
    <article class="metric"><div>Totale kosten</div><strong>${amountList(totals, 'cost')}</strong></article>
    <article class="metric"><div>Ontvangen payouts</div><strong>${amountList(totals, 'received', sign)}</strong>
      ${totals.some((row) => row.pending > 0) ? `<small>Aangevraagd ${amountList(totals.filter((row) => row.pending > 0), 'pending')}</small>` : ''}</article>
    <article class="metric"><div>Netto cashresultaat</div><strong>${amountList(totals, 'net', sign)}</strong><small>Ontvangen payouts min kosten</small></article>
  </div>
  <section class="panel">
    <div class="panel-head"><div><h2>Gekochte accounts</h2><p>Propfirm, aankoopdatum, fase en status</p></div>
      <button class="button primary" data-finance-kind="account" ${enabled ? '' : 'disabled'}>Account toevoegen</button>
    </div>
    ${visibleAccounts.length ? `<div class="table-wrap"><table class="finance-table">
      <thead><tr><th>Account</th><th>Propfirm</th><th>Aankoopdatum</th><th>Fase</th><th>Status</th><th><span class="sr-only">Bewerken</span></th></tr></thead>
      <tbody>${visibleAccounts.map((account) => `<tr><td><strong>${escape(account.name)}</strong></td><td>${escape(account.firm || '—')}</td>
        <td>${date(account.purchasedOn)}</td><td>${escape(account.phase)}</td>
        <td><span class="side ${account.status === 'Actief' ? 'long' : account.status === 'Verloren' ? 'short' : ''}">${escape(account.status)}</span></td>
        <td class="num"><button class="text-btn" data-finance-kind="account" data-finance-id="${account.id}" aria-label="Account bewerken">Bewerk</button></td></tr>`).join('')}</tbody>
    </table></div>` : '<p class="finance-empty">Voeg een account toe. Je kunt de aankoopprijs meteen als kosten boeken.</p>'}
  </section>
  ${entryList(ledger, visibleEntries, 'cost', enabled)}
  ${entryList(ledger, visibleEntries, 'payout', enabled)}`;
}

export function financeForm(kind, record, accounts, active, today) {
  const accountForm = kind === 'account';
  const isPayout = kind === 'payout';
  const label = accountForm ? 'Account' : isPayout ? 'Payout' : 'Kostenpost';
  return `<form id="finance-form" data-kind="${kind}" data-id="${record?.id ?? ''}">
    <div class="dialog-top"><h2 id="finance-title">${label} ${record ? 'bewerken' : 'toevoegen'}</h2><button type="button" class="icon-btn finance-close" data-action="close-finance" aria-label="Sluiten">×</button></div>
    <div class="finance-fields">
      ${accountForm ? `
        <label>Accountnaam<input name="name" maxlength="80" required value="${escape(record?.name)}"></label>
        <label>Propfirm <small>(optioneel)</small><input name="firm" maxlength="80" value="${escape(record?.firm)}"></label>
        <label>Aankoopdatum<input type="date" name="purchasedOn" required value="${record?.purchasedOn ?? today}"></label>
        <label>Fase<select name="phase">${choices(phases, record?.phase)}</select></label>
        <label>Status<select name="status">${choices(accountStatuses, record?.status)}</select></label>
        ${record ? '' : `<label>Aankoopprijs <small>(optioneel)</small><input name="purchaseAmount" inputmode="decimal" maxlength="11" placeholder="149,95"></label>
        <label>Valuta aankoop<select name="purchaseCurrency">${choices(currencies, 'USD')}</select></label>`}
      ` : `
        <label>Account<select name="accountId" ${isPayout ? 'required' : ''}>${accountOptions(accounts, record?.accountId ?? active, isPayout ? 'Kies een account' : 'Algemeen')}</select></label>
        <label>Datum<input type="date" name="date" required value="${record?.date ?? today}"></label>
        <label>${isPayout ? 'Status' : 'Categorie'}<select name="${isPayout ? 'status' : 'category'}">${choices(isPayout ? payoutStatuses : costCategories, isPayout ? record?.status : record?.category)}</select></label>
        <label>Bedrag<input name="amount" inputmode="decimal" maxlength="11" placeholder="149,95" required value="${amountField(record?.amountCents)}"></label>
        <label>Valuta<select name="currency">${choices(currencies, record?.currency ?? 'USD')}</select></label>
        <label class="finance-note">Notitie <small>(optioneel)</small><textarea name="note" rows="2" maxlength="400">${escape(record?.note)}</textarea></label>
      `}
    </div>
    <p id="finance-error" role="status"></p>
    <div class="dialog-buttons"><button type="button" class="button secondary" data-action="close-finance">Annuleer</button><button type="submit" class="button primary">Opslaan</button></div>
  </form>`;
}

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

export async function saveFinanceForm(store, form) {
  const values = Object.fromEntries(new FormData(form));
  const id = form.dataset.id || newId();
  if (form.dataset.kind === 'account') {
    const { purchaseAmount, purchaseCurrency, ...account } = values;
    const purchase = purchaseAmount?.trim() ? { id: newId(), amountCents: parseAmount(purchaseAmount), currency: purchaseCurrency } : null;
    await store.saveAccount({ ...account, id }, purchase);
  } else {
    const { amount, ...entry } = values;
    await store.saveEntry({ ...entry, id, type: form.dataset.kind, amountCents: parseAmount(amount) });
  }
}
