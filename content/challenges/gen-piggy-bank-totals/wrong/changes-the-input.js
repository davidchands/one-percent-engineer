export function runningTotals(amounts) {
  for (let i = 1; i < amounts.length; i++) {
    amounts[i] += amounts[i - 1];
  }
  return amounts;
}
