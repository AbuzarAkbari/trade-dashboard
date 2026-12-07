export const currencies = ['USD', 'EUR', 'GBP'];
export const phases = ['Evaluatie', 'Funded', 'Live', 'Persoonlijk'];
export const accountStatuses = ['Actief', 'Gesloten', 'Verloren'];
export const costCategories = ['Aankoop', 'Resets', 'Activatie', 'Abonnement', 'Platform & data', 'Payoutkosten', 'Overig'];
export const payoutStatuses = ['Aangevraagd', 'Ontvangen', 'Afgewezen'];

export const emptyFinance = () => ({ accounts: [], entries: [] });

const text = (value, limit) => String(value ?? '').trim().slice(0, limit);
const validId = (id) => typeof id === 'string' && /^[a-z0-9-]{1,80}$/i.test(id);

function choice(value, options, field) {
  if (!options.includes(value)) throw new Error('Controleer ' + field + '.');
  return value;
}

function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Kies een geldige datum.');
  const stamp = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(+stamp) || stamp.toISOString().slice(0, 10) !== value) throw new Error('Kies een geldige datum.');
  return value;
}

export function parseAmount(value) {
  const match = String(value ?? '').trim().match(/^(\d{1,8})(?:[.,](\d{1,2}))?$/);
  if (!match) throw new Error('Vul een bedrag in met maximaal twee decimalen, bijvoorbeeld 149,95.');
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  if (!cents) throw new Error('Het bedrag moet groter zijn dan nul.');
  return cents;
}

export function normalizeAccount(record) {
  const name = text(record?.name, 80);
  if (!validId(record?.id) || !name) throw new Error('Vul een accountnaam in.');
  return {
    id: record.id,
    name,
    firm: text(record.firm, 80),
    phase: choice(record.phase, phases, 'de accountfase'),
    status: choice(record.status, accountStatuses, 'de accountstatus'),
    purchasedOn: date(record.purchasedOn),
  };
}

export function normalizeEntry(record) {
  if (!validId(record?.id) || (record.accountId && !validId(record.accountId))
    || !Number.isSafeInteger(record.amountCents) || record.amountCents < 1 || record.amountCents > 9999999999) {
    throw new Error('Controleer het bedrag en de accountkoppeling.');
  }
  const type = choice(record.type, ['cost', 'payout'], 'het type');
  if (type === 'payout' && !record.accountId) throw new Error('Kies het account waarop deze payout hoort.');
  return {
    id: record.id,
    accountId: record.accountId || '',
    type,
    date: date(record.date),
    currency: choice(record.currency, currencies, 'de valuta'),
    amountCents: record.amountCents,
    note: text(record.note, 400),
    ...(type === 'cost'
      ? { category: choice(record.category, costCategories, 'de kostencategorie') }
      : { status: choice(record.status, payoutStatuses, 'de payoutstatus') }),
  };
}

export function readFinance(value) {
  if (!Array.isArray(value?.accounts) || !Array.isArray(value?.entries)) {
    throw new Error('De back-up bevat geen geldig accountoverzicht.');
  }
  const accounts = value.accounts.map(normalizeAccount);
  const entries = value.entries.map(normalizeEntry);
  const ids = new Set(accounts.map((account) => account.id));
  if (entries.some((entry) => entry.accountId && !ids.has(entry.accountId))) {
    throw new Error('De back-up bevat een boeking waarvan het account ontbreekt.');
  }
  return { accounts, entries };
}

export function mergeFinance(existing, incoming) {
  const additions = {};
  for (const type of ['accounts', 'entries']) {
    const seen = new Set(existing[type].map(({ id }) => id));
    additions[type] = incoming[type].filter(({ id }) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }
  return {
    additions,
    added: additions.accounts.length + additions.entries.length,
    duplicates: incoming.accounts.length + incoming.entries.length - additions.accounts.length - additions.entries.length,
  };
}

export function totalsByCurrency(entries) {
  const totals = new Map();
  for (const entry of entries) {
    const { currency, amountCents } = entry;
    if (!totals.has(currency)) totals.set(currency, { currency, cost: 0, received: 0, pending: 0, net: 0 });
    const row = totals.get(currency);
    if (entry.type === 'cost') row.cost += amountCents;
    else if (entry.status === 'Ontvangen') row.received += amountCents;
    else if (entry.status === 'Aangevraagd') row.pending += amountCents;
    row.net = row.received - row.cost;
  }
  return [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}
