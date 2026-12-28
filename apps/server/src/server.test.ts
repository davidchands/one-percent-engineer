/** HTTP layer: how requests that never reach a service are answered. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "./db.ts";
import { loadContent } from "./content.ts";
import { buildApp } from "./server.ts";

const app = buildApp({ db: openDb(":memory:"), content: loadContent() });
const post = (contentType: string, payload: string) =>
  app.inject({ method: "POST", url: "/api/journal", headers: { "content-type": contentType }, payload });

test("a request the server can't read is the client's error, with a reason, not a 500", async () => {
  const malformed = await post("application/json", "{not json");
  assert.equal(malformed.statusCode, 400);
  assert.match(malformed.json().error, /not valid JSON/);

  assert.equal((await post("text/xml", "<entry/>")).statusCode, 415);
  assert.equal((await post("application/json", JSON.stringify({ title: "x".repeat(2_000_000) }))).statusCode, 413);
});

test("a body with missing fields says which ones", async () => {
  const res = await post("application/json", "{}");
  assert.equal(res.statusCode, 400);
  assert.match(res.json().error, /title/);
});
