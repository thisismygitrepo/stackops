import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon, formatClock, toast } from "../../../../scripts/dom";
import { HttpError, on } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import type { AppContext } from "../../context";
import { Button } from "../../controls";
import { olderServer, restartOffer } from "../../server_restart";
import { ResultCard } from "./check/result";
import { FILES_ONLY, PATH, readRuns, readState } from "./check/words";
import { areaOf, PAGE_ADDRESS, PAGE_TITLE } from "./words";
import "../../../styles/stackops_check.css";

const AREA = areaOf("check");
const ABOUT = "Runs devops self check-webui. It reads every script and stylesheet and opens each route in an isolated browser.";
type Reading = { state: Awaited<ReturnType<typeof readState>>; runs: Awaited<ReturnType<typeof readRuns>> };

function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="stackops-check-remark warn">
      <Icon name="alert" size={15} />
      <span>{children}</span>
    </p>
  );
}

function ReadFailure({ error, retry }: { error: Error; retry(): void }) {
  const stale = error instanceof HttpError && [404, 405].includes(error.status) && !error.payload?.error;
  return (
    <section className="notice bad" role="alert">
      <h3>{stale ? "Restart the web UI to see this" : "The last check could not be read"}</h3>
      <p>{stale ? olderServer() : error.message}</p>
      <div className="dialog-actions">
        <Button glyph="refresh" small onClick={retry}>
          Try again
        </Button>
        {restartOffer()}
      </div>
    </section>
  );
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

export default function Check({ context: { activity, tools } }: { context: AppContext }) {
  const [reading, setReading] = useState<Reading>();
  const [error, setError] = useState<Error>();
  const [starting, setStarting] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const pending = useRef(false);
  const ask = useMemo(
    () =>
      agentButton(activity, {
        title: AREA.title,
        about: ABOUT,
        commands: AREA.commands,
        ideas: ["What does this problem mean, and which file is it in?", "Fix the problems the last check found."],
      }),
    [activity],
  );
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
      <header className="view-head">
        <div className="view-title">
          <a className="part-back" href={PAGE_ADDRESS}>
            <Icon name="back" size={18} />
            <span>{PAGE_TITLE}</span>
          </a>
          <h2>{AREA.title}</h2>
          <p>Read every file of this web UI, then open each page and view in a hidden browser with its own server and an empty home folder.</p>
        </div>
        <div className="view-actions">
          {ask}
          <Button glyph="sliders" className="ghost" onClick={() => tools.open(PATH, { plain: true })}>
            All options
          </Button>
          <Button
            glyph="code"
            title="Read the scripts and stylesheets without opening any pages"
            disabled={busy || !state?.node}
            onClick={() => run(true)}
          >
            Files only
          </Button>
          <Button
            glyph="play"
            primary
            title="Read files and open all pages and views. Takes a few minutes."
            disabled={busy || !state?.browser}
            onClick={() => run(false)}
          >
            Check everything
          </Button>
        </div>
      </header>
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
          {reading.state.result_problem && <Warning>{reading.state.result_problem}</Warning>}
        </div>
      )}
      <div className="stackops-check-body">
        {error ? (
          <ReadFailure error={error} retry={refresh} />
        ) : !state ? (
          <div className="skeleton card" role="status" aria-label="Loading" />
        ) : state.result ? (
          <ResultCard result={state.result} />
        ) : (
          <section className="notice">
            <h3>No check has run on this machine yet</h3>
            <p>Check everything to see whether every page and view loads. The result stays here until the next check.</p>
          </section>
        )}
      </div>
    </div>
  );
}
