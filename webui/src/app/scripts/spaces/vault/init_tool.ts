import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { HttpError, state } from "../../../../scripts/state";
import "../../../styles/vault_init.css";
import { h } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { markStale } from "../../data";
import { openSheet } from "../../overlays";
import { button, callout, emojiTile, sectionHead, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { createAt, readPlaces } from "./init_api";
import { showDone } from "./init_done";
import { createPlaceList } from "./init_places";
import { createPreview } from "./init_preview";
import { ADD_PATH, CHECK_PATH, CUSTOM, PATH, addLabel, canCreate, createLabel, handOver, kindOf, standingWords, wantedPlace } from "./init_words";
import { busyButton, loadProblem, showInList } from "./tools_kit";

// The sheet's stylesheet comes with the sheet, the first time it is opened, and the sheet waits for it so it is never drawn bare.

const LEDE = "A vault file keeps logins, keys and tokens on this machine. Choose where the new one goes, and see what is written before anything is.";
const ABOUT = "Starts a new vault file at a place the person picks: their own, this project's, a project inside it, or a file of their choosing. A place that already has a file is never replaced.";

// Create a vault file, as a side sheet: a short job with an end. On arrival it lists every place a vault file can be for the folder the app
// works in and what stands there; a free place is chosen, what would be written there is shown, and only then is it written. A place that
// has a file is never a choice, since the command never replaces one. `preset.source` and `preset.custom_path` choose the place.
export function open({ activity, tools }: Pick<AppContext, "activity" | "tools">, { preset }: { preset: Preset }) {
  const node = state.nodes.get(PATH)!;
  const sheet = openSheet({ label: titleOf(node), wide: true });
  let view: Wire.VaultInitView | null = null;
  const leave = (action: () => void) => {
    sheet.close();
    action();
  };
  const addTo = (place: Wire.VaultInitPlace) => leave(() => tools.open(ADD_PATH, { preset: handOver(place).add }));

  const full = h("div", { class: "vault-init-full" });
  const count = h("span", { class: "count" });
  const places = createPlaceList({ onChange: paint, onAdd: addTo, onCheck: (place) => leave(() => tools.open(CHECK_PATH, { preset: handOver(place).check })) });
  const preview = createPreview({ onChange: paintFoot, onStartOwn: addTo });
  const tally = h("span", { class: "count" });
  const written = h("section", { class: "vault-init-step", hidden: true }, sectionHead("What is written", tally), preview.element);
  const note = h("p", { class: "vault-init-note", hidden: true });
  const body = h("div", { class: "vault-init-body" }, skeleton(3, "row"));
  const problem = h("span", { class: "tool-problem vault-init-problem", role: "alert" });
  // The button is set again once it has let go: whether a file can be created is this sheet's to say, not the button's.
  const go = busyButton({ label: "Create", glyph: "plus", tone: "primary" }, () => create().finally(() => setTimeout(paintFoot)));
  sheet.body.append(h("header", { class: "tool-head" }, emojiTile(node.icon || "🆕", node.path, 56), h("div", {}, h("span", { class: "overline", text: "Vault" }), h("h1", { text: titleOf(node) }), h("p", { text: LEDE }))), body);
  sheet.foot.append(
    // The sheet lies over whatever page it was opened from, so it says itself which page it belongs to.
    agentButton(activity, { ...PLACES.vault, page: PLACES.vault.title, title: titleOf(node), commands: [PATH], about: ABOUT, ideas: ["Where should I keep the secrets of this project?"] }),
    problem,
    h("span", { class: "spacer" }),
    button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with every option it has", onclick: () => tools.open(PATH, { plain: true }) }),
    button({ label: "Cancel", onclick: () => sheet.close() }),
    go,
  );
  // Ctrl or Cmd with Enter presses the button from anywhere in the sheet, while the button is still part of it.
  sheet.panel.addEventListener("keydown", (event) => event.key === "Enter" && (event.metaKey || event.ctrlKey) && go.isConnected && go.click());
  // What went wrong with the last try stays until the person does something about it.
  for (const kind of ["input", "click"]) body.addEventListener(kind, () => (problem.textContent = ""));

  function paintFoot() {
    if (!view) return;
    const { id, place, why } = places.read();
    const ready = canCreate(place);
    go.querySelector("span")!.textContent = ready ? createLabel(place.id) : "Create";
    go.disabled = !ready;
    go.title = ready ? "" : why || (id === CUSTOM ? "Nothing can be created at the place you typed." : "Choose a place that is free first.");
    tally.textContent = ready ? preview.tally() : "";
  }

  function paint() {
    if (!view) return;
    const { place } = places.read();
    preview.show(canCreate(place) ? place : null, view);
    written.hidden = !canCreate(place);
    paintFoot();
  }

  // What stands in the way of the place that was asked for, or of every listed place, with the tools that are of use instead of this one.
  function paintFull(wanted: ReturnType<typeof wantedPlace>) {
    if (!view) return;
    const words = standingWords(view.places, wanted);
    const holding = view.places.some((place) => place.state === "vault");
    full.replaceChildren(
      ...(words
        ? [callout({
            tone: "", title: words.title, text: words.text,
            extra: h(
              "div",
              { class: "view-actions" },
              // Where every place is taken each row carries its own way to add to it, so here the way on is to what the vault holds.
              words.place && button({ label: addLabel(), glyph: "plus", small: true, tone: "primary", onclick: () => addTo(words.place!) }),
              holding && button({ label: "Open the Vault", glyph: "key", small: true, tone: words.place ? "plain" : "primary", onclick: () => leave(() => showInList({})) }),
              button({ label: "Check the files", glyph: "check", small: true, onclick: () => leave(() => tools.open(CHECK_PATH)) }),
            ),
          })]
        : []),
    );
  }

  async function create() {
    if (!view) return;
    const { id, path, place } = places.read();
    if (!canCreate(place)) return;
    problem.textContent = "";
    try {
      const created = await createAt({ place: id, path, ignore: preview.keepsOut() });
      // Everything else that shows the vault reads it again: the list of logins, the file check, the cards.
      markStale();
      const others = view.places.some((other) => other.id !== created.place.id && canCreate(other));
      showDone({ sheet, created, view, tools, again: others && (() => leave(() => open({ activity, tools }, { preset: {} }))) });
    } catch (error) {
      // Something came to stand at the place since it was read, or the place cannot be written to. The places are read again, so the list
      // says what is there now, and the reason stays in view.
      if (error instanceof HttpError && [409, 422].includes(error.status)) {
        await load(null);
        places.lookAgain();
      }
      problem.textContent = error instanceof Error ? error.message : String(error);
    }
  }

  async function load(wanted: ReturnType<typeof wantedPlace>) {
    try {
      view = await readPlaces();
    } catch (error) {
      view = null;
      go.disabled = true;
      body.replaceChildren(loadProblem(error, { retry: () => load(wanted), tools, path: PATH }));
      return;
    }
    const free = view.places.filter(canCreate).length;
    count.textContent = free > 0 ? `${plural(free, "place")} free` : "";
    note.hidden = view.project !== "";
    note.textContent = wanted && kindOf(wanted.id) !== "user" && wanted.id !== CUSTOM
      ? "The folder this app works in is not a project, so there is no project's vault file to create here. Yours is read in every folder."
      : "The folder this app works in is not a project, so it has no vault file of its own. Yours is read here all the same.";
    body.replaceChildren(h("section", { class: "vault-init-step" }, sectionHead("Where it goes", count), full, places.element, note), written);
    places.show(view, wanted);
    paintFull(wanted);
    paint();
    if (wanted && wanted.id !== CUSTOM && !canCreate(view.places.find((place) => place.id === wanted.id))) places.spot(wanted.id);
    (places.element.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ?? sheet.panel).focus({ preventScroll: true });
  }

  sheet.foot.hidden = false;
  go.disabled = true;
  load(wantedPlace(preset));
}
