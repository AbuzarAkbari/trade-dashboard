import { openDB } from 'idb';
import { mergeTrades, tradeKey } from './import.js';

export const databaseName = 'account-desk-journal';
const storeName = 'trades';

export async function connectJournal() {
  const db = await openDB(databaseName, 1, {
    upgrade(database) {
      database.createObjectStore(storeName);
    },
  });

  async function add(incoming) {
    const tx = db.transaction(storeName, 'readwrite');
    const before = await tx.store.getAll();
    const merged = mergeTrades(before, incoming);
    const writes = merged.trades.slice(before.length).map((trade) => tx.store.add(trade, tradeKey(trade)));
    await Promise.all([...writes, tx.done]);
    return merged;
  }

  return {
    add,
    list: () => db.getAll(storeName),
    close: () => db.close(),
    async note(id, text) {
      const tx = db.transaction(storeName, 'readwrite');
      const trade = await tx.store.get(id);
      if (trade) await tx.store.put({ ...trade, note: text }, id);
      await tx.done;
      return Boolean(trade);
    },
  };
}
