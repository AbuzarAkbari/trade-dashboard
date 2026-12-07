import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer, File } from 'node:buffer';
import { utils, write } from 'xlsx';
import { monthGrid } from '../src/calendar.js';
import { backupData, mergeTrades, readTrades, tradeKey } from '../src/import.js';
import { equityByDay, monteCarlo, summary, weekdayStats } from '../src/stats.js';

const header = 'symbol,_priceFormat,_priceFormatType,_tickSize,buyFillId,sellFillId,qty,buyPrice,sellPrice,pnl,boughtTimestamp,soldTimestamp,duration';
const long = 'MNQZ6,-2,0,0.25,1,2,2,20100.25,20110.75,$42.00,10/29/2026 09:35:01,10/29/2026 09:41:10,6min 9sec';
const short = 'MNQZ6,-2,0,0.25,3,4,1,20120.00,20105.00,$(30.00),10/29/2026 09:52:30,10/29/2026 09:50:01,2min';
const csv = (...rows) => new File(['\uFEFF' + [header, ...rows].join('\r\n')], 'performance.csv');
const json = (value) => new File([JSON.stringify(value)], 'trades.json');
const topstepHeader = 'Id,ContractName,EnteredAt,ExitedAt,EntryPrice,ExitPrice,Fees,PnL,Size,Type,TradeDay,Commissions';
const topstepLong = '9007199254740993,MNQZ6,12/06/2026 23:55:00 +00:00,12/06/2026 23:59:37.1234567 +00:00,20100.25,20110.75,1.20,42,2,Long,12/07/2026 00:00:00 +02:00,0.40';
const topstepShort = '9007199254740994,MESZ6,12/07/2026 01:35:10 +0200,12/07/2026 01:45:10 +02:00,6755,6753.25,0.35,8.75,1,Short,12/07/2026 00:00:00 +02:00,';
const topstepCsv = (...rows) => new File(['\uFEFF' + [topstepHeader, ...rows].join('\r\n')], 'trades_export.csv');

test('importeert Tradovate Performance als CSV en gebruikt de sluitfill', async () => {
  const { trades, rejected } = await readTrades(csv(long, short), 'Sim');
  assert.equal(rejected, 0);
  assert.deepEqual(trades.map((t) => [t.side, t.pnl, t.entryPrice, t.exitPrice]), [
    ['Long', 42, 20100.25, 20110.75],
    ['Short', -30, 20105, 20120],
  ]);
  assert.equal(trades[1].exitTime, '2026-10-29T09:52:30.000Z');
  assert.equal(trades[0].account, 'Sim');
  assert.equal(trades[0].net, false);
});

test('importeert TopstepX Trades met offset, handelsdag en beide kostenkolommen', async () => {
  const { trades, rejected } = await readTrades(topstepCsv(topstepLong, topstepShort), 'Topstep Combine');
  assert.equal(rejected, 0);
  assert.deepEqual(trades.map((t) => [t.symbol, t.side, t.quantity, t.entryPrice, t.exitPrice, t.pnl, t.net]), [
    ['MNQZ6', 'Long', 2, 20100.25, 20110.75, 40.4, true],
    ['MESZ6', 'Short', 1, 6755, 6753.25, 8.4, true],
  ]);
  assert.equal(trades[0].topstepTradeId, '9007199254740993');
  assert.equal(trades[0].entryTime, '2026-12-06T23:55:00.000Z');
  assert.equal(trades[0].exitTime, '2026-12-06T23:59:37.123Z');
  assert.equal(trades[1].entryTime, '2026-12-06T23:35:10.000Z');
  assert.equal(trades[1].exitTime, '2026-12-06T23:45:10.000Z');
  assert.deepEqual(trades.map((t) => t.tradeDay), ['2026-12-07', '2026-12-07']);
  assert.deepEqual(monthGrid('2026-12', trades).days.slice(5, 7).map(({ count, pnl }) => [count, pnl]), [[0, 0], [2, 48.8]]);
  assert.equal(weekdayStats(trades)[0].all.total, 2);
  assert.deepEqual(equityByDay(trades), [{ day: '2026-12-07', value: 48.8 }]);
});

test('gebruikt TopstepX-ID per account bij herimport en behoudt die in een back-up', async () => {
  const { trades } = await readTrades(topstepCsv(topstepLong), 'Combine');
  trades[0].note = 'Mijn notitie';
  const restored = await readTrades(new File([backupData(trades)], 'backup.json'));
  assert.deepEqual(restored.trades, trades);

  const reexport = topstepLong.replace(',42,', ',41,');
  const identicalTradeWithDifferentId = topstepLong.replace('9007199254740993', '9007199254740995');
  const overlap = await readTrades(topstepCsv(reexport, identicalTradeWithDifferentId), 'Combine');
  const otherAccount = await readTrades(topstepCsv(topstepLong), 'Express Funded');
  const merged = mergeTrades(trades, [...restored.trades, ...overlap.trades, ...otherAccount.trades]);
  assert.equal(merged.duplicates, 2);
  assert.equal(merged.added, 2);
  assert.equal(merged.trades[0].note, 'Mijn notitie');
  assert.equal(merged.trades[0].pnl, 40.4);
});

test('gebruikt expliciete netto P&L en slaat ongeldige TopstepX-regels over', async () => {
  const file = new File([[topstepHeader + ',NetPnl', topstepLong + ',39',
    topstepShort.replace('Short', 'Market') + ',',
    topstepShort.replace('12/07/2026 01:45:10 +02:00', '12/39/2026 01:45:10 +02:00') + ',',
    topstepShort.replace('0.35,', 'onbekend,') + ','].join('\n')], 'trades_export.csv');
  const { trades, rejected, errors } = await readTrades(file);
  assert.deepEqual(trades.map((t) => [t.pnl, t.net]), [[39, true]]);
  assert.equal(rejected, 3);
  assert.match(errors[0], /Rij 3 · TopstepX/);
});

test('importeert puntkomma-CSV en vertaalt decimale komma in P&L', async () => {
  const file = new File(['symbol;qty;buyPrice;sellPrice;pnl;boughtTimestamp;soldTimestamp\nMNQZ6;2;20100,25;20110,75;42,50;10/29/2026 9:35 AM;10/29/2026 9:41 AM'], 'performance.csv');
  const { trades, rejected } = await readTrades(file);
  assert.equal(rejected, 0);
  assert.equal(trades[0].pnl, 42.5);
  assert.equal(trades[0].exitTime, '2026-10-29T09:41:00.000Z');
});

test('scheidt onbekende richting en ongeldige regels en weigert een orderschema', async () => {
  const same = long.replace('09:41:10', '09:35:01');
  const malformed = short.replace('10/29/2026 09:52:30', '2/31/2026 09:52:30');
  const { trades, rejected, errors } = await readTrades(csv(same, malformed));
  assert.equal(trades[0].side, 'Onbekend');
  assert.equal(trades[0].pnl, 42);
  assert.equal(rejected, 1);
  assert.match(errors[0], /Rij 3/);
  await assert.rejects(() => readTrades(new File(['Order ID,Contract,Filled Qty,Status\n1,MNQZ6,1,Filled'], 'orders.csv')), /Geen gesloten trades/);
});

const ordersHeader = 'Id,AccountName,ContractName,Status,Type,Size,Side,CreatedAt,TradeDay,FilledAt,CancelledAt,TriggeredAt,StopPrice,LimitPrice,ExecutePrice,TriggeredPrice,PositionDisposition,CreationDisposition,RejectionReason,ExchangeOrderId,PlatformOrderId';
const order = (id, contract, status, size, side, time, price, disposition) =>
  [id, 'PRAC-1', contract, status, 'Market', size, side, time, '12/07/2026 00:00:00 -06:00', status === 'Filled' ? time : '', '', '', '', '', price, '', disposition, 'Trader', '', '', ''].join(',');
const ordersCsv = (...rows) => new File(['﻿' + [ordersHeader, ...rows].join('\r\n')], 'orders_export.csv');

test('bouwt trades uit een TopstepX Orders-export met FIFO, flip en open posities', async () => {
  const { trades, rejected, errors } = await readTrades(ordersCsv(
    order(1, 'MNQZ6', 'Filled', 15, 'Bid', '12/07/2026 20:36:30 +01:00', '26420.250000000', 'Opening'),
    order(2, 'MNQZ6', 'Filled', 15, 'Ask', '12/07/2026 20:36:37 +01:00', '26419.500000000', 'Closing'),
    order(3, 'MNQZ6', 'Cancelled', 5, 'Bid', '12/07/2026 20:37:00 +01:00', '', ''),
    order(4, 'MESZ6', 'Filled', 1, 'Ask', '12/07/2026 20:38:00 +01:00', '6800', 'Opening'),
    order(5, 'MESZ6', 'Filled', 1, 'Ask', '12/07/2026 20:39:00 +01:00', '6810', 'Opening'),
    order(6, 'MESZ6', 'Filled', 3, 'Bid', '12/07/2026 20:40:00 +01:00', '6790', 'Closing'),
    order(7, 'MESZ6', 'Filled', 1, 'Ask', '12/07/2026 20:41:00 +01:00', '6795', 'Closing'),
    order(8, 'MYMZ6', 'Filled', 2, 'Ask', '12/07/2026 20:42:00 +01:00', '48000', 'Closing'),
  ), 'Genegeerd');
  assert.equal(rejected, 0);
  const rowsOf = (list) => list.map((t) => [t.symbol, t.side, t.quantity, t.entryPrice, t.exitPrice, t.pnl, t.buyFillId, t.sellFillId]).sort();
  assert.deepEqual(rowsOf(trades), [
    ['MESZ6', 'Long', 1, 6790, 6795, 25, '6', '7'],
    ['MESZ6', 'Short', 2, 6805, 6790, 150, '6', '4'],
    ['MNQZ6', 'Long', 15, 26420.25, 26419.5, -22.5, '1', '2'],
  ]);
  const mnq = trades.find((t) => t.symbol === 'MNQZ6');
  assert.equal(mnq.account, 'PRAC-1');
  assert.equal(mnq.entryTime, '2026-12-07T19:36:30.000Z');
  assert.equal(mnq.tradeDay, '2026-12-07');
  assert.equal(mnq.net, false);
  assert.match(errors.join('\n'), /MYMZ6 · 2 contract\(en\) gesloten zonder opening/);
  const again = await readTrades(ordersCsv(
    order(1, 'MNQZ6', 'Filled', 15, 'Bid', '12/07/2026 20:36:30 +01:00', '26420.25', 'Opening'),
    order(2, 'MNQZ6', 'Filled', 15, 'Ask', '12/07/2026 20:36:37 +01:00', '26419.5', 'Closing'),
    order(9, 'MNQZ6', 'Filled', 1, 'Bid', '12/07/2026 21:00:00 +01:00', '26400', 'Opening'),
  ));
  assert.equal(mergeTrades(trades, again.trades).added, 0);
  assert.match(again.errors[0], /MNQZ6 · 1 contract\(en\) nog open/);
});

test('weigert Orders-regels met onbekende puntwaarde en geeft een platformgerichte foutmelding', async () => {
  const { trades, rejected, errors } = await readTrades(ordersCsv(
    order(1, 'XYZZ6', 'Filled', 1, 'Bid', '12/07/2026 20:36:30 +01:00', '10', 'Opening'),
  ));
  assert.equal(trades.length, 0);
  assert.equal(rejected, 1);
  assert.match(errors[0], /Onbekende puntwaarde voor XYZZ6/);
  await assert.rejects(() => readTrades(new File(['a,b\n1,2'], 'x.csv'), '', 'topstepx'), /Orders → Export/);
  await assert.rejects(() => readTrades(new File(['a,b\n1,2'], 'x.csv'), '', 'tradovate'), /Reports → Performance/);
});

test('importeert genormaliseerde JSON en trekt kosten hooguit één keer af', async () => {
  const row = { symbol: 'MNQZ6', account: 'Sim', side: 'short', exitTime: '2026-10-29T09:30:02-04:00', pnl: 'USD 10.00', fees: 3 };
  const { trades, rejected } = await readTrades(json({ data: [row, { ...row, netPnl: 8 }, { ...row, currency: 'EUR' }] }), 'Anders');
  assert.equal(rejected, 1);
  assert.deepEqual(trades.map((t) => [t.account, t.pnl, t.net, t.exitTime]), [
    ['Sim', 7, true, '2026-10-29T13:30:02.000Z'],
    ['Sim', 8, true, '2026-10-29T13:30:02.000Z'],
  ]);
});

for (const [extension, bookType] of [['xlsx', 'xlsx'], ['xls', 'biff8']]) {
  test('importeert Excel ' + extension + ' met echte datumcellen', async () => {
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([['Overzicht'], [0]]), 'Samenvatting');
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([
      ['Performance'],
      header.split(','),
      ['MESZ6', 0, 0, 0.25, 6, 9, 1, 6750, 6755, 25, new Date(2026, 9, 29, 9, 35), new Date(2026, 9, 29, 9, 40)],
    ]), 'Trades');
    const data = Buffer.from(write(workbook, { type: 'array', bookType }));
    const { trades, rejected } = await readTrades(new File([data], 'performance.' + extension));
    assert.equal(rejected, 0);
    assert.equal(trades[0].symbol, 'MESZ6');
    assert.equal(trades[0].exitTime, '2026-10-29T09:40:00.000Z');
    assert.equal(trades[0].pnl, 25);
  });
}

test('overschrijft bestaande notities niet en dedupliceert per account', async () => {
  const { trades } = await readTrades(csv(long, short), 'Sim');
  trades[0].note = 'Plan gevolgd.';
  const expanded = await readTrades(csv(long, short), 'Extra account');
  const restored = await readTrades(new File([backupData(trades)], 'backup.json'));
  assert.ok(trades.every((trade, i) => tradeKey(trade) === tradeKey(restored.trades[i])));
  assert.deepEqual(restored.trades, trades);
  const merged = mergeTrades(trades, [...restored.trades, ...expanded.trades]);
  assert.equal(merged.added, 2);
  assert.equal(merged.duplicates, 2);
  assert.equal(merged.trades[0].note, 'Plan gevolgd.');
});

test('rekent P&L, winstpercentage inclusief vlak, reeksen en weekdagen', () => {
  const trades = [
    { pnl: 100, exitTime: '2026-11-02T10:00:00Z', side: 'Long' },
    { pnl: -10, exitTime: '2026-11-03T10:00:00Z', side: 'Long' },
    { pnl: -40, exitTime: '2026-11-03T11:00:00Z', side: 'Short' },
    { pnl: 0, exitTime: '2026-11-03T12:00:00Z', side: 'Short' },
    { pnl: 30, exitTime: '2026-11-04T10:00:00Z', side: 'Long' },
  ];
  assert.deepEqual(summary(trades), {
    pnl: 80, wins: 2, losses: 2, flat: 1, total: 5, winRate: 0.4,
    expectancy: 16, averageWin: 65, averageLoss: -25, drawdown: 50, losingStreak: 2,
  });
  assert.equal(weekdayStats(trades)[1].short.total, 2);
  assert.equal(weekdayStats(trades)[1].all.pnl, -50);
  assert.deepEqual(equityByDay(trades).map((p) => p.value), [100, 50, 80]);
});

test('Monte Carlo houdt posities gelijk en meet drawdown vanaf het startsaldo', () => {
  const m = monteCarlo([{ pnl: -10 }], { balance: 500000, horizon: 2, paths: 10 });
  assert.deepEqual(m.bands.at(-1), [499980, 499980, 499980]);
  assert.equal(m.belowStart, 1);
  assert.equal(m.drawdown, 20);
});
