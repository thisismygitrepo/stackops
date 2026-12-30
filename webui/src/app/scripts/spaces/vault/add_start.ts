import { type EnvPairs, parseEnv } from "./add_env";
import { h, icon } from "../../../../scripts/dom";
import { glyphTile } from "../../widgets";
import { plural } from "../../words";
import { KINDS } from "./add_kinds";

// How many of the names read from pasted lines are said back; the rows show them all.
const NAMED_LIMIT = 4;
const HUES: Record<string, number> = { "api-key": 252, password: 205, "key-pair": 165, url: 28, ssh: 300, other: 228 };

// What the secret starts from: a kind, which names its rows, or lines pasted from a `.env` file, which fill them. `onKind` is handed the kind
// that was pressed, `onLines` the names and values read from what was pasted, dropped or typed into the box.
// The box covers what it holds and is emptied as soon as it is read, so pasted values are never on show.
export function createStart({ onKind, onLines }: { onKind(id: string): void; onLines(pairs: EnvPairs): void }) {
  const tiles = new Map(
    KINDS.map((kind) => [
      kind.id,
      h(
        "button",
        { class: "vault-add-kind", type: "button", "aria-pressed": "false", onclick: () => onKind(kind.id) },
        glyphTile(kind.glyph, HUES[kind.id], 34),
        h("span", { class: "vault-add-kind-text" }, h("strong", { text: kind.label }), h("span", { text: kind.hint })),
      ),
    ]),
  );
  const box = h("textarea", {
    class: "text-input vault-value-input covered", rows: "1", spellcheck: "false", autocomplete: "off", autocapitalize: "off",
    placeholder: "Paste the lines of a .env file here, or drop the file: NAME=value, one to a line",
    "aria-label": "Lines of names and values, to fill the rows from",
  });
  const told = h("p", { class: "vault-add-told", role: "status", hidden: true });
  const strip = h("div", { class: "vault-add-paste" }, icon("report", 17), box);

  function say(tone: string, text: string) {
    told.hidden = false;
    told.className = `vault-add-told ${tone}`;
    told.textContent = text;
  }

  function take(text: string) {
    box.value = "";
    if (text.trim() === "") return;
    const { pairs, skipped } = parseEnv(text);
    if (pairs.length === 0) return say("bad", "Nothing in that reads as NAME=value, so no row was filled.");
    const left = skipped.length > 0 ? ` ${plural(skipped.length, "line")} could not be read and ${skipped.length === 1 ? "was" : "were"} left out: line ${skipped.join(", ")}.` : "";
    const names = pairs.map((pair) => pair.name);
    const shown = names.length > NAMED_LIMIT ? `${names.slice(0, NAMED_LIMIT).join(", ")} and ${names.length - NAMED_LIMIT} more` : names.join(", ");
    say(skipped.length > 0 ? "warn" : "good", `Filled ${plural(pairs.length, "row")} from those lines: ${shown}.${left}`);
    onLines(pairs);
  }

  box.addEventListener("paste", (event) => {
    event.preventDefault();
    take(event.clipboardData?.getData("text") ?? "");
  });
  // Lines typed by hand are read when the box is left, or on Enter; Shift and Enter make a new line.
  box.addEventListener("change", () => take(box.value));
  box.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    take(box.value);
  });
  strip.addEventListener("dragover", (event) => {
    event.preventDefault();
    strip.classList.add("over");
  });
  strip.addEventListener("dragleave", () => strip.classList.remove("over"));
  strip.addEventListener("drop", async (event) => {
    event.preventDefault();
    strip.classList.remove("over");
    const file = event.dataTransfer?.files[0];
    take(file ? await file.text() : (event.dataTransfer?.getData("text") ?? ""));
  });

  return {
    element: h("div", { class: "vault-add-start" }, h("div", { class: "vault-add-kinds", role: "group", "aria-label": "Kind of secret" }, [...tiles.values()]), strip, told),
    // Which kind the rows follow now; none of them once the rows came from pasted lines.
    set(kindId: string | null) {
      for (const [id, tile] of tiles) tile.setAttribute("aria-pressed", String(id === kindId));
    },
    take,
  };
}
