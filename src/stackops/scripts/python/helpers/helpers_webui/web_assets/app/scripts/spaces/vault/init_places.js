import { debounce, h, tildify } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { replay } from "../../motion.js";
import { createPathField } from "../../path_picker/field.js";
import { button, glyphTile, pill } from "../../widgets.js";
import { plural } from "../../words.js";
import { lookAt } from "./init_api.js";
import { CUSTOM, NEW_FILE, canCreate, fileTitle, kindOf, lastName, lowerFirst, placeBlurb, placeTitle, takenWords } from "./init_words.js";
import { mark } from "./tools_kit.js";

const TILES = { user: ["key", 252], workspace: ["folder", 200], member: ["branch", 165], custom: ["pencil", 28] };
const MEMBERS_SHOWN = 4;
const LOOK_DELAY_MILLISECONDS = 300;
const shown = (path) => tildify(path, state.boot.home);
// A sentence from the server names folders in full. The home folder in it is written the short way, as everywhere else in the app.
const homely = (text) => text.replaceAll(state.boot.home, "~");

// Where the new file goes, as one list of every place a vault file can be for this folder. A place with nothing at it is a choice to make;
// a place that already has a file is not, and says what the file holds and what can be done with it instead. The last choice is a file of
// the person's own choosing, whose row opens into the box for its path and what stands at that path now.
// `read()` gives the place that is chosen as the server describes it, or null while there is none to create at.
export function createPlaceList({ onChange, onAdd, onCheck }) {
  let view = null;
  let chosen = "";
  let found = null;
  let trouble = "";
  let asked = null;
  let everyMember = false;
  let arrived = false;
  // Several projects inside this one stand under one heading that says what they are, so their rows do not each say it again.
  let grouped = false;
  const field = createPathField({
    label: "Where the vault file goes", kind: "file", fresh: true, purpose: "vault-init", start: "~/", placeholder: `A file name, such as ${NEW_FILE}`,
    onInput: () => look(),
    onPick: () => look(),
  });
  const standing = h("div", { class: "vault-init-standing", role: "status" });
  const custom = h("div", { class: "vault-init-custom", hidden: true }, field.element, standing);
  const element = h("div", { class: "vault-init-places", role: "radiogroup", "aria-label": "Where the vault file goes" });

  const projectName = () => lastName(view.project);
  // A file inside the project is shown from the project's folder on: the whole path is long, and is spelled out once the place is chosen.
  const where = (place) => h("code", { title: place.path, text: view.project && place.path.startsWith(`${view.project}/`) ? `${projectName()}/${place.path.slice(view.project.length + 1)}` : shown(place.path) });
  const words = (id, more, tag) => h("span", { class: "vault-init-place-text" }, h("strong", {}, h("span", { text: placeTitle(id) }), tag), !(grouped && kindOf(id) === "member") && h("span", { text: placeBlurb(id, projectName()) }), more);
  const tile = (id) => glyphTile(...TILES[kindOf(id)], 38);

  function choice(id, more, tail) {
    return h("button", { class: "vault-init-place", type: "button", role: "radio", "aria-checked": String(chosen === id), "data-place": id, onclick: () => pick(id) }, h("i", { class: "vault-init-radio" }), tile(id), words(id, more), tail);
  }

  function taken(place) {
    const holds = place.state === "vault";
    return h(
      "div",
      { class: `vault-init-place taken ${holds ? "" : "bad"}`, "data-place": place.id },
      mark(holds ? "good" : "bad"),
      tile(place.id),
      words(place.id, [h("span", { class: "vault-init-held", text: homely(takenWords(place, view.starter.length)) }), where(place)], pill(holds ? "Already there" : place.state === "unreadable" ? "Cannot be read" : "Cannot be created", holds ? "" : "bad")),
      h(
        "span",
        { class: "vault-init-place-actions" },
        holds && button({ label: place.holds.untouched ? "Add your first login" : "Add a login", glyph: "plus", small: true, onclick: () => onAdd(place) }),
        place.state !== "folder" && place.state !== "blocked" && button({ label: "Check it", glyph: "check", small: true, onclick: () => onCheck(place) }),
      ),
    );
  }

  function paintStanding() {
    const line = (tone, text) => standing.replaceChildren(mark(tone), h("p", { text }));
    if (trouble) return line(field.input.value.trim() === "" ? "note" : "bad", trouble);
    if (!found) return line("busy", "Looking at that place");
    const listed = found.id === CUSTOM ? "" : ` That is where ${lowerFirst(fileTitle(found.id))} belongs, so the Vault page will list it.`;
    if (found.state === "free") return line("good", `Nothing is at ${shown(found.path)} yet, so a new file can go there.${listed}`);
    if (found.state === "vault") return line("note", `A vault file is already at ${shown(found.path)}. ${takenWords(found, view.starter.length)} Creating never replaces a file.`);
    line("bad", found.state === "unreadable" ? `A file is already at ${shown(found.path)}, and it does not read as a vault file. Creating never replaces a file.` : homely(takenWords(found, view.starter.length)));
  }

  const ask = debounce(async () => {
    asked?.abort();
    const mine = (asked = new AbortController());
    try {
      const answer = await lookAt(field.input.value.trim(), mine.signal);
      if (mine.signal.aborted) return;
      found = answer;
      trouble = "";
    } catch (error) {
      if (mine.signal.aborted) return;
      found = null;
      trouble = error.message;
    }
    paintStanding();
    onChange();
  }, LOOK_DELAY_MILLISECONDS);

  function look() {
    asked?.abort();
    found = null;
    trouble = field.input.value.trim() === "" ? "Type where the file goes, or browse to a folder and add a file name." : "";
    paintStanding();
    onChange();
    if (!trouble) ask();
  }

  function pick(id) {
    chosen = id;
    for (const radio of element.querySelectorAll('[role="radio"]')) radio.setAttribute("aria-checked", String(radio.dataset.place === id));
    custom.hidden = id !== CUSTOM;
    if (id === CUSTOM && !found && !trouble) look();
    onChange();
  }

  function paint() {
    const row = (place) => (canCreate(place) ? choice(place.id, where(place), pill("Free", "good")) : taken(place));
    const inside = view.places.filter((place) => kindOf(place.id) === "member");
    // The projects that already keep a vault file come first, so a file that is there is never among the ones folded away.
    const members = [...inside.filter((place) => !canCreate(place)), ...inside.filter(canCreate)];
    const folded = everyMember ? [] : members.slice(MEMBERS_SHOWN).filter((place) => place.id !== chosen);
    grouped = members.length > 1;
    element.replaceChildren(
      ...[
        ...view.places.filter((place) => kindOf(place.id) !== "member").map(row),
        grouped && h("p", { class: "vault-init-group", text: `Projects inside ${projectName()}. Each can keep a vault file of its own, read while you work in ${projectName()}.` }),
        ...members.filter((place) => !folded.includes(place)).map(row),
        folded.length > 0 && h("button", { class: "vault-init-more", type: "button", text: `Show the other ${plural(folded.length, "project")} inside ${projectName()}`, onclick: () => ((everyMember = true), paint()) }),
        choice(CUSTOM),
        custom,
      ].filter(Boolean),
    );
    custom.hidden = chosen !== CUSTOM;
  }

  // Arrow keys walk the choices, the way they do in any list of which one is picked.
  element.addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp"].includes(event.key) || event.target.getAttribute("role") !== "radio") return;
    const radios = [...element.querySelectorAll('[role="radio"]')];
    const next = radios[(radios.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : radios.length - 1)) % radios.length];
    event.preventDefault();
    pick(next.dataset.place);
    next.focus();
  });

  return {
    element,
    // `wanted` is the place whoever opened the view asked for. On arrival with nothing asked for, the first free place is chosen. A place
    // that was asked for or chosen and turns out to hold a file is let go of, and nothing is chosen in its stead: a file created somewhere
    // the person did not ask for is worse than a choice left open.
    show(fresh, wanted) {
      view = fresh;
      const named = (id) => view.places.find((place) => place.id === id);
      if (wanted?.id === CUSTOM) {
        chosen = CUSTOM;
        field.setValue(wanted.path);
        look();
      } else if (wanted) chosen = canCreate(named(wanted.id)) ? wanted.id : "";
      else if (!arrived) chosen = view.places.find(canCreate)?.id ?? "";
      else if (chosen !== CUSTOM && !canCreate(named(chosen))) chosen = "";
      arrived = true;
      paint();
    },
    // What stands at the path that was typed may have changed, as after a file was created there.
    lookAgain: () => chosen === CUSTOM && look(),
    spot(id) {
      const row = [...element.children].find((child) => child.dataset.place === id);
      row?.scrollIntoView({ block: "nearest" });
      if (row) replay(row, "vault-init-spot");
    },
    read() {
      if (chosen !== CUSTOM) return { id: chosen, path: "", place: view?.places.find((place) => place.id === chosen) ?? null, why: chosen ? "" : "Choose a place that is free first." };
      const why = trouble || (!found ? "Looking at the place you typed." : canCreate(found) ? "" : "Nothing can be created at the place you typed.");
      return { id: CUSTOM, path: field.input.value.trim(), place: found && !trouble ? found : null, why };
    },
  };
}
