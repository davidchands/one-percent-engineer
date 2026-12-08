/**
 * Fresh problems on demand.
 *
 * "Generate next problem" runs the local `claude` CLI headless (it uses the Claude Code login you
 * already have, so no API key), tells it the learner's results and the difficulty to aim for
 * (adaptive.ts), and lets the dsa-challenge skill write a challenge folder. Nothing it writes is
 * trusted: when it finishes, the server loads the new folder and runs it through the same gate as
 * hand-written content (reference passes, starter fails, every wrong solution is caught). A problem
 * that fails is moved to data/rejected/ and never shown.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GENERATED_PREFIX, recommend, type Recommendation } from "./adaptive.ts";
import { checkChallenge } from "./challenge-check.ts";
import { CONTENT_DIR, loadContent } from "./content.ts";
import type { Ctx } from "./services.ts";
import { ServiceError } from "./services.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const TIMEOUT_MS = 15 * 60_000;

export interface GenState {
  status: "idle" | "running" | "done" | "failed";
  startedAt: string | null;
  finishedAt: string | null;
  difficulty: number | null;
  reason: string | null;
  /** What Claude is doing right now, one short line. */
  progress: string | null;
  challengeId: string | null;
  title: string | null;
  error: string | null;
}

/** Runs Claude with a prompt and resolves when it exits. Replaced in tests. */
export type ClaudeRunner = (prompt: string, onProgress: (line: string) => void) => Promise<void>;

const states = new WeakMap<Ctx, GenState>();
const idle = (): GenState => ({
  status: "idle", startedAt: null, finishedAt: null, difficulty: null, reason: null,
  progress: null, challengeId: null, title: null, error: null,
});

export function generationState(ctx: Ctx): GenState {
  return states.get(ctx) ?? idle();
}

export function generationPreview(ctx: Ctx): Recommendation {
  return recommend(ctx);
}

export function buildPrompt(brief: Recommendation): string {
  return [
    "You are running headless inside the 1% Engineer repository. Read .claude/skills/dsa-challenge/SKILL.md and follow it exactly to write ONE new problem.",
    "The learner finds problems too technical: follow the \"Plain English comes first\" rules strictly, with short, simple, everyday wording.",
    "Only create files inside content/challenges/gen-<name>/. Do not edit anything else, do not run git, do not restart anything.",
    "",
    "The learner's brief (JSON, the source of truth for difficulty and topic):",
    JSON.stringify(
      {
        difficulty: brief.difficulty,
        whyThisDifficulty: brief.reason,
        recentResults: brief.recent,
        weakSkills: brief.weakSkills,
        existingTitles: brief.existingTitles,
      },
      null,
      2,
    ),
  ].join("\n");
}

function claudeBinary(): string {
  if (process.env.CLAUDE_BIN) return process.env.CLAUDE_BIN;
  const local = join(homedir(), ".local/bin/claude");
  return existsSync(local) ? local : "claude";
}

/** Runs the real CLI. The tool allow-list lets it write the challenge and run the validator, nothing more. */
export const runClaudeCli: ClaudeRunner = (prompt, onProgress) =>
  new Promise((resolveRun, reject) => {
    const args = [
      "-p", prompt,
      "--permission-mode", "acceptEdits",
      "--allowedTools", "Read", "Glob", "Grep", "Write", "Edit", "Bash(pnpm validate:content:*)", "Bash(ls:*)",
      "--output-format", "stream-json", "--verbose",
    ];
    if (process.env.GENERATOR_MODEL) args.push("--model", process.env.GENERATOR_MODEL);
    const extra = [dirname(process.execPath), join(homedir(), ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin"];
    const env = { ...process.env, PATH: [...extra, process.env.PATH ?? "/usr/bin:/bin"].join(":") };
    const child = spawn(claudeBinary(), args, { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Claude took longer than 15 minutes, so it was stopped."));
    }, TIMEOUT_MS);
    let buf = "";
    let err = "";
    child.stdout.on("data", (d: Buffer) => {
      buf += d.toString();
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        const msg = progressLine(line);
        if (msg) onProgress(msg);
      }
    });
    child.stderr.on("data", (d: Buffer) => (err += d.toString()));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`Couldn't start the claude command (${e.message}). Is Claude Code installed and logged in?`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolveRun();
      else reject(new Error(`Claude exited with code ${code}. ${err.trim().split("\n").slice(-3).join(" ")}`.trim()));
    });
  });

/** Turns one stream-json line into a short human-readable status, or null. */
function progressLine(line: string): string | null {
  try {
    const m = JSON.parse(line) as { type?: string; message?: { content?: { type: string; name?: string; input?: Record<string, unknown> }[] } };
    if (m.type !== "assistant") return null;
    for (const c of m.message?.content ?? []) {
      if (c.type !== "tool_use") continue;
      const file = String(c.input?.file_path ?? "");
      if (c.name === "Write" || c.name === "Edit") return `Writing ${file.split("/").slice(-2).join("/")}`;
      if (c.name === "Bash") return String(c.input?.command ?? "").includes("validate") ? "Checking the problem against its tests" : "Working";
      if (c.name === "Read") return "Reading examples";
    }
  } catch {
    /* not JSON */
  }
  return null;
}

const genDirs = () => new Set(readdirSync(join(CONTENT_DIR, "challenges")).filter((d) => d.startsWith(GENERATED_PREFIX)));

function quarantine(id: string) {
  const to = join(ROOT, "data", "rejected");
  mkdirSync(to, { recursive: true });
  renameSync(join(CONTENT_DIR, "challenges", id), join(to, `${id}-${Date.now()}`));
}

/** Swap freshly loaded skills and challenges into the live content. */
function reload(ctx: Ctx) {
  const fresh = loadContent();
  ctx.content.skills = fresh.skills;
  ctx.content.challenges = fresh.challenges;
}

export function startGeneration(ctx: Ctx, run: ClaudeRunner = runClaudeCli): GenState {
  const current = generationState(ctx);
  if (current.status === "running") throw new ServiceError(409, "A problem is already being written. Give it a few minutes.");
  const brief = recommend(ctx);
  if (brief.waiting.length >= 2) {
    throw new ServiceError(409, `You already have ${brief.waiting.length} generated problems waiting (${brief.waiting.map((w) => w.title).join(", ")}). Solve one first, then ask for the next.`);
  }
  const state: GenState = {
    ...idle(), status: "running", startedAt: new Date().toISOString(), difficulty: brief.difficulty, reason: brief.reason, progress: "Starting Claude",
  };
  states.set(ctx, state);

  const before = genDirs();
  void (async () => {
    try {
      await run(buildPrompt(brief), (line) => (state.progress = line));
      state.progress = "Checking the new problem";
      const added = [...genDirs()].filter((d) => !before.has(d));
      if (added.length === 0) throw new Error("Claude finished without writing a problem.");

      // One broken file must not take the whole app down: if the content no longer loads, set the new folders aside.
      try {
        loadContent();
      } catch (e) {
        for (const id of added) quarantine(id);
        throw new Error(`The new problem didn't load (${(e as Error).message.split("\n")[0]}). It was set aside in data/rejected/.`);
      }
      const fresh = loadContent();
      const good: string[] = [];
      const bad: string[] = [];
      for (const id of added) {
        const ch = fresh.challenges.get(id);
        const { problems } = ch ? await checkChallenge(ch) : { problems: ["challenge.yaml missing or its id doesn't match the folder"] };
        if (problems.length) {
          bad.push(`${id}: ${problems[0]}`);
          quarantine(id);
        } else good.push(id);
      }
      if (good.length === 0) throw new Error(`The new problem failed its own tests (${bad.join("; ")}). It was set aside in data/rejected/.`);
      reload(ctx);
      state.status = "done";
      state.challengeId = good[0]!;
      state.title = ctx.content.challenges.get(good[0]!)?.meta.title ?? good[0]!;
      state.progress = null;
    } catch (e) {
      state.status = "failed";
      state.error = (e as Error).message;
      state.progress = null;
    } finally {
      state.finishedAt = new Date().toISOString();
    }
  })();
  return state;
}
