import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer, File } from 'node:buffer';
import { utils, write } from 'xlsx';
import { backupData, mergeTrades, readTrades, tradeKey } from '../src/import.js';
import { equityByDay, monteCarlo, summary, weekdayStats } from '../src/stats.js';

const header = 'symbol,_priceFormat,_priceFormatType,_tickSize,buyFillId,sellFillId,qty,buyPrice,sellPrice,pnl,boughtTimestamp,soldTimestamp,duration';
const long = 'MNQZ6,-2,0,0.25,1,2,2,20100.25,20110.75,$42.00,10/29/2026 09:35:01,10/29/2026 09:41:10,6min 9sec';
const short = 'MNQZ6,-2,0,0.25,3,4,1,20120.00,20105.00,$(30.00),10/29/2026 09:52:30,10/29/2026 09:50:01,2min';
const csv = (...rows) => new File(['\uFEFF' + [header, ...rows].join('\r\n')], 'performance.csv');
const json = (value) => new File([JSON.stringify(value)], 'trades.json');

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
