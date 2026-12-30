import type * as Wire from "../../../../../api/contracts";
import { h, tildify } from "../../../../../scripts/dom";
import { state as app } from "../../../../../scripts/state";
import { pill } from "../../../widgets";
import { formatBytes, plural } from "../../../words";

const NAMES_SHOWN = 10;
const PARTS = [
  { id: "programs", title: "Command-line programs" },
  { id: "settings", title: "Your settings" },
  { id: "runtime", title: "StackOps and its Python" },
] as const;
const RUNTIME_GAPS = {
  system: "Not on Windows. The command leaves this part out there.",
  not_installed: "StackOps is not installed on this machine the usual way, as a uv tool, so there is nothing to copy.",
  no_python: "The Python that StackOps runs on was not found, so this part cannot be copied.",
};
const shown = (path: string) => tildify(path, app.boot.home);
const few = (names: string[]) => (names.length > NAMES_SHOWN ? `${names.slice(0, NAMES_SHOWN).join(", ")} and ${names.length - NAMES_SHOWN} more` : names.join(", "));

// Whether each part can go into a build at all on this machine. A part that cannot is greyed, with the reason in its own line.
export const partPossible = (state: Wire.OfflineState) => ({ programs: true, settings: state.settings.found, runtime: state.runtime.gap === "" });

function hintOf(id: keyof Wire.OfflineSizes, state: Wire.OfflineState, on: boolean) {
  if (id === "programs") {
    const { found, missing, wanted, folder } = state.programs;
    if (found.length === 0) return `None of the ${wanted} programs it looks for is in ${shown(folder)}, so the installer comes without them.`;
    return `${found.length} of ${wanted} are installed here, in ${shown(folder)}.${missing.length ? ` Not here, so left out: ${few(missing)}.` : ""}`;
  }
  if (id === "settings") {
    if (!state.settings.found) return `This machine has no settings folder at ${shown(state.settings.folder)}.`;
    return on ? `Everything in ${shown(state.settings.folder)}, copied as it is. Look through it before you hand the installer on.` : "Left out. The other machine starts with no StackOps settings.";
  }
  if (state.runtime.gap) return RUNTIME_GAPS[state.runtime.gap];
  return on ? "The installed StackOps with the Python it runs on, so the other machine needs neither." : "Left out. The other machine then has to get StackOps another way.";
}

// What goes into a build, part by part, with how much each weighs and a bar of the whole. Programs always go in; the other two are
// switches. `options` holds `settings` and `runtime`; `onChange` hears a switch.
export function createParts({ state, options, onChange }: { state: Wire.OfflineState; options: { settings: boolean; runtime: boolean }; onChange(): void }) {
  const total = h("strong");
  const lastTime = h("span", { class: "dim" });
  const bar = h("div", { class: "stackops-offline-bar", role: "img" });
  const rows = PARTS.map(({ id, title }) => {
    const weight = h("span", { class: "stackops-offline-part-weight" });
    const hint = h("p", { class: "field-hint" });
    const text = h("div", {}, h("div", { class: "field-label" }, h("i", { class: `stackops-offline-swatch ${id}` }), h("span", { text: title }), weight), hint);
    const element = id === "programs"
      ? h("div", { class: "field toggle-row stackops-offline-part" }, text, pill("Always in"))
      : h("button", { class: "field toggle-row stackops-offline-part", type: "button", role: "switch", onclick: () => ((options[id] = !options[id]), onChange()) }, text, h("i", { class: "switch" }));
    return { id, element, weight, hint };
  });
  const element = h("div", { class: "stackops-offline-parts" }, rows.map((row) => row.element), h("div", { class: "stackops-offline-sum" }, bar, h("p", {}, total, lastTime)));

  return {
    element,
    // `sizes` is what the server added up, or nothing while it is still adding. `last` is the archive an earlier build left in the folder.
    paint({ sizes, last }: { sizes: Wire.OfflineSizes | null; last: Wire.InstallerView | null }) {
      const possible = partPossible(state);
      const inIt = { programs: true, settings: possible.settings && options.settings, runtime: possible.runtime && options.runtime };
      for (const row of rows) {
        if (row.id !== "programs") row.element.setAttribute("aria-checked", String(inIt[row.id]));
        if (row.element instanceof HTMLButtonElement) row.element.disabled = !possible[row.id];
        row.element.classList.toggle("stackops-offline-off", !possible[row.id]);
        row.hint.textContent = hintOf(row.id, state, inIt[row.id]);
        const measure = sizes?.[row.id];
        row.weight.textContent = !possible[row.id] ? "" : measure ? `${measure.capped ? "more than " : ""}${formatBytes(measure.bytes)}${row.id === "programs" ? "" : ` in ${plural(measure.files, "file")}`}` : "adding up";
        row.weight.classList.toggle("out", !inIt[row.id]);
      }
      const counted = sizes ? PARTS.filter(({ id }) => inIt[id] && sizes[id].bytes > 0) : [];
      const bytes = counted.reduce((sum, { id }) => sum + sizes![id].bytes, 0);
      bar.replaceChildren(...counted.map(({ id }) => h("i", { class: id, style: `--share:${sizes![id].bytes / bytes}` })));
      bar.hidden = counted.length === 0;
      const atLeast = counted.some(({ id }) => sizes![id].capped);
      total.textContent = !sizes ? "Adding up what goes in" : bytes === 0 ? "Nothing to copy but the install script" : `${atLeast ? "At least" : "About"} ${formatBytes(bytes)} before it is packed`;
      bar.setAttribute("aria-label", total.textContent);
      lastTime.textContent = last?.readable ? ` · the archive built here last time came to ${formatBytes(last.bytes)}` : "";
    },
  };
}
