import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import { openDB } from 'idb';
import { parseAmount, totalsByCurrency } from '../src/finance.js';
import { backupData, readTrades, tradeKey } from '../src/import.js';
import { connectJournal, databaseName } from '../src/store.js';

const trade = { symbol: 'MNQZ6', account: 'Eval', buyFillId: '44', sellFillId: '51', quantity: 1, pnl: 30, exitTime: '2026-12-07T10:00:00.000Z', note: 'Bestaande notitie' };
const account = { id: 'finance-test-1', name: 'Eval', firm: 'Fictief', phase: 'Evaluatie', status: 'Actief', purchasedOn: '2026-12-07' };
const purchase = { id: 'purchase-1', amountCents: 14995, currency: 'USD' };
const payout = { id: 'payout-1', type: 'payout', accountId: account.id, status: 'Aangevraagd', date: '2026-12-07', currency: 'USD', amountCents: 55000 };

test('upgrade vanaf versie 1 bewaart trades en slaat account, eenmalige aankoop en payouts op', async () => {
  const prior = await openDB(databaseName, 1, {
    upgrade(db) { db.createObjectStore('trades'); },
  });
  await prior.put('trades', trade, tradeKey(trade));
  prior.close();

  const journal = await connectJournal();
  assert.deepEqual(await journal.list(), [trade]);
  await journal.saveAccount(account, purchase);
  await journal.saveAccount({ ...account, phase: 'Funded' });
  await journal.saveEntry(payout);
  await assert.rejects(journal.saveEntry({ ...payout, id: 'orphan', accountId: 'missing' }), /niet gevonden/);
  const added = await journal.finance();
  assert.equal(added.accounts[0].phase, 'Funded');
  assert.equal(added.entries.length, 2);
  assert.equal(added.entries.find(({ id }) => id === purchase.id).category, 'Aankoop');
  assert.deepEqual(totalsByCurrency(added.entries), [{ currency: 'USD', cost: 14995, received: 0, pending: 55000, net: -14995 }]);

  await journal.saveEntry({ ...payout, status: 'Ontvangen' });
  journal.close();
  const reopened = await connectJournal();
  assert.deepEqual(totalsByCurrency((await reopened.finance()).entries), [{ currency: 'USD', cost: 14995, received: 55000, pending: 0, net: 40005 }]);
  reopened.close();
});

test('financiële back-up zonder trades is geldig en opnieuw importeren telt records eenmaal', async () => {
  const second = { ...account, id: 'finance-test-2' };
  const entry = { ...payout, id: 'payout-2', accountId: second.id, currency: 'EUR', status: 'Afgewezen' };
  const file = new File([backupData([], { accounts: [second], entries: [entry] })], 'backup.json');
  const parsed = await readTrades(file);
  assert.equal(parsed.trades.length, 0);
  assert.equal(parsed.ledger.entries[0].status, 'Afgewezen');
  const journal = await connectJournal();
  assert.equal((await journal.add(parsed.trades, parsed.ledger)).financeAdded, 2);
  assert.equal((await journal.add(parsed.trades, parsed.ledger)).financeDuplicates, 2);
  const ledger = await journal.finance();
  assert.equal(ledger.entries.filter(({ id }) => id === entry.id).length, 1);
  assert.equal(totalsByCurrency(ledger.entries).find(({ currency }) => currency === 'EUR').net, 0);
  journal.close();
});

test('bedragen behouden centen en verschillende valuta krijgen eigen totalen', () => {
  assert.equal(parseAmount('19,99'), 1999);
  assert.equal(parseAmount('0.01'), 1);
  assert.throws(() => parseAmount('-24'));
  assert.throws(() => parseAmount('1,001'));
  assert.deepEqual(totalsByCurrency([
    { type: 'cost', currency: 'EUR', amountCents: 1999 },
    { ...payout, status: 'Ontvangen' },
  ]).map(({ currency, net }) => [currency, net]), [['EUR', -1999], ['USD', 55000]]);
});
