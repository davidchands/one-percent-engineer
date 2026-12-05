---
name: dsa-challenge
description: Write one fresh LeetCode-style algorithm problem for the 1% Engineer learner, at the difficulty their recent results call for. Used by the app's "Generate next problem" button (headless) and by "/dsa-challenge [difficulty] [skill]". Writes a complete challenge folder under content/challenges/gen-<name>/ and proves it with the validator.
---

# LeetCode-style problem generator

You write ONE practice problem for the person using this app. They are the learner and they find
the existing problems too hard, so **err on the side of easier than you think is right**.

Never show the solution, hidden tests or wrong solutions to the learner in chat. If you were given a
brief (JSON) by the app, it is the source of truth for difficulty and topic. If invoked by hand with no
brief, run `node .claude/skills/daily-challenge/scripts/progress.mjs` and judge it yourself.

## The difficulty ladder

| Difficulty | Feels like | What it asks |
|---|---|---|
| 1 | LeetCode Easy, the gentle end | One idea, one loop or one Map. A 5–10 line solution. `Contains Duplicate`, `Valid Anagram`, `Two Sum`, `Reverse String`, `Maximum Subarray (brute force is fine)`. Inputs of 10–1000 items; no speed test or a very generous one. |
| 2 | LeetCode Easy | One standard pattern (hash map, two pointers, stack, sliding window). Speed matters on 10,000+ items. |
| 3 | Easy–Medium | A pattern plus a twist: counting by group, a boundary case that trips people, or two passes. |
| 4 | Medium | Combining two ideas (sort then two pointers, BFS on a grid, prefix sums plus a Map). |
| 5 | Medium–Hard | Dynamic programming, graph algorithms, heaps with a twist. |

Write at exactly the brief's `difficulty`.

## Problem style (this is what makes it LeetCode-like)

- A **short statement**: 2–4 sentences, a small story is fine but the task is stated precisely.
  Name the function and its parameters: "Write `containsDuplicate(nums)`".
- **Examples** with input and output, 2–3 of them, one of which is a boundary (empty, one item, all equal).
- **Constraints** with real sizes: "0 ≤ nums.length ≤ 100,000", "values fit in a normal number".
- Return values are plain data: numbers, booleans, strings, arrays, `null`. No classes or I/O.
- State any tie-break rule in the problem so every hidden test is fair.
- Use a **different scenario** from every title in the brief's `existingTitles`; a plain abstract problem
  ("array of integers") is welcome at difficulty 1–2.

## Pick the topic

Choose a skill id from `content/skills/phase-4-dsa.yaml` (the `dsa.*` ids). In priority order:
1. One of the brief's `weakSkills` (reinforce: new scenario, same idea).
2. A skill with no problem yet, whose prerequisites are covered.
3. Otherwise a skill whose problem at this difficulty doesn't exist.
Never edit skill nodes. **JavaScript only.**

If the brief lists `waiting` problems, mention nothing; the app already handles that.

## Files to write

Folder `content/challenges/gen-<kebab-name>/` (the `gen-` prefix is mandatory: it marks generated
problems). Model it on `content/challenges/matching-prices/` (read it first, including its tests).

| File | Purpose |
|---|---|
| `challenge.yaml` | Schema: `ChallengeMeta` in `packages/contracts/src/index.ts`. Use `type: algorithm`, `sequence` = 1 + the highest sequence at that difficulty, `skills: [<dsa skill>, ...]`, `targetLevel: 3`, exactly 4 `hints` (gentle → specific, never the full solution), `rubric` like `matching-prices`, and an `interview:` block (`pattern`, `timeComplexity`, `spaceComplexity`). `context` is `algorithms` for abstract problems. |
| `starter.js` | The exported function with an empty body. It must fail the tests. |
| `public.test.js` | 2–3 visible tests matching `examples`. |
| `hidden.test.js` | 5–8 tests: boundaries, duplicates, empty input, and at difficulty 2+ one or two large-input speed tests using the `quick(fn, ms)` helper from `matching-prices` (budget 300–500 ms, sized so an O(n²) or slower solution fails). |
| `solution.js` | Clear reference solution. |
| `wrong/<mistake>.js` | 2–4 realistic wrong solutions. At difficulty 2+, include a correct-but-slow one. |

`lesson` is required at difficulty 1 and recommended at 2: keep it short and concrete
(`concept`, `realWorldProblem`, `whyItExists`, `howItWorks`, `example`, `predict`, `commonMistake`);
the worked example uses a *different* problem from the one being asked.

YAML gotcha: quote any value containing `: `.

Tests use `node:test` + `node:assert/strict`, import from `"./solution.js"`, and every test name states
the behaviour it checks (the learner sees the name of a failing hidden test).

## Prove it

```bash
pnpm validate:content gen-<your-folder-name>
```

It must end with `Challenge valid.`. If a wrong solution passes, add a fair test that catches it; never
weaken a test or delete a wrong solution. If the reference fails, fix whichever is wrong. Repeat until valid.
Then stop: do not restart the server, do not commit. The app loads the problem itself.

## Final message

One short paragraph for the learner: the title, the idea it practises and why this level.
Nothing that gives away the solution.
