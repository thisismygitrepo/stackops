import "../../../styles/dotfiles.css";
import { useMemo, useState } from "react";
import type { ConfigFileStatus, SyncStatus } from "../../../../api/contracts";
import { icon, toast } from "../../../../scripts/dom";
import { asError, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { Combo } from "../../combo";
import type { AppContext, Preset } from "../../context";
import { Segments } from "../../controls";
import { query } from "../../data";
import { showSheet } from "../../overlays";
import { useRead } from "../../use_read";
import { button, callout, emojiTile, notice, skeleton } from "../../widgets";
import { plural } from "../../words";
import { STATUS_WORDS, UNUSED } from "../dotfiles_groups";
import { CONFLICTS } from "./register_words";
import { SYNC_PATH } from "./words";

type Direction = "up" | "down";
type Source = "all" | "user" | "library";
type Options = { context: AppContext; preset: Preset; close(): void };
type Group = { name: string; files: ConfigFileStatus[] };

const STATUS = ["devops", "config", "dotfiles", "status", "--json"];
const WAYS = [
  ["down", "Apply to this machine"],
  ["up", "Save from this machine"],
] as const;
const SOURCES = [
  ["all", "All"],
  ["user", "Yours"],
  ["library", "Built in"],
] as const;
const WORDS = {
  down: {
    title: "Apply to this machine",
    lede: "The kept copy of each file in the ticked groups is put where its program looks for it, linked or copied as your list says.",
    verb: "Apply",
    emoji: "📥",
  },
  up: {
    title: "Save from this machine",
    lede: "What is on this machine now, for each file in the ticked groups, is kept in your dotfiles folder.",
    verb: "Save",
    emoji: "📤",
  },
};

const readStatus = async () => {
  const { json } = await query<{ sync: SyncStatus }>(STATUS);
  if (!json) throw new Error("Your dotfiles could not be read.");
  return json.sync;
};

// The groups a run can name, for the chosen list. Under All an entry of your own takes the place of the built-in one of the same group and
// name, as the command does. A group with nothing on this machine and nothing kept is left out: there is nothing to save or apply.
function groupsOf(sync: SyncStatus, source: Source) {
  const own = new Set(sync.user.map(file => `${file.program}\n${file.file_name}`));
  const files =
    source === "user"
      ? sync.user
      : source === "library"
        ? sync.library
        : [...sync.user, ...sync.library.filter(file => !own.has(`${file.program}\n${file.file_name}`))];
  return [...Map.groupBy(files, file => file.program)]
    .map(([name, entries]): Group => ({ name, files: entries }))
    .filter(group => group.files.some(file => file.status !== UNUSED));
}

// Apply or save: a side sheet over the Dotfiles page. `preset` holds values by the command's parameter names; `which` names one group, a few
// with commas between them, or "all".
export function open(context: AppContext, { preset }: { preset: Preset }) {
  return showSheet({ label: "Apply or save dotfiles", wide: true }, close => <Setup context={context} preset={preset} close={close} />);
}

function Setup(props: Options) {
  const { data, error, refresh } = useRead(readStatus);
  if (data) return <Sync {...props} sync={data} />;
  return (
    <div className="sheet-body dotfiles-sheet">
      {error
        ? notice({
            glyph: "alert",
            tone: "bad",
            title: "Your dotfiles could not be read",
            body: error.message,
            action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }),
          })
        : skeleton(4, "row")}
    </div>
  );
}

function Sync({ context: { activity }, preset, close, sync }: Options & { sync: SyncStatus }) {
  const [direction, setDirection] = useState<Direction>(preset.direction === "up" ? "up" : "down");
  const [source, setSource] = useState<Source>(preset.source === "user" || preset.source === "library" ? preset.source : "all");
  const [conflict, setConflict] = useState(CONFLICTS.some(item => item.value === preset.on_conflict) ? preset.on_conflict : "");
  const [copyAll, setCopyAll] = useState(preset.method === "copy");
  const [expanded, toggle] = useState(preset.method === "copy");
  const [busy, setBusy] = useState(false);
  const groups = useMemo(() => groupsOf(sync, source), [sync, source]);
  // `null` stands for every group, which is how the sheet opens unless it was asked for some.
  const [asked, setAsked] = useState<Set<string> | null>(() => {
    const names = (preset.which ?? "all").split(",").map(word => word.trim());
    return names.includes("all") || !preset.which ? null : new Set(names);
  });
  const chosen = groups.filter(group => !asked || asked.has(group.name));
  const whole = chosen.length === groups.length;
  const words = WORDS[direction];
  const problem = !groups.length ? "Nothing on this list is on this machine or kept." : !chosen.length ? "Tick at least one group." : "";

  function tick(name: string) {
    const next = new Set(chosen.map(group => group.name));
    if (!next.delete(name)) next.add(name);
    setAsked(next);
  }
  async function run() {
    if (busy || problem) return;
    setBusy(true);
    try {
      await activity.start({
        title: `${words.verb} ${chosen.length === 1 ? chosen[0].name : plural(chosen.length, "group")}`,
        emoji: words.emoji,
        arguments: [
          "devops",
          "config",
          "dotfiles",
          "sync",
          direction,
          "--which",
          whole ? "all" : chosen.map(group => group.name).join(","),
          "--source",
          source,
          ...(conflict ? ["--on-conflict", conflict] : []),
          ...(copyAll ? ["--method", "copy"] : []),
        ],
        interactive: true,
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
      <div className="sheet-body dotfiles-sheet" inert={busy}>
        <header className="tool-head">
          {emojiTile(state.nodes.get(SYNC_PATH)?.icon || "🔄", SYNC_PATH, 56)}
          <div>
            <span className="overline">Dotfiles</span>
            <h1>{words.title}</h1>
            <p>{words.lede}</p>
          </div>
        </header>
        <div className="dotfiles-switches">
          <Segments options={WAYS} chosen={direction} onPick={setDirection} />
        </div>
        <div className="field">
          <span className="field-label">
            <span>Groups</span>
            <span className="count">
              {chosen.length} of {groups.length} ticked
            </span>
            <span className="spacer" />
            {groups.length > 1 &&
              button({
                label: whole ? "Untick all" : "Tick all",
                small: true,
                tone: "ghost",
                onclick: () => setAsked(whole ? new Set() : null),
              })}
          </span>
          <div className="dotfiles-switches">
            <Segments
              options={SOURCES}
              chosen={source}
              onPick={next => {
                setSource(next);
                setAsked(null);
              }}
            />
          </div>
          {groups.length ? (
            <div className="dotfiles-picks" role="group" aria-label="Groups to apply or save">
              {groups.map(group => {
                const used = group.files.filter(file => file.status !== UNUSED);
                const states = new Map(used.map(file => [STATUS_WORDS[file.status].label, STATUS_WORDS[file.status].tone] as const));
                return (
                  <button
                    key={group.name}
                    type="button"
                    className="dotfiles-pick"
                    role="checkbox"
                    aria-checked={!asked || asked.has(group.name)}
                    onClick={() => tick(group.name)}
                  >
                    <i className="dotfiles-tick">{icon("check", 12)}</i>
                    <strong title={group.name}>{group.name}</strong>
                    <span className="dim">{plural(used.length, "file")}</span>
                    <span className="spacer" />
                    {[...states].map(([label, tone]) => (
                      <span key={label} className={`pill ${tone}`}>
                        {label}
                      </span>
                    ))}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="field-hint">Nothing on this list is on this machine or in your dotfiles folder.</p>
          )}
        </div>
        <div className="field">
          <span className="field-label">
            <span>When a file is on both sides and differs</span>
          </span>
          <Combo
            label="When a file is on both sides and differs"
            readOnly
            placeholder={CONFLICTS[0].label}
            value={CONFLICTS.find(item => item.value === conflict)?.label ?? ""}
            suggest={() => CONFLICTS.map(item => ({ value: item.value, label: item.label, hint: item === CONFLICTS[0] && "The usual" }))}
            onPick={item => setConflict(item.value === CONFLICTS[0].value ? "" : item.value)}
          />
          <span className="field-hint">
            {CONFLICTS.find(item => item.value === conflict)?.text || "Nothing is replaced. The run stops at the first such file and says which one it is."}
          </span>
        </div>
        <div className="more">
          <button className="more-toggle" type="button" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
            {icon("sliders", 15)}
            <span>More options</span>
            {icon("down", 14)}
          </button>
          <div className={"more-body" + (expanded ? " open" : "")} inert={!expanded}>
            <div className="fields">
              <button className="field toggle-row" type="button" role="switch" aria-checked={copyAll} onClick={() => setCopyAll(!copyAll)}>
                <div>
                  <span className="field-label">
                    <span>Copy every file</span>
                  </span>
                  <span className="field-hint">Files your list says to link are copied too, for a machine where links do not work.</span>
                </div>
                <i className="switch" />
              </button>
            </div>
          </div>
        </div>
        {conflict.startsWith("overwrite") &&
          callout({
            tone: "warn",
            title: "Files that differ are replaced without a copy set aside",
            text: "Choose one of the set aside ways above to keep what is replaced.",
          })}
      </div>
      <div className="sheet-foot">
        {agentButton(activity, { ...PLACES.dotfiles, title: words.title, commands: [SYNC_PATH] })}
        <span className="tool-problem dotfiles-problem">{!busy && problem}</span>
        {button({
          label: chosen.length ? `${words.verb} ${plural(chosen.length, "group")}` : words.verb,
          glyph: direction === "up" ? "up" : "download",
          tone: "primary",
          onclick: run,
          disabled: busy || !!problem,
        })}
      </div>
    </>
  );
}
