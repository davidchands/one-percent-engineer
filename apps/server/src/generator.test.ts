/** Adaptive difficulty and the problem generator, with a fake Claude that copies an existing problem. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { openDb } from "./db.ts";
import { CONTENT_DIR, loadContent } from "./content.ts";
import * as svc from "./services.ts";
import { GENERATED_PREFIX, recommend } from "./adaptive.ts";
import { buildPrompt, generationState, startGeneration, type ClaudeRunner } from "./generator.ts";

/** Leaves out generated problems already in content/: they count as "waiting", so they'd block the generator. */
const fresh = (): svc.Ctx => {
  const content = loadContent();
  for (const id of [...content.challenges.keys()]) if (id.startsWith(GENERATED_PREFIX)) content.challenges.delete(id);
  return { db: openDb(":memory:"), content };
};
const explanation = "I walked the list once and used a Map to remember what I had seen already.";

async function solve(ctx: svc.Ctx, id: string, hints = 0) {
  const a = svc.startAttempt(ctx, id);
  for (let i = 0; i < hints; i++) svc.requestHint(ctx, a.id);
  await svc.submit(ctx, a.id, { code: ctx.content.challenges.get(id)!.solution, explanation, usedOutsideHelp: false });
}

test("a learner with no results starts at the easy end", () => {
  const r = recommend(fresh());
  assert.equal(r.difficulty, 1);
  assert.equal(r.recent.length, 0);
  assert.ok(r.existingTitles.length >= 10, "the brief lists existing titles so scenarios aren't repeated");
});

test("two clean solves step the difficulty up", async () => {
  const ctx = fresh();
  await solve(ctx, "matching-prices");
  assert.equal(recommend(ctx).difficulty, 2, "one solve isn't enough evidence to step up");
  await solve(ctx, "first-repeated-order");
  const r = recommend(ctx);
  assert.equal(r.difficulty, 3);
  assert.match(r.reason, /steps up/);
});

test("leaning on hints keeps the difficulty where it is, and failing steps it down", async () => {
  const ctx = fresh();
  await solve(ctx, "matching-prices", 3);
  await solve(ctx, "first-repeated-order", 3);
  assert.equal(recommend(ctx).difficulty, 2, "assisted solves stay at the same level");

  const stuck = fresh();
  const a = svc.startAttempt(stuck, "balanced-brackets");
  for (let i = 0; i < 3; i++) {
    await svc.submit(stuck, a.id, { code: stuck.content.challenges.get("balanced-brackets")!.starter, explanation, usedOutsideHelp: false });
  }
  const r = recommend(stuck);
  assert.equal(r.recent[0]?.score, 0);
  assert.equal(r.difficulty, 1, "three failed tries step down, never below 1");
});

test("reopening a solved problem doesn't erase its result, and solving it again makes it the most recent", async () => {
  const ctx = fresh();
  const ids = ["matching-prices", "first-repeated-order", "pair-for-sale", "best-week-sales"];
  for (const id of ids) await solve(ctx, id);
  assert.deepEqual(recommend(ctx).recent.map((p) => p.id), ids.slice(1));

  svc.startAttempt(ctx, "best-week-sales");
  assert.deepEqual(recommend(ctx).recent.map((p) => p.id), ids.slice(1), "an unfinished review changes nothing");

  await solve(ctx, "matching-prices");
  assert.deepEqual(recommend(ctx).recent.map((p) => p.id), ["pair-for-sale", "best-week-sales", "matching-prices"]);
});

test("the prompt carries the target difficulty and the learner's results", () => {
  const p = buildPrompt(recommend(fresh()));
  assert.match(p, /dsa-challenge\/SKILL\.md/);
  assert.match(p, /"difficulty": 1/);
});

/** A fake Claude: copies an existing problem into a new gen- folder, optionally breaking its solution. */
function fakeClaude(name: string, opts: { breakSolution?: boolean } = {}): ClaudeRunner {
  return async () => {
    const dest = join(CONTENT_DIR, "challenges", name);
    cpSync(join(CONTENT_DIR, "challenges", "matching-prices"), dest, { recursive: true });
    const yaml = join(dest, "challenge.yaml");
    writeFileSync(yaml, readFileSync(yaml, "utf8").replace(/^id: .*/m, `id: ${name}`).replace(/^title: .*/m, "title: Generated copy"));
    if (opts.breakSolution) writeFileSync(join(dest, "solution.js"), "export function findPair() { return null; }\n");
  };
}

async function finished(ctx: svc.Ctx) {
  for (let i = 0; i < 200 && generationState(ctx).status === "running"; i++) await new Promise((r) => setTimeout(r, 250));
  return generationState(ctx);
}

const cleanup = () => {
  for (const d of readdirSync(join(CONTENT_DIR, "challenges")).filter((d) => d.startsWith("gen-test-"))) {
    rmSync(join(CONTENT_DIR, "challenges", d), { recursive: true, force: true });
  }
  const rejected = resolve(CONTENT_DIR, "../data/rejected");
  if (existsSync(rejected)) for (const d of readdirSync(rejected).filter((d) => d.startsWith("gen-test-"))) rmSync(join(rejected, d), { recursive: true, force: true });
};

test("a generated problem that passes the gate appears in the app", async () => {
  cleanup();
  try {
    const ctx = fresh();
    startGeneration(ctx, fakeClaude("gen-test-good"));
    assert.throws(() => startGeneration(ctx, fakeClaude("gen-test-other")), /already being written/);
    const s = await finished(ctx);
    assert.equal(s.status, "done", s.error ?? "");
    assert.equal(s.challengeId, "gen-test-good");
    assert.ok(ctx.content.challenges.has("gen-test-good"));
    assert.ok(svc.listChallenges(ctx).some((c) => c.id === "gen-test-good"));
  } finally {
    cleanup();
  }
});

test("a generated problem whose own solution fails is rejected and never shown", async () => {
  cleanup();
  try {
    const ctx = fresh();
    startGeneration(ctx, fakeClaude("gen-test-bad", { breakSolution: true }));
    const s = await finished(ctx);
    assert.equal(s.status, "failed");
    assert.match(s.error ?? "", /failed its own tests/);
    assert.ok(!ctx.content.challenges.has("gen-test-bad"));
    assert.ok(!existsSync(join(CONTENT_DIR, "challenges", "gen-test-bad")), "moved out of content/");
  } finally {
    cleanup();
  }
});

test("it refuses to pile up unsolved problems", async () => {
  cleanup();
  try {
    const ctx = fresh();
    // Each reload also picks up generated problems already on disk, so keep adding until at least two are waiting.
    for (let i = 0; recommend(ctx).waiting.length < 2; i++) {
      startGeneration(ctx, fakeClaude(`gen-test-${i}`));
      assert.equal((await finished(ctx)).status, "done");
    }
    assert.throws(() => startGeneration(ctx, fakeClaude("gen-test-extra")), /already have \d+ generated problems waiting/);
  } finally {
    cleanup();
  }
});
