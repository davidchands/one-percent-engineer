/**
 * Adaptive difficulty for generated problems.
 *
 * Looks at how the learner did on their most recent data-structures-and-algorithms problems and
 * decides where the next one should sit. The rule is deliberately plain so it can be explained:
 *
 *   - Score each recent problem: passed alone 1.0, passed after small hints 0.75, passed with
 *     heavy help 0.4, solution viewed 0.1, still failing after several tries 0.
 *   - Look at the last three scored problems. Two or more, averaging 0.8 or better → step up.
 *     Averaging under 0.4 → step down. Otherwise stay.
 *   - Difficulty is 1 (LeetCode Easy, one idea) to 5 (Hard). A new learner starts at 1.
 */
import type { Ctx } from "./services.ts";

export const GENERATED_PREFIX = "gen-";

export interface ScoredProblem {
  id: string;
  title: string;
  difficulty: number;
  score: number;
  outcome: string;
}

export interface Recommendation {
  difficulty: number;
  reason: string;
  recent: ScoredProblem[];
  /** Skills the learner has failed on lately, worst first. Good topics to reinforce. */
  weakSkills: string[];
  /** Generated problems the learner has not passed yet. */
  waiting: { id: string; title: string; difficulty: number }[];
  /** Titles of every existing algorithm problem, so a new one doesn't repeat a scenario. */
  existingTitles: string[];
}

const isDsa = (ctx: Ctx, id: string) => {
  const ch = ctx.content.challenges.get(id);
  return Boolean(ch && (id.startsWith(GENERATED_PREFIX) || ch.meta.skills.some((s) => s.startsWith("dsa."))));
};

export function recommend(ctx: Ctx): Recommendation {
  const rows = ctx.db
    .prepare(
      `SELECT a.id, a.challenge_id, a.status, a.independence, a.ended_at, a.started_at,
              (SELECT COUNT(*) FROM submissions s WHERE s.attempt_id = a.id) AS tries
       FROM attempts a ORDER BY a.id`,
    )
    .all() as { id: number; challenge_id: string; status: string; independence: string | null; started_at: string; ended_at: string | null; tries: number }[];

  // Latest scorable attempt per challenge, in the order the learner last worked on them. An attempt that is
  // still going says nothing yet, so it must not hide an earlier pass of the same problem.
  const latest = new Map<string, (typeof rows)[number]>();
  for (const r of rows) {
    if (!isDsa(ctx, r.challenge_id) || (r.status !== "passed" && r.tries < 3)) continue;
    latest.delete(r.challenge_id); // a Map keeps a key's first position, so re-adding moves it to the end
    latest.set(r.challenge_id, r);
  }

  const scored: ScoredProblem[] = [];
  for (const r of latest.values()) {
    const ch = ctx.content.challenges.get(r.challenge_id)!;
    let score = 0;
    let outcome = `${r.tries} failed tries, not solved`;
    if (r.status === "passed") {
      score = { independent: 1, hinted: 0.75, assisted: 0.4, solution_viewed: 0.1 }[r.independence ?? "assisted"] ?? 0.4;
      outcome = r.independence === "independent" ? "solved alone" : `solved (${r.independence ?? "with help"})`;
    }
    scored.push({ id: ch.meta.id, title: ch.meta.title, difficulty: ch.meta.difficulty, score, outcome });
  }
  const recent = scored.slice(-3);

  let difficulty = 1;
  let reason = "No algorithm problems finished yet, so this starts at the easy end.";
  if (recent.length) {
    const level = Math.max(...recent.map((p) => p.difficulty));
    const avg = recent.reduce((n, p) => n + p.score, 0) / recent.length;
    const pct = Math.round(avg * 100);
    if (recent.length >= 2 && avg >= 0.8) {
      difficulty = Math.min(5, level + 1);
      reason = `You did well on your last ${recent.length} problems (${pct}% score), so this one steps up.`;
    } else if (avg < 0.4) {
      difficulty = Math.max(1, level - 1);
      reason = `Your last ${recent.length} problem(s) took a lot of help (${pct}% score), so this one steps back to rebuild confidence.`;
    } else {
      difficulty = level;
      reason = `Your last ${recent.length} problem(s) went ${pct}% — in the right zone, so this stays at the same level with a fresh idea.`;
    }
  }

  const weak = ctx.db
    .prepare("SELECT skill_id, COUNT(*) AS n FROM evidence WHERE polarity = -1 AND skill_id LIKE 'dsa.%' GROUP BY skill_id ORDER BY n DESC LIMIT 3")
    .all() as { skill_id: string }[];

  const passed = new Set(
    (ctx.db.prepare("SELECT DISTINCT challenge_id FROM attempts WHERE status = 'passed'").all() as { challenge_id: string }[]).map((r) => r.challenge_id),
  );
  const waiting = [...ctx.content.challenges.values()]
    .filter((c) => c.meta.id.startsWith(GENERATED_PREFIX) && !passed.has(c.meta.id))
    .map((c) => ({ id: c.meta.id, title: c.meta.title, difficulty: c.meta.difficulty }));

  return {
    difficulty,
    reason,
    recent,
    weakSkills: weak.map((w) => w.skill_id),
    waiting,
    existingTitles: [...ctx.content.challenges.values()].filter((c) => isDsa(ctx, c.meta.id)).map((c) => c.meta.title),
  };
}
