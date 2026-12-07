import { tradeDay } from './calendar.js';

export const weekdays = ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'];

export function summary(trades) {
  let pnl = 0;
  let grossWin = 0;
  let grossLoss = 0;
  let wins = 0;
  let losses = 0;
  let streak = 0;
  let losingStreak = 0;
  let peak = 0;
  let drawdown = 0;
  for (const trade of trades) {
    const cents = Math.round(trade.pnl * 100);
    pnl += cents;
    if (cents > 0) {
      wins += 1;
      grossWin += cents;
    }
    if (cents < 0) {
      losses += 1;
      grossLoss += cents;
    }
    streak = cents < 0 ? streak + 1 : 0;
    losingStreak = Math.max(streak, losingStreak);
    peak = Math.max(peak, pnl);
    drawdown = Math.max(drawdown, peak - pnl);
  }
  const n = trades.length;
  return {
    pnl: pnl / 100, wins, losses, flat: n - wins - losses, total: n,
    winRate: n ? wins / n : null, expectancy: n ? pnl / 100 / n : null,
    averageWin: wins ? grossWin / 100 / wins : null, averageLoss: losses ? grossLoss / 100 / losses : null,
    drawdown: drawdown / 100, losingStreak,
  };
}

export function equityByDay(trades) {
  const daily = new Map();
  for (const trade of trades) {
    const day = tradeDay(trade);
    daily.set(day, (daily.get(day) ?? 0) + Math.round(trade.pnl * 100));
  }
  let balance = 0;
  return [...daily].sort(([a], [b]) => a.localeCompare(b)).map(([day, value]) => {
    balance += value;
    return { day, value: balance / 100 };
  });
}

export function weekdayStats(trades) {
  const groups = weekdays.map(() => []);
  for (const trade of trades) {
    const day = (new Date(tradeDay(trade)).getUTCDay() + 6) % 7;
    groups[day].push(trade);
  }
  return groups.map((group, i) => ({
    name: weekdays[i], all: summary(group),
    long: summary(group.filter((t) => t.side === 'Long')),
    short: summary(group.filter((t) => t.side === 'Short')),
  }));
}

export function monteCarlo(trades, { balance, horizon, paths = 1000, random = Math.random }) {
  if (!trades.length) return null;
  const sample = trades.map((trade) => Math.round(trade.pnl * 100));
  const start = Math.round(balance * 100);
  const columns = Array.from({ length: horizon + 1 }, () => new Float64Array(paths));
  const drawdowns = new Float64Array(paths);
  let belowStart = 0;
  for (let path = 0; path < paths; path += 1) {
    let equity = start;
    let peak = start;
    let drawdown = 0;
    columns[0][path] = start;
    for (let step = 1; step <= horizon; step += 1) {
      equity += sample[Math.floor(random() * sample.length)];
      peak = Math.max(peak, equity);
      drawdown = Math.max(drawdown, peak - equity);
      columns[step][path] = equity;
    }
    drawdowns[path] = drawdown;
    if (equity < start) belowStart += 1;
  }
  const quantile = (sorted, p) => sorted[Math.floor((paths - 1) * p)] / 100;
  const bands = columns.map((column) => {
    column.sort();
    return [quantile(column, 0.05), quantile(column, 0.5), quantile(column, 0.95)];
  });
  return { bands, belowStart: belowStart / paths, drawdown: quantile(drawdowns.sort(), 0.95) };
}
