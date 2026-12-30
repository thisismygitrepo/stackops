import { useEffect, useState } from "react";
import { asError } from "../../../../../scripts/state";
import type * as W from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { icon, toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { consoleText } from "../../../console_session";
import { showSheet, type Close } from "../../../overlays";
import { button, notice, skeleton } from "../../../widgets";
import { useLock, LockFields, removeSecret } from "../lock";
import { PATHS, countRepositories, failureWords, shownPath, standingWords } from "../words";
import { readGuardState } from "../guard/api";
import { previewGoBack } from "./api";
import { blockedWords } from "./words";

// One repository of the preview: where it is now, where it would be put, and whether the commit has to be fetched first.
function previewRow(repository: W.PreviewedRepository) {
  return (
    <li key={repository.path} className={`projects-versions-move${repository.changed ? "" : " still"}`}>
      <strong>{repository.path}</strong>
      {repository.changed ? <code>{repository.now ? standingWords(repository.now) : "unknown"}</code> : <span />}
      {repository.changed ? icon("arrow", 14) : icon("check", 14)}
      <code>{standingWords(repository)}</code>
      {repository.changed && repository.needs_fetch && (
        <span
          className="pill"
          title={
            repository.guarded
              ? "The commit is not on this machine. It is brought in from the encrypted copy first."
              : "The commit is not on this machine. It is fetched from the Git host first."
          }
        >
          fetched first
        </span>
      )}
    </li>
  );
}

interface Props {
  context: AppContext;
  directory: string;
  version: W.VersionView;
  onDone: () => void;
}
type Preview = { view: W.PreviewView; ownKey: boolean };
export function openGoBack(props: Props) {
  return showSheet({ label: `Go back to ${props.version.version}`, wide: true }, close => <GoBack {...props} close={close} />);
}
function GoBack({ context: { activity, tools }, directory, version, onDone, close }: Props & { close: Close }) {
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const [busy, setBusy] = useState(false);
  const lock = useLock(preview?.ownKey ?? false);
  const view = preview?.view;
  const moving = view?.repositories.filter(item => item.changed) ?? [];
  const still = view?.repositories.filter(item => !item.changed) ?? [];
  const locked = moving.filter(item => item.needs_fetch && item.guarded);
  const problem = locked.length ? lock.problem : "";

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      setError("");
      setPreview(undefined);
      try {
        const next = await previewGoBack(directory, version.version, signal);
        const needsKey = !next.blocked && next.repositories.some(item => item.changed && item.needs_fetch && item.guarded);
        const [guard] = needsKey ? await Promise.all([readGuardState(signal), import("../../../../styles/projects_guard.css")]) : [];
        if (signal.aborted) return;
        setPreview({ view: next, ownKey: guard?.own_key ?? false });
        if (guard?.own_key) lock.setMethod("key");
      } catch (cause) {
        if (!signal.aborted) setError(asError(cause).message);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, directory, version.version]);

  async function run() {
    if (busy || !view || view.blocked || !moving.length || problem) return;
    setBusy(true);
    let secret: string | null = null;
    try {
      const key = locked.length ? await lock.toArguments() : { arguments: [], secret: null };
      secret = key.secret;
      close();
      const task = await activity.start({
        title: `Go back to ${version.version}`,
        emoji: "🔀",
        arguments: [...PATHS.checkout.split(" "), version.version, "--directory", directory, ...key.arguments],
        interactive: false,
        reveal: true,
      });
      const summary = await task.done;
      onDone();
      if (summary.exit_code !== 0 && !summary.stopped) toast(failureWords(consoleText(task.terminal)));
    } catch (cause) {
      toast(asError(cause).message);
      setBusy(false);
    } finally {
      void removeSecret(secret);
    }
  }

  const again = button({ label: error ? "Try again" : "Look again", glyph: "refresh", small: true, onclick: () => retry(n => n + 1) });
  return (
    <>
      <div className="sheet-body">
        <header className="tool-head">
          <div>
            <span className="overline">Versions of {shownPath(directory)}</span>
            <h1>Go back to “{version.version}”</h1>
            <p>{version.message}</p>
          </div>
        </header>
        <div className="projects-versions-preview">
          {error ? (
            notice({ glyph: "alert", tone: "bad", title: "The preview could not be made", body: error, action: again })
          ) : !view ? (
            skeleton(3, "row")
          ) : view.blocked ? (
            notice({ glyph: "lock", tone: "bad", title: "Going back is not possible right now", body: blockedWords(view.blocked), action: again })
          ) : (
            <>
              <p className="projects-versions-lead">
                {!moving.length
                  ? "Every repository is already where this version had it. There is nothing to do."
                  : `${countRepositories(moving.length)} will be put back where this version had ${moving.length === 1 ? "it" : "them"}.${still.length ? ` ${still.length} ${still.length === 1 ? "is" : "are"} there already.` : ""}`}
              </p>
              <ul className="projects-versions-moves">{[...moving, ...still].map(previewRow)}</ul>
              {!!moving.length && (
                <p className="projects-versions-reason">
                  {icon("info", 14)}
                  <span>
                    Before a branch is moved, the commit it was on is kept in that repository under a recovery reference, and the run lists them when
                    it ends.
                  </span>
                </p>
              )}
              {!!locked.length && (
                <div className="projects-versions-locked">
                  <p>
                    {locked.map(item => item.path).join(", ")} {locked.length === 1 ? "has" : "have"} to fetch the commit from{" "}
                    {locked.length === 1 ? "its" : "their"} encrypted copy first.
                  </p>
                  <LockFields lock={lock} />
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(
          activity,
          {
            title: "Go back to a version",
            commands: [PATHS.checkout],
            notes: [`The version is “${version.version}” in ${directory}.`],
            ideas: ["What exactly will this change, and how do I undo it?"],
          },
          { small: true },
        )}
        {button({
          label: "All options",
          glyph: "sliders",
          tone: "ghost",
          small: true,
          disabled: busy,
          title: "The command's own form, with every option it has",
          onclick: () => {
            close();
            void tools.open(PATHS.checkout, { plain: true, preset: { version: version.version, directory } });
          },
        })}
        <span className="tool-problem">{!busy && problem}</span>
        {button({ label: "Cancel", disabled: busy, onclick: () => close() })}
        {button({
          label: !view || view.blocked ? "Go back" : moving.length ? `Move ${countRepositories(moving.length)}` : "Nothing to move",
          glyph: "back",
          tone: "primary",
          disabled: busy || !!view?.blocked || !moving.length || !!problem,
          onclick: run,
        })}
      </div>
    </>
  );
}
