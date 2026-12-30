import { useMemo, useRef, useState, type SubmitEvent } from "react";
import type { ScriptCreated, ScriptPlaceView } from "../../../../api/contracts";
import { Icon, tildify } from "../../../../scripts/dom";
import { api, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import type { AppContext } from "../../context";
import { Button, Segments } from "../../controls";
import { showDialog } from "../../overlays";
import { glyphTile } from "../../widgets";
import { PLACE_BLURBS, canChange, kindOf, newKinds, placeLabel } from "./words";

interface NewScriptProps {
  activity: AppContext["activity"];
  places: ScriptPlaceView[];
  place: string;
  base: string;
  onCreated: (made: ScriptCreated) => void;
}

type Dialog = { close: (script: ScriptCreated) => void; dismiss: () => void };

function ScriptForm({ activity, places, place, base, dialog }: Omit<NewScriptProps, "onCreated"> & { dialog: Dialog }) {
  const kinds = useMemo(newKinds, []);
  const [suffix, setSuffix] = useState(kinds[0][0]);
  const [location, setLocation] = useState(place);
  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const ask = useMemo(() => agentButton(activity, { ...PLACES.scripts, title: "New script" }, { small: true }), [activity]);
  const tile = useMemo(() => glyphTile("terminal", 215, 46), []);
  const target = places.find(item => item.name === location) ?? places[0];
  const typed = name.trim();
  const file = typed.endsWith(suffix) ? typed : `${typed}${suffix}`;
  const hint = kindOf(target.name) === "user" ? PLACE_BLURBS.user : PLACE_BLURBS.workspace;
  const where = typed
    ? `This creates ${tildify(`${target.path}/${file}`, state.boot.home)}.`
    : `It goes in ${tildify(target.path, state.boot.home)}.`;

  async function store(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!typed) {
      setProblem("Give the script a name.");
      input.current?.focus();
      return;
    }
    setSaving(true);
    try {
      dialog.close(await api.createScript({ base, source: target.name, name: typed, suffix, summary }));
    } catch (error) {
      setSaving(false);
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <form onSubmit={store}>
      <header className="file-head">
        {tile}
        <div className="file-title">
          <span className="overline">New script</span>
          <h2>Add a script</h2>
        </div>
        <button type="button" className="icon-btn" title="Close" aria-label="Close" onClick={dialog.dismiss}>
          <Icon name="close" />
        </button>
      </header>
      <div className="script-new-fields">
        <label className="field">
          <span className="field-label">
            <span>Name</span>
          </span>
          <input
            type="text"
            className="text-input"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            autoFocus
            ref={input}
            placeholder="Such as cleanup, or tools/cleanup to put it in a folder"
            value={name}
            onChange={event => {
              setName(event.target.value);
              setProblem("");
            }}
          />
        </label>
        <label className="field">
          <span className="field-label">
            <span>What it does</span>
          </span>
          <input
            type="text"
            className="text-input"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            placeholder="One line, shown in the list"
            value={summary}
            onChange={event => setSummary(event.target.value)}
          />
        </label>
        <div className="field">
          <span className="field-label">
            <span>Written in</span>
          </span>
          <Segments
            options={kinds}
            chosen={suffix}
            onPick={value => {
              setSuffix(value);
              setProblem("");
            }}
          />
        </div>
        <div className="field">
          <span className="field-label">
            <span>Keep it in</span>
          </span>
          {places.length > 1 && (
            <Segments
              options={places.map(({ name }) => [name, placeLabel(name)])}
              chosen={target.name}
              onPick={value => {
                setLocation(value);
                setProblem("");
              }}
            />
          )}
          <span className="field-hint">
            {hint} {where}
          </span>
        </div>
      </div>
      <footer className="vault-form-foot">
        {ask}
        <span className="tool-problem" role="alert">
          {problem}
        </span>
        <Button onClick={dialog.dismiss}>Cancel</Button>
        <Button type="submit" glyph="check" primary disabled={saving} title="Makes the file and opens it in a text editor inside the activity panel">
          Create and edit
        </Button>
      </footer>
    </form>
  );
}

export function NewScript({ activity, places, place, base, onCreated }: NewScriptProps) {
  const writable = places.filter(candidate => canChange(candidate.name));
  async function open() {
    const made = await showDialog<ScriptCreated>({ label: "New script", size: "script-new" }, (close, dismiss) => (
      <ScriptForm activity={activity} places={writable} place={canChange(place) ? place : "user"} base={base} dialog={{ close, dismiss }} />
    ));
    if (made) onCreated(made);
  }
  return (
    <Button glyph="plus" primary disabled={!writable.length} onClick={open}>
      New script
    </Button>
  );
}
