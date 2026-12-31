import { useEffect, useState } from "react";
import type * as W from "../../../../../api/contracts";
import { asError, request, state } from "../../../../../scripts/state";
import { lookForCopy } from "../guard/api";
import { API } from "../words";

// What the Projects page reads (`projects_routes.py`): the list with where each project stands, and what adding a folder would find.
// The last answer is kept, so the Sync all dialog says at once what it would do and corrects itself when the fresh reading is in.
let last: W.ProjectsList | undefined;
export const lastProjects = () => last;
export async function readProjects(signal: AbortSignal) {
  last = await request<W.ProjectsList>("GET", `${API}/list`, undefined, signal);
  return last;
}
export const previewRegister = (directory: string, signal: AbortSignal) =>
  request<W.RegisterPreview>(
    "GET",
    `${API}/register/preview?${new URLSearchParams({ directory, base: state.settings.workingDirectory })}`,
    undefined,
    signal,
  );

export type CopyReading = { phase: "looking" } | { phase: "failed"; message: string } | { phase: "done"; look: W.CopyLook };

// Whether an encrypted copy is in the cloud is asked of the cloud, so an answer is kept for a few minutes: coming back to the page does not
// ask again. Reading the page again, or a run that ended, forgets them all.
const KEEP_MILLISECONDS = 5 * 60_000;
const kept = new Map<string, { at: number; look: W.CopyLook }>();
export const forgetCopies = () => kept.clear();

// The cloud's answer for each project kept as an encrypted copy, by the project's path. Each is asked on its own, so one slow cloud does
// not hold the others back.
export function useCopies(projects: W.ProjectView[] | undefined) {
  const [readings, setReadings] = useState(new Map<string, CopyReading>());
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const next = new Map<string, CopyReading>();
    for (const project of projects ?? []) {
      if (!project.guarded || !project.cloud || !project.remote_path) continue;
      const key = `${project.cloud}:${project.remote_path}`;
      const known = kept.get(key);
      if (known && Date.now() - known.at < KEEP_MILLISECONDS) {
        next.set(project.path, { phase: "done", look: known.look });
        continue;
      }
      next.set(project.path, { phase: "looking" });
      const settle = (reading: CopyReading) => {
        if (!signal.aborted) setReadings(previous => new Map(previous).set(project.path, reading));
      };
      void lookForCopy(project.cloud, project.remote_path, signal).then(
        look => {
          if (!look.problem) kept.set(key, { at: Date.now(), look });
          settle({ phase: "done", look });
        },
        cause => settle({ phase: "failed", message: asError(cause).message }),
      );
    }
    setReadings(next);
    return () => controller.abort();
  }, [projects]);
  return readings;
}
