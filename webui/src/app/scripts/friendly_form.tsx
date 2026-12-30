import { useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { LONG_TEXT_NAMES } from "../../scripts/command_tokens";
import { DomNode, Icon } from "../../scripts/DomNode";
import { h, icon, shellQuote } from "../../scripts/dom";
import { createCombo } from "./combo";
import { configureForm, type FormField, type FormOptions } from "./form_model";
import { createPathField } from "./path_picker/field";
import { pill, segmented } from "./widgets";
import { humanize } from "./words";

const SEGMENT_LIMIT = 4;
const CHIP_LIMIT = 12;
type FieldProps = { field: FormField };
type Form = ReturnType<typeof configureForm>;

function PathInput({ field }: FieldProps) {
  const { spec, label, placeholder, fromHome, write, read } = field;
  const [box] = useState(() => createPathField({
    label, placeholder: placeholder || "Type a path", emptyText: "Nothing to suggest", purpose: `form:${spec.name}`, start: fromHome ? "~/" : "",
    onInput: (text: string) => write(text.trim() ? text : ""),
    onPick: (path: string, how: { by: string }) => write(!spec.multiple || how.by === "list" ? path : [read(), shellQuote(path)].filter(Boolean).join(" ")),
  }));
  useLayoutEffect(() => {
    if (box.input.value !== read()) box.setValue(read());
  });
  return <DomNode node={box.element} />;
}

function Segments({ field }: FieldProps) {
  const { spec, write, read } = field;
  const [control] = useState(() => {
    const options: [string, string][] = spec.control === "switch" ? [["on", "On"], ["off", "Off"]] : spec.choices.map(choice => [choice, humanize(choice)]);
    return segmented(options, value => write(read() === value ? "" : value));
  });
  const selected = read() || (spec.control === "choice" ? spec.default : "");
  useLayoutEffect(() => control.set(selected), [control, selected]);
  return <DomNode node={control.element} />;
}

function ChoiceBox({ field }: FieldProps) {
  const { label, spec, choices, usual, noChoices, wordOf, picked, toggle, read, write, parts } = field;
  const multiple = Boolean(spec.multiple || spec.separator);
  const [combo] = useState(() => {
    const defaults = multiple ? usual : spec.default ? [spec.default] : [];
    const hint = defaults.length ? `Default: ${defaults.map(wordOf).join(", ")}` : "";
    return createCombo({
      label, placeholder: hint || "Choose…", readOnly: true, emptyText: noChoices,
      suggest: () => {
        const selection = picked();
        return [
          ...(read() ? [{ value: "", label: hint || (multiple ? "Clear the selection" : "Use the default") }] : []),
          ...choices().map(choice => multiple ? {
            value: choice, label: wordOf(choice), fill: false, keepOpen: true,
            trail: selection.has(choice) ? pill("Selected", "accent") : h("span", { class: "combo-add" }, icon("plus", 14)),
          } : { value: choice, label: wordOf(choice), fill: false, hint: choice === spec.default ? "Default" : "" }),
        ];
      },
      onPick: ({ value }: { value: string }) => multiple && value ? toggle(value) : write(value),
    });
  });
  const display = parts().map(wordOf).join(", ");
  useLayoutEffect(() => combo.setValue(display), [combo, display]);
  return <DomNode node={combo.element} />;
}

function Control({ field }: FieldProps) {
  const { spec, read, label, placeholder, write } = field;
  if (spec.control === "switch" || (spec.control === "choice" && !spec.multiple && !spec.listed && spec.choices.length <= SEGMENT_LIMIT)) {
    return <Segments field={field} />;
  }
  if (spec.control === "path") return <PathInput field={field} />;
  if (spec.control === "choice") {
    if (!(spec.multiple || spec.separator) || field.maxChoices > CHIP_LIMIT) return <ChoiceBox field={field} />;
    const choices = field.choices();
    const selected = field.picked();
    return <div className="chip-row">{choices.length ? choices.map(choice =>
      <button key={choice} className="chip-button" type="button" aria-pressed={selected.has(choice)} onClick={() => field.toggle(choice)}>
        {field.wordOf(choice)}
      </button>) : <span className="dim">{field.noChoices}</span>}</div>;
  }
  const props = {
    className: "text-input", autoComplete: "off", placeholder, "aria-label": label, value: read(),
    onChange: ({ currentTarget }: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => write(currentTarget.value.trim() ? currentTarget.value : ""),
  };
  if (spec.control === "text" && LONG_TEXT_NAMES.has(spec.name)) return <textarea {...props} spellCheck rows={3} />;
  const numeric = spec.control === "number";
  return <input {...props} type={numeric ? "number" : "text"} step={numeric ? "any" : undefined} spellCheck={false} />;
}

function Field({ field }: FieldProps) {
  const { spec, read, write } = field;
  const caption = <div className="field-label"><span>{field.label}</span>{spec.required && <em>needed</em>}</div>;
  const note = field.hint && <p className="field-hint">{field.hint}</p>;
  const className = read() ? "field filled" : "field";
  if (spec.control === "switch" && !spec.off_flags.length) {
    return <button type="button" role="switch" className={`${className} toggle-row`} aria-checked={Boolean(read())} onClick={() => write(read() ? "" : "on")}>
      <div>{caption}{note}</div><i className="switch" />
    </button>;
  }
  return <div className={className}>{caption}<Control field={field} />{note}</div>;
}

export function FriendlyForm({ form }: { form: Form }) {
  const [expanded, setExpanded] = useState(false);
  const fields = (group: FormField[]) => <div className="fields">{group.map(field => <Field key={field.spec.name} field={field} />)}</div>;
  return <>
    {form.primary.length > 0 && fields(form.primary)}
    {form.more.length > 0 && <div className="more">
      <button className="more-toggle" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <Icon name="sliders" size={15} /><span>More options</span><b>{form.more.length}</b><Icon name="down" size={14} />
      </button>
      <div className={expanded ? "more-body open" : "more-body"}>{fields(form.more)}</div>
    </div>}
  </>;
}

export function createFriendlyForm(options: FormOptions) {
  const element = h("div", { class: "form" });
  const root = createRoot(element);
  const form = configureForm({
    ...options,
    onChange() {
      root.render(<FriendlyForm form={form} />);
      options.onChange();
    },
  });
  root.render(<FriendlyForm form={form} />);
  return { element, collect: form.collect, reset: form.reset, count: form.count, filled: form.filled, dispose: () => root.unmount() };
}
