import { useEffect, useRef, useState, type ReactNode } from "react";
import { asError } from "../../../../../scripts/state";
import type { Activity } from "../../../activity";
import { button } from "../../../widgets";
import { RunCard, outcomeCard } from "../../security/tools_run";
import { startWatched, type Watched } from "./kit";

type Progress = { title: string; note: string; run?: Watched; extra?: ReactNode };
type Outcome = Parameters<typeof outcomeCard>[0];
export function useShareTask(activity: Activity, reload: () => void) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Progress>();
  const [result, finish] = useState<Outcome>();
  const anchor = useRef<HTMLDivElement>(null);
  const current = useRef<Watched>(undefined);
  const mounted = useRef(true);
  const pending = useRef<AbortController>(undefined);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.current?.abort();
      current.current?.show();
    };
  }, []);
  useEffect(() => {
    if (result || progress?.extra) anchor.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [result, progress?.extra]);
  function dismiss() {
    finish(undefined);
  }
  const close = button({ label: "Dismiss", small: true, tone: "ghost", onclick: dismiss });
  async function start(job: (signal: AbortSignal) => Promise<void>) {
    if (busy) return;
    const controller = (pending.current = new AbortController());
    setBusy(true);
    dismiss();
    try {
      await job(controller.signal);
    } catch (error) {
      current.current?.show();
      finish({ tone: "bad", title: "Sharing could not continue", body: asError(error).message, actions: [close] });
    } finally {
      current.current = undefined;
      pending.current = undefined;
      setProgress(undefined);
      setBusy(false);
      if (mounted.current) reload();
    }
  }
  async function launch(title: string, note: string, options: Parameters<typeof startWatched>[1]) {
    setProgress({ title, note });
    const run = await startWatched(activity, options);
    if (!mounted.current) run.show();
    current.current = run;
    setProgress({ title, note, run });
    return run;
  }
  const outcome = (
    <div className="share-outcome" ref={anchor}>
      {progress ? (
        <>
          <RunCard title={progress.title} note={progress.note} onShow={() => progress.run?.show()} onStop={() => progress.run?.stop()} />
          {progress.extra}
        </>
      ) : (
        result && outcomeCard(result)
      )}
    </div>
  );
  return { outcome, busy, launch, start, setProgress, finish, dismiss, close };
}
