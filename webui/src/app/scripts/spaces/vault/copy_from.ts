import { type CopySource, CUSTOM } from "./copy_words";
import type { Preset } from "../../context";
import { HttpError, api, state } from "../../../../scripts/state";
import { debounce, h } from "../../../../scripts/dom";
import { createPathField } from "../../path_picker/field";
import { segmented } from "../../widgets";
import { readSource } from "./copy_api";
import { kindOf, placeLabel } from "./words";
import { olderServer } from "../../server_restart";

const SOURCES: Record<string, string> = { workspace: "workspace", w: "workspace", user: "user", u: "user" };
const CHECK_DELAY_MILLISECONDS = 300;
const BLANK = { name: CUSTOM, path: "", exists: false, version: "", problem: "", logins: [] };

// Which vault file the logins are copied from: one of the Vault page's own that is there, or a file of the person's own choosing, picked
// with the app's path box. `onPick(source)` hears the file each time one is chosen or has been read again. A file of the person's own comes
// with `blank` while none is named and `pending` while it is being read.
export function createFromPicker({ preset, onPick }: { preset: Preset; onPick(source: CopySource): void }) {
  let named: CopySource[] = [];
  let current: CopySource | null = null;
  let custom: CopySource = { ...BLANK, blank: true };
  let asked: AbortController | null = null;
  // What the caller asked to start on is honoured once: after that the person's own choice stands.
  let wanted = typeof preset.custom_path === "string" && preset.custom_path ? CUSTOM : (SOURCES[preset.secrets_source] ?? "");
  const element = h("div", { class: "vault-copy-from" });
  const field = createPathField({
    kind: "file", value: wanted === CUSTOM ? preset.custom_path : "", label: "The vault file to copy from", placeholder: "A vault file, such as ~/handover.json", purpose: "vault-copy-from", start: "~/",
    onInput: () => look(),
    onPick: () => look(),
  });
  const file = h("div", { class: "vault-copy-from-file", hidden: true }, field.element);

  const read = debounce(async () => {
    asked?.abort();
    const mine = (asked = new AbortController());
    let answer;
    try {
      answer = await readSource(field.input.value.trim(), mine.signal);
    } catch (error) {
      if (mine.signal.aborted) return;
      answer = { ...BLANK, path: field.input.value.trim(), problem: error instanceof HttpError && error.status === 404 && !error.payload ? olderServer() : error instanceof Error ? error.message : String(error) };
    }
    if (mine.signal.aborted) return;
    custom = answer;
    if (current?.name === CUSTOM) onPick((current = custom));
  }, CHECK_DELAY_MILLISECONDS);

  function look() {
    asked?.abort();
    const typed = field.input.value.trim();
    custom = typed === "" ? { ...BLANK, blank: true } : { ...BLANK, path: typed, pending: true };
    if (current?.name === CUSTOM) onPick((current = custom));
    if (typed !== "") read();
  }

  function choose(name: string) {
    file.hidden = name !== CUSTOM;
    if (name !== CUSTOM) return onPick((current = named.find((candidate) => candidate.name === name)!));
    current = custom;
    if (field.input.value.trim() !== "" && !custom.version && !custom.problem) look();
    else onPick(custom);
  }

  // Reads the Vault page's files and shows the one to start on. Thrown at the caller when they cannot be read at all.
  async function load() {
    named = (await api.vault(state.settings.workingDirectory, "hidden")).sources;
    // A file that is not there has nothing to copy from, so it is left out. One that is there and cannot be read is offered, and says why.
    const offered = named.filter((candidate) => candidate.exists);
    const usable = offered.filter((candidate) => !candidate.problem);
    const start = [wanted === CUSTOM ? CUSTOM : usable.find((candidate) => kindOf(candidate.name) === wanted)?.name, current?.name === CUSTOM ? CUSTOM : offered.find((candidate) => candidate.name === current?.name)?.name, usable.find((candidate) => kindOf(candidate.name) === "user")?.name, usable[0]?.name, offered[0]?.name, CUSTOM].find(Boolean)!;
    wanted = "";
    const picker = segmented([...offered.map<[string, string]>((candidate) => [candidate.name, `${placeLabel(candidate.name)} · ${candidate.problem ? "unreadable" : candidate.logins.length}`]), [CUSTOM, "Another file"]], (name) => {
      picker.set(name);
      choose(name);
      if (name === CUSTOM) field.input.focus({ preventScroll: true });
    });
    picker.set(start);
    // With no vault file here, a file of the person's own is the one way in, so there is nothing to choose between.
    element.replaceChildren(...(offered.length > 0 ? [picker.element] : []));
    if (start === CUSTOM && current?.name === CUSTOM) custom = { ...custom, version: "", problem: "" };
    choose(start);
  }

  return {
    element, file, load,
    // Whether a file of the person's own is the only one there is to copy from.
    lone: () => named.every((candidate) => !candidate.exists),
    // The Vault page's other files, each a place a copy can go to. One that is not there yet can be started with a copy.
    others: () => named.filter((candidate) => candidate.path !== current?.path && !candidate.problem),
  };
}
