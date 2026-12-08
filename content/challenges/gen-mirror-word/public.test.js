import { test } from "node:test";
import assert from "node:assert/strict";
import { readsSameBackwards } from "./solution.js";

test("level reads the same backwards", () => assert.equal(readsSameBackwards("level"), true));
test("hello does not read the same backwards", () => assert.equal(readsSameBackwards("hello"), false));
test("an empty word reads the same backwards", () => assert.equal(readsSameBackwards(""), true));
