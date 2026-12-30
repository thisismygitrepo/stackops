import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import "../../../styles/vault_validate.css";
import { h, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { staleKeeper } from "../../data";
import { button } from "../../widgets";
import { readFiles, readReport } from "./file_api";
import { changesBetween } from "./file_changes";
import { createFixes } from "./file_fixes";
import { createRail } from "./file_rail";
import { reportView } from "./file_report";
import { CUSTOM, FILE_HASH, SOURCE_NAMES, VALIDATE_PATH, keyOfFile, presetOf, worstFirst } from "./file_words";
import { loadProblem, partHead } from "./tools_kit";

export interface FileEntry {
  report?: Wire.VaultFileReport | null;
  settled?: Wire.VaultFileReport | null;
  changes?: ReturnType<typeof changesBetween>;
  failed?: string;
  busy?: boolean;
}

// This page's stylesheet comes with the page, on its first visit, the way its script does. The page waits for it, so it is never drawn bare.

let page: ReturnType<typeof createFilePage> | null = null;
// The file whoever opened the page meant, by its source or by its path.
let wanted: { path: string } | { source: string } | null = null;
// The files of the person's own choosing, by path, for as long as the app is open.
const picked: string[] = [];

// The check of the vault file, at #/vault/file: a page and not a sheet, because it is something to read and its findings should still be
// there after a repair. `preset` names the file the way the command does: `source` for the person's own or the project's, `custom_path` for
// any other. Counting what the vault holds and creating a file used to live here and have views of their own now. An opener of theirs that
// still leads here is sent on to the command's own form: this page hands over to both, so taking them in again would go round in a circle.
export function open({ tools }: AppContext, { preset = {}, path = VALIDATE_PATH }: { preset?: Preset; focus?: string; path?: string }) {
  if (path !== VALIDATE_PATH) return tools.open(path, { plain: true, preset });
  wanted = preset.custom_path ? { path: String(preset.custom_path) } : SOURCE_NAMES[preset.source] ? { source: SOURCE_NAMES[preset.source] } : null;
  if (location.hash === FILE_HASH) page?.arrive();
  else location.hash = FILE_HASH;
}

export function createPart(context: AppContext) {
  page ??= createFilePage(context);
  return page;
}

function createFilePage({ activity, tools }: AppContext) {
  // What is known of each file, by file: the answer on show, whether one is on its way, the last answer with the full check in it, and
  // what changed between the last two of those.
  const entries = new Map<string, FileEntry>();
  let files: Wire.VaultFileNamed[] = [];
  let selected = "";
  // Whether a file was picked by the person, or named by whoever opened the page: the page then stays on it.
  let settledOn = false;
  let ticket = 0;

  const fixes = createFixes({ activity, tools });
  const rail = createRail({
    onPick: (file) => choose(keyOfFile(file), true),
    onAdd: (path) => add(path),
    onRemove: (file) => {
      picked.splice(picked.indexOf(file.path), 1);
      entries.delete(file.path);
      files = files.filter((other) => other !== file);
      if (selected === file.path) selected = keyOfFile(files[0]);
      paintRail();
      paintReport();
    },
  });
  const holder = h("div", { class: "vault-file-holder", role: "tabpanel" });
  const body = h("div", { class: "vault-file-body" }, rail.element, holder);
  const failure = h("div");
  const again = button({ label: "Check again", glyph: "refresh", title: "Reads every file again and runs the full check once more", onclick: () => load(true) });
  const chosen = () => files.find((file) => keyOfFile(file) === selected);
  const entryOf = (key: string) => entries.get(key) ?? entries.set(key, {}).get(key)!;
  const element = h(
    "div",
    { class: "vault-file", hidden: true },
    partHead({
      title: "Check the vault file", lede: "Whether each vault file can be used, and everything in it worth putting right, with the way to do it. Names and places only: no value is read into the page.",
      actions: [
        agentButton(activity, { ...PLACES.vault, title: "Check the vault file", commands: [VALIDATE_PATH], about: "Whether each vault file can be read, and what in it is worth putting right: logins that share a name, names written twice, secrets past their date, who else can open the file, whether git would take it.", ideas: ["Why does my vault file not pass its check?"] }),
        again,
        button({ label: "All options", glyph: "sliders", title: "The command's own form, with every option it has", onclick: () => tools.open(VALIDATE_PATH, { plain: true, preset: chosen() ? presetOf(chosen()!, "source") : {} }) }),
      ],
    }),
    failure,
    body,
  );

  const paintRail = () => rail.paint(files, entries, selected);
  function paintReport() {
    const file = chosen();
    if (!file) return holder.replaceChildren();
    const held = holder.contains(document.activeElement);
    holder.replaceChildren(reportView({ file, ...entryOf(selected), fixes, recheck: (target) => check(target, "fresh", ticket, true) }));
    // What was pressed is gone with the old drawing, so the keyboard is put back at the top of the new one.
    if (held) holder.querySelector<HTMLElement>(".vault-file-hero")?.focus({ preventScroll: true });
  }

  function choose(key: string, deliberate: boolean) {
    settledOn ||= deliberate;
    if (key === selected) return;
    selected = key;
    paintRail();
    paintReport();
    holder.firstElementChild?.classList.add("vault-file-swap");
  }

  // One file checked: first what is quick, then, where it is still to come, the full check. `asked` says the person pressed for it.
  // A file that was checked before keeps its last answer on show until the new one is whole, so its verdict does not flicker on the way.
  async function check(file: Wire.VaultFileNamed, full: "kept" | "fresh", mine: number, asked: boolean) {
    const key = keyOfFile(file);
    const entry = entryOf(key);
    const show = () => (paintRail(), key === selected && paintReport());
    entry.busy = true;
    show();
    try {
      for (const mode of [full, "run"] as const) {
        const report = await readReport(file, mode);
        if (mine !== ticket) return;
        if (report.verdict === "checking") {
          if (!entry.settled) Object.assign(entry, { report, failed: "" });
          show();
          continue;
        }
        if (entry.settled) {
          const changes = changesBetween(entry.settled, report, asked);
          // A visit that found nothing new leaves what the last check changed on show.
          if (asked || changes.fixed.length > 0 || changes.added.length > 0) entry.changes = changes;
        }
        Object.assign(entry, { report, settled: report, failed: "" });
        break;
      }
    } catch (error) {
      if (mine !== ticket) return;
      Object.assign(entry, { report: null, settled: null, failed: error instanceof Error ? error.message : String(error) });
    }
    entry.busy = false;
    show();
  }

  // A file of the person's own choosing joins the list. One that turns out to be one of the page's own files is that file.
  async function add(path: string) {
    try {
      const report = await readReport({ name: CUSTOM, path }, "kept");
      if (report.name === CUSTOM && !picked.includes(report.path)) {
        picked.push(report.path);
        files = [...files, { name: CUSTOM, path: report.path }];
      }
      choose(report.name === CUSTOM ? report.path : report.name, true);
      paintRail();
      await check(chosen()!, "kept", ticket, false);
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
  }

  async function load(asked: boolean) {
    const mine = (ticket += 1);
    again.disabled = true;
    try {
      const listed = await readFiles();
      if (mine !== ticket) return;
      files = [...listed.files, ...picked.map((path) => ({ name: CUSTOM, path }))];
      failure.replaceChildren();
      body.hidden = false;
    } catch (error) {
      if (mine !== ticket) return;
      keeper.spoil();
      body.hidden = true;
      again.disabled = false;
      return failure.replaceChildren(loadProblem(error, { retry: () => load(false), tools, path: VALIDATE_PATH }));
    }
    if (!chosen()) selected = keyOfFile(files[0]);
    arrive();
    await Promise.all(files.map((file) => check(file, asked ? "fresh" : "kept", mine, asked)));
    if (mine !== ticket) return;
    again.disabled = false;
    // On arrival the file that most needs looking at is the one on show, unless one was named or picked meanwhile.
    if (settledOn) return;
    const read = files.filter((file) => entryOf(keyOfFile(file)).report);
    if (read.length > 0) choose(keyOfFile(read.sort((left, right) => worstFirst(entryOf(keyOfFile(left)).report!, entryOf(keyOfFile(right)).report!))[0]), true);
  }

  // Shows the file that was asked for, once the list of files is in.
  function arrive() {
    if (!wanted || files.length === 0) return;
    const asked = wanted;
    wanted = null;
    if ("path" in asked) return add(asked.path);
    if (files.some((file) => file.name === asked.source)) choose(asked.source, true);
  }

  const keeper = staleKeeper(element, () => load(false));
  return {
    element, arrive,
    // Every visit reads the files again: they change outside this app, and the reading is quick.
    show: () => keeper.load(),
  };
}
