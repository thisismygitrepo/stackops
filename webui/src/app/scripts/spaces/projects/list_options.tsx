import { useEffect, useRef, useState } from "react";
import { Icon } from "../../../../scripts/dom";
import { recall, remember } from "../../memory";
import { openPopover } from "../../overlays";
import { PathField } from "../../path_picker/field";
import { button, field } from "../../widgets";

const MEMORY_ID = "devops repos list|Your projects";
type Options = { path: string; guarded: boolean };

export function savedOptions(): Options {
  const values = recall(MEMORY_ID);
  return { path: values.get("specs_path") ?? "", guarded: values.has("guarded") };
}

export function ProjectFilters({ options, apply }: { options: Options; apply: (value: Options) => void }) {
  const [draft, setDraft] = useState(options);
  const popover = useRef<ReturnType<typeof openPopover> | null>(null);
  useEffect(() => () => popover.current?.close(), []);
  useEffect(() => {
    if (draft === options) return;
    const saved = new Map<string, string>();
    if (draft.guarded) saved.set("guarded", "on");
    if (draft.path) saved.set("specs_path", draft.path);
    remember(MEMORY_ID, saved);
    const delay = window.setTimeout(() => apply(draft), 350);
    return () => window.clearTimeout(delay);
  }, [draft, options, apply]);

  function tune(anchor: HTMLButtonElement) {
    const change = (path: string) => setDraft(previous => ({ ...previous, path }));
    popover.current = openPopover(anchor, <OptionsPanel initial={draft.path} change={change} />);
  }

  return (
    <>
      <div className="panel-quick">
        <button
          className="mini-toggle"
          type="button"
          role="switch"
          aria-checked={draft.guarded}
          title="Guarded only"
          onClick={() => setDraft({ ...draft, guarded: !draft.guarded })}
        >
          <i className="switch" />
          <span>Guarded only</span>
        </button>
      </div>
      <button className="btn small ghost tune" type="button" title="Change what this shows" onClick={event => tune(event.currentTarget)}>
        <Icon name="sliders" size={14} />
        <span>Options</span>
        {draft.path && <b>1</b>}
      </button>
    </>
  );
}

function OptionsPanel({ initial, change }: { initial: string; change: (path: string) => void }) {
  const [path, setPath] = useState(initial);
  function update(value: string) {
    setPath(value);
    change(value.trim() ? value : "");
  }
  const picker = (
    <PathField label="Specs path" kind="file" purpose="form:specs_path" value={path} placeholder="Type a path" onInput={update} onPick={update} />
  );
  return (
    <div className="tune-panel">
      <div className="tune-head">
        <h3>Your projects options</h3>
        {button({ label: "Reset", small: true, tone: "ghost", onclick: () => update("") })}
      </div>
      <div className="form">{field("Specs path", picker, "Path to repos.json specification file.")}</div>
    </div>
  );
}
