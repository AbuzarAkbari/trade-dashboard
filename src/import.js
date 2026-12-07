import { read, SSF, utils } from 'xlsx';
import { readFinance } from './finance.js';

const headers = {
  symbol: ['symbol', 'contract', 'instrument', 'contractname'],
  account: ['account', 'accountid', 'accountname'],
  quantity: ['qty', 'quantity', 'size', 'contracts'],
  buyTime: ['boughttimestamp', 'buytimestamp', 'buytime'],
  sellTime: ['soldtimestamp', 'selltimestamp', 'selltime'],
  entryTime: ['entrytime', 'entryat', 'entrydate', 'opentimestamp', 'enteredat'],
  exitTime: ['exittime', 'exitat', 'exitdate', 'closedat', 'closetimestamp', 'exitedat'],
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
const isTopstepX = (map) => ['contractname', 'enteredat', 'exitedat'].every((name) => map.has(name));
const isTopstepOrders = (map) => ['contractname', 'status', 'side', 'filledat', 'executeprice'].every((name) => map.has(name));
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

function clock(value, date1904, dayOnly = false) {
  if (typeof value === 'number') {
    const d = SSF.parse_date_code(value, { date1904 });
    if (!d) return '';
    value = [d.y, d.m, d.d].map((part) => String(part).padStart(2, '0')).join('-')
      + 'T' + [d.H, d.M, d.S].map((part) => String(part).padStart(2, '0')).join(':');
  }
  const time = clean(value);
  const local = time.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(\.\d{1,7})?)?(?:\s*(AM|PM))?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i);
  const iso = time.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(\.\d{1,7})?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i);
  if (!local && !iso) return '';

  const parts = local ?? iso;
  const [, a, b, c, h = '0', m = '0', s = '0', fraction = ''] = parts;
  const [year, month, day] = local ? [c, a, b] : [a, b, c];
  const meridiem = local?.[8];
  const offset = (local ? local[9] : iso[8]) || 'Z';
  let hour = Number(h);
  if (meridiem) {
    if (hour < 1 || hour > 12) return '';
    hour = hour % 12 + (meridiem.toUpperCase() === 'PM' ? 12 : 0);
  }
  if (hour > 23 || Number(m) > 59 || Number(s) > 59) return '';
  const stamp = [year, month, day].map((part) => part.padStart(2, '0')).join('-') + 'T'
    + [hour, m, s].map((part) => String(part).padStart(2, '0')).join(':') + fraction;
  const base = Date.parse(stamp + 'Z');
  if (!Number.isFinite(base) || new Date(base).toISOString().slice(0, 10) !== stamp.slice(0, 10)) return '';

  const precise = Date.parse(stamp + offset);
  if (!Number.isFinite(precise)) return '';
  return dayOnly ? stamp.slice(0, 10) : new Date(precise).toISOString();
}

function normalize(map, { account, date1904, backup }) {
  const topstepX = isTopstepX(map);
  const symbol = clean(cell(map, 'symbol')).toUpperCase();
  const currency = clean(cell(map, 'currency')).toUpperCase();
  if (currency && currency !== 'USD') throw new Error('Andere valuta dan USD.');
  const pnl = money(cell(map, 'pnl'));
  const explicitNet = money(cell(map, 'netPnl'));
  const expenses = (topstepX ? [map.get('fees'), map.get('commissions')] : [cell(map, 'fees')])
    .filter((value) => clean(value) !== '').map(money);
  const quantity = money(cell(map, 'quantity'));
  const buyTime = clock(cell(map, 'buyTime'), date1904);
  const sellTime = clock(cell(map, 'sellTime'), date1904);
  const sideInput = clean(topstepX ? map.get('type') : cell(map, 'side')).toLowerCase();
  let side = ({ long: 'Long', buy: 'Long', short: 'Short', sell: 'Short' })[sideInput] ?? 'Onbekend';
  if (!['Long', 'Short'].includes(side)) side = 'Onbekend';

  let entryTime = clock(cell(map, 'entryTime'), date1904);
  let exitTime = clock(cell(map, 'exitTime'), date1904);
  let entryPrice = money(cell(map, 'entryPrice'));
  let exitPrice = money(cell(map, 'exitPrice'));
  const tradeDayInput = map.get('tradeday');
  const tradeDay = clock(tradeDayInput, date1904, true);
  const topstepTradeId = clean(map.get(topstepX ? 'id' : 'topsteptradeid')).slice(0, 100);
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
    || (explicitNet === null && pnl === null) || expenses.includes(null)
    || (quantity !== null && (!Number.isInteger(quantity) || quantity <= 0))
    || (quantity === null && cell(map, 'quantity') !== undefined)) {
    throw new Error('Controleer symbool, tijden, aantal en P&L.');
  }
  if (topstepX && (!entryTime || quantity === null || side === 'Onbekend' || entryPrice === null || exitPrice === null)) {
    throw new Error('TopstepX vereist richting, aantal, entry- en exittijd en beide prijzen.');
  }
  if (clean(tradeDayInput) && !tradeDay) throw new Error('Ongeldige handelsdag.');

  return {
    symbol, account: (clean(cell(map, 'account')) || account).slice(0, 80),
    quantity, side, entryTime, exitTime, entryPrice, exitPrice,
    buyFillId: clean(cell(map, 'buyFillId')).slice(0, 100),
    sellFillId: clean(cell(map, 'sellFillId')).slice(0, 100),
    ...(tradeDay ? { tradeDay } : {}),
    ...(topstepTradeId ? { topstepTradeId } : {}),
    pnl: Math.round(100 * (explicitNet ?? pnl - expenses.reduce((total, cost) => total + Math.abs(cost), 0))) / 100,
    net: backup ? map.get('net') === true : explicitNet !== null || expenses.length > 0,
    note: clean(cell(map, 'note')).slice(0, 2000),
  };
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
    const header = rows.slice(0, 25).findIndex((columns) => {
      const map = new Map(columns.map((value) => [key(value), true]));
      return looksLikeTrades(map) || isTopstepOrders(map);
    });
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

const FORMAT_ERRORS = {
  tradovate: 'Geen gesloten trades gevonden. Gebruik in Tradovate Reports → Performance en exporteer als CSV.',
  topstepx: 'Geen gesloten trades gevonden. Gebruik in TopstepX Trades → Export of Orders → Export.',
  '': 'Geen gesloten trades gevonden. Gebruik TopstepX → Trades of Orders → Export, Tradovate → Reports → Performance of een bestand met symbool, sluittijd en P&L.',
};

// Dollars per full point of price movement for one contract.
const POINT_VALUES = {
  MNQ: 2, NQ: 20, MES: 5, ES: 50, MYM: 0.5, YM: 5, M2K: 5, RTY: 50, NKD: 5,
  MGC: 10, GC: 100, SIL: 1000, SI: 5000, MHG: 2500, HG: 25000, PL: 50,
  MCL: 100, QM: 500, CL: 1000, QG: 2500, NG: 10000,
  M6E: 12500, '6E': 125000, M6B: 6250, '6B': 62500, M6A: 10000, '6A': 100000, '6C': 100000, '6J': 12500000,
  ZT: 2000, ZF: 1000, ZN: 1000, TN: 1000, ZB: 1000, UB: 1000,
  ZC: 50, ZS: 50, ZW: 50, ZL: 600, ZM: 100, HE: 400, LE: 400, MBT: 0.1, MET: 0.1,
};

export function pointValue(symbol) {
  const text = clean(symbol).toUpperCase().replace(/^\//, '');
  const root = text.includes('.') ? text.split('.')[3] : text.match(/^([A-Z0-9]{1,4}?)[FGHJKMNQUVXZ]\d{1,2}$/)?.[1];
  return POINT_VALUES[root] ?? null;
}

const orderSide = (value) => ({ bid: 1, buy: 1, ask: -1, sell: -1 })[clean(value).toLowerCase()] ?? 0;
const byId = (a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

// TopstepX Orders → Export lists fills, not round trips: rebuild closed trades FIFO per account and contract.
function ordersToTrades(rows, account) {
  const trades = [];
  const errors = [];
  const notes = [];
  let rejected = 0;
  const reject = (label, message) => {
    rejected += 1;
    if (errors.length < 5) errors.push(label + ' · ' + message);
  };
  const groups = new Map();
  for (const { map, label } of rows) {
    if (clean(map.get('status')).toLowerCase() !== 'filled') continue;
    const symbol = clean(map.get('contractname')).toUpperCase();
    const dir = orderSide(map.get('side'));
    const quantity = money(map.get('size'));
    const price = money(map.get('executeprice'));
    const time = clock(map.get('filledat'));
    const tradeDay = clock(map.get('tradeday'), false, true);
    if (!symbol || symbol.length > 40 || !dir || !Number.isInteger(quantity) || quantity <= 0 || price === null || !time) {
      reject(label, 'Controleer contract, kant, aantal, prijs en filltijd.');
      continue;
    }
    const acct = (clean(map.get('accountname')) || account).slice(0, 80);
    const group = acct + '\u0000' + symbol;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push({
      label, symbol, account: acct, dir, quantity, price, time, tradeDay,
      id: clean(map.get('id')).slice(0, 100),
      closing: clean(map.get('positiondisposition')).toLowerCase() === 'closing',
    });
  }

  for (const fills of groups.values()) {
    const { symbol } = fills[0];
    const value = pointValue(symbol);
    if (value === null) {
      for (const fill of fills) reject(fill.label, 'Onbekende puntwaarde voor ' + symbol + '.');
      continue;
    }
    fills.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : byId(a.id, b.id)));
    const lots = [];
    let skipped = 0;
    for (const fill of fills) {
      let remaining = fill.quantity;
      let closed = 0;
      let pnl = 0;
      let cost = 0;
      const first = lots[0];
      while (remaining > 0 && lots.length && lots[0].dir !== fill.dir) {
        const lot = lots[0];
        const take = Math.min(lot.quantity, remaining);
        closed += take;
        cost += lot.price * take;
        pnl += (fill.price - lot.price) * take * lot.dir * value;
        lot.quantity -= take;
        remaining -= take;
        if (!lot.quantity) lots.shift();
      }
      if (closed) {
        const long = first.dir === 1;
        trades.push({
          symbol, account: fill.account, quantity: closed, side: long ? 'Long' : 'Short',
          entryTime: first.time, exitTime: fill.time,
          entryPrice: Math.round(cost / closed * 1e6) / 1e6, exitPrice: fill.price,
          buyFillId: long ? first.id : fill.id, sellFillId: long ? fill.id : first.id,
          ...(fill.tradeDay ? { tradeDay: fill.tradeDay } : {}),
          pnl: Math.round(pnl * 100) / 100, net: false, note: '',
        });
      }
      if (remaining > 0 && !closed && fill.closing) {
        skipped += remaining;
        continue;
      }
      if (remaining > 0) lots.push({ dir: fill.dir, quantity: remaining, price: fill.price, time: fill.time, id: fill.id });
    }
    const open = lots.reduce((total, lot) => total + lot.quantity, 0);
    if (skipped) notes.push(symbol + ' · ' + skipped + ' contract(en) gesloten zonder opening in deze export, niet meegeteld.');
    if (open) notes.push(symbol + ' · ' + open + ' contract(en) nog open aan het einde van de export, niet meegeteld.');
  }
  return { trades, rejected, errors: [...errors, ...notes] };
}

export async function readTrades(file, account = '', platform = '') {
  const FORMAT_ERROR = FORMAT_ERRORS[platform] ?? FORMAT_ERRORS[''];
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
  if (!backup && rows.length && isTopstepOrders(rows[0].map)) {
    const result = ordersToTrades(rows, clean(account));
    if (!result.trades.length && !result.errors.length) throw new Error(FORMAT_ERROR);
    return { ...result, ledger };
  }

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
  if (trade.topstepTradeId) return JSON.stringify(['TopstepX', account, trade.topstepTradeId]);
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
