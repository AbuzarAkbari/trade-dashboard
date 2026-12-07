import { openDB } from 'idb';
import { mergeTrades, tradeKey } from './import.js';
import { mergeFinance, normalizeAccount, normalizeEntry } from './finance.js';

export const databaseName = 'account-desk-journal';
const tradesStore = 'trades';
const financeStores = ['accounts', 'entries'];

async function readLedger(tx) {
  const [accounts, entries] = await Promise.all(financeStores.map((store) => tx.objectStore(store).getAll()));
  return { accounts, entries };
}

export async function connectJournal(onBlocked) {
  const db = await openDB(databaseName, 2, {
    upgrade(database, previousVersion) {
      if (previousVersion < 1) database.createObjectStore(tradesStore);
      if (previousVersion < 2) {
        for (const name of financeStores) database.createObjectStore(name, { keyPath: 'id' });
      }
    },
    blocked: onBlocked,
    blocking() { db.close(); },
  });

  async function add(incoming, ledger = null) {
    const tx = db.transaction(ledger ? [tradesStore, ...financeStores] : [tradesStore], 'readwrite');
    const store = tx.objectStore(tradesStore);
    const before = await store.getAll();
    const merged = mergeTrades(before, incoming);
    const finance = ledger ? mergeFinance(await readLedger(tx), ledger) : null;

    const writes = merged.trades.slice(before.length).map((trade) => store.add(trade, tradeKey(trade)));
    if (finance) {
      for (const name of financeStores) {
        const target = tx.objectStore(name);
        for (const record of finance.additions[name]) writes.push(target.add(record));
      }
    }
    await Promise.all([...writes, tx.done]);
    return { ...merged, financeAdded: finance?.added ?? 0, financeDuplicates: finance?.duplicates ?? 0 };
  }

  return {
    add,
    list: () => db.getAll(tradesStore),
    close: () => db.close(),
    async finance() {
      const tx = db.transaction(financeStores);
      const ledger = await readLedger(tx);
      await tx.done;
      return ledger;
    },
    async saveAccount(record, purchase = null) {
      const account = normalizeAccount(record);
      const cost = purchase ? normalizeEntry({
        ...purchase, type: 'cost', category: 'Aankoop', accountId: account.id, date: account.purchasedOn,
      }) : null;
      const tx = db.transaction(financeStores, 'readwrite');
      const promises = [tx.objectStore('accounts').put(account), tx.done];
      if (cost) promises.push(tx.objectStore('entries').add(cost));
      await Promise.all(promises);
    },
    async saveEntry(record) {
      const entry = normalizeEntry(record);
      const tx = db.transaction(financeStores, 'readwrite');
      if (entry.accountId && !await tx.objectStore('accounts').get(entry.accountId)) {
        await tx.done;
        throw new Error('Dit account is niet gevonden.');
      }
      await Promise.all([tx.objectStore('entries').put(entry), tx.done]);
    },
    async note(id, text) {
      const tx = db.transaction(tradesStore, 'readwrite');
      const trade = await tx.store.get(id);
      if (trade) await tx.store.put({ ...trade, note: text }, id);
      await tx.done;
      return Boolean(trade);
    },
  };
}
