import type * as Wire from "../../../../../api/contracts";
import { useEffect, useState } from "react";
import { Choices } from "../choice";
import { Button, Segments } from "../../../controls";
import { api, state } from "../../../../../scripts/state";
import { capture, markStale, query } from "../../../data";
import { showDialog } from "../../../overlays";
import { avatar, highlight, skeleton, notice } from "../../../widgets";
import { plural } from "../../../words";
import { fileOf, placeLabel } from "../../scripts/words";
import { readLayouts } from "../autostart/api";
import { type Rhythm, CLOCKED, DEFAULT_TIME, KINDS, NAME_PATTERN, NEW_ARGUMENTS, RHYTHMS, nameFrom, scheduleOf, whenWords } from "./words";

type Choice = { key: string; title: string; blurb: string; target: string; runs: string };

const PROMPTS_ARGUMENTS = ["agents", "run-prompt", "--list", "--json"];
// What runs each kind of script in a routine. A shell script belongs to the system it is written for.
const RUNNERS: Record<string, string> = { ".py": "uv", ".sh": "bash", ".ps1": "PowerShell" };
const WHERES = [
  ["here", "This machine only"],
  ["any", "Every machine"],
] as const;

// What can be picked, by kind: the saved prompts as the Agents page lists them, the scripts as the Scripts page does, and the layouts saved
// in the dotfiles. A list that could not be read says so in its own tab and leaves the other two usable.
async function readLists() {
  const scriptsHere = state.boot.platform === "Windows" ? [".py", ".ps1"] : [".py", ".sh"];
  const listed = <T,>(reading: Promise<T>, build: (answer: T) => Choice[]) =>
    reading.then(
      answer => ({ items: build(answer), problem: "" }),
      error => ({ items: [], problem: error.message }),
    );
  const [prompt, script, layout] = await Promise.all([
    listed(query<Wire.PromptCatalog>(PROMPTS_ARGUMENTS), ({ json }) =>
      (json?.prompts ?? []).map(saved => ({
        key: `${saved.source}\n${saved.name}`,
        title: saved.name,
        blurb: saved.description || saved.group || "",
        target: saved.name,
        runs: `An agent runs the saved prompt ${saved.name}`,
      })),
    ),
    listed(api.scripts(state.settings.workingDirectory), ({ places }) =>
      places.flatMap(place =>
        place.scripts
          .filter(found => scriptsHere.includes(found.suffix))
          .map(found => ({
            key: `${place.name}\n${found.name}`,
            title: fileOf(found),
            blurb: placeLabel(place.name),
            target: found.path,
            runs: `${RUNNERS[found.suffix]} runs ${fileOf(found)}`,
          })),
      ),
    ),
    listed(readLayouts(), ({ layouts }) =>
      layouts.map(saved => ({
        key: saved.name,
        title: saved.name,
        blurb: `${plural(saved.tabs, "tab")} · ${plural(saved.panes, "pane")}`,
        target: saved.name,
        runs: `StackOps launches the layout ${saved.name} in the background`,
      })),
    ),
  ]);
  return { prompt, script, layout };
}

// The dialog a routine is written from: what it runs, picked from what the machine has, then its name, when it runs and where. Writing it
// is what `devops routines new` does, and Dagu checks the file before it is kept. Nothing is run. `onWritten` is handed the routine's name.
type RoutineProps = { standing: Wire.RoutinesStanding; onWritten(name: string): void };
export function openNewRoutine(props: RoutineProps) {
  return showDialog({ label: "New routine", size: "routines-new" }, close => <NewRoutine {...props} close={close} />);
}

function NewRoutine({ standing, onWritten, close }: RoutineProps & { close(): void }) {
  const [lists, setLists] = useState<Awaited<ReturnType<typeof readLists>>>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    readLists().then(
      data => {
        if (active) setLists(data);
      },
      (error: unknown) => {
        if (active) setError(error instanceof Error ? error.message : String(error));
      },
    );
    return () => {
      active = false;
    };
  }, []);
  const [kind, setKind] = useState<Wire.RoutineKind>("prompt");
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<Choice | null>(null);
  const [rhythm, setRhythm] = useState<Rhythm>("daily");
  const [where, setWhere] = useState<(typeof WHERES)[number][0]>("here");
  const [time, setTime] = useState<string>(DEFAULT_TIME);
  const [custom, setCustom] = useState("");
  const [name, setName] = useState("");
  const [named, setNamed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  if (error) return notice({ glyph: "alert", tone: "bad", title: "This list could not be read", body: error });
  if (!lists) return skeleton(4, "row");
  const all = lists[kind].items;
  const term = text.trim().toLowerCase();
  const matches = (item: Choice, value: string) => (item.title + " " + item.blurb).toLowerCase().includes(value);
  function pick(item: Choice) {
    setChosen(item);
    if (!named) setName(nameFrom(item.title));
    setProblem("");
  }
  const taken = standing.routines.some(routine => routine.name === name);
  const nameProblem = !name
    ? ""
    : !NAME_PATTERN.test(name)
      ? "Letters, digits, dashes, dots and underscores, forty at most."
      : taken
        ? "A routine with this name is already there."
        : "";
  const disabled = saving || !chosen || !name || Boolean(nameProblem) || (rhythm === "custom" && !custom.trim());
  async function store() {
    if (disabled || !chosen) return;
    setSaving(true);
    const schedule = scheduleOf(rhythm, time || DEFAULT_TIME, custom);
    try {
      await capture([
        ...NEW_ARGUMENTS,
        name,
        "--kind",
        kind,
        "--target",
        chosen.target,
        ...(schedule ? ["--schedule", schedule] : []),
        ...(where === "any" ? ["--any-machine"] : []),
      ]);
      close();
      markStale();
      onWritten(name);
    } catch (error) {
      setSaving(false);
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }
  return (
    <>
      <div className="routines-new-head">
        <h2>New routine</h2>
        <p>Pick what it runs, then when and where. Dagu runs it. Nothing is run now.</p>
      </div>
      <Choices
        prefix="routines-new"
        kinds={KINDS}
        kind={kind}
        items={all.filter(item => matches(item, term))}
        chosen={chosen}
        text={text}
        problem={lists[kind].problem}
        problemTitle="This list could not be read"
        leave={close}
        pick={pick}
        changeKind={value => {
          setKind(value);
          setText("");
          setChosen(null);
          setProblem("");
        }}
        search={value => {
          setText(value);
          if (chosen && !matches(chosen, value.trim().toLowerCase())) setChosen(null);
        }}
        render={(item, selected) => (
          <button className="prompt-row" type="button" role="option" aria-selected={selected} tabIndex={selected ? 0 : -1} onClick={() => pick(item)}>
            {avatar(item.title, 38)}
            <span className="prompt-row-text">
              <strong>{highlight(item.title, term)}</strong>
              {item.blurb && <span className="prompt-row-blurb">{item.blurb}</span>}
            </span>
          </button>
        )}
      />
      {chosen && (
        <div className="routines-new-options" onChange={() => setProblem("")}>
          <label className={nameProblem ? "field invalid" : "field"}>
            <span className="field-label">
              <span>Name</span>
            </span>
            <input
              className="text-input"
              type="text"
              maxLength={40}
              spellCheck={false}
              value={name}
              placeholder="morning-inbox"
              aria-label="Name of the routine"
              onChange={e => {
                setNamed(Boolean(e.target.value));
                setName(e.target.value);
              }}
            />
            <span className="field-hint">{nameProblem || "Its workflow file is named after it."}</span>
          </label>
          <div className="field">
            <span className="field-label">
              <span>When it runs</span>
            </span>
            <div className="routines-new-when">
              <Segments options={RHYTHMS} chosen={rhythm} onPick={setRhythm} />
              {CLOCKED.includes(rhythm) && (
                <input
                  type="time"
                  className="text-input routines-new-time"
                  aria-label="Time of day"
                  value={time}
                  onChange={e => setTime(e.target.value)}
                />
              )}
              {rhythm === "custom" && (
                <input
                  type="text"
                  className="text-input routines-new-cron"
                  aria-label="Schedule, as a cron expression"
                  placeholder="30 7 * * 1-5"
                  autoFocus
                  value={custom}
                  onChange={e => setCustom(e.target.value)}
                />
              )}
            </div>
            <span className="field-hint">
              {rhythm === "custom"
                ? "Five fields: minute, hour, day of month, month, day of week. Dagu checks it when the routine is written."
                : rhythm === "none"
                  ? "It gets no schedule. A schedule can be added to its file later."
                  : ""}
            </span>
          </div>
          <div className="field">
            <span className="field-label">
              <span>Where it runs</span>
            </span>
            <Segments options={WHERES} chosen={where} onPick={setWhere} />
            <span className="field-hint">
              {where === "here"
                ? `Kept to ${standing.machine}. Your other machines read the same file once the folder is in your dotfiles, and skip it.`
                : "It runs on every machine that reads the file and runs Dagu."}
            </span>
          </div>
        </div>
      )}
      <p className="routines-new-hint">
        {chosen
          ? `${chosen.runs} ${whenWords(rhythm, time || DEFAULT_TIME, custom)}, ${where === "here" ? "on this machine" : "on every machine"}. Nothing is run now.`
          : all.length > 0
            ? KINDS[kind].pick
            : ""}
      </p>
      <div className="dialog-actions routines-new-actions">
        <span className="tool-problem" role="alert">
          {problem}
        </span>
        <Button onClick={() => close()}>Cancel</Button>
        <Button primary glyph="plus" disabled={disabled} onClick={store}>
          Write the routine
        </Button>
      </div>
    </>
  );
}
