import { memo, useEffect, useMemo, useState } from "react";
import type { ScriptText } from "../../../../api/contracts";
import { Icon, splitArguments, toast } from "../../../../scripts/dom";
import { api } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import type { AppContext } from "../../context";
import { Button } from "../../controls";
import { editFile } from "../../space_kit";
import { copyChip, pathChip } from "../../widgets";
import { formatBytes, relativeTime } from "../../words";
import { ScriptFace } from "./script_row";
import { ONLINE, canChange, commandLine, fileOf, folderOf, kindLabel, placeLabel, runArguments, runsHere, type Script } from "./words";

function placeOf(script: Script) {
  return {
    title: fileOf(script),
    commands: ["devops scripts run", "devops scripts edit"],
    files: [{ label: `the script (${placeLabel(script.source).toLowerCase()})`, path: script.path }],
    about: script.summary || "One of the scripts StackOps keeps to hand.",
    notes: canChange(script.source)
      ? []
      : ["This script is not one of the person's own, so it must not be changed where it is. To change it, offer a copy among their own scripts."],
    ideas: [
      "Explain what this script does, step by step",
      canChange(script.source) ? "Change this script so that …" : "Make me my own copy of this script that …",
    ],
  };
}

const Code = memo(function Code({ text }: ScriptText) {
  return (
    <pre className="script-code">
      {text
        .replace(/\n$/, "")
        .split("\n")
        .map((line, index) => (
          <span key={index}>{line}</span>
        ))}
    </pre>
  );
});

function Source({ base, script }: { base: string; script: Script }) {
  const { name, source, path, size, modified } = script;
  const [result, setResult] = useState<ScriptText | { error: string }>();
  useEffect(() => {
    const request = new AbortController();
    api.scriptText(base, { name, source }, request.signal).then(
      answer => {
        if (!request.signal.aborted) setResult(answer);
      },
      (error: Error) => {
        if (!request.signal.aborted) setResult({ error: error.message });
      },
    );
    return () => request.abort();
  }, [base, name, source, path, size, modified]);

  const link = useMemo(() => (source === ONLINE ? copyChip(path) : pathChip(path)), [source, path]);
  const command = useMemo(() => copyChip(commandLine(script)), [script]);
  return (
    <div className="prompt-scroll prompt-in" tabIndex={0}>
      {!result ? (
        [0, 1, 2, 3].map(index => <div className="skeleton row" key={index} />)
      ) : "text" in result ? (
        <Code text={result.text} />
      ) : (
        <div className="notice">
          <span className="notice-glyph">
            <Icon name="report" size={22} />
          </span>
          <h3>Its text is not shown</h3>
          <p>{result.error}</p>
        </div>
      )}
      {result && (
        <footer className="prompt-origin">
          <span>{source === ONLINE ? "Fetched from" : "Kept in"}</span>
          {link}
          <span>From a terminal</span>
          {command}
        </footer>
      )}
    </div>
  );
}

interface ReaderProps {
  activity: AppContext["activity"];
  script: Script;
  base: string;
  drafts: Map<string, string>;
  onBack: () => void;
}

export const ScriptReader = memo(function ScriptReader({ activity, script, base, drafts, onBack }: ReaderProps) {
  const name = fileOf(script);
  const ask = useMemo(() => agentButton(activity, () => placeOf(script), { small: true }), [activity, script]);

  function run() {
    const args = runArguments(script, splitArguments(drafts.get(script.path) ?? ""));
    activity
      .start({ title: `Run ${name}`, emoji: "🚀", arguments: args, interactive: true, reveal: true })
      .catch((error: Error) => toast(error.message));
  }

  return (
    <article className="prompt-reader">
      <header className="prompt-head">
        <button className="icon-btn prompt-back" type="button" title="Back to all scripts" aria-label="Back to all scripts" onClick={onBack}>
          <Icon name="back" />
        </button>
        <ScriptFace script={script} size={46} />
        <div className="prompt-title">
          <span className="overline">{[placeLabel(script.source), folderOf(script)].filter(Boolean).join(" · ")}</span>
          <h2>{name}</h2>
        </div>
        <div className="prompt-actions">
          {ask}
          {canChange(script.source) && (
            <Button
              glyph="terminal"
              title="Opens the file in a text editor inside the activity panel. It is checked when you close the editor."
              onClick={() => editFile(activity, { title: name, kind: "script", path: script.path })}
            >
              Edit
            </Button>
          )}
        </div>
      </header>
      {script.summary && <p className="prompt-blurb">{script.summary}</p>}
      <form
        className="script-run"
        onSubmit={event => {
          event.preventDefault();
          run();
        }}
      >
        <input
          className="text-input script-arguments"
          type="text"
          placeholder="Arguments to pass on, if it takes any"
          aria-label="Arguments passed on to the script"
          title="Passed on to the script as they are. Quotes keep words with spaces together."
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          defaultValue={drafts.get(script.path) ?? ""}
          onChange={event => {
            if (event.target.value) drafts.set(script.path, event.target.value);
            else drafts.delete(script.path);
          }}
        />
        <Button glyph="play" primary type="submit" title="Runs in the activity panel, where it can also be typed into and stopped">
          Run
        </Button>
      </form>
      <div className="prompt-meta">
        <span className="pill">{kindLabel(script)}</span>
        {!runsHere(script) && <span className="pill warn">Made for another system</span>}
        <span className="dim">
          {script.modified === undefined
            ? "Not on this machine: it is fetched each time it is run"
            : `${formatBytes(script.size)} · changed ${relativeTime(script.modified)}`}
        </span>
      </div>
      <Source base={base} script={script} />
    </article>
  );
});
