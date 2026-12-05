export function runningTotals(amounts) {
  const result = [];
  let total = 0;
  for (const amount of amounts) {
    result.push(total);
    total += amount;
  }
  return result;
}
