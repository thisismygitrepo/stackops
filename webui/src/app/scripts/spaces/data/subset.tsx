import "../../../styles/data.css";
import { useState } from "react";
import { icon, toast } from "../../../../scripts/dom";
import { asError, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import type { AppContext, Preset } from "../../context";
import { Segments } from "../../controls";
import { query } from "../../data";
import { showSheet } from "../../overlays";
import { PathField } from "../../path_picker/field";
import { useRead } from "../../use_read";
import { button, emojiTile, notice, skeleton } from "../../widgets";
import { plural } from "../../words";
import type { Backup } from "../data_backups";

type List = "user" | "library";
type Clash = "throw-error" | "append" | "overwrite";
type Options = { context: AppContext; preset: Preset; close(): void };

const SUBSET_PATH = "devops data subset";
const TITLE = "Copy part of the backup list";
const NEW_FILE = "~/backups.yaml";
const LISTS = [
  ["user", "Yours"],
  ["library", "Built in"],
] as const;
// What happens when a file is at the place already, each with what becomes of what it holds.
const CLASHES = [
  ["throw-error", "Stop"],
  ["append", "Add to it"],
  ["overwrite", "Replace it"],
] as const;
const CLASH_WORDS: Record<Clash, string> = {
  "throw-error": "Nothing is written, and the console says the file is there.",
  append: "The file keeps what it lists. The ticked backups go in after.",
  overwrite: "What the file lists is gone. Only the ticked backups remain.",
};
// The command's own names for the three, long and short, as a preset gives them.
const CLASH_NAMES: Record<string, Clash> = {
  t: "throw-error",
  a: "append",
  o: "overwrite",
  "throw-error": "throw-error",
  append: "append",
  overwrite: "overwrite",
};

// `devops data subset` as a sheet: tick backups on one of the two lists, name the file they are written to, and say what happens if it is there.
export function open(context: AppContext, { preset }: { preset: Preset }) {
  return showSheet({ label: TITLE, wide: true }, close => <Subset context={context} preset={preset} close={close} />);
}

async function readList(list: List) {
  const { json } = await query<{ entries: Backup[] }>(["devops", "data", "list", "--json", "--source", list]);
  if (!json) throw new Error("The backup list could not be read.");
  return json.entries;
}

function Subset({ context: { activity }, preset, close }: Options) {
  const [list, setList] = useState<List>(preset.source === "library" || preset.source === "l" ? "library" : "user");
  const [path, setPath] = useState(preset.output_path ?? NEW_FILE);
  const [clash, setClash] = useState<Clash>(CLASH_NAMES[preset.on_conflict ?? ""] ?? "throw-error");
  const [ticked, setTicked] = useState(() => new Set((preset.which ?? "").split(",").map(word => word.trim()).filter(Boolean)));
  const [busy, setBusy] = useState(false);
  const [read] = useState(() => ({ user: () => readList("user"), library: () => readList("library") }));
  const { data: entries, error, refresh } = useRead(read[list]);
  const chosen = (entries ?? []).filter(item => ticked.has(item.selector) || ticked.has(item.group));
  const whole = Boolean(entries?.length) && chosen.length === entries?.length;
  const problem = !entries ? "" : !chosen.length ? "Tick the backups to copy." : !path.trim() ? "Name the file they are written to." : "";

  function toggle(item: Backup) {
    // A group ticked by whoever opened this stands for each of its backups, so unticking one of them keeps the others.
    const next = new Set(chosen.map(other => other.selector));
    if (!next.delete(item.selector)) next.add(item.selector);
    setTicked(next);
  }
  async function run() {
    if (busy || problem || !entries) return;
    setBusy(true);
    try {
      await activity.start({
        title: `Copy ${plural(chosen.length, "backup")} to ${path.trim()}`,
        emoji: state.nodes.get(SUBSET_PATH)?.icon || "📦",
        arguments: [
          ...SUBSET_PATH.split(" "),
          path.trim(),
          "--which",
          whole ? "all" : chosen.map(item => item.selector).join(","),
          "--source",
          list,
          "--on-conflict",
          clash,
        ],
        interactive: false,
        reveal: true,
      });
      close();
    } catch (cause) {
      toast(asError(cause).message);
      setBusy(false);
    }
  }

  return (
    <>
      <div className="sheet-body data-sheet" inert={busy}>
        <header className="tool-head">
          {emojiTile(state.nodes.get(SUBSET_PATH)?.icon || "📦", SUBSET_PATH, 56)}
          <div>
            <span className="overline">Data</span>
            <h1>{TITLE}</h1>
            <p>The backups you tick are written to a list file of their own, for another machine or a project. Your list stays as it is.</p>
          </div>
        </header>
        <div className="data-way">
          <Segments
            options={LISTS}
            chosen={list}
            onPick={next => {
              setList(next);
              setTicked(new Set());
            }}
          />
        </div>
        <div className="field">
          <span className="field-label">
            <span>What</span>
            {entries && (
              <span className="count">
                {chosen.length} of {entries.length} ticked
              </span>
            )}
            <span className="spacer" />
            {entries &&
              entries.length > 1 &&
              button({
                label: whole ? "Untick all" : "Tick all",
                small: true,
                tone: "ghost",
                onclick: () => setTicked(whole ? new Set() : new Set(entries.map(item => item.selector))),
              })}
          </span>
          {error ? (
            notice({
              glyph: "alert",
              tone: "bad",
              title: "The backup list could not be read",
              body: error.message,
              action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }),
            })
          ) : !entries ? (
            skeleton(4, "row")
          ) : entries.length ? (
            <div className="data-picks" role="group" aria-label="The backups to copy">
              {entries.map(item => (
                <button
                  key={item.selector}
                  type="button"
                  className="data-pick"
                  role="checkbox"
                  aria-checked={chosen.includes(item)}
                  onClick={() => toggle(item)}
                >
                  <i className="data-tick">{icon("check", 12)}</i>
                  <span className="data-pick-text">
                    <strong>{item.group === item.name ? item.name : `${item.group} · ${item.name}`}</strong>
                    <span>{item.entry.path_local}</span>
                  </span>
                  {item.entry.encryption ? <span className="pill good">Encrypted</span> : <span className="pill warn">Not encrypted</span>}
                </button>
              ))}
            </div>
          ) : (
            notice({
              glyph: "database",
              title: list === "user" ? "Nothing of your own is backed up yet" : "StackOps backs up nothing by itself here",
              body: list === "user" ? "Add a backup on the Data page first, or copy from the built-in list." : "Copy from your own list instead.",
            })
          )}
        </div>
        <div className="field">
          <span className="field-label">
            <span>The file they are written to</span>
          </span>
          <PathField
            label="The file they are written to"
            value={path}
            placeholder={`A file name, such as ${NEW_FILE}`}
            fresh
            purpose="data-subset"
            start="~/"
            onInput={setPath}
            onPick={setPath}
          />
        </div>
        <div className="field">
          <span className="field-label">
            <span>If that file is there already</span>
          </span>
          <div className="data-way">
            <Segments options={CLASHES} chosen={clash} onPick={setClash} />
          </div>
          <span className="field-hint">{CLASH_WORDS[clash]}</span>
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(activity, { ...PLACES.data, title: TITLE, commands: [SUBSET_PATH] })}
        <span className="tool-problem data-problem">{!busy && problem}</span>
        {button({
          label: chosen.length ? `Copy ${plural(chosen.length, "backup")}` : "Copy",
          glyph: "copy",
          tone: clash === "overwrite" ? "danger" : "primary",
          onclick: run,
          disabled: busy || !!problem,
        })}
      </div>
    </>
  );
}
