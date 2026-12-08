import { test } from "node:test";
import assert from "node:assert/strict";
import { runningTotals } from "./solution.js";

test("adds each week on top of the total so far", () => assert.deepEqual(runningTotals([5, 10, 20]), [5, 15, 35]));
test("a negative amount lowers the total", () => assert.deepEqual(runningTotals([4, -3, 2]), [4, 1, 3]));
test("an empty list gives an empty list", () => assert.deepEqual(runningTotals([]), []));
