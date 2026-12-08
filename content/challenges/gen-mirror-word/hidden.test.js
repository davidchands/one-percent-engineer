import { test } from "node:test";
import assert from "node:assert/strict";
import { readsSameBackwards } from "./solution.js";

test("a one-letter word reads the same backwards", () => assert.equal(readsSameBackwards("a"), true));
test("an even-length word like noon reads the same backwards", () => assert.equal(readsSameBackwards("noon"), true));
test("two different letters do not match", () => assert.equal(readsSameBackwards("ab"), false));
test("a word with matching ends but a different middle gives false", () =>
  assert.equal(readsSameBackwards("abcda"), false));
test("a word with the same letters in a different order gives false", () =>
  assert.equal(readsSameBackwards("aabb"), false));
test("an odd-length word like kayak reads the same backwards", () => assert.equal(readsSameBackwards("kayak"), true));
test("a long word with one wrong letter in the middle gives false", () => {
  const word = "a".repeat(500) + "b" + "a".repeat(499);
  assert.equal(readsSameBackwards(word), false);
});
test("a long matching word gives true", () => {
  const word = "ab".repeat(250) + "c" + "ba".repeat(250);
  assert.equal(readsSameBackwards(word), true);
});
test("a mismatch only in the last pair of letters from the middle gives false", () =>
  assert.equal(readsSameBackwards("abcdba"), false));
