import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { editButton } from "../../space_kit";
import { button, copyText, glyphTile, pill } from "../../widgets";
import { type PathFacts, factRows, targetOf } from "./path_facts";
import { CUSTOM, STATS_PATH, VALIDATE_PATH, kindOf, placeWords, shown, standingOf } from "./path_words";

const editTarget = (place: Wire.VaultPathPlace) => ({ title: "the vault file", kind: "secrets", path: place.path });

// One step of the way to the file: a folder or the file, as it is written, and what decides it. Every step but the first is led by a mark
// that it follows from the one before.
const step = (kind: string, glyph: string, text: string, caption: string) =>
  h("div", { class: `vault-path-step ${kind}` }, kind !== "anchor" && h("span", { class: "vault-path-sep" }, icon(kind === "link" ? "arrow" : "chevron", 14)), icon(glyph, 16), h("div", {}, h("code", { text }), h("span", { text: caption })));

// The path of a place drawn as the way to it: the folder that decides it, then the part that is the same wherever the place is, then, for a
// path that passes through a link, where it really ends.
function address(place: Wire.VaultPathPlace, words: ReturnType<typeof placeWords>) {
  const inside = place.path.startsWith(place.anchor) && place.path.length > place.anchor.length;
  const copy = button({
    label: "Copy the path", glyph: "copy", small: true, title: place.path,
    onclick: async () => {
      if (!(await copyText(place.path))) return;
      copy.lastElementChild!.textContent = "Copied";
      setTimeout(() => (copy.lastElementChild!.textContent = "Copy the path"), 1200);
    },
  });
  return h(
    "div",
    { class: "vault-path-address" },
    step("anchor", kindOf(place.name) === "user" ? "home" : "folder", shown(inside ? place.anchor : place.path), inside ? words.anchor : words.tail),
    inside && step("leaf", "report", place.path.slice(place.anchor.length).replace(/^[\\/]/, ""), words.tail),
    place.file.standing === "file" && place.file.real && step("link", "external", shown(place.file.real), "Where the file really is: the path passes through a link"),
    copy,
  );
}

// One place a vault file can live, as a stop on the way the vault is read: what it is for, where it is, how it is kept, and the ways on.
// `order` is its number on that way, and 0 for a file of the person's own choosing, which is on no tool's way unless it is pointed there.
export function placeCard({ place, view, order, activity, tools, actions }: PathFacts & { order: number }) {
  const words = placeWords(place, view.base);
  const standing = standingOf(place);
  const there = place.file.standing === "file";
  const readable = there && place.file.reading === "vault";
  const tile = place.name === CUSTOM ? glyphTile("report", 28, 42) : kindOf(place.name) === "user" ? glyphTile("key", 252, 42) : glyphTile("folder", 200, 42);
  const head = h(
    "header",
    {},
    tile,
    h("div", { class: "vault-path-title" }, h("h3", { text: words.title }), h("p", { text: words.purpose })),
    h(
      "div",
      { class: "vault-path-pills" },
      place.first && place.file.standing !== "missing" && h("span", { class: "pill accent", title: "A tool that is not told which vault file to use reads this one", text: "Read by default" }),
      pill(standing.label, standing.tone === "idle" ? "" : standing.tone),
    ),
  );
  const foot = there && (readable || place.name !== CUSTOM) && h(
    "footer",
    {},
    agentButton(activity, filePlace(editTarget(place)), { small: true }),
    editButton(activity, editTarget(place), { label: "Open the file", small: true }),
    button({ label: "Check it", glyph: "check", small: true, title: "Runs the full check on this vault file", onclick: () => tools.open(VALIDATE_PATH, { preset: targetOf(place) }) }),
    readable && button({ label: "What it holds", glyph: "chart", small: true, title: "Counts its logins, secrets and values, without showing a value", onclick: () => tools.open(STATS_PATH, { preset: targetOf(place, "secrets_source") }) }),
  );
  return h(
    "li",
    { class: `vault-path-stop ${standing.tone}`, "data-place": place.name },
    order > 0 && h("span", { class: "vault-path-node", "aria-hidden": "true" }, h("b", { text: String(order) })),
    h("article", { class: "vault-path-card" }, head, address(place, words), h("ul", { class: "vault-path-facts" }, factRows({ place, view, activity, tools, actions })), foot),
  );
}
