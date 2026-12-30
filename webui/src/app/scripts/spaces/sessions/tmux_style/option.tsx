import type * as W from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { useState } from "react";
import { Combo } from "../../../combo";
import { button, textBox } from "../../../widgets";
import { OPTION_NAME } from "./words";

const EXACT_HINT =
  " Off, the value goes in as plain text, inside quotes. On, it goes in the way you typed it, which a value that points at another option needs, such as $tmux_conf_theme_colour_4.";

export function OptionForm({
  options,
  off,
  initial,
  onSet,
  onEdit,
}: {
  options: W.TmuxOption[];
  off: boolean;
  initial: Preset;
  onSet: (option: { name: string; value: string; exact: boolean }) => void;
  onEdit: () => void;
}) {
  const selected = options.find(option => option.name === initial.name);
  const [name, setName] = useState(initial.name || "");
  const [value, setValue] = useState(initial.value ?? selected?.value ?? "");
  const [exact, setExact] = useState(initial.raw === "on" || (!!selected && !selected.plain && initial.value === undefined));
  const typed = name.trim();
  function verdict() {
    const option = options.find(option => option.name === typed);
    if (typed === "") return { ready: false, text: "" };
    if (!OPTION_NAME.test(typed))
      return { ready: false, text: "An option's name starts with tmux_conf_ and holds only letters, digits and underscores." };
    if (option && option.places > 1) {
      return {
        ready: false,
        edit: true,
        text: `Your look sets this option ${option.places === 2 ? "twice" : `${option.places} times`}, and tmux goes by the last one. Setting it from here changes the first, so nothing would look different. Change it in the file.`,
      };
    }
    if (value.startsWith("-"))
      return { ready: false, edit: true, text: "A value that starts with a dash cannot be set from here. Change it in the file." };
    return { ready: true, text: option ? "" : "Your look does not set this option yet. It is added at the end of the file." };
  }

  function matching(wanted: string) {
    const hits = options.filter(option => option.name.includes(wanted));
    return wanted === ""
      ? hits
      : hits.sort((left, right) => left.name.indexOf(wanted) - right.name.indexOf(wanted) || left.name.length - right.name.length);
  }

  const { ready, text, edit } = verdict();
  const submit = () => {
    if (!off && ready) onSet({ name: typed, value, exact });
  };
  return (
    <div className="sessions-tmux-option">
      <Combo
        value={name}
        placeholder="Find an option, or type a new name"
        glyph="search"
        label="Option name"
        emptyText="Your look sets no option with that in its name"
        suggest={term => matching(term.trim().toLowerCase()).map(option => ({ value: option.name, hint: option.value || "Empty", option }))}
        onInput={setName}
        onPick={({ option }) => {
          setName(option.name);
          setValue(option.value);
          setExact(!option.plain);
        }}
      />
      <div className="sessions-tmux-option-value">
        {textBox(value, {
          placeholder: "Value",
          "aria-label": "Value",
          onChange: event => setValue(event.target.value),
          onKeyDown: event => {
            if (event.key === "Enter") submit();
          },
        })}
        {button({ label: "Set", glyph: "check", title: "Writes the option into your look", disabled: off || !ready, onclick: submit })}
      </div>
      <button className="toggle-row sessions-tmux-exact" type="button" role="switch" aria-checked={exact} onClick={() => setExact(!exact)}>
        <span>
          <strong>Write it exactly as typed.</strong>
          <span className="field-hint">{EXACT_HINT}</span>
        </span>
        <i className="switch" />
      </button>
      {text && (
        <p className={`sessions-tmux-option-note${ready ? "" : " warn"}`}>
          <span>{text}</span>
          {edit && button({ label: "Open the file", glyph: "terminal", small: true, onclick: onEdit })}
        </p>
      )}
    </div>
  );
}
