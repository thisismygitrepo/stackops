import type { AppContext } from "../../context";
import { type DomChild, debounce, h, icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { agentButton } from "../../agent_ask";
import { openSheet } from "../../overlays";
import { createPathField } from "../../path_picker/field";
import { button, segmented } from "../../widgets";
import { checkPlace } from "./mount_api";
import { KEEPERS, PATH, PLACE, blockOf, kindOf, kindTile, placeWords, sessionTitle, shown } from "./mount_words";
import type { MountChoices } from "./mount_run";

export type SetupSeed = Pick<MountChoices, "readOnly" | "keeper" | "timeout"> & { names: string[]; text: string; notes: string[] };

const CHECK_DELAY_MILLISECONDS = 250;
const part = (title: string, ...children: DomChild[]) => h("section", { class: "cloud-mount-part" }, h("h3", { text: title }), ...children);

// Mounting with choices, in a sheet: which accounts, the folder they appear at with what sits there now, whether the cloud may be changed
// from the folder, and what keeps the mount running. `seed` is what it opens with: `names`, `text` (the folder as typed, empty for the
// usual place), `readOnly`, `keeper` ("background" or a terminal program), `timeout` and `notes` to show on top. `onMount(choices)` gets
// the choices the runner takes.
export function openSetup({ context, found, seed, onMount }: { context: AppContext; found: Wire.MountState; seed: SetupSeed; onMount: (choices: MountChoices) => void }) {
  const { activity, tools } = context;
  const free = found.remotes.filter((remote) => remote.mounts.length === 0);
  const names = new Set(seed.names.filter((name) => free.some((remote) => remote.name === name)));
  const { found: programs, usual } = found.needs.sessions;
  const block = blockOf(found);
  let text = seed.text;
  let readOnly = seed.readOnly;
  let inSession = programs.includes(seed.keeper);
  let program = inSession ? seed.keeper : programs.includes(usual) ? usual : programs[0];
  let check: Wire.PlaceCheck | { error: string } | null = null;
  let ticket = 0;

  const sheet = openSheet({ label: "Mount cloud storage", wide: true });
  const tileHolder = h("span", { class: "cloud-mount-setup-tile" });
  const title = h("h1");
  const lede = h("p");
  const chips = h("div", { class: "chip-row" });
  const targets = h("div", { class: "cloud-mount-targets" });
  const readOnlyNote = h("span", { class: "field-hint" });
  const readOnlySwitch = h("button", { class: "field toggle-row", type: "button", role: "switch", onclick: () => ((readOnly = !readOnly), paint()) }, h("div", {}, h("span", { class: "field-label" }, h("span", { text: "Read-only" })), readOnlyNote), h("i", { class: "switch" }));
  const problem = h("span", { class: "tool-problem" });
  const go = button({ label: "Mount", glyph: "plug", tone: "primary", onclick: () => start() });

  // Two ways to keep it running. With more than one terminal program installed, the one to use is picked under the second.
  const keeperRow = (session: boolean, [name, words]: [string, string]) =>
    h(
      "button",
      { class: "cloud-mount-keeper", type: "button", role: "radio", onclick: () => ((inSession = session), paint()) },
      h("i", { class: "cloud-mount-dot" }),
      h("span", { class: "cloud-mount-keeper-text" }, h("strong", { text: name }), h("span", { text: words })),
    );
  const backgroundRow = keeperRow(false, KEEPERS.background);
  const sessionRow = programs.length > 0 && keeperRow(true, programs[0] === "mprocs" ? KEEPERS.mprocs : [programs.length === 1 ? sessionTitle(programs[0]) : KEEPERS.session[0], KEEPERS.session[1]]);
  const programPicker = programs.length > 1 && segmented(programs.map((name) => [name, name]), (name) => ((program = name), paint()));
  const programLine = programPicker && h("div", { class: "cloud-mount-program" }, programPicker.element, programs.includes(usual) && h("span", { class: "cloud-mount-hint", text: `${usual} is the one you usually use.` }));

  const chosen = () => free.filter((remote) => names.has(remote.name));
  const fits = () => check !== null && !("error" in check) && check.targets.length === names.size && check.targets.every((target) => placeWords(target).fits);

  // Reads what sits where the chosen accounts would appear. The answer for an earlier folder or an earlier choice is dropped.
  async function look() {
    const mine = (ticket += 1);
    check = null;
    paint();
    if (names.size === 0) return;
    let answer;
    try {
      answer = await checkPlace(text, [...names]);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      answer = { error: error.message };
    }
    if (mine !== ticket) return;
    check = answer;
    paint();
  }
  const lookSoon = debounce(look, CHECK_DELAY_MILLISECONDS);

  const field = createPathField({
    label: "Folder to mount at", kind: "folder", value: text, purpose: "cloud-mount", placeholder: `The usual place, ${shown(found.default_root)}`, places: true, start: "~/",
    onInput(typed) {
      text = typed;
      ticket += 1;
      check = null;
      paint();
      lookSoon();
    },
    onPick(path) {
      text = path;
      look();
    },
  });

  function targetRow(target: Wire.PlaceTarget, listing: Wire.PlaceCheck) {
    const words = placeWords(target);
    // A folder that is in the way is one click from a free one: a new folder inside it, named after the account.
    const inside = !words.fits && !listing.usual && listing.targets.length === 1 && target.verdict !== "blocked" && target.verdict !== "file";
    return h(
      "li",
      { class: words.tone },
      h("span", { class: "cloud-mount-need-mark" }, icon(words.fits ? "check" : "close", 13)),
      h("div", {}, h("strong", { text: target.name }), h("span", { class: "cloud-mount-path", title: target.place, text: shown(target.place) }), h("small", { text: words.text })),
      inside && button({ label: "Use a new folder inside it", glyph: "plus", small: true, onclick: () => field.set(shown(`${target.place}/${target.name}`)) }),
    );
  }

  function paintTargets() {
    if (names.size === 0) return targets.replaceChildren(h("p", { class: "cloud-mount-hint", text: "Pick a cloud account to see where it would appear." }));
    if (check === null) return targets.replaceChildren(h("p", { class: "cloud-mount-hint busy" }, h("i", { class: "ring" }), h("span", { text: "Looking at the folder" })));
    if ("error" in check) return targets.replaceChildren(h("p", { class: "cloud-mount-hint bad", text: check.error }));
    const listing = check;
    return targets.replaceChildren(
      h("ul", {}, check.targets.map((target) => targetRow(target, listing))),
      h("p", { class: "cloud-mount-hint", text: check.usual ? "This is the usual place. Type or pick a folder above to mount somewhere else." : names.size > 1 ? "Each account gets a folder named after it, inside the one you chose." : "The account appears as this folder itself." }),
    );
  }

  function paint() {
    const picked = chosen();
    title.textContent = picked.length === 1 ? `Mount ${picked[0].name}` : picked.length === 0 ? "Mount cloud storage" : `Mount ${picked.length} cloud accounts`;
    lede.textContent = picked.length === 1 ? `${kindOf(picked[0]).label}. It appears as a folder, and any program can open its files.` : "Each account appears as a folder, and any program can open its files.";
    tileHolder.replaceChildren(kindTile(picked.length === 1 ? picked[0] : { kind: "", over: "", provider: "" }, 56));
    for (const chip of chips.children) chip.setAttribute("aria-pressed", String(names.has(chip.getAttribute("data-name") ?? "")));
    paintTargets();
    // The command opens one account at a time in mprocs.
    const single = program === "mprocs" && names.size > 1;
    if (single) inSession = false;
    backgroundRow.setAttribute("aria-checked", String(!inSession));
    if (sessionRow) {
      sessionRow.setAttribute("aria-checked", String(inSession));
      sessionRow.disabled = single;
    }
    if (programLine) {
      programLine.hidden = !inSession;
      programPicker.set(program);
    }
    // The command has no read-only mount; the page adds it to the background mount it starts itself.
    readOnlySwitch.disabled = inSession;
    readOnlySwitch.setAttribute("aria-checked", String(readOnly && !inSession));
    readOnlyNote.textContent = inSession ? "Only a background mount can be read-only. A terminal session mounts for reading and writing." : "Files can be opened and copied out. Nothing in the cloud can be changed or deleted from this folder.";
    problem.textContent = block ? `${block}. The page shows how to get it.` : names.size === 0 ? "Pick a cloud account." : check !== null && !("error" in check) && !fits() ? "Choose a folder that is free." : "";
    go.disabled = Boolean(block) || names.size === 0 || !fits();
    go.lastElementChild!.textContent = names.size > 1 ? `Mount ${names.size}` : "Mount";
  }

  function start() {
    if (go.disabled || !check || "error" in check) return;
    sheet.close();
    onMount({ targets: check.targets.map((target) => ({ name: target.name, place: target.place })), keeper: inSession ? program : "background", readOnly: readOnly && !inSession, timeout: seed.timeout, usual: check.usual, folder: check.folder });
  }

  for (const remote of found.remotes) {
    const taken = remote.mounts.length > 0;
    const chip = h(
      "button",
      {
        class: "chip-button", type: "button", "data-name": remote.name, title: taken ? "Already mounted" : kindOf(remote).label,
        onclick: () => {
          if (!names.delete(remote.name)) names.add(remote.name);
          look();
        },
      },
      h("span", { text: remote.name }),
      taken && h("b", { text: "mounted" }),
    );
    chip.disabled = taken;
    chips.append(chip);
  }

  const everyOption = button({
    label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with everything it can do",
    onclick: () => {
      sheet.close();
      tools.open(PATH, { plain: true, preset: { ...(names.size > 0 ? { clouds: [...names].join(" ") } : {}), ...(text.trim() ? { destination: text.trim() } : {}), ...(!inSession ? { daemon: "on" } : program === "mprocs" ? {} : { backend: program }), ...(seed.timeout ? { timeout: String(seed.timeout) } : {}) } });
    },
  });
  sheet.body.append(
    h("header", { class: "tool-head" }, tileHolder, h("div", {}, h("span", { class: "overline", text: "Cloud storage" }), title, lede)),
    ...seed.notes.map((note) => h("p", { class: "cloud-mount-note" }, icon("info", 15), h("span", { text: note }))),
    h(
      "div",
      { class: "cloud-mount-setup" },
      found.remotes.length > 1 && part("Which cloud storage", chips),
      part("Where it appears", field.element, targets),
      part("How it is kept running", sessionRow ? h("div", { class: "cloud-mount-keepers", role: "radiogroup", "aria-label": "How it is kept running" }, backgroundRow, sessionRow) : h("p", { class: "cloud-mount-hint", text: `It runs in the background. ${KEEPERS.background[1]}` }), programLine),
      part("What the folder may do", readOnlySwitch),
    ),
  );
  sheet.foot.hidden = false;
  sheet.foot.append(agentButton(activity, PLACE), everyOption, problem, go);
  sheet.panel.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) go.click();
  });
  look();
  return sheet;
}
