import { CopyValue } from "./copy";
import type { EnvironmentData } from "./model";
import { tildify } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { copyChip, pill } from "../../../widgets";
import { PARTS_SHOWN, TOOL_PATH } from "./words";

// One variable. A value that is a list of folders is drawn as that list, cut short until the row is opened; any other long value is cut to
// two lines the same way. A value that was left out says so and has nothing to copy.
function variableRow(variable: EnvironmentData["variables"][number], open: boolean, toggle: () => void) {
  let value;
  if (variable.value === null) value = pill("Left out. It looks like a secret.");
  else if (variable.value === "") value = <span className="dim">empty</span>;
  else if (variable.parts) {
    const shown = open ? variable.parts : variable.parts.slice(0, PARTS_SHOWN);
    value = (
      <ol className="env-parts">
        {shown.map((part, index) => (
          <li key={index}>
            <code title={part}>{tildify(part, state.boot.home)}</code>
          </li>
        ))}
        {variable.parts.length > shown.length && <li className="env-more">{`and ${variable.parts.length - shown.length} more`}</li>}
      </ol>
    );
  } else value = <code className="env-value">{variable.value}</code>;

  return (
    <li key={variable.name} className={`env-row${open ? " open" : ""}`} onClick={() => getSelection()?.toString() === "" && toggle()}>
      <strong className="env-name">{variable.name}</strong>
      <div className="env-cell">{value}</div>
      {variable.value ? <CopyValue text={variable.value} label={`Copy the value of ${variable.name}`} /> : <span className="env-gap" />}
    </li>
  );
}

// The Variables tab: what the page's frame shows for it, and its rows for what is typed and which filters are on.
export function variablesTab({ variables, prefixes }: EnvironmentData, opened: Set<string>, toggleOpen: (id: string) => void) {
  const leftOut = variables.filter(variable => variable.value === null).length;
  const lists = variables.filter(variable => variable.parts).length;
  const command = `stackops ${TOOL_PATH}`;
  return {
    unit: "variable",
    total: variables.length,
    placeholder: "Search names and values",
    emptyText: "No variable matches",
    tiles: [
      { glyph: "sliders", hue: 252, label: "Variables", value: variables.length, note: "set for tasks started here" },
      { glyph: "folder", hue: 165, label: "Lists of folders", value: lists, note: "values such as PATH" },
      {
        glyph: "lock",
        hue: 20,
        label: "Values left out",
        value: leftOut,
        note: leftOut > 0 ? "they look like secrets" : "nothing looks like a secret",
      },
    ],
    chips: [
      ...prefixes.map(([prefix, count]) => ({ key: prefix, label: `${prefix}*`, count })),
      { key: ":lists", label: "Lists of folders", count: lists },
      { key: ":left-out", label: "Left out", count: leftOut },
    ].filter(chip => chip.count > 0),
    note:
      leftOut > 0 ? (
        <>
          <span>
            A value is left out when the variable's name or the value itself looks like a secret. It is not sent to this page. To read one, run this
            in a terminal:
          </span>
          {copyChip(command)}
        </>
      ) : null,
    rows(terms: string[], active: Set<string>) {
      const prefixFilters = [...active].filter(key => !key.startsWith(":"));
      return variables
        .filter(
          variable =>
            terms.every(term => variable.text.includes(term)) &&
            (prefixFilters.length === 0 || prefixFilters.includes(variable.prefix)) &&
            (!active.has(":lists") || variable.parts !== null) &&
            (!active.has(":left-out") || variable.value === null),
        )
        .map(variable => variableRow(variable, opened.has(variable.name), () => toggleOpen(variable.name)));
    },
  };
}
