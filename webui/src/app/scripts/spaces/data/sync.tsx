import "../../../styles/data.css";
import { useMemo, useState } from "react";
import type { BackupStatus } from "../../../../api/contracts";
import { icon, toast } from "../../../../scripts/dom";
import { api, asError, state } from "../../../../scripts/state";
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
import { appliesHere, type Backup, type Source } from "../data_backups";

type Direction = "up" | "down";
type Facts = { entries: Backup[]; clouds: string[]; usual: string };
type Options = { context: AppContext; preset: Preset; close(): void };

const SYNC_PATH = "devops data sync";
const WAYS = [
  ["up", "Back up"],
  ["down", "Retrieve"],
] as const;
const WORDS = {
  up: { title: "Back up to the cloud", lede: "A copy of each ticked item goes to your cloud storage, over the copy that is there.", verb: "Back up", emoji: "📤" },
  down: { title: "Retrieve from the cloud", lede: "The copy of each ticked item comes back from your cloud storage to this machine.", verb: "Retrieve", emoji: "📥" },
};
const sourceOf = (preset: Preset): Source => (preset.source === "user" || preset.source === "library" ? preset.source : "all");

// What the sheet needs before it can offer anything: the entries of the backup list that apply to this machine, the clouds this machine
// has, and the one used when none is named. The list is the page's own reading, so the two never disagree.
async function readFacts(source: Source): Promise<Facts> {
  const flags = source === "all" ? [] : ["--source", source];
  const [list, choices, status] = await Promise.all([
    query<{ entries: Backup[] }>(["devops", "data", "list", "--json", ...flags]),
    api.choices(SYNC_PATH),
    query<{ backup: { details: BackupStatus | { error: string } } }>(["devops", "self", "status", "--backup", "--json"]).catch(() => undefined),
  ]);
  if (!list.json) throw new Error("The backup list could not be read.");
  const details = status?.json?.backup.details;
  return {
    entries: list.json.entries.filter(appliesHere),
    clouds: choices.fields.cloud?.choices ?? [],
    usual: (details && !("error" in details) && details.cloud_config) || "",
  };
}

export function open(context: AppContext, { preset }: { preset: Preset }) {
  return showSheet({ label: "Back up or retrieve", wide: true }, close => <Setup context={context} preset={preset} close={close} />);
}

function Setup(props: Options) {
  const [source] = useState(() => sourceOf(props.preset));
  const [read] = useState(() => () => readFacts(source));
  const { data, error, refresh } = useRead(read);
  if (data) return <Sync {...props} facts={data} source={source} />;
  return (
    <div className="sheet-body data-sheet">
      {error
        ? notice({
            glyph: "alert",
            tone: "bad",
            title: "The backup list could not be read",
            body: error.message,
            action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }),
          })
        : skeleton(4, "row")}
    </div>
  );
}

function Sync({ context: { activity, tools }, preset, close, facts, source }: Options & { facts: Facts; source: Source }) {
  const { entries, clouds, usual } = facts;
  const [direction, setDirection] = useState<Direction>(preset.direction === "down" ? "down" : "up");
  const [cloud, setCloud] = useState(preset.cloud ?? "");
  const [byLink, setByLink] = useState(Boolean(preset.use_link));
  const [busy, setBusy] = useState(false);
  const [ticked, setTicked] = useState(() => {
    const asked = (preset.which ?? "all").split(",").map(word => word.trim());
    return new Set(entries.filter(item => asked.includes("all") || asked.includes(item.selector) || asked.includes(item.group)).map(item => item.selector));
  });
  const words = WORDS[direction];
  // A path that is not on this machine has nothing to send, so it cannot be ticked for a backup.
  const offered = useMemo(() => entries.filter(item => direction === "down" || item.local_exists), [entries, direction]);
  const chosen = offered.filter(item => ticked.has(item.selector));
  const linked = chosen.length > 0 && chosen.every(item => item.entry.share_url);
  const passworded = chosen.filter(item => item.entry.encryption === "symmetric").length;
  const whole = chosen.length === entries.length;
  const problem = !entries.length
    ? "Nothing on your backup list is for this machine."
    : !chosen.length
      ? `Tick what to ${direction === "up" ? "back up" : "retrieve"}.`
      : "";

  function toggle(selector: string) {
    const next = new Set(ticked);
    if (!next.delete(selector)) next.add(selector);
    setTicked(next);
  }
  async function run() {
    if (busy || problem) return;
    setBusy(true);
    const runArguments = [
      "devops",
      "data",
      "sync",
      direction,
      "--which",
      whole ? "all" : chosen.map(item => item.selector).join(","),
      "--source",
      source,
      ...(cloud && !(byLink && linked && direction === "down") ? ["--cloud", cloud] : []),
      ...(byLink && linked && direction === "down" ? ["--use-link"] : []),
    ];
    try {
      await activity.start({
        title: `${words.verb} ${chosen.length === 1 ? chosen[0].name : plural(chosen.length, "item")}`,
        emoji: words.emoji,
        arguments: runArguments,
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
      <div className="sheet-body data-sheet" inert={busy}>
        <header className="tool-head">
          {emojiTile(state.nodes.get(SYNC_PATH)?.icon || "🔄", SYNC_PATH, 56)}
          <div>
            <span className="overline">Data</span>
            <h1>{words.title}</h1>
            <p>{words.lede}</p>
          </div>
        </header>
        <div className="data-way">
          <Segments options={WAYS} chosen={direction} onPick={setDirection} />
        </div>
        <div className="field">
          <span className="field-label">
            <span>What</span>
            <span className="count">
              {chosen.length} of {offered.length} ticked
            </span>
            <span className="spacer" />
            {offered.length > 1 &&
              button({
                label: chosen.length === offered.length ? "Untick all" : "Tick all",
                small: true,
                tone: "ghost",
                onclick: () => setTicked(chosen.length === offered.length ? new Set() : new Set(offered.map(item => item.selector))),
              })}
          </span>
          {entries.length ? (
            <div className="data-picks" role="group" aria-label="What to back up or retrieve">
              {entries.map(item => {
                const missing = !item.local_exists;
                const off = direction === "up" && missing;
                return (
                  <button
                    key={item.selector}
                    type="button"
                    className="data-pick"
                    role="checkbox"
                    aria-checked={!off && ticked.has(item.selector)}
                    disabled={off}
                    onClick={() => toggle(item.selector)}
                  >
                    <i className="data-tick">{icon("check", 12)}</i>
                    <span className="data-pick-text">
                      <strong>{item.group === item.name ? item.name : `${item.group} · ${item.name}`}</strong>
                      <span>{item.entry.path_local}</span>
                    </span>
                    {missing && <span className="pill warn">{off ? "Not on this machine" : "Not here yet"}</span>}
                    {item.entry.encryption ? (
                      <span className="pill good">Encrypted</span>
                    ) : (
                      <span className="pill warn">Not encrypted</span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            notice({
              glyph: "database",
              title: "Nothing to back up yet",
              body: "Add a file or folder to your backup list first.",
              action: button({
                label: "Add a backup",
                glyph: "plus",
                small: true,
                onclick: () => {
                  close();
                  void tools.open("devops data register");
                },
              }),
            })
          )}
        </div>
        {!(byLink && linked && direction === "down") && (
          <div className="field">
            <span className="field-label">
              <span>Cloud</span>
            </span>
            <Combo
              label="Cloud"
              readOnly
              glyph="sync"
              value={cloud}
              placeholder={usual ? `Your usual one: ${usual}` : clouds.length ? "Choose a cloud" : "None set up yet"}
              emptyText="No cloud is set up on this machine"
              suggest={() => [
                ...(cloud ? [{ value: "", label: usual ? `Your usual one: ${usual}` : "Ask when it starts" }] : []),
                ...clouds.map(value => ({ value, hint: value === usual && "Your usual one" })),
              ]}
              onPick={({ value }) => setCloud(value)}
            />
            {!usual && !cloud && (
              <span className="field-hint">
                {clouds.length ? "With none chosen, the console asks which one to use." : "No cloud account is set up on this machine yet, so the console asks for one."}
              </span>
            )}
          </div>
        )}
        {direction === "down" && linked && (
          <button className="field toggle-row" type="button" role="switch" aria-checked={byLink} onClick={() => setByLink(!byLink)}>
            <div>
              <span className="field-label">
                <span>Fetch through share links</span>
              </span>
              <span className="field-hint">Everything ticked has a share link, so nothing has to sign in to cloud storage.</span>
            </div>
            <i className="switch" />
          </button>
        )}
        <div className="data-remarks">
          {direction === "down" &&
            chosen.some(item => item.local_exists) &&
            callout({
              tone: "warn",
              title: "What is on this machine may be replaced",
              text: `${plural(chosen.filter(item => item.local_exists).length, "ticked path")} already ${chosen.filter(item => item.local_exists).length === 1 ? "exists" : "exist"} here. The copy from the cloud takes its place.`,
            })}
          {passworded > 0 &&
            callout({
              tone: "",
              title: `${plural(passworded, "item")} ${passworded === 1 ? "is" : "are"} protected with a password`,
              text: "The console asks for it once when this starts.",
            })}
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(activity, { ...PLACES.data, title: words.title, commands: [SYNC_PATH] })}
        <span className="tool-problem data-problem">{!busy && problem}</span>
        {button({
          label: chosen.length ? `${words.verb} ${plural(chosen.length, "item")}` : words.verb,
          glyph: direction === "up" ? "up" : "download",
          tone: "primary",
          onclick: run,
          disabled: busy || !!problem,
        })}
      </div>
    </>
  );
}
