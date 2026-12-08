export function readsSameBackwards(word) {
  if (word.length === 0) return true;
  return word[0] === word[word.length - 1];
}
