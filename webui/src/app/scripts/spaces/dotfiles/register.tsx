import { Children, useCallback, useMemo, useState } from "react";
import { useLookup, useRead } from "../../use_read";
import { Segments } from "../../controls";
import type * as W from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { icon, toast } from "../../../../scripts/dom";
import { asError, api, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { Combo } from "../../combo";
import { markStale } from "../../data";
import { showSheet } from "../../overlays";
import { PathField } from "../../path_picker/field";
import { button, emojiTile, field, skeleton, notice } from "../../widgets";
import { checkRegister } from "./api";
import { reasonOf, runBanner, useTask } from "./kit";
import { CONFLICTS, METHODS, METHOD_WORDS, STOPS, factsLine, outcomeCard, remarks } from "./register_words";
import { REGISTER_PATH } from "./words";

const CHECK_DELAY_MILLISECONDS = 250;
const SYSTEM_OF: Record<string, string> = { macOS: "darwin", Linux: "linux", Windows: "windows" };

// Add one file: a side sheet over the Dotfiles page. The file is typed or picked, and at once the sheet says what is there, whether it is
// managed already, where its copy will be kept and the entry that will be written. Adding runs the register command as a task out of sight.
// `preset` holds values by the command's parameter names.

type Options = { context: AppContext; preset: Preset; close(): void };
type Systems = Pick<W.FieldChoices, "choices" | "labels">;
type Outcome = { done: boolean; id: string; group: string; name: string; reason: string };

export function open(context: AppContext, { preset }: { preset: Preset }) {
  return showSheet({ label: "Add one file", wide: true }, close => <Setup context={context} preset={preset} close={close} />);
}

const readChoices = () => api.choices(REGISTER_PATH);
function Setup(props: Options) {
  const { data, error, refresh } = useRead(readChoices);
  if (data) return <Register {...props} systems={data.fields.os_filter ?? { choices: [], labels: {} }} />;
  return (
    <div className="sheet-body dotfiles-sheet">
      {error
        ? notice({
            glyph: "alert",
            tone: "bad",
            title: "System choices didn't load",
            body: error.message,
            action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }),
          })
        : skeleton(4, "row")}
    </div>
  );
}

function Register({ context: { activity, tools }, preset, close, systems }: Options & { systems: Systems }) {
  const task = useTask(activity);
  const [expanded, toggle] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const [choice, setChoice] = useState(() => {
    const given =
      typeof preset.os_filter === "string"
        ? preset.os_filter
            .split(",")
            .map((name: string) => name.trim())
            .filter((name: string) => systems.choices.includes(name))
        : [];
    return {
      file: preset.file ?? "",
      method: preset.method === "symlink" || preset.method === "s" ? "symlink" : "copy",
      systems: new Set(given.length > 0 ? given : systems.choices),
      group: preset.group ?? "",
      name: preset.name ?? "",
      destination: preset.destination ?? "",
      shared: Boolean(preset.shared),
      note: typeof preset.note === "string" ? preset.note : null,
      conflict: "",
    };
  });
  function patch(changes: Partial<typeof choice>) {
    setChoice(previous => ({ ...previous, conflict: "", ...changes }));
    setOutcome(undefined);
  }
  const { file, method, destination, group, name, note, shared } = choice;
  const os = [...choice.systems].join(",");
  const lookup = useCallback(
    (text: string, signal: AbortSignal) =>
      checkRegister(
        {
          file: text,
          method,
          destination,
          shared: shared && destination.trim() ? "1" : "",
          name,
          group,
          os,
          ...(note !== null && { note }),
        },
        signal,
      ),
    [method, destination, shared, name, group, os, note],
  );
  const { data: check, error } = useLookup(
    file.trim() && (choice.systems.size || !systems.choices.length) ? file : "",
    lookup,
    CHECK_DELAY_MILLISECONDS,
  );
  const failure = error?.message;
  const groups = useMemo(() => check?.groups ?? [], [check]);
  function problems() {
    if (choice.file.trim() === "") return ["Choose the file to add."];
    if (systems.choices.length > 0 && choice.systems.size === 0) return ["Choose at least one system."];
    if (failure) return [failure];
    if (!check) return ["Checking…"];
    return [
      check.list_problem && "Your list of managed files cannot be read, so nothing can be added to it.",
      STOPS[check.state],
      check.state === "conflict" && choice.conflict === "" && "Choose which one to keep.",
    ].filter(Boolean);
  }

  const line = check
    ? factsLine(check.file, check.kept)
    : { tone: failure ? "bad" : "", text: failure || (!file.trim() ? "A settings file, or a whole folder of them." : "Checking…") };
  const problem = problems()[0];
  async function run() {
    if (!check || busy || problem) return;
    const asked = check;
    const runArguments = [
      "devops",
      "config",
      "dotfiles",
      "register",
      asked.file.path,
      "--method",
      choice.method,
      "--group",
      asked.group,
      "--name",
      asked.name,
      "--os",
      [...choice.systems].join(","),
      ...(choice.conflict ? ["--on-conflict", choice.conflict] : []),
      ...(choice.destination.trim() ? ["--destination", choice.destination.trim()] : []),
      ...(choice.shared && choice.destination.trim() ? ["--shared"] : []),
      ...(choice.note !== null ? ["--note", choice.note] : []),
    ];

    setBusy(true);
    try {
      const started = await activity.start({
        title: "Add " + asked.name + " to dotfiles",
        emoji: "📇",
        arguments: runArguments,
        interactive: false,
        reveal: false,
      });
      task.update(started.id);
      const ended = await started.done;
      markStale();
      if (!ended.exit_code) patch({ file: "" });
      setOutcome({
        done: ended.exit_code === 0,
        id: started.id,
        group: asked.group,
        name: asked.name,
        reason: ended.exit_code === 0 ? "" : reasonOf(started),
      });
      task.element.current?.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast(asError(err).message);
    } finally {
      task.update(null);
      setBusy(false);
    }
  }
  const conflict = (
    <Combo
      label="Which one to keep"
      placeholder={"Default: " + CONFLICTS[0].label}
      readOnly
      value={CONFLICTS.find(item => item.value === choice.conflict)?.label ?? ""}
      suggest={() => CONFLICTS.map(item => ({ value: item.value, label: item.label, hint: item === CONFLICTS[0] && "Default" }))}
      onPick={item => patch({ conflict: item.value === CONFLICTS[0].value ? "" : item.value })}
    />
  );
  return (
    <>
      <div ref={task.element} className="sheet-body dotfiles-sheet" inert={busy}>
        <header className="dotfiles-sheet-head">
          {emojiTile(state.nodes.get(REGISTER_PATH)?.icon || "📇", REGISTER_PATH, 46)}
          <div>
            <h2>Add one file</h2>
            <p>Keep one more settings file in your dotfiles folder and on your list of managed files.</p>
          </div>
        </header>
        {outcome &&
          runBanner({
            tone: outcome.done ? "good" : "bad",
            title: outcome.done ? `Added to your list as ${outcome.group} · ${outcome.name}` : "It was not added",
            text: outcome.done ? "The Dotfiles page shows it under Yours." : outcome.reason || "The console has the details.",
            actions: [
              outcome.done
                ? button({ label: "Done", small: true, onclick: close })
                : button({
                    label: "Show the console",
                    glyph: "terminal",
                    small: true,
                    onclick: () => {
                      close();
                      activity.reveal(outcome.id);
                    },
                  }),
            ],
          })}
        <div className="field">
          <span className="field-label">
            <span>The file or folder</span>
          </span>
          <PathField
            value={file}
            label="The file or folder"
            purpose="dotfiles-file"
            placeholder="Type a path, or pick one"
            emptyText="Nothing to suggest"
            start="~/"
            places
            dropZone
            autoFocus={!file}
            onInput={value => patch({ file: value })}
          />
          <span className={"dotfiles-status " + line.tone}>{line.text}</span>
        </div>
        {check && <div className="dotfiles-remarks">{Children.toArray(remarks(check))}</div>}
        <div className="field">
          <span className="field-label">
            <span>How it is kept</span>
          </span>
          <Segments options={METHODS} chosen={method} onPick={value => patch({ method: value })} />
          <span className="field-hint">{METHOD_WORDS[method]}</span>
        </div>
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
            <span className="field-hint">On the others it is left alone when settings are applied.</span>
          </div>
        )}
        <div className="dotfiles-pair">
          {field(
            "Group",
            <Combo
              value={group}
              label="Group"
              placeholder="Default: default"
              emptyText="Type a name to start a new group"
              suggest={text => groups.filter(item => item.toLowerCase().includes(text.trim().toLowerCase())).map(value => ({ value }))}
              onInput={value => patch({ group: value })}
            />,
            "Files that belong together are saved and applied together.",
          )}
          {field(
            "Name on the list",
            <input
              className="text-input"
              value={name}
              placeholder={"Default: " + (check && !name.trim() ? check.name : "from the file's name")}
              aria-label="Name on the list"
              onChange={event => patch({ name: event.target.value })}
            />,
          )}
        </div>
        {check?.state === "conflict" && field("Both exist and differ. Which one to keep", conflict)}
        <div className="more">
          <button className="more-toggle" type="button" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
            {icon("sliders", 15)}
            <span>More options</span>
            {icon("down", 14)}
          </button>
          <div className={"more-body" + (expanded ? " open" : "")} inert={!expanded}>
            <div className="fields">
              {field(
                "Keep it somewhere else",
                <PathField
                  value={destination}
                  label="Keep it somewhere else"
                  kind="folder"
                  purpose="dotfiles-destination"
                  placeholder="Default: inside your dotfiles folder"
                  start="~/"
                  emptyText="Nothing to suggest"
                  onInput={value => patch({ destination: value })}
                />,
                "A folder of your choice in place of the usual one. The file keeps its name there.",
              )}
              {!!destination.trim() && (
                <button className="field toggle-row" type="button" role="switch" aria-checked={shared} onClick={() => patch({ shared: !shared })}>
                  <div>
                    <span className="field-label">
                      <span>In a folder named shared</span>
                    </span>
                    <span className="field-hint">Inside the place above, for a copy several setups use.</span>
                  </div>
                  <i className="switch" />
                </button>
              )}
              {field(
                "Note",
                <input
                  className="text-input"
                  value={note ?? ""}
                  aria-label="Note"
                  onChange={event => patch({ note: event.target.value })}
                  placeholder={check?.note && note === null ? "Kept as it is: " + check.note : "Nothing"}
                />,
                "A line of your own, stored with the entry.",
              )}
            </div>
          </div>
        </div>
        {check && outcomeCard(check, choice)}
      </div>
      <div className="sheet-foot">
        {agentButton(activity, { commands: [REGISTER_PATH], settings: "dotfiles", ideas: ["Start managing my settings for …"] })}
        {button({
          label: "Every option",
          glyph: "sliders",
          tone: "ghost",
          title: "The command's own form, with everything it can do",
          onclick: () => {
            close();
            tools.open(REGISTER_PATH, {
              plain: true,
              preset: {
                ...(file.trim() && { file: file.trim() }),
                method,
                ...(group.trim() && { group: group.trim() }),
                ...(name.trim() && { name: name.trim() }),
              },
            });
          },
        })}
        <span className="spacer" />
        <span className="dotfiles-problem">{busy ? "Adding it…" : problem}</span>
        {button({ label: "Add this file", glyph: "plus", tone: "primary", onclick: run, disabled: busy || !!problem })}
      </div>
    </>
  );
}
