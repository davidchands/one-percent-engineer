export function readsSameBackwards(word) {
  let left = 0;
  let right = word.length - 1;
  while (left < right - 1) {
    if (word[left] !== word[right]) return false;
    left++;
    right--;
  }
  return true;
}
