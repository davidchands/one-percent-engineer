export function runningTotals(amounts) {
  let total = 0;
  for (const amount of amounts) total += amount;
  return amounts.length === 0 ? [] : [total];
}
