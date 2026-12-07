import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { connectJournal } from '../src/store.js';
import { tradeKey } from '../src/import.js';
import { monthGrid, shiftMonth } from '../src/calendar.js';

const trade = { symbol: 'MNQZ6', account: 'Sim', buyFillId: '44', sellFillId: '51', quantity: 1, pnl: 30, exitTime: '2026-12-07T10:00:00.000Z', note: '' };

test('de database bewaart een trade en notitie na sluiten en opnieuw openen', async () => {
  const writer = await connectJournal();
  assert.equal((await writer.add([trade])).added, 1);
  assert.equal(await writer.note(tradeKey(trade), 'Testnotitie'), true);
  writer.close();

  const reader = await connectJournal();
  assert.deepEqual(await reader.list(), [{ ...trade, note: 'Testnotitie' }]);
  assert.equal((await reader.add([trade])).duplicates, 1);
  assert.equal((await reader.list())[0].note, 'Testnotitie');
  reader.close();
});

test('gelijktijdige imports bewaren beide accounts en dezelfde trade slechts eenmaal', async () => {
  const first = await connectJournal();
  const second = await connectJournal();
  const other = { ...trade, account: 'Anders' };
  const shared = { ...trade, account: 'Overlappend' };
  const outcome = await Promise.all([first.add([shared]), second.add([shared, other])]);
  assert.equal(outcome.reduce((total, result) => total + result.added, 0), 2);
  assert.equal(outcome.reduce((total, result) => total + result.duplicates, 0), 1);
  assert.equal((await first.list()).length, 3);
  first.close();
  second.close();
});

test('de handelskalender start op maandag en groepeert P&L op sluitdatum', () => {
  const grid = monthGrid('2026-12', [trade, { ...trade, pnl: -10 }, { ...trade, exitTime: '2026-11-30T12:00:00Z' }]);
  assert.equal(grid.offsets, 1);
  assert.equal(grid.days.length, 31);
  assert.deepEqual(grid.days[6], { day: '2026-12-07', number: 7, pnl: 20, count: 2 });
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(monthGrid('2028-02', []).days.length, 29);
});
