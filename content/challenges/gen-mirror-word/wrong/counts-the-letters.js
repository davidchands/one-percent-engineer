export function readsSameBackwards(word) {
  const counts = new Map();
  for (const letter of word) counts.set(letter, (counts.get(letter) ?? 0) + 1);
  let odd = 0;
  for (const count of counts.values()) if (count % 2 === 1) odd++;
  return odd <= 1;
}
