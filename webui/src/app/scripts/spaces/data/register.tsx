import "../../../styles/data.css";
import { useCallback, useState } from "react";
import { toast } from "../../../../scripts/dom";
import { asError, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { Combo } from "../../combo";
import type { AppContext, Preset } from "../../context";
import { Segments } from "../../controls";
import { markStale } from "../../data";
import { showSheet } from "../../overlays";
import { lookAt } from "../../path_picker/api";
import { PathField } from "../../path_picker/field";
import { useLookup, useRead } from "../../use_read";
import { button, emojiTile, field, notice, skeleton } from "../../widgets";
import { formatBytes, plural } from "../../words";
import { reasonOf } from "../dotfiles/kit";
import { MoreFields } from "./register_more";
import { LOCKS, LOCK_WORDS, REGISTER_PATH, readFacts, usualName, type Facts } from "./register_words";

const LOOK_DELAY_MILLISECONDS = 250;
const SYSTEM_OF: Record<string, string> = { macOS: "darwin", Linux: "linux", Windows: "windows" };
type Options = { context: AppContext; preset: Preset; close(): void };

// Add a backup, or edit one: a side sheet over the Data page. `preset` holds values by the command's parameter names; one that names a
// group and a name is an entry of the list being edited, and saving it writes over that entry.
export function open(context: AppContext, { preset }: { preset: Preset }) {
  const label = preset.group && preset.name ? "Edit this backup" : "Add a backup";
  return showSheet({ label, wide: true }, close => <Setup context={context} preset={preset} close={close} />);
}

function Setup(props: Options) {
  const { data, error, refresh } = useRead(readFacts);
  if (data) return <Register {...props} facts={data} />;
  return (
    <div className="sheet-body data-sheet">
      {error
        ? notice({
            glyph: "alert",
            tone: "bad",
            title: "This didn't load",
            body: error.message,
            action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }),
          })
        : skeleton(4, "row")}
    </div>
  );
}

function Register({ context: { activity }, preset, close, facts: { systems, groups } }: Options & { facts: Facts }) {
  const changing = Boolean(preset.group && preset.name);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ id: string; reason: string }>();
  const [choice, setChoice] = useState(() => {
    const given = (preset.os ?? "")
      .split(",")
      .map(name => name.trim())
      .filter(name => systems.choices.includes(name));
    return {
      path: preset.path_local ?? "",
      group: preset.group ?? "",
      name: preset.name ?? "",
      lock: preset.encryption === "symmetric" || preset.encryption === "asymmetric" ? preset.encryption : "",
      zip: !preset.no_zip,
      systems: new Set(given.length ? given : systems.choices),
      cloudPath: preset.path_cloud ?? "",
      link: preset.share_url ?? "",
      whole: Boolean(preset.absolute_path),
      note: typeof preset.note === "string" ? preset.note : (null as string | null),
    };
  });
  const patch = (changes: Partial<typeof choice>) => {
    setChoice(previous => ({ ...previous, ...changes }));
    setFailure(undefined);
  };
  const look = useCallback((path: string) => lookAt(path), []);
  const { data: found, error: lookError } = useLookup(choice.path.trim(), look, LOOK_DELAY_MILLISECONDS);
  const line = !choice.path.trim()
    ? { tone: "", text: "A file, or a whole folder." }
    : lookError
      ? { tone: "bad", text: lookError.message }
      : !found
        ? { tone: "", text: "Checking…" }
        : found.kind === "missing"
          ? { tone: "bad", text: "Nothing is at this path." }
          : {
              tone: "good",
              text:
                found.kind === "folder"
                  ? `A folder · ${found.capped ? `more than ${found.files.toLocaleString()} files` : plural(found.files, "file")}, ${formatBytes(found.size)}${found.capped ? " and more" : ""}`
                  : `A file · ${formatBytes(found.size)}`,
            };
  const link = choice.link.trim();
  const problem = !choice.path.trim()
    ? "Choose the file or folder to back up."
    : lookError || !found
      ? line.text
      : found.kind === "missing"
        ? "Nothing is at this path, so there is nothing to back up."
        : systems.choices.length > 0 && choice.systems.size === 0
          ? "Choose at least one system."
          : link && !/^https?:\/\/\S+$/.test(link)
            ? "A share link starts with http:// or https://."
            : "";

  async function run() {
    if (busy || problem || !found) return;
    const runArguments = [
      "devops",
      "data",
      "register",
      found.path,
      ...(choice.group.trim() ? ["--group", choice.group.trim()] : []),
      ...(choice.name.trim() ? ["--name", choice.name.trim()] : []),
      ...(choice.lock ? ["--encryption", choice.lock] : []),
      ...(choice.zip ? [] : ["--no-zip"]),
      ...(systems.choices.length ? ["--os", [...choice.systems].join(",")] : []),
      ...(choice.cloudPath.trim() ? ["--path-cloud", choice.cloudPath.trim()] : []),
      ...(link ? ["--share-url", link] : []),
      ...(choice.whole ? ["--absolute-path"] : []),
      ...(choice.note !== null ? ["--note", choice.note] : []),
    ];
    setBusy(true);
    try {
      const started = await activity.start({
        title: `${changing ? "Edit" : "Add"} the backup of ${found.name}`,
        emoji: "📝",
        arguments: runArguments,
        interactive: false,
        reveal: false,
      });
      const ended = await started.done;
      markStale();
      if (ended.exit_code === 0) {
        toast(changing ? "Saved to your backup list." : `${found.name} is on your backup list. Back it up to send the first copy.`);
        close();
        return;
      }
      setFailure({ id: started.id, reason: reasonOf(started) });
    } catch (cause) {
      toast(asError(cause).message);
    }
    setBusy(false);
  }

  return (
    <>
      <div className="sheet-body data-sheet" inert={busy}>
        <header className="tool-head">
          {emojiTile(state.nodes.get(REGISTER_PATH)?.icon || "📝", REGISTER_PATH, 56)}
          <div>
            <span className="overline">Data</span>
            <h1>{changing ? "Edit this backup" : "Add a backup"}</h1>
            <p>
              {changing
                ? "Saving writes over this entry of your backup list. The copy in the cloud changes at the next backup."
                : "Put a file or folder on your backup list. Nothing is sent until you back it up."}
            </p>
          </div>
        </header>
        {failure &&
          notice({
            glyph: "alert",
            tone: "bad",
            title: changing ? "It was not saved" : "It was not added",
            body: failure.reason || "The console has the details.",
            action: button({
              label: "Show the console",
              glyph: "terminal",
              small: true,
              onclick: () => {
                close();
                activity.reveal(failure.id);
              },
            }),
          })}
        <div className="field">
          <span className="field-label">
            <span>The file or folder</span>
          </span>
          <PathField
            value={choice.path}
            label="The file or folder"
            purpose="data-backup"
            placeholder="Type a path, or pick one"
            emptyText="Nothing to suggest"
            start="~/"
            places
            dropZone
            autoFocus={!choice.path}
            onInput={path => patch({ path })}
          />
          <span className={"data-status " + line.tone}>{line.text}</span>
        </div>
        <div className="data-pair">
          {field(
            "Group",
            <Combo
              value={choice.group}
              label="Group"
              placeholder="Default: default"
              emptyText="Type a name to start a new group"
              suggest={text => groups.filter(item => item.toLowerCase().includes(text.trim().toLowerCase())).map(value => ({ value }))}
              onInput={group => patch({ group })}
            />,
            "Backups that belong together share a group.",
          )}
          {field(
            "Name",
            <input
              className="text-input"
              value={choice.name}
              placeholder={found && found.kind !== "missing" ? `Default: ${usualName(found.name)}` : "Default: from the path"}
              aria-label="Name"
              autoComplete="off"
              spellCheck={false}
              onChange={event => patch({ name: event.target.value })}
            />,
          )}
        </div>
        <div className="field">
          <span className="field-label">
            <span>Protection</span>
          </span>
          <Segments options={LOCKS} chosen={choice.lock} onPick={lock => patch({ lock })} />
          <span className="field-hint">{LOCK_WORDS[choice.lock]}</span>
        </div>
        <button className="field toggle-row" type="button" role="switch" aria-checked={choice.zip} onClick={() => patch({ zip: !choice.zip })}>
          <div>
            <span className="field-label">
              <span>Pack it into one zip file</span>
            </span>
            <span className="field-hint">Best for a folder of many small files. A single large file can go as it is.</span>
          </div>
          <i className="switch" />
        </button>
        {!!systems.choices.length && (
          <div className="field">
            <span className="field-label">
              <span>The systems it is for</span>
            </span>
            <div className="chip-row">
              {systems.choices.map(id => (
                <button
                  key={id}
                  className="chip-button"
                  type="button"
                  aria-pressed={choice.systems.has(id)}
                  onClick={() => {
                    const next = new Set(choice.systems);
                    if (!next.delete(id)) next.add(id);
                    patch({ systems: next });
                  }}
                >
                  {systems.labels[id] ?? id}
                  {SYSTEM_OF[state.boot.platform] === id && " · this machine"}
                </button>
              ))}
            </div>
            <span className="field-hint">On the others it is left out when everything is backed up or retrieved.</span>
          </div>
        )}
        <MoreFields choice={choice} patch={patch} startOpen={Boolean(preset.path_cloud || preset.share_url || preset.absolute_path)} />
      </div>
      <div className="sheet-foot">
        {agentButton(activity, { ...PLACES.data, title: changing ? "Edit a backup" : "Add a backup", commands: [REGISTER_PATH] })}
        <span className="tool-problem data-problem">{busy ? "Saving…" : problem}</span>
        {button({
          label: changing ? "Save changes" : "Add this backup",
          glyph: changing ? "check" : "plus",
          tone: "primary",
          onclick: run,
          disabled: busy || !!problem,
        })}
      </div>
    </>
  );
}
