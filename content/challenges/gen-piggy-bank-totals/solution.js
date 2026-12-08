export function runningTotals(amounts) {
  const result = [];
  let total = 0;
  for (const amount of amounts) {
    total += amount;
    result.push(total);
  }
  return result;
}
