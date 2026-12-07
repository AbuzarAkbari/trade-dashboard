import { read, SSF, utils } from 'xlsx';
import { readFinance } from './finance.js';

const headers = {
  symbol: ['symbol', 'contract', 'instrument'],
  account: ['account', 'accountid', 'accountname'],
  quantity: ['qty', 'quantity', 'size', 'contracts'],
  buyTime: ['boughttimestamp', 'buytimestamp', 'buytime'],
  sellTime: ['soldtimestamp', 'selltimestamp', 'selltime'],
  entryTime: ['entrytime', 'entryat', 'entrydate', 'opentimestamp'],
  exitTime: ['exittime', 'exitat', 'exitdate', 'closedat', 'closetimestamp'],
  buyPrice: ['buyprice'],
  sellPrice: ['sellprice'],
  entryPrice: ['entryprice', 'openprice'],
  exitPrice: ['exitprice', 'closeprice'],
  pnl: ['pnl', 'pl', 'profitloss', 'profit', 'realizedpnl'],
  netPnl: ['netpnl', 'netprofit'],
  fees: ['fees', 'commission', 'commissions', 'totalfees'],
  currency: ['currency'],
  buyFillId: ['buyfillid'],
  sellFillId: ['sellfillid'],
  side: ['side', 'direction'],
  note: ['note', 'notes', 'notitie'],
};
const key = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const clean = (value) => String(value ?? '').trim();
const cell = (map, field) => headers[field].map((name) => map.get(name)).find((value) => clean(value) !== '');
const looksLikeTrades = (map) => cell(map, 'symbol') !== undefined
  && ['netPnl', 'pnl'].some((field) => cell(map, field) !== undefined)
  && (cell(map, 'exitTime') !== undefined || ['buyTime', 'sellTime'].every((field) => cell(map, field) !== undefined));

function money(value) {
  let text = clean(value).replace(/\s|USD|\$/gi, '');
  if (/^\(.+\)$/.test(text)) text = '-' + text.slice(1, -1);
  if (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text)) text = text.replaceAll(',', '');
  else if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(text)) text = text.replaceAll('.', '').replace(',', '.');
  else if (/^[+-]?\d+,\d{1,2}$/.test(text)) text = text.replace(',', '.');
  return /^[+-]?\d+(?:\.\d+)?$/.test(text) && Math.abs(Number(text)) <= 1e9 ? Number(text) : null;
}

function clock(value, date1904) {
  if (typeof value === 'number') {
    const d = SSF.parse_date_code(value, { date1904 });
    if (!d) return '';
    value = [d.y, d.m, d.d].map((part) => String(part).padStart(2, '0')).join('-')
      + 'T' + [d.H, d.M, d.S].map((part) => String(part).padStart(2, '0')).join(':');
  }
  const time = clean(value);
  const local = time.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(\.\d{1,3})?)?(?:\s*(AM|PM))?)?$/i);
  const iso = time.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(\.\d{1,3})?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i);
  if (!local && !iso) return '';

  const parts = local ?? iso;
  const [, a, b, c, h = '0', m = '0', s = '0', fraction = '', suffix = ''] = parts;
  const [year, month, day] = local ? [c, a, b] : [a, b, c];
  let hour = Number(h);
  if (local && suffix) {
    if (hour < 1 || hour > 12) return '';
    hour = hour % 12 + (suffix.toUpperCase() === 'PM' ? 12 : 0);
  }
  if (hour > 23 || Number(m) > 59 || Number(s) > 59) return '';
  const stamp = [year, month, day].map((part) => part.padStart(2, '0')).join('-') + 'T'
    + [hour, m, s].map((part) => String(part).padStart(2, '0')).join(':') + fraction;
  const base = Date.parse(stamp + 'Z');
  if (!Number.isFinite(base) || new Date(base).toISOString().slice(0, 10) !== stamp.slice(0, 10)) return '';

  const precise = Date.parse(stamp + (!local && suffix ? suffix : 'Z'));
  return Number.isFinite(precise) ? new Date(precise).toISOString() : '';
}

function normalize(map, { account, date1904, backup }) {
  const symbol = clean(cell(map, 'symbol')).toUpperCase();
  const currency = clean(cell(map, 'currency')).toUpperCase();
  if (currency && currency !== 'USD') throw new Error('Andere valuta dan USD.');
  const pnl = money(cell(map, 'pnl'));
  const explicitNet = money(cell(map, 'netPnl'));
  const feesInput = cell(map, 'fees');
  const fees = money(feesInput);
  const quantity = money(cell(map, 'quantity'));
  const buyTime = clock(cell(map, 'buyTime'), date1904);
  const sellTime = clock(cell(map, 'sellTime'), date1904);
  const sideInput = clean(cell(map, 'side')).toLowerCase();
  let side = ({ long: 'Long', buy: 'Long', short: 'Short', sell: 'Short' })[sideInput] ?? 'Onbekend';
  if (!['Long', 'Short'].includes(side)) side = 'Onbekend';

  let entryTime = clock(cell(map, 'entryTime'), date1904);
  let exitTime = clock(cell(map, 'exitTime'), date1904);
  let entryPrice = money(cell(map, 'entryPrice'));
  let exitPrice = money(cell(map, 'exitPrice'));
  if (!exitTime && (cell(map, 'buyTime') !== undefined || cell(map, 'sellTime') !== undefined)) {
    if (!buyTime || !sellTime) throw new Error('Ongeldige koop- of verkooptijd.');
    if (buyTime !== sellTime) side = buyTime < sellTime ? 'Long' : 'Short';
    entryTime = buyTime < sellTime ? buyTime : sellTime;
    exitTime = buyTime < sellTime ? sellTime : buyTime;
    if (side !== 'Onbekend') {
      entryPrice = money(cell(map, side === 'Long' ? 'buyPrice' : 'sellPrice'));
      exitPrice = money(cell(map, side === 'Long' ? 'sellPrice' : 'buyPrice'));
    }
  }
  if (!symbol || symbol.length > 40 || !exitTime || (entryTime && entryTime > exitTime)
    || (cell(map, 'entryTime') !== undefined && !entryTime)
    || (explicitNet === null && pnl === null) || (feesInput !== undefined && fees === null)
    || (quantity !== null && (!Number.isInteger(quantity) || quantity <= 0))
    || (quantity === null && cell(map, 'quantity') !== undefined)) {
    throw new Error('Controleer symbool, tijden, aantal en P&L.');
  }

  const trade = {
    symbol, account: (clean(cell(map, 'account')) || account).slice(0, 80),
    quantity, side, entryTime, exitTime, entryPrice, exitPrice,
    buyFillId: clean(cell(map, 'buyFillId')).slice(0, 100),
    sellFillId: clean(cell(map, 'sellFillId')).slice(0, 100),
    pnl: Math.round(100 * (explicitNet ?? pnl - Math.abs(fees ?? 0))) / 100,
    net: backup ? map.get('net') === true : explicitNet !== null || fees !== null,
    note: clean(cell(map, 'note')).slice(0, 2000),
  };
  return trade;
}

function sheetRows(workbook) {
  const result = [];
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet['!ref']) continue;
    const range = utils.decode_range(sheet['!ref']);
    if (range.e.c - range.s.c >= 256 || range.e.r - range.s.r >= 20025) {
      throw new Error('Het werkblad is te groot. Exporteer een kortere periode met alleen de rapportkolommen.');
    }
    const rows = utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null, blankrows: true });
    const header = rows.slice(0, 25).findIndex((columns) => looksLikeTrades(new Map(columns.map((value) => [key(value), true]))));
    if (header < 0) continue;
    const columns = rows[header].map(key);
    for (let index = header + 1; index < rows.length; index += 1) {
      if (!rows[index].some((value) => clean(value) !== '')) continue;
      result.push({
        map: new Map(columns.map((column, i) => [column, rows[index][i]])),
        label: workbook.SheetNames.length === 1 ? 'Rij ' + (range.s.r + index + 1) : name + ' · rij ' + (range.s.r + index + 1),
      });
    }
  }
  return result;
}

const FORMAT_ERROR = 'Geen gesloten trades gevonden. Gebruik Tradovate → Reports → Performance of een bestand met symbool, sluittijd en P&L.';

export async function readTrades(file, account = '') {
  if (file.size > 10 * 1024 * 1024) throw new Error('Dit bestand is groter dan 10 MB. Exporteer een kortere periode.');
  const extension = file.name.split('.').at(-1)?.toLowerCase();
  let rows;
  let backup = false;
  let ledger = null;
  let date1904 = false;
  if (extension === 'json') {
    let source;
    try {
      source = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('Dit bestand bevat geen geldige JSON.');
    }
    const items = Array.isArray(source) ? source : source?.trades ?? source?.data;
    const financeBackup = source?.format === 'trade-journal-v2';
    if (financeBackup) ledger = readFinance(source.ledger);
    backup = financeBackup || source?.format === 'trade-journal-v1';
    if (!Array.isArray(items) || (!backup && !items.some((item) => item && typeof item === 'object'
      && looksLikeTrades(new Map(Object.entries(item).map(([field, value]) => [key(field), value])))))) {
      throw new Error(FORMAT_ERROR);
    }
    rows = items.map((item, index) => ({
      map: new Map(Object.entries(item ?? {}).map(([field, value]) => [key(field), value])),
      label: 'Item ' + (index + 1),
    }));
  } else if (['csv', 'xlsx', 'xls'].includes(extension)) {
    let workbook;
    try {
      workbook = extension === 'csv'
        ? read((await file.text()).replace(/^\uFEFF/, ''), { type: 'string', raw: true })
        : read(await file.arrayBuffer(), { type: 'array', cellFormula: false, cellHTML: false, sheetRows: 20026 });
    } catch {
      throw new Error('Het bestand kon niet worden gelezen. Controleer het formaat of exporteer het opnieuw.');
    }
    if (workbook.SheetNames.some((name) => workbook.Sheets[name]['!fullref'])) {
      throw new Error('Dit bestand bevat te veel rijen. Splits de export in kortere periodes.');
    }
    date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);
    rows = sheetRows(workbook);
  } else {
    throw new Error('Kies een CSV-, JSON-, XLSX- of XLS-bestand.');
  }
  if (!rows.length && !ledger) throw new Error(FORMAT_ERROR);
  if (!backup && rows.length > 20000) throw new Error('Dit bestand bevat meer dan 20.000 rijen. Exporteer een kortere periode.');

  const trades = [];
  const errors = [];
  let rejected = 0;
  for (const { map, label } of rows) {
    try {
      trades.push(normalize(map, { account: clean(account), date1904, backup }));
    } catch (error) {
      rejected += 1;
      if (errors.length < 5) errors.push(label + ' · ' + error.message);
    }
  }
  return { trades, rejected, errors, ledger };
}

export function tradeKey(trade) {
  const { account, symbol, buyFillId, sellFillId, side, entryTime, exitTime, quantity, entryPrice, exitPrice, pnl } = trade;
  return JSON.stringify(buyFillId && sellFillId
    ? [account, symbol, buyFillId, sellFillId, quantity]
    : [account, symbol, side, entryTime, exitTime, quantity, entryPrice, exitPrice, pnl]);
}

export function mergeTrades(existing, incoming) {
  const seen = new Set(existing.map(tradeKey));
  const trades = [...existing];
  for (const trade of incoming) {
    const id = tradeKey(trade);
    if (!seen.has(id)) {
      trades.push(trade);
      seen.add(id);
    }
  }
  const added = trades.length - existing.length;
  return { trades, added, duplicates: incoming.length - added };
}

export function backupData(trades, ledger = null) {
  const format = ledger ? 'trade-journal-v2' : 'trade-journal-v1';
  return JSON.stringify({ format, trades, ...(ledger ? { ledger } : {}) }, null, 2);
}
