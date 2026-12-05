/**
 * The quality gate for one challenge. Used by `pnpm validate:content` and by the problem
 * generator, so a generated problem has to clear exactly the bar the hand-written ones do.
 */
import type { LoadedChallenge } from "./content.ts";
import { runTests } from "./runner.ts";

export async function checkChallenge(ch: LoadedChallenge): Promise<{ problems: string[]; passed: number }> {
  const problems: string[] = [];
  const suites = { publicTests: ch.publicTests, hiddenTests: ch.hiddenTests };

  const ref = await runTests(ch.solution, suites);
  if (ref.failed > 0 || ref.passed === 0) {
    problems.push(`reference solution fails: ${ref.cases.filter((c) => !c.passed).map((c) => c.name).join(", ")}`);
  }
  if (!ref.cases.some((c) => c.hidden)) problems.push("no hidden tests");

  const starter = await runTests(ch.starter, suites);
  if (starter.failed === 0) problems.push("starter code already passes every test");

  if (ch.wrongSolutions.length === 0) problems.push("no wrong/ solutions: can't prove the tests discriminate");
  for (const w of ch.wrongSolutions) {
    const r = await runTests(w.code, suites);
    if (r.failed === 0) problems.push(`wrong/${w.name} passes every test: the tests miss this mistake`);
  }

  if (ch.meta.hints.length < 3) problems.push("needs at least 3 progressive hints");
  if (ch.meta.difficulty === 1 && !ch.meta.lesson) problems.push("beginner (difficulty 1) challenges must include a lesson");
  return { problems, passed: ref.passed };
}
