import { type LoadSecret, CUSTOM, listOf, matchHanded, placeOf } from "./load_words";
import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { button, callout, notice } from "../../widgets";
import { plural } from "../../words";

type FileActions = { tools: AppContext["tools"]; leave(action: () => void): () => void; chooseFile(): void };

const CHECK_PATH = "devops vault validate";
const ADD_PATH = "devops vault add";
const SOURCES: Record<string, string> = { workspace: "workspace", w: "workspace", user: "user", u: "user" };
const text = (value: unknown) => (typeof value === "string" ? value : "");

// What stands above the list when a vault file is in the way: one that cannot be read, or a file of the person's own choosing that is not there.
// `leave(action)` closes the sheet before `action`, for a way out that leads to another page.
export function fileNotes(sources: Wire.LoadSourceView[], { tools, leave, chooseFile }: FileActions) {
  const another = () => button({ label: "Choose another file", glyph: "folder", small: true, onclick: chooseFile });
  return sources.flatMap(source => {
    const shown = tildify(source.path, state.boot.home);
    if (source.problem) {
      const way =
        source.name === CUSTOM
          ? another()
          : button({ label: "See what is wrong", glyph: "arrow", small: true, onclick: leave(() => tools.open(CHECK_PATH)) });
      return [
        callout({
          tone: "bad",
          title: `The vault file under “${placeOf(source.name)}” cannot be read`,
          text: source.problem,
          extra: <div className="view-actions">{way}</div>,
        }),
      ];
    }
    if (source.name === CUSTOM && !source.exists)
      return [
        callout({
          tone: "warn",
          title: "The other file is not there",
          text: `There is no file at ${shown}.`,
          extra: <div className="view-actions">{another()}</div>,
        }),
      ];
    return [];
  });
}

// What takes the list's place when there is no secret to tick, with the way out of each case.
export function emptyNotice(sources: Wire.LoadSourceView[], { tools, chooseFile }: Pick<FileActions, "tools" | "chooseFile">) {
  if (sources.some(source => source.problem)) {
    return notice({
      glyph: "alert",
      tone: "bad",
      title: "Nothing can be loaded yet",
      body: "A vault file here cannot be read. Once it is put right, its secrets show here to be ticked.",
    });
  }
  return notice({
    glyph: "lock",
    title: "There is nothing to load yet",
    body: "No vault file here holds a secret. Add a login with its keys or tokens, and its values can be handed to a terminal from here.",
    action: (
      <div className="dialog-actions">
        {button({ label: "Load from another file", glyph: "folder", small: true, onclick: chooseFile })}
        {button({ label: "Add a login", glyph: "plus", small: true, tone: "primary", onclick: () => tools.open(ADD_PATH) })}
      </div>
    ),
  });
}

// What a caller's `preset` selects, asked of the server once, and how the list is to arrive for it. The preset is in the command's own
// parameter names. One secret, or every match when the caller says so, arrives ticked, as the command would load it. Several matches without
// that are what the command refuses to choose between, so they are listed alone, to be ticked by hand.
export async function handedOf(preset: Preset, custom: string, signal: AbortSignal) {
  const terms = listOf(preset.terms);
  const match = await matchHanded(
    {
      custom,
      source: text(preset.secrets_source),
      terms,
      login_name: text(preset.login_name),
      secret_name: text(preset.secret_name),
      tags: listOf(preset.tags),
      login_tags: listOf(preset.login_tags),
      secret_tags: listOf(preset.secret_tags),
      scopes: listOf(preset.scopes),
      keys: listOf(preset.keys),
    },
    signal,
  );
  const every = [true, "on", "true"].includes(preset.all_matches);
  return {
    aim(secrets: LoadSecret[]) {
      const source = custom ? CUSTOM : (SOURCES[text(preset.secrets_source).toLowerCase()] ?? "");
      if (!match.asked) return { source, text: "", keys: null, ticks: [], look: "" };
      const wanted = new Set(match.picks.map(pick => `${pick.source}\n${pick.entry}\n${pick.secret}`));
      const found = secrets.filter(secret => wanted.has(secret.key));
      if (found.length === 0) return { source: "", text: "", keys: [], words: "Nothing in the vault matches what you chose.", ticks: [], look: "" };
      if (found.length > 1 && !every)
        return {
          source,
          text: "",
          keys: [...wanted],
          words: `${plural(found.length, "secret")} match what you chose. Tick the ones to load.`,
          ticks: [],
          look: "",
        };
      const refused = found.filter(secret => !secret.loadable).length;
      return {
        source,
        text: terms.join(" "),
        keys: null,
        ticks: found.filter(secret => secret.loadable).map(secret => secret.key),
        look: found[0].key,
        words: refused > 0 ? `${plural(refused, "secret")} you chose cannot be loaded. The list says why.` : "",
      };
    },
  };
}
