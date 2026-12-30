import { type LoadSecret, CUSTOM, PATH, planLoad, readListing, readValue, rivalsOf, secretsOf, taskTitle } from "./load_words";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { HttpError, state } from "../../../../scripts/state";
import "../../../styles/vault_load.css";
import { h } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { explainButton } from "../../explainer/open";
import { PLACES } from "../../agent_places";
import { markStale, staleKeeper } from "../../data";
import { openSheet } from "../../overlays";
import { openExplorer } from "../../path_picker/explorer";
import { button, emojiTile, sectionHead, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { createPickList } from "./load_list";
import { createPreview } from "./load_preview";
import { createStart } from "./load_start";
import { emptyNotice, fileNotes, handedOf } from "./load_states";
import { VAULT_HASH, busyButton, loadProblem, showInList } from "./tools_kit";

// This view's stylesheet comes with it, on first use. The sheet waits for it, so it is never drawn bare.

const ABOUT = "Ticks secrets of the vault and starts a terminal, or one program, in the Activity panel with their values set as environment variables. It shows the names that would be set, never a value unless asked.";
// What tells a secret apart from another that stands at the same place in a file read later.
const signature = (secret: LoadSecret) => JSON.stringify([secret.login, secret.account, secret.name, secret.values.map((value) => value.name)]);

// Load secrets into a terminal, as a side sheet: a job with a start and an end, done over the page it was opened from. On a command line the
// command defines variables in the shell that called it. A web page has no such shell, so here it starts one: a terminal in the Activity
// panel that holds the ticked secrets' values, or a single program that is given them. The sheet lists what that terminal would get before
// anything starts, and closes once it has started, because the terminal is what the person came for.
// A caller's `preset` holds the command's own parameters; the secrets they select arrive ticked.
export function open({ activity, tools }: AppContext, { preset }: { preset: Preset }) {
  const node = state.nodes.get(PATH)!;
  const sheet = openSheet({ label: titleOf(node), wide: true });
  sheet.panel.classList.add("vault-load-sheet");
  const chosen = new Set<string>();
  let custom = typeof preset.custom_path === "string" ? preset.custom_path : "";
  let sources: Wire.LoadSourceView[] = [];
  let secrets: LoadSecret[] = [];
  // The caller's selection is applied once, to the first list that arrives.
  let arrived = false;

  const notes = h("div", { class: "vault-load-notes" });
  const body = h("div", { class: "vault-load-body" }, skeleton(5, "row"));
  const count = h("span", { class: "count" });
  const tally = h("span", { class: "vault-load-tally" });
  const problem = h("span", { class: "tool-problem", role: "alert" });
  const go = busyButton({ label: "Open the terminal", glyph: "terminal", tone: "primary" }, () => start().finally(() => setTimeout(paint)));
  const leave = (action: () => void) => () => (sheet.close(), action());
  const list = createPickList({ chosen, onChange: paint, onFix: fix });
  const preview = createPreview({
    read: (secret, name) =>
      readValue({ custom, source: secret.source, version: secret.version, entry: secret.entry, secret: secret.secret, name }).then((answer) => answer.text, (error: unknown) => {
        // The file changed after the list was read, so the place no longer names this secret: everything is read again.
        if (error instanceof HttpError && (error.status === 409 || error.status === 404)) markStale();
        throw error;
      }),
    onKeep: (clash, kept) => {
      for (const secret of rivalsOf(clash, kept)) chosen.delete(secret.key);
      list.repaint();
      paint();
    },
  });
  const starter = createStart({ start: typeof preset.command === "string" && preset.command.trim() ? "program" : "shell", command: typeof preset.command === "string" ? preset.command : "", onChange: paint, onEnter: () => go.click() });
  starter.element.hidden = true;
  const other = button({ label: "Another file", glyph: "folder", small: true, tone: "ghost", title: "Load from a vault file kept somewhere else", onclick: chooseFile });

  sheet.body.append(
    h("header", { class: "tool-head" }, emojiTile(node.icon || "🔐", node.path, 56), h("div", {}, h("span", { class: "overline", text: "Vault" }), h("h1", { text: titleOf(node) }), h("p", { text: "Tick the secrets a terminal should have. Each value is set there under its own name, for the programs you run in it." }))),
    notes,
    body,
    starter.element,
  );
  sheet.foot.append(
    agentButton(activity, { ...PLACES.vault, title: titleOf(node), commands: [PATH], about: ABOUT, ideas: ["Which of my secrets does a program like … need?"] }),
    explainButton("vault-load", { small: true }),
    tally,
    problem,
    button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with every option it has", onclick: () => tools.open(PATH, { plain: true }) }),
    button({ label: "Cancel", onclick: () => sheet.close() }),
    go,
  );
  sheet.foot.hidden = false;
  sheet.panel.addEventListener("keydown", (event) => event.key === "Enter" && (event.metaKey || event.ctrlKey) && go.click());
  // What went wrong with the last try stays until the person does something about it.
  for (const kind of ["input", "change"]) body.addEventListener(kind, () => (problem.textContent = ""));

  const picked = () => secrets.filter((secret) => chosen.has(secret.key));

  // To the login on the Vault page, where its values can be renamed. The Vault page takes what it is asked to show when it is next shown, so
  // from the Vault page itself it is told to show again.
  function fix(secret: LoadSecret) {
    const there = location.hash === VAULT_HASH;
    sheet.close();
    showInList({ key: `${secret.source}\n${secret.entry}` });
    if (there) window.dispatchEvent(new HashChangeEvent("hashchange"));
  }

  function paint() {
    if (secrets.length === 0) return;
    const ticked = picked();
    const begin = starter.read();
    const { variables, clashes } = preview.show(ticked, begin.start);
    starter.describe(variables.length);
    count.textContent = `${ticked.length} of ${secrets.length} chosen`;
    tally.textContent = ticked.length > 0 ? `${plural(variables.length, "variable")} · ${plural(ticked.length, "secret")}` : "";
    const why = ticked.length === 0 ? "Tick the secrets to load first." : clashes.length > 0 ? "Two ticked secrets give one name different values. Keep one of them first." : begin.why;
    go.querySelector("span")!.textContent = begin.label;
    go.disabled = why !== "";
    go.title = why;
  }

  // The server works out the run and checks it against the files as they are now; the Activity panel starts it. Its arguments name files,
  // logins, secrets and value names, never a value.
  async function start() {
    const ticked = picked();
    const begin = starter.read();
    problem.textContent = "";
    try {
      const plan = await planLoad({ custom, picks: ticked.map(({ source, entry, secret }) => ({ source, entry, secret })), versions: Object.fromEntries(sources.map((source) => [source.name, source.version])), start: begin.start, command: begin.command });
      await activity.start({ title: taskTitle(ticked, begin.start, begin.command), emoji: node.icon, arguments: plan.arguments, interactive: true, reveal: true });
      sheet.close();
    } catch (error) {
      problem.textContent = error instanceof Error ? error.message : String(error);
      if (error instanceof HttpError && (error.status === 409 || error.status === 404)) markStale();
    }
  }

  async function chooseFile() {
    const path = await openExplorer({ kind: "file", start: custom || "~/", purpose: "vault-load" });
    if (path === null) return;
    custom = path;
    await load();
    if (secrets.some((secret) => secret.source === CUSTOM)) list.aim({ source: CUSTOM, text: "", keys: null, look: "", ticks: [] });
  }

  async function load() {
    let listing;
    let handed = null;
    try {
      [listing, handed] = await Promise.all([readListing(custom), arrived ? null : handedOf(preset, custom)]);
    } catch (error) {
      secrets = [];
      keeper.spoil();
      starter.element.hidden = true;
      notes.replaceChildren();
      body.replaceChildren(loadProblem(error, { retry: load, tools, path: PATH }));
      go.disabled = true;
      return;
    }
    const before = new Map(secrets.map((secret) => [secret.key, signature(secret)]));
    sources = listing.sources;
    secrets = secretsOf(listing);
    // A tick stays only where the same secret still stands at its place.
    const kept = new Set(secrets.filter((secret) => chosen.has(secret.key) && before.get(secret.key) === signature(secret)).map((secret) => secret.key));
    if (kept.size < chosen.size) problem.textContent = `The vault changed on disk, so ${plural(chosen.size - kept.size, "tick")} ${chosen.size - kept.size === 1 ? "was" : "were"} taken off.`;
    chosen.clear();
    for (const key of kept) chosen.add(key);
    other.querySelector("span")!.textContent = custom ? "Change the other file" : "Another file";
    notes.replaceChildren(...fileNotes(sources, { tools, leave, chooseFile }));
    starter.element.hidden = secrets.length === 0;
    if (secrets.length === 0) {
      go.disabled = true;
      count.textContent = "";
      body.replaceChildren(emptyNotice(sources, { tools, chooseFile }));
      return;
    }
    if (!body.contains(list.element)) {
      body.replaceChildren(
        h("section", { class: "vault-load-pick" }, sectionHead("Choose the secrets", count, h("span", { class: "spacer" }), other), list.element),
        preview.element,
      );
    }
    starter.show(listing.terminal);
    list.show(secrets);
    if (!arrived && handed) {
      arrived = true;
      const aim = handed.aim(secrets);
      for (const key of aim.ticks) chosen.add(key);
      if (aim.words && !aim.keys) problem.textContent = aim.words;
      list.aim(aim);
      list.search.input.focus({ preventScroll: true });
    }
    paint();
  }

  // Whatever changes the vault elsewhere in the app, such as a login added from here, is read in while the sheet is open.
  const keeper = staleKeeper(sheet.panel, load);
  void sheet.closed.then(keeper.dispose);
  go.disabled = true;
  keeper.load();
}
