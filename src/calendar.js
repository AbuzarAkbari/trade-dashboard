export const tradeDay = (trade) => trade.tradeDay || trade.exitTime.slice(0, 10);

export function shiftMonth(month, offset) {
  const [year, value] = month.split('-').map(Number);
  return new Date(Date.UTC(year, value - 1 + offset, 1)).toISOString().slice(0, 7);
}

export function monthGrid(month, trades) {
  const counts = new Map();
  for (const trade of trades) {
    const day = tradeDay(trade);
    if (!day.startsWith(month + '-')) continue;
    const value = counts.get(day) ?? { cents: 0, count: 0 };
    value.cents += Math.round(trade.pnl * 100);
    value.count += 1;
    counts.set(day, value);
  }

  const first = new Date(month + '-01T00:00:00Z');
  const offsets = (first.getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const days = Array.from({ length }, (_, i) => {
    const day = month + '-' + String(i + 1).padStart(2, '0');
    const value = counts.get(day);
    return { day, number: i + 1, pnl: (value?.cents ?? 0) / 100, count: value?.count ?? 0 };
  });
  return { offsets, days };
}
