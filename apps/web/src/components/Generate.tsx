import { useEffect, useState } from "react";
import type { GenerationStatus } from "@1pe/contracts";
import { api } from "../api.ts";
import { Button, Card, Difficulty, ErrorNote, Label, Pill } from "./ui.tsx";

const LEVEL = ["", "Easy", "Easy+", "Medium", "Medium+", "Hard"];

/**
 * "Generate next problem": Claude writes a fresh LeetCode-style problem, aimed at the level your recent
 * results suggest. It takes a few minutes; the page keeps polling and links to it when it's ready.
 */
export function GeneratePanel({ onReady }: { onReady?: () => void }) {
  const [s, setS] = useState<GenerationStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => api.generation().then(setS).catch((e) => setError(String(e.message ?? e)));
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    if (s?.status !== "running") return;
    const t = setInterval(async () => {
      const next = await api.generation().catch(() => null);
      if (!next) return;
      setS(next);
      if (next.status !== "running") onReady?.();
    }, 2500);
    return () => clearInterval(t);
  }, [s?.status]);

  const start = async () => {
    setError(null);
    try {
      setS(await api.generate());
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (!s) return error ? <ErrorNote error={error} /> : null;
  const running = s.status === "running";
  const blocked = s.next.waiting.length >= 2;

  return (
    <Card className="space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Label>Fresh problem from Claude</Label>
          <p className="mt-1 text-sm text-muted">
            Next one aims at <strong className="text-ink">{LEVEL[s.next.difficulty]}</strong>. {s.next.reason}
          </p>
        </div>
        <Button variant="primary" onClick={start} disabled={running || blocked}>
          {running ? "Writing…" : "Generate next problem"}
        </Button>
      </div>

      {s.next.recent.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs text-muted">
          {s.next.recent.map((p) => (
            <Pill key={p.id} tone={p.score >= 0.75 ? "ok" : p.score >= 0.4 ? "info" : "bad"}>
              {p.title}: {p.outcome}
            </Pill>
          ))}
        </div>
      )}

      {running && (
        <p className="text-sm text-muted">
          {s.progress ?? "Working"}… This takes a few minutes. You can keep using the app.
        </p>
      )}
      {s.status === "done" && s.challengeId && (
        <p className="text-sm">
          Ready: <a className="font-medium text-accent underline" href={`#/challenge/${s.challengeId}`}>{s.title}</a>{" "}
          {s.difficulty && <Difficulty n={s.difficulty} />}
        </p>
      )}
      {s.status === "failed" && <ErrorNote error={s.error} />}
      {blocked && (
        <p className="text-sm text-muted">
          You have {s.next.waiting.length} generated problems waiting:{" "}
          {s.next.waiting.map((w, i) => (
            <span key={w.id}>
              {i > 0 && ", "}
              <a className="text-accent underline" href={`#/challenge/${w.id}`}>{w.title}</a>
            </span>
          ))}
          . Solve one first.
        </p>
      )}
      <ErrorNote error={error} />
    </Card>
  );
}
