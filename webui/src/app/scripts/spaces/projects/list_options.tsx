import { useEffect, useRef, useState } from "react";
import { Icon } from "../../../../scripts/DomNode";
import { h } from "../../../../scripts/dom";
import { recall, remember } from "../../memory";
import { openPopover } from "../../overlays";
import { createPathField } from "../../path_picker/field";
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
    const picker = createPathField({
      label: "Specs path", kind: "file", purpose: "form:specs_path", value: draft.path,
      placeholder: "Type a path", onInput: path => change(path.trim() ? path : ""), onPick: change,
    });
    const reset = button({ label: "Reset", small: true, tone: "ghost", onclick: () => {
      picker.setValue("");
      change("");
    } });
    popover.current = openPopover(anchor, h("div", { class: "tune-panel" },
      h("div", { class: "tune-head" }, h("h3", { text: "Your projects options" }), reset),
      h("div", { class: "form" }, field("Specs path", picker.element, "Path to repos.json specification file.")),
    ));
  }

  return <>
    <div className="panel-quick">
      <button className="mini-toggle" type="button" role="switch" aria-checked={draft.guarded} title="Guarded only"
        onClick={() => setDraft({ ...draft, guarded: !draft.guarded })}>
        <i className="switch" /><span>Guarded only</span>
      </button>
    </div>
    <button className="btn small ghost tune" type="button" title="Change what this shows" onClick={event => tune(event.currentTarget)}>
      <Icon name="sliders" size={14} /><span>Options</span>{draft.path && <b>1</b>}
    </button>
  </>;
}
