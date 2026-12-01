import { debounce, h, icon } from "/assets/scripts/dom.js";
import { agentButton } from "../../agent_ask.js";
import { openSheet } from "../../overlays.js";
import { createPathField } from "../../path_picker/field.js";
import { button, pill } from "../../widgets.js";
import { checkPlace } from "./mount_api.js";
import { KEEPERS, PATH, PLACE, blockOf, kindOf, kindTile, placeWords, shown } from "./mount_words.js";

const CHECK_DELAY_MILLISECONDS = 250;
const part = (title, ...children) => h("section", { class: "cloud-mount-part" }, h("h3", { text: title }), ...children);

// Mounting with choices, in a sheet: which accounts, the folder they appear at with what sits there now, whether the cloud may be changed
// from the folder, and what keeps the mount running. `seed` is what it opens with: `names`, `text` (the folder as typed, empty for the
// usual place), `readOnly`, `keeper`, `timeout` and `notes` to show on top. `onMount(choices)` gets the choices the runner takes.
export function openSetup({ context, found, seed, onMount }) {
  const { activity, tools } = context;
  const free = found.remotes.filter((remote) => remote.mounts.length === 0);
  const names = new Set(seed.names.filter((name) => free.some((remote) => remote.name === name)));
  const keepers = ["background", ...found.needs.sessions.found];
  const block = blockOf(found);
  let text = seed.text;
  let readOnly = seed.readOnly;
  let keeper = keepers.includes(seed.keeper) ? seed.keeper : "background";
  let check = null;
  let ticket = 0;

  const sheet = openSheet({ label: "Mount cloud storage", wide: true });
  const tileHolder = h("span", { class: "cloud-mount-setup-tile" });
  const title = h("h1");
  const lede = h("p");
  const chips = h("div", { class: "chip-row" });
  const targets = h("div", { class: "cloud-mount-targets" });
  const keeperRows = h("div", { class: "cloud-mount-keepers", role: "radiogroup", "aria-label": "How it is kept running" });
  const readOnlyNote = h("span", { class: "field-hint" });
  const readOnlySwitch = h("button", { class: "field toggle-row", type: "button", role: "switch", onclick: () => ((readOnly = !readOnly), paint()) }, h("div", {}, h("span", { class: "field-label" }, h("span", { text: "Read-only" })), readOnlyNote), h("i", { class: "switch" }));
  const problem = h("span", { class: "tool-problem" });
  const go = button({ label: "Mount", glyph: "plug", tone: "primary", onclick: () => start() });

  const chosen = () => free.filter((remote) => names.has(remote.name));
  const fits = () => check !== null && !check.error && check.targets.length === names.size && check.targets.every((target) => placeWords(target).fits);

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

  function targetRow(target) {
    const words = placeWords(target);
    // A folder that is in the way is one click from a free one: a new folder inside it, named after the account.
    const inside = !words.fits && !check.usual && check.targets.length === 1 && target.verdict !== "blocked" && target.verdict !== "file";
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
    if (check.error) return targets.replaceChildren(h("p", { class: "cloud-mount-hint bad", text: check.error }));
    return targets.replaceChildren(
      h("ul", {}, check.targets.map(targetRow)),
      h("p", { class: "cloud-mount-hint", text: check.usual ? "This is the usual place. Type or pick a folder above to mount somewhere else." : names.size > 1 ? "Each account gets a folder named after it, inside the one you chose." : "The account appears as this folder itself." }),
    );
  }

  function paintKeepers() {
    keeperRows.replaceChildren(
      ...keepers.map((id) => {
        // The command opens one account at a time in mprocs.
        const off = id === "mprocs" && names.size > 1;
        const row = h(
          "button",
          { class: "cloud-mount-keeper", type: "button", role: "radio", "aria-checked": String(keeper === id), onclick: () => ((keeper = id), paint()) },
          h("i", { class: "cloud-mount-dot" }),
          h("span", { class: "cloud-mount-keeper-text" }, h("strong", { text: KEEPERS[id][0] }), h("span", { text: KEEPERS[id][1] })),
          id === found.needs.sessions.usual && pill("Your usual", "accent"),
        );
        row.disabled = off;
        return row;
      }),
    );
  }

  function paint() {
    const picked = chosen();
    title.textContent = picked.length === 1 ? `Mount ${picked[0].name}` : picked.length === 0 ? "Mount cloud storage" : `Mount ${picked.length} cloud accounts`;
    lede.textContent = picked.length === 1 ? `${kindOf(picked[0]).label}. It appears as a folder, and any program can open its files.` : "Each account appears as a folder, and any program can open its files.";
    tileHolder.replaceChildren(kindTile(picked.length === 1 ? picked[0] : { kind: "", over: "", provider: "" }, 56));
    for (const chip of chips.children) chip.setAttribute("aria-pressed", String(names.has(chip.dataset.name)));
    paintTargets();
    paintKeepers();
    // The command has no read-only mount; the page adds it to the background mount it starts itself.
    const session = keeper !== "background";
    readOnlySwitch.disabled = session;
    readOnlySwitch.setAttribute("aria-checked", String(readOnly && !session));
    readOnlyNote.textContent = session ? "Only a background mount can be read-only. A terminal session mounts for reading and writing." : "Files can be opened and copied out. Nothing in the cloud can be changed or deleted from this folder.";
    problem.textContent = block ? `${block}. The page shows how to get it.` : names.size === 0 ? "Pick a cloud account." : check?.error ? "" : check !== null && !fits() ? "Choose a folder that is free." : "";
    go.disabled = Boolean(block) || names.size === 0 || !fits();
    go.lastElementChild.textContent = names.size > 1 ? `Mount ${names.size}` : "Mount";
  }

  function start() {
    if (go.disabled) return;
    const session = keeper !== "background";
    sheet.close();
    onMount({ targets: check.targets.map((target) => ({ name: target.name, place: target.place })), keeper, readOnly: readOnly && !session, timeout: seed.timeout, usual: check.usual, folder: check.folder });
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
      tools.open(PATH, { plain: true, preset: { ...(names.size > 0 ? { clouds: [...names].join(" ") } : {}), ...(text.trim() ? { destination: text.trim() } : {}), ...(keeper === "background" ? { daemon: "on" } : keeper === "mprocs" ? {} : { backend: keeper }) } });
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
      part("What the folder may do", readOnlySwitch),
      part("How it is kept running", keepers.length > 1 ? keeperRows : h("p", { class: "cloud-mount-hint", text: `It runs in the background. ${KEEPERS.background[1]}` })),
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
