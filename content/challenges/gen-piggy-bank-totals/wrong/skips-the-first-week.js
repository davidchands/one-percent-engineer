export function runningTotals(amounts) {
  const result = amounts.length ? [amounts[0]] : [];
  let total = 0;
  for (let i = 1; i < amounts.length; i++) {
    total += amounts[i];
    result.push(total);
  }
  return result;
}
