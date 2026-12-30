import type { BrowseEntry } from "./model";
import type * as Wire from "../../../../../api/contracts";
import type { Activity } from "../../../activity";
import { collectTokens, longOf } from "../../../../../scripts/command_tokens";
import { h, icon, shellQuote } from "../../../../../scripts/dom";
import { asError, state } from "../../../../../scripts/state";
import { isOneOf } from "../../../activity_hero";
import { CONFIRMED_RUNS } from "../../../catalog";
import { formDetail, type FormSpec } from "../../../data";
import { createFriendlyForm } from "../../../friendly_form";
import { confirmAction } from "../../../overlays";
import { button, copyChip, notice, sectionHead, skeleton } from "../../../widgets";
import { friendlyText, fullTitleOf, humanize, plural } from "../../../words";
import { copyButton } from "./copy_button";
import { PROGRAM, WINDOW_RUNS, WINDOW_SAVERS, takesOf } from "./words";

const labelOf = (spec: Wire.ParameterSpec) => humanize(spec.kind === "option" ? longOf(spec.flags) : spec.name);
const holeOf = (spec: Wire.ParameterSpec) => (spec.kind === "option" ? `${longOf(spec.flags)} <${spec.name}>` : `<${spec.name}>`);

// One option as the reference lists it: its name in words, how it is typed, what it is for, what it takes and what it is when left out.
function optionRow(spec: Wire.ParameterSpec) {
  const typed = spec.kind === "option" ? [...spec.flags, ...spec.off_flags].join(", ") : `<${spec.name}>`;
  const usual = spec.control === "switch" ? (spec.default ? "On unless switched off" : "") : spec.default ? `Default: ${spec.default}` : "";
  return h(
    "li",
    {},
    h("div", { class: "stackops-commands-option-head" }, h("strong", { text: labelOf(spec) }), spec.required && h("em", { text: "needed" }), h("code", { text: typed })),
    spec.help && h("p", { text: friendlyText(spec.help) }),
    h("p", { class: "dim", text: [spec.kind === "argument" ? "Typed in its place after the command" : "", takesOf(spec), usual].filter(Boolean).join(" · ") }),
  );
}

// What the server's own index knows of an option, for a command whose options cannot be read in full.
const plainRow = (option: Wire.OptionNote) => h("li", {}, h("div", { class: "stackops-commands-option-head" }, h("strong", { text: humanize(option.flags[0] ?? option.name) }), option.required && h("em", { text: "needed" }), h("code", { text: option.flags.join(", ") || `<${option.name}>` })), option.help && h("p", { text: friendlyText(option.help) }));

// A command's line and its options. The line is what to type for it, exactly: bare at first, and with every value once the options are filled
// in through the same form the tool's own sheet uses. It can be copied, or started in the Activity panel after a question that shows it.
export function createOptions({ row, activity }: { row: BrowseEntry; activity: Activity }) {
  const pathTokens = row.path.split(" ");
  const values = new Map<string, string>();
  let specs: FormSpec[] | null = null;
  let launching = false;
  const code = h("code", { class: "stackops-commands-line-text" });
  const note = h("p", { class: "stackops-commands-line-note", hidden: true });
  const formHolder = h("div", { class: "stackops-commands-form", hidden: true });
  const table = h("div", { class: "stackops-commands-options" }, skeleton(2, "row"));
  const count = h("span", { class: "count" });
  const copy = copyButton(() => read().text);
  const run = button({ label: "Run it here", glyph: "play", small: true, title: "Starts this line in the Activity panel, after asking", onclick: () => start() });
  const fill = button({
    label: "Fill in its options", glyph: "sliders", small: true,
    onclick: () => {
      formHolder.hidden = !formHolder.hidden;
      fill.setAttribute("aria-expanded", String(!formHolder.hidden));
    },
  });
  fill.hidden = true;

  // The line as it stands. A needed value that is still empty shows as its name in angle brackets, the way a usage line writes it.
  function read() {
    const { tokens, problems } = specs ? collectTokens(specs, values, []) : { tokens: [], problems: [] };
    const holes = problems.filter(({ gap }) => gap === null).map(({ spec }) => holeOf(spec));
    const gap = problems.find((problem) => problem.gap !== null);
    return { tokens, holes, gap, ready: problems.length === 0, text: [PROGRAM, ...pathTokens, ...tokens.map(shellQuote), ...holes].join(" ") };
  }

  function paintLine() {
    const { tokens, holes, gap, ready } = read();
    code.replaceChildren(h("b", { text: PROGRAM }), ` ${[...pathTokens, ...tokens.map(shellQuote)].join(" ")}`, ...holes.flatMap((hole) => [" ", h("i", { text: hole })]));
    run.disabled = !ready || row.absent;
    note.hidden = holes.length === 0 && !gap;
    note.textContent = gap ? `Fill in ${labelOf(gap.gap)} before ${labelOf(gap.spec)}. Arguments are read in the order they are typed.` : "What is in angle brackets has to be filled in before the line can run.";
  }

  async function start() {
    const { tokens, ready, text } = read();
    if (!ready || launching) return;
    const runArguments = [...pathTokens, ...tokens];
    const guarded = isOneOf(CONFIRMED_RUNS, runArguments);
    const opensWindow = WINDOW_RUNS.includes(row.path) && !tokens.some((token) => WINDOW_SAVERS.includes(token));
    const warning = guarded ? " The app only starts this command behind a warning, because it changes or removes things that are hard to get back." : opensWindow ? ` With no file to save to, it opens the chart in a browser window on ${state.boot.host}, the machine that serves this page.` : "";
    const body = `This starts "${text}" in the Activity panel, as if typed in a terminal.${warning}`;
    if (!(await confirmAction({ title: "Run this line?", body, confirm: "Run it", tone: guarded ? "danger" : "primary" }))) return;
    launching = true;
    try {
      await activity.start({ title: fullTitleOf(row.node), emoji: row.node.icon, arguments: runArguments, interactive: true, reveal: true });
    } catch (cause) {
      const error = asError(cause);
      note.hidden = false;
      note.textContent = error.message;
    }
    launching = false;
  }

  async function load() {
    try {
      ({ parameters: specs } = await formDetail(row.path));
    } catch (cause) {
      const error = asError(cause);
      table.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "This command's options could not be read", body: error.message, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => load() }) }));
      return;
    }
    if (specs === null) {
      count.textContent = plural(row.options.length, "option");
      table.replaceChildren(h("p", { class: "dim", text: "The options of this command cannot be read in full here, so they are listed as its help text names them and cannot be filled in." }), h("ul", {}, row.options.map(plainRow)));
      return;
    }
    count.textContent = specs.length === 0 ? "" : plural(specs.length, "option");
    table.replaceChildren(specs.length === 0 ? h("p", { class: "dim", text: "It takes no options. The line above is all there is to type." }) : h("ul", {}, specs.map(optionRow)));
    const form = createFriendlyForm({ parameters: specs, values, essentials: null, onChange: paintLine });
    fill.hidden = form.count === 0;
    fill.setAttribute("aria-expanded", "false");
    formHolder.replaceChildren(form.element, button({ label: "Empty the form", tone: "ghost", small: true, onclick: () => form.reset(new Map()) }));
    paintLine();
  }

  paintLine();
  load();
  const short = row.node.short_path && row.node.short_path !== row.path ? `${PROGRAM} ${row.node.short_path}` : "";
  return h(
    "div",
    { class: "stackops-commands-parts" },
    h(
      "section",
      {},
      sectionHead("The line to type"),
      h("div", { class: "stackops-commands-line" }, icon("terminal", 16), code, copy),
      note,
      h("div", { class: "stackops-commands-line-actions" }, short && h("span", { class: "stackops-commands-short" }, h("span", { text: "Short form" }), copyChip(short)), h("span", { class: "spacer" }), fill, run),
      formHolder,
    ),
    h("section", {}, sectionHead("Options", count), table),
  );
}
