import { test } from "node:test";
import assert from "node:assert/strict";
import { runningTotals } from "./solution.js";

test("a single item is its own total", () => assert.deepEqual(runningTotals([7]), [7]));
test("the first total includes the first amount", () => assert.deepEqual(runningTotals([9, 1]), [9, 10]));
test("zeros keep the total the same", () => assert.deepEqual(runningTotals([0, 0, 3, 0]), [0, 0, 3, 3]));
test("the total can go below zero", () => assert.deepEqual(runningTotals([-5, 2, -4]), [-5, -3, -7]));
test("equal amounts add up each time", () => assert.deepEqual(runningTotals([3, 3, 3, 3]), [3, 6, 9, 12]));
test("the result is the same length as the input", () => {
  const input = Array.from({ length: 1000 }, (_, i) => (i % 7) - 3);
  assert.equal(runningTotals(input).length, 1000);
});
test("the last total equals the sum of everything", () => {
  const input = Array.from({ length: 1000 }, (_, i) => (i % 11) - 5);
  const expected = input.reduce((a, b) => a + b, 0);
  const out = runningTotals(input);
  assert.equal(out[out.length - 1], expected);
});
test("does not change the list and returns a new one", () => {
  const input = Object.freeze([1, 2, 3]);
  const out = runningTotals(input);
  assert.deepEqual(out, [1, 3, 6]);
  assert.notEqual(out, input);
});
