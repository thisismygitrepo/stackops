import { useCallback, useMemo, useState, useReducer } from "react";
import { useResource } from "../../../hooks";
import { configureForm } from "../../../form_model";
import type { BrowseEntry } from "./model";
import type * as Wire from "../../../../../api/contracts";
import type { Activity } from "../../../activity";
import { collectTokens, longOf } from "../../../../../scripts/command_tokens";
import { icon, shellQuote, tildify } from "../../../../../scripts/dom";
import { asError, state } from "../../../../../scripts/state";
import { isOneOf } from "../../../activity_hero";
import { CONFIRMED_RUNS } from "../../../catalog";
import { formDetail } from "../../../data";
import { FriendlyForm } from "../../../friendly_form";
import { confirmAction } from "../../../overlays";
import { button, copyChip, notice, sectionHead, skeleton } from "../../../widgets";
import { friendlyText, fullTitleOf, humanize, plural } from "../../../words";
import { CopyButton } from "./copy_button";
import { PROGRAM, WINDOW_RUNS, WINDOW_SAVERS, takesOf } from "./words";

const labelOf = (spec: Wire.ParameterSpec) => humanize(spec.kind === "option" ? longOf(spec.flags) : spec.name);
const holeOf = (spec: Wire.ParameterSpec) => (spec.kind === "option" ? `${longOf(spec.flags)} <${spec.name}>` : `<${spec.name}>`);

// One option as the reference lists it: its name in words, how it is typed, what it is for, what it takes and what it is when left out.
function optionRow(spec: Wire.ParameterSpec) {
  const typed = spec.kind === "option" ? [...spec.flags, ...spec.off_flags].join(", ") : `<${spec.name}>`;
  const usual =
    spec.control === "switch"
      ? spec.default
        ? "On unless switched off"
        : ""
      : spec.default
        ? `Default: ${spec.control === "path" ? tildify(String(spec.default), state.boot.home) : spec.default}`
        : "";
  return (
    <li key={spec.name}>
      <div className="stackops-commands-option-head">
        <strong>{labelOf(spec)}</strong>
        {spec.required && <em>needed</em>}
        <code>{typed}</code>
      </div>
      {spec.help && <p>{friendlyText(spec.help)}</p>}
      <p className="dim">
        {[spec.kind === "argument" ? "Typed in its place after the command" : "", takesOf(spec), usual].filter(Boolean).join(" · ")}
      </p>
    </li>
  );
}

// What the server's own index knows of an option, for a command whose options cannot be read in full.
const plainRow = (option: Wire.OptionNote) => (
  <li key={option.name}>
    <div className="stackops-commands-option-head">
      <strong>{humanize(option.flags[0] ?? option.name)}</strong>
      {option.required && <em>needed</em>}
      <code>{option.flags.join(", ") || `<${option.name}>`}</code>
    </div>
    {option.help && <p>{friendlyText(option.help)}</p>}
  </li>
);

// A command's line and its options. The line is what to type for it, exactly: bare at first, and with every value once the options are filled
// in through the same form the tool's own sheet uses. It can be copied, or started in the Activity panel after a question that shows it.
export function Options({ row, activity }: { row: BrowseEntry; activity: Activity }) {
  const pathTokens = row.path.split(" ");
  const [values] = useState(() => new Map<string, string>());
  const { value, error, reload, loading } = useResource(useCallback(() => formDetail(row.path), [row.path]));
  const specs = value?.parameters;
  const [launching, setLaunching] = useState(false);
  const [failure, setFailure] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [, change] = useReducer((n: number) => n + 1, 0);
  const form = useMemo(
    () =>
      specs
        ? configureForm({
            parameters: specs,
            values,
            essentials: null,
            onChange: () => {
              setFailure("");
              change();
            },
          })
        : null,
    [specs, values],
  );
  function read() {
    const { tokens, problems } = specs ? collectTokens(specs, values, []) : { tokens: [], problems: [] };
    const holes = problems.filter(({ gap }) => gap === null).map(({ spec }) => holeOf(spec));
    const gap = problems.find(problem => problem.gap !== null);
    return { tokens, holes, gap, ready: problems.length === 0, text: [PROGRAM, ...pathTokens, ...tokens.map(shellQuote), ...holes].join(" ") };
  }

  const { tokens, holes, gap, ready, text } = read();
  const code = (
    <code className="stackops-commands-line-text">
      <b>{PROGRAM}</b>
      {" " + [...pathTokens, ...tokens.map(shellQuote)].join(" ")}
      {holes.map(hole => (
        <i key={hole}>{" " + hole}</i>
      ))}
    </code>
  );
  const copy = <CopyButton text={text} />;
  const note = (failure || gap || holes.length > 0) && (
    <p className="stackops-commands-line-note">
      {failure ||
        (gap
          ? `Fill in ${labelOf(gap.gap)} before ${labelOf(gap.spec)}. Arguments are read in the order they are typed.`
          : "What is in angle brackets has to be filled in before the line can run.")}
    </p>
  );
  async function start() {
    if (!ready || launching) return;
    const runArguments = [...pathTokens, ...tokens];
    const guarded = isOneOf(CONFIRMED_RUNS, runArguments);
    const opensWindow = WINDOW_RUNS.includes(row.path) && !tokens.some(token => WINDOW_SAVERS.includes(token));
    const warning = guarded
      ? " The app only starts this command behind a warning, because it changes or removes things that are hard to get back."
      : opensWindow
        ? ` With no file to save to, it opens the chart in a browser window on ${state.boot.host}, the machine that serves this page.`
        : "";
    const body = `This starts "${text}" in the Activity panel, as if typed in a terminal.${warning}`;
    if (!(await confirmAction({ title: "Run this line?", body, confirm: "Run it", tone: guarded ? "danger" : "primary" }))) return;
    setLaunching(true);
    try {
      await activity.start({ title: fullTitleOf(row.node), emoji: row.node.icon, arguments: runArguments, interactive: true, reveal: true });
    } catch (cause) {
      const error = asError(cause);
      setFailure(error.message);
    }
    setLaunching(false);
  }

  const run = button({
    label: "Run it here",
    glyph: "play",
    small: true,
    title: "Starts this line in the Activity panel, after asking",
    disabled: !ready || row.absent || launching || !value,
    onclick: start,
  });
  const fill =
    !!form?.count &&
    button({ label: "Fill in its options", glyph: "sliders", small: true, "aria-expanded": expanded, onclick: () => setExpanded(!expanded) });
  const formHolder = expanded && form && (
    <div className="stackops-commands-form">
      <FriendlyForm form={form} />
      {button({ label: "Empty the form", tone: "ghost", small: true, onclick: () => form.reset(new Map()) })}
    </div>
  );
  const amount = (specs ?? row.options).length;
  const count = <span className="count">{amount > 0 && plural(amount, "option")}</span>;
  const table = (
    <div className="stackops-commands-options">
      {loading ? (
        skeleton(2, "row")
      ) : error ? (
        notice({
          glyph: "alert",
          tone: "bad",
          title: "This command's options could not be read",
          body: "The server did not give them. The line above can still be copied.",
          action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => void reload() }),
        })
      ) : !specs ? (
        <>
          <p className="dim">
            The options of this command cannot be read in full here, so they are listed as its help text names them and cannot be filled in.
          </p>
          <ul>{row.options.map(plainRow)}</ul>
        </>
      ) : specs.length ? (
        <ul>{specs.map(optionRow)}</ul>
      ) : (
        <p className="dim">It takes no options. The line above is all there is to type.</p>
      )}
    </div>
  );
  const short = row.node.short_path && row.node.short_path !== row.path ? `${PROGRAM} ${row.node.short_path}` : "";
  return (
    <div className="stackops-commands-parts">
      <section>
        {sectionHead("The line to type")}
        <div className="stackops-commands-line">
          {icon("terminal", 16)}
          {code}
          {copy}
        </div>
        {note}
        <div className="stackops-commands-line-actions">
          {short && (
            <span className="stackops-commands-short">
              <span>Short form</span>
              {copyChip(short)}
            </span>
          )}
          <span className="spacer" />
          {fill}
          {run}
        </div>
        {formHolder}
      </section>
      <section>
        {sectionHead("Options", count)}
        {table}
      </section>
    </div>
  );
}
