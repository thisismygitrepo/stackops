import { collectTokens, LONG_TEXT_NAMES, longOf } from "../../scripts/command_tokens";
import { HIDDEN_FLAGS } from "./catalog";
import type { FormSpec } from "./data";
import type { FieldWords } from "./field_words";
import { friendlyText, humanize } from "./words";

export interface FormOptions {
  parameters: FormSpec[];
  values: Map<string, string>;
  essentials: string[] | null;
  homePaths?: string[];
  locked?: string[];
  // The tool's own names for its options (field_words.ts), by option name.
  words?: Record<string, FieldWords>;
  onChange: () => void;
}

type Words = FormOptions["words"];
const labelOf = (spec: FormSpec, words: Words) => words?.[spec.name]?.label ?? humanize(spec.kind === "option" ? longOf(spec.flags) : spec.name);

// The command line's help for an option, without what only makes sense when typing a command: the one-letter short forms of a choice
// ("tmux/t"), where a default is stored, and code quotes.
function tidyHelp(text: string) {
  return friendlyText(text)
    .replace(/\b([\w-]{2,})\/[a-z]\b(?!\/)/g, "$1")
    .replace(/Defaults to `[^`]+` in \S+, else ([\w-]+)\./g, "Empty uses your default, or $1.")
    .replaceAll("`", "");
}

function makeField(spec: FormSpec, options: FormOptions, changed: () => void) {
  const { values, parameters, homePaths, words } = options;
  const label = labelOf(spec, words);
  const named = words?.[spec.name];
  const help = named ? (named.hint ?? "") : tidyHelp(spec.help);
  const kept = help.split(/(?<=[.;])\s+/).filter(sentence => !/comma|repeat|\w,\w/i.test(sentence)).join(" ");
  const said = spec.listed && !named ? kept.charAt(0).toUpperCase() + kept.slice(1) : help;
  // A hint that only says the label again says nothing.
  const hint = said.replace(/[.\s]+$/, "").toLowerCase() === label.toLowerCase() ? "" : said;
  const usualValue = spec.control === "path" && spec.default === "." ? "the working folder" : spec.default;
  const placeholder = usualValue ? `Default: ${usualValue}` : LONG_TEXT_NAMES.has(spec.name) ? "Type here…" : spec.multiple ? "Separate several with spaces" : "";
  const followed = spec.follows ? parameters.find(other => other.name === spec.follows) : undefined;
  const choices = () => followed ? spec.choices_by?.[values.get(followed.name) || followed.default] ?? [] : spec.choices;
  const noChoices = followed ? `None for this ${labelOf(followed, words).toLowerCase()} yet` : "Nothing matches";
  const maxChoices = Math.max(...(followed ? Object.values(spec.choices_by ?? {}) : [spec.choices]).map(list => list.length));
  const wordOf = (choice: string) => spec.labels?.[choice] ?? humanize(choice);
  const read = () => values.get(spec.name) ?? "";
  const joiner = spec.separator || "\n";
  const parts = () => !read() ? [] : spec.multiple || spec.separator ? read().split(joiner) : [read()];
  const usual = spec.separator && spec.default ? spec.default.split(joiner) : [];
  const picked = () => new Set(read() ? parts() : usual);

  function write(value: string) {
    if (value) values.set(spec.name, value);
    else values.delete(spec.name);
    changed();
  }

  function toggle(choice: string) {
    const now = picked();
    const next = choice === spec.whole ? new Set(now.has(choice) ? [] : [choice]) : new Set([...now].filter(item => item !== spec.whole));
    if (choice !== spec.whole && !next.delete(choice)) next.add(choice);
    const chosen = choices().filter(item => next.has(item));
    write(chosen.length === usual.length && usual.every(item => next.has(item)) ? "" : chosen.join(joiner));
  }

  function sync() {
    if (!followed || !read()) return;
    const allowed = new Set(choices());
    const remaining = parts().filter(item => allowed.has(item));
    if (remaining.length) values.set(spec.name, remaining.join(joiner));
    else values.delete(spec.name);
  }

  return { spec, label, hint, placeholder, fromHome: homePaths?.includes(spec.name), choices, noChoices, maxChoices,
    wordOf, read, parts, usual, picked, write, toggle, sync };
}

export type FormField = ReturnType<typeof makeField>;

export function configureForm(options: FormOptions) {
  const { parameters, values, essentials, locked, words, onChange } = options;
  const fields = parameters.filter(spec => !spec.flags.some(flag => HIDDEN_FLAGS.has(flag)) && !locked?.includes(spec.name))
    .map(spec => makeField(spec, options, changed));
  const groups = Object.groupBy(fields, ({ spec }) =>
    essentials === null || spec.kind === "argument" || spec.required || spec.flags.some(flag => essentials.includes(flag)) ? "primary" : "more");
  const dependent = fields.filter(field => field.spec.follows);
  dependent.forEach(field => field.sync());

  function changed() {
    dependent.forEach(field => field.sync());
    onChange();
  }

  function collect() {
    const { tokens, problems } = collectTokens(parameters, values, []);
    return { tokens, problems: problems.map(({ spec, gap }) => gap ? `Fill in ${labelOf(gap, words)} before ${labelOf(spec, words)}` : `${labelOf(spec, words)} is needed`) };
  }

  function reset(start: Map<string, string>) {
    values.clear();
    for (const [name, value] of start) values.set(name, value);
    changed();
  }

  function filled() {
    const selected = new Map<string, string>();
    for (const { spec, read } of fields) if (values.has(spec.name)) selected.set(spec.name, read());
    return selected;
  }

  return { primary: groups.primary ?? [], more: groups.more ?? [], count: fields.length, collect, reset, filled };
}
