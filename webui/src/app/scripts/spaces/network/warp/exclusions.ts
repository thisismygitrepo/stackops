import type { Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { h, icon } from "../../../../../scripts/dom";
import { state as app } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { button, copyChip, field, notice, pill, searchInput, segmented, skeleton } from "../../../widgets";
import { card, cardHead, fill, reason } from "../kit";
import { PATHS } from "../words";
import { createAddressBox, type WarpActions } from "./kit";
import { restartOffer } from "../../../server_restart";

const KINDS = [["private", "Home and office networks", "Home or office network"], ["local", "This machine and its link", "This machine or its link"], ["special", "Special ranges", "Special range"], ["public", "Internet addresses", "Internet address"]];
const KIND_WORDS = Object.fromEntries(KINDS.map(([id, , one]) => [id, one]));
const SORTS: [string, string][] = [["listed", "As WARP lists them"], ["size", "Largest first"]];
const FILTER_FROM = 9;

const sizeOf = (entry: Wire.Exclusion) => (entry.single ? "One address" : entry.count === null ? `IPv6 range, /${entry.prefix}` : `${entry.count.toLocaleString()} addresses`);
// How much of all addresses a range covers, on the scale its prefix gives: a full bar is everything, an empty one a single address.
const shareOf = (entry: Wire.Exclusion) => 1 - entry.prefix / (entry.family === 4 ? 32 : 128);

// What WARP keeps out of its tunnel, and adding to it: `devops network cloudflare add-ip-exclusion-to-warp` as a part of the WARP page.
// The list is read from WARP's own tool. Adding runs the command as a task to watch, because it asks sudo for the password itself.
// `launch` is the page's way to start a run and report on it; it resolves to the run's exit code, or null when nothing ran.
export function createExclusionsCard({ tools, launch }: WarpActions) {
  let list: Wire.Exclusions;
  let busy = false;
  let kind = "";
  let sort = "listed";
  let term = "";

  const count = h("span", { class: "count" });
  const state = h("span");
  const search = searchInput({
    placeholder: "Filter addresses",
    oninput: (value) => {
      term = value.trim().toLowerCase();
      paintRows();
    },
  });
  const sorter = segmented(SORTS, (id) => {
    sort = id;
    sorter.set(id);
    paintRows();
  });
  sorter.set(sort);
  const chips = h("div", { class: "chip-row" });
  const toolbar = h("div", { class: "network-toolbar", hidden: true }, chips, h("span", { class: "spacer" }), sorter.element, search.element);
  const rows = h("ul", { class: "network-warpout-list" }, skeleton(3, "row"));
  const box = createAddressBox({ purpose: "exclude", label: "Addresses to keep out", placeholder: "203.0.113.7, 2001:db8::7", rows: 2, listed: () => (list?.listed ? list.entries.map((entry) => entry.text) : []), onChange: () => paintAction() });
  const go = button({ label: "Keep out of WARP", glyph: "shield", tone: "primary", onclick: submit });
  const notes = h("div", { class: "network-notes" });
  const adding = field("Addresses to keep out", box.element, "Single addresses, IPv4 or IPv6, with commas, spaces or new lines between them.");
  const actions = h("div", { class: "network-card-actions" }, button({ label: "All options", glyph: "sliders", title: "The command's own form", onclick: () => tools.open(PATHS.exclude, { plain: true }) }), go);
  const element = card({ class: "network-warpout" }, cardHead("Kept out of WARP", count, h("span", { class: "spacer" }), state), toolbar, rows, adding, notes, actions);

  function paintAction() {
    const { send, wrong, pending } = box.read();
    go.disabled = busy || pending || wrong > 0 || send.length === 0;
    go.querySelector("span")!.textContent = send.length > 0 ? `Keep ${send.length} ${send.length === 1 ? "address" : "addresses"} out` : "Keep out of WARP";
  }

  function paintRows() {
    const found = list.entries.filter((entry) => (kind === "" || entry.kind === kind) && `${entry.text} ${KIND_WORDS[entry.kind]}`.toLowerCase().includes(term));
    const ordered = sort === "listed" ? found : [...found].sort((left, right) => shareOf(right) - shareOf(left) || left.text.localeCompare(right.text));
    rows.replaceChildren(
      ...(ordered.length
        ? ordered.map((entry) => h("li", { class: "network-warpout-row" }, copyChip(entry.text), h("span", { class: "network-warpout-kind", text: KIND_WORDS[entry.kind] }), h("i", { class: "network-warpout-size", style: `--share:${shareOf(entry)}`, title: sizeOf(entry) }), h("span", { class: "network-warpout-count", text: sizeOf(entry) })))
        : [h("li", {}, notice({ glyph: "search", title: "No address matches", body: "Try another word, or another kind." }))]),
    );
  }

  function paint(next: { list: Wire.Exclusions; busy: boolean }) {
    list = next.list;
    busy = next.busy;
    const inverted = list.mode === "include";
    element.querySelector("h2")!.textContent = inverted ? "Sent through WARP" : "Kept out of WARP";
    const present = KINDS.filter(([id]) => list.entries.some((entry) => entry.kind === id));
    if (!present.some(([id]) => id === kind)) kind = "";
    count.textContent = list.entries.length ? `${list.entries.length} ${list.entries.length === 1 ? "entry" : "entries"}` : "";
    state.replaceChildren(...(inverted ? [pill("Only these go through", "warn")] : []));
    toolbar.hidden = list.entries.length < FILTER_FROM;
    chips.replaceChildren(
      ...(present.length > 1 ? [["", "All"], ...present] : []).map(([id, label]) =>
        h(
          "button",
          {
            class: "chip-button", type: "button", "aria-pressed": String(id === kind),
            onclick: () => {
              kind = id;
              paint({ list, busy });
            },
          },
          h("span", { text: label }),
          h("b", { text: String(id === "" ? list.entries.length : list.entries.filter((entry) => entry.kind === id).length) }),
        ),
      ),
    );
    if (!list.installed) fill(rows, h("li", {}, reason("WARP is not installed on this machine, so there is no list yet. Connecting, at the top of this page, installs it.")));
    else if (!list.listed) fill(rows, h("li", {}, reason("WARP did not hand over its list, most likely because its service is not running. Addresses can still be added below.")));
    else if (list.entries.length === 0) fill(rows, h("li", {}, notice({ glyph: "shield", title: "Nothing is kept out", body: "While WARP is on, traffic to every address goes through Cloudflare." })));
    else paintRows();
    const addable = list.installed && !inverted;
    adding.hidden = !addable;
    go.hidden = !addable;
    fill(
      notes,
      inverted && reason("This WARP is set up to send only the listed addresses through Cloudflare, so every other address stays out already. Adding to the list would do the opposite of keeping an address out, so it is not offered here."),
      addable && reason("Adding makes WARP reconnect. It is switched off and on again, which takes a few seconds and can drop connections that are open. WARP ends up on, also when it is off now."),
      addable && h("p", { class: "network-reason" }, icon("info", 14), h("span", { text: "StackOps has no command that takes an entry off the list. WARP's own tool does, and its help says how:" }), copyChip("warp-cli tunnel ip --help")),
    );
    box.recheck();
    paintAction();
  }

  async function submit() {
    const { send } = box.read();
    if (busy || send.length === 0) return;
    const named = send.length === 1 ? send[0] : `${send.length} addresses`;
    const agreed = await confirmAction({
      title: `Keep ${named} out of WARP?`,
      body: `${send.length === 1 ? "" : `${send.join(", ")}. `}This adds ${send.length === 1 ? "it" : "them"} to WARP's list and then switches WARP off and on again. That takes a few seconds and can drop connections that are open, and WARP ends up on, also if it is off now. The command asks for your password in ${app.boot.platform === "Windows" ? "the Activity panel" : "a box on this page"}.`,
      confirm: "Keep out",
    });
    if (!agreed) return;
    // Interactive, so the password can be typed where sudo asks for it. `--yes` answers the command's own question, which was just asked here.
    const code = await launch({ kind: "exclude", title: "Keep addresses out of WARP", emoji: "🚫", arguments: [...PATHS.exclude.split(" "), "--ip", send.join(","), "--yes"], interactive: true });
    if (code === 0) box.set("");
  }

  return {
    element,
    paint,
    busy(next: boolean) {
      busy = next;
      paintAction();
    },
    fail(error: Error) {
      count.textContent = "";
      state.replaceChildren();
      toolbar.hidden = true;
      adding.hidden = true;
      go.hidden = true;
      notes.replaceChildren();
      fill(rows, h("li", {}, reason(`The list could not be read: ${error.message}`), restartOffer()));
    },
    adopt(preset: Preset) {
      if (preset?.ip) box.set(String(preset.ip));
    },
    focus() {
      element.scrollIntoView({ block: "start", behavior: "smooth" });
      if (!adding.hidden) box.input.focus({ preventScroll: true });
    },
  };
}
