import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, formatClock, toast } from "../../../../scripts/dom";
import { HttpError, on } from "../../../../scripts/state";
import type { AppContext } from "../../context";
import { Button } from "../../controls";
import { olderServer } from "../../server_restart";
import { ResultCard } from "./check/result";
import { FILES_ONLY, PATH, readRuns, readState } from "./check/words";
import { Details, partHead, readFailure, useAsk } from "./kit";
import { areaOf } from "./words";
import "../../../styles/stackops_check.css";

const AREA = areaOf("check");
type Reading = { state: Awaited<ReturnType<typeof readState>>; runs: Awaited<ReturnType<typeof readRuns>> };

function Warning({ children }: { children: ReactNode }) {
  return (
    <div className="stackops-check-remark warn">
      <Icon name="alert" size={15} />
      <div>{children}</div>
    </div>
  );
}

function failure(error: Error, retry: () => void) {
  const stale = error instanceof HttpError && [404, 405].includes(error.status) && !error.payload?.error;
  return readFailure({
    title: stale ? "Restart the web UI to see this" : "The last check could not be read",
    body: stale ? olderServer() : "The server did not give the result of the last check. Try again, or run the check to make a new one.",
    raw: stale ? "" : error.message,
    retry,
  });
}

function Progress({ reading, starting, reveal }: { reading: Reading; starting: boolean; reveal(id: string): void }) {
  const {
    state: { result },
    runs: { live, ended },
  } = reading;
  if (starting || live)
    return (
      <div className="stackops-check-strip working">
        <i className="ring" />
        <div>
          <strong>Checking the web UI</strong>
          <p>Watch progress or stop the check in the Activity panel.</p>
        </div>
        {live && (
          <Button glyph="terminal" small onClick={() => reveal(live.id)}>
            Show progress
          </Button>
        )}
      </div>
    );
  if (!ended || ended.exit_code === null || ended.finished_at === null || (!ended.stopped && [0, 1].includes(ended.exit_code))) return null;
  if (result && result.started_at + result.seconds >= ended.started_at) return null;
  return (
    <div className="stackops-check-strip">
      <Icon name="alert" size={18} />
      <div>
        <strong>{ended.stopped ? "The last check was stopped" : "The last check broke off"}</strong>
        <p>
          It ended at {formatClock(ended.finished_at)} without a result.{result && " The previous result is shown below."}
        </p>
      </div>
      <Button glyph="terminal" small onClick={() => reveal(ended.id)}>
        Show what happened
      </Button>
    </div>
  );
}

export default function Check({ context: { activity } }: { context: AppContext }) {
  const [reading, setReading] = useState<Reading>();
  const [error, setError] = useState<Error>();
  const [starting, setStarting] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const pending = useRef(false);
  const ask = useAsk(activity, "check");
  useEffect(() => on("data-stale", refresh), [refresh]);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([readState(controller.signal), readRuns(controller.signal)]).then(
      ([state, runs]) => {
        if (controller.signal.aborted) return;
        setReading({ state, runs });
        setError(undefined);
      },
      (reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason : new Error(String(reason)));
      },
    );
    return () => controller.abort();
  }, [revision]);

  const state = reading?.state;
  const busy = starting || Boolean(reading?.runs.live);
  async function run(filesOnly: boolean) {
    if (pending.current || busy) return;
    pending.current = true;
    setStarting(true);
    try {
      await activity.start({
        title: filesOnly ? "Check the web UI's files" : "Check the web UI",
        emoji: AREA.emoji,
        arguments: [...PATH.split(" "), ...(filesOnly ? [FILES_ONLY] : [])],
        interactive: false,
        reveal: true,
      });
      refresh();
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : String(cause));
    } finally {
      pending.current = false;
      setStarting(false);
    }
  }
  return (
    <div className="space-part stackops-check">
      {partHead({
        title: AREA.title,
        lede: "Reads every file of this web UI, then opens each page and view in a hidden browser, with a server of its own and an empty home folder.",
        actions: [
          ask,
          <Button
            glyph="code"
            title="Reads the scripts and stylesheets without opening any page. A few seconds."
            disabled={busy || !state?.node}
            onClick={() => run(true)}
          >
            Check files only
          </Button>,
          <Button
            glyph="play"
            primary
            title="Reads the files, then opens every page and view. A few minutes."
            disabled={busy || !state?.browser}
            onClick={() => run(false)}
          >
            {busy ? "Checking" : "Check everything"}
          </Button>,
        ],
      })}
      {reading && (
        <div className="stackops-check-above">
          {!reading.state.browser && (
            <Warning>
              Only the files can be checked here.{" "}
              <a className="link" href={"#/apps/" + reading.state.browser_program}>
                Install {reading.state.browser_program}
              </a>{" "}
              to open the pages.
            </Warning>
          )}
          {!reading.state.node && <Warning>Install Node.js to check the scripts.</Warning>}
          <Progress reading={reading} starting={starting} reveal={activity.reveal} />
          {reading.state.result_problem && (
            <Warning>
              The result of the last check is kept in a file that could not be read. The next check writes it afresh.
              <Details text={reading.state.result_problem} />
            </Warning>
          )}
        </div>
      )}
      <div className="stackops-check-body">
        {error ? (
          failure(error, refresh)
        ) : !state ? (
          <div className="skeleton card" role="status" aria-label="Loading" />
        ) : state.result ? (
          <ResultCard result={state.result} />
        ) : (
          <section className="notice">
            <h3>No check has run on this machine yet</h3>
            <p>Check everything to see whether every page and view loads. It takes a few minutes, and the result stays here until the next check.</p>
          </section>
        )}
      </div>
    </div>
  );
}
