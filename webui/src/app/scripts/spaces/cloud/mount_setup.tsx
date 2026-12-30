import { useMemo, useState, type KeyboardEvent } from "react";
import { useProbe } from "../load";
import { Segments } from "../../controls";
import type { AppContext } from "../../context";
import { icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { agentButton } from "../../agent_ask";
import { showSheet } from "../../overlays";
import { PathField } from "../../path_picker/field";
import { button } from "../../widgets";
import { checkPlace } from "./mount_api";
import { KEEPERS, PATH, PLACE, blockOf, kindOf, kindTile, placeWords, sessionTitle, shown } from "./mount_words";
import type { MountChoices } from "./mount_run";

export type SetupSeed = Pick<MountChoices, "readOnly" | "keeper" | "timeout"> & { names: string[]; text: string; notes: string[] };

const CHECK_DELAY_MILLISECONDS = 250;

type SetupProps = { context: AppContext; found: Wire.MountState; seed: SetupSeed; onMount: (choices: MountChoices) => void };

export function openSetup(props: SetupProps) {
  return showSheet({ label: "Mount cloud storage", wide: true }, close => <Setup {...props} close={close} />);
}

function Setup({ context: { activity, tools }, found, seed, onMount, close }: SetupProps & { close: () => void }) {
  const { found: programs, usual } = found.needs.sessions;
  const block = blockOf(found);
  const [names, setNames] = useState(
    () => new Set(seed.names.filter(name => found.remotes.some(remote => !remote.mounts.length && remote.name === name))),
  );
  const [text, setText] = useState(seed.text);
  const [readOnly, setReadOnly] = useState(seed.readOnly);
  const [session, setSession] = useState(programs.includes(seed.keeper));
  const [program, setProgram] = useState(session ? seed.keeper : programs.includes(usual) ? usual : programs[0]);
  const single = program === "mprocs" && names.size > 1;
  const inSession = session && !single;
  const query = useMemo(() => (names.size ? { text, names: [...names] } : null), [names, text]);
  const result = useProbe(query, CHECK_DELAY_MILLISECONDS, (query, signal) => checkPlace(query.text, query.names, signal));
  const check = result?.data;
  const fits = check && check.targets.length === names.size && check.targets.every(target => placeWords(target).fits);
  const picked = found.remotes.filter(remote => names.has(remote.name));
  const title =
    picked.length === 1 ? `Mount ${picked[0].name}` : picked.length === 0 ? "Mount cloud storage" : `Mount ${picked.length} cloud accounts`;

  const lede =
    picked.length === 1
      ? `${kindOf(picked[0]).label}. It appears as a folder, and any program can open its files.`
      : "Each account appears as a folder, and any program can open its files.";

  const problem = block
    ? `${block}. The page shows how to get it.`
    : names.size === 0
      ? "Pick a cloud account."
      : check && !fits
        ? "Choose a folder that is free."
        : "";
  function toggle(name: string) {
    const next = new Set(names);
    if (!next.delete(name)) next.add(name);
    setNames(next);
  }

  const keeperRow = (session: boolean, [name, words]: [string, string]) => (
    <button
      className="cloud-mount-keeper"
      type="button"
      role="radio"
      aria-checked={inSession === session}
      disabled={session && single}
      onClick={() => setSession(session)}
    >
      <i className="cloud-mount-dot" />
      <span className="cloud-mount-keeper-text">
        <strong>{name}</strong>
        <span>{words}</span>
      </span>
    </button>
  );
  const backgroundRow = keeperRow(false, KEEPERS.background);
  const sessionRow =
    programs.length > 0 &&
    keeperRow(
      true,
      programs[0] === "mprocs" ? KEEPERS.mprocs : [programs.length === 1 ? sessionTitle(programs[0]) : KEEPERS.session[0], KEEPERS.session[1]],
    );

  function targetRow(target: Wire.PlaceTarget, listing: Wire.PlaceCheck) {
    const words = placeWords(target);
    // A folder that is in the way is one click from a free one: a new folder inside it, named after the account.
    const inside = !words.fits && !listing.usual && listing.targets.length === 1 && target.verdict !== "blocked" && target.verdict !== "file";
    return (
      <li key={target.name} className={words.tone}>
        <span className="cloud-mount-need-mark">{icon(words.fits ? "check" : "close", 13)}</span>
        <div>
          <strong>{target.name}</strong>
          <span className="cloud-mount-path" title={target.place}>
            {shown(target.place)}
          </span>
          <small>{words.text}</small>
        </div>
        {inside &&
          button({
            label: "Use a new folder inside it",
            glyph: "plus",
            small: true,
            onclick: () => setText(shown(`${target.place}/${target.name}`)),
          })}
      </li>
    );
  }

  function start() {
    if (block || !fits || !check) return;
    close();
    onMount({
      targets: check.targets.map(target => ({ name: target.name, place: target.place })),
      keeper: inSession ? program : "background",
      readOnly: readOnly && !inSession,
      timeout: seed.timeout,
      usual: check.usual,
      folder: check.folder,
    });
  }

  function keyDown(event: KeyboardEvent) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      start();
    }
  }
  const everyOption = button({
    label: "All options",
    glyph: "sliders",
    tone: "ghost",
    title: "The command's own form, with everything it can do",
    onclick: () => {
      close();
      tools.open(PATH, {
        plain: true,
        preset: {
          ...(names.size > 0 ? { clouds: [...names].join(" ") } : {}),
          ...(text.trim() ? { destination: text.trim() } : {}),
          ...(!inSession ? { daemon: "on" } : program === "mprocs" ? {} : { backend: program }),
          ...(seed.timeout ? { timeout: String(seed.timeout) } : {}),
        },
      });
    },
  });

  return (
    <>
      <div className="sheet-body" onKeyDown={keyDown}>
        <header className="tool-head">
          <span className="cloud-mount-setup-tile">{kindTile(picked.length === 1 ? picked[0] : { kind: "", over: "", provider: "" }, 56)}</span>
          <div>
            <span className="overline">Cloud storage</span>
            <h1>{title}</h1>
            <p>{lede}</p>
          </div>
        </header>
        {seed.notes.map(note => (
          <p key={note} className="cloud-mount-note">
            {icon("info", 15)}
            <span>{note}</span>
          </p>
        ))}
        <div className="cloud-mount-setup">
          {found.remotes.length > 1 && (
            <section className="cloud-mount-part">
              <h3>Which cloud storage</h3>
              <div className="chip-row">
                {found.remotes.map(remote => {
                  const taken = remote.mounts.length > 0;
                  return (
                    <button
                      className="chip-button"
                      key={remote.name}
                      type="button"
                      data-name={remote.name}
                      aria-pressed={names.has(remote.name)}
                      disabled={taken}
                      title={taken ? "Already mounted" : kindOf(remote).label}
                      onClick={() => toggle(remote.name)}
                    >
                      <span>{remote.name}</span>
                      {taken && <b>mounted</b>}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
          <section className="cloud-mount-part">
            <h3>Where it appears</h3>
            <PathField
              label="Folder to mount at"
              kind="folder"
              value={text}
              purpose="cloud-mount"
              places
              start="~/"
              placeholder={`The usual place, ${shown(found.default_root)}`}
              onInput={setText}
              onPick={setText}
            />
            <div className="cloud-mount-targets">
              {!names.size ? (
                <p className="cloud-mount-hint">Pick a cloud account to see where it would appear.</p>
              ) : result?.error ? (
                <p className="cloud-mount-hint bad">{result.error.message}</p>
              ) : !check ? (
                <p className="cloud-mount-hint busy">
                  <i className="ring" />
                  <span>Looking at the folder</span>
                </p>
              ) : (
                <>
                  <ul>{check.targets.map(target => targetRow(target, check))}</ul>
                  <p className="cloud-mount-hint">
                    {check.usual
                      ? "This is the usual place. Type or pick a folder above to mount somewhere else."
                      : names.size > 1
                        ? "Each account gets a folder named after it, inside the one you chose."
                        : "The account appears as this folder itself."}
                  </p>
                </>
              )}
            </div>
          </section>
          <section className="cloud-mount-part">
            <h3>How it is kept running</h3>
            {sessionRow ? (
              <div className="cloud-mount-keepers" role="radiogroup" aria-label="How it is kept running">
                {backgroundRow}
                {sessionRow}
              </div>
            ) : (
              <p className="cloud-mount-hint">It runs in the background. {KEEPERS.background[1]}</p>
            )}
            {inSession && programs.length > 1 && (
              <div className="cloud-mount-program">
                <Segments options={programs.map(name => [name, name])} chosen={program} onPick={setProgram} />
                {programs.includes(usual) && <span className="cloud-mount-hint">{usual} is the one you usually use.</span>}
              </div>
            )}
          </section>
          <section className="cloud-mount-part">
            <h3>What the folder may do</h3>
            <button
              className="field toggle-row"
              type="button"
              role="switch"
              aria-checked={readOnly && !inSession}
              disabled={inSession}
              onClick={() => setReadOnly(!readOnly)}
            >
              <div>
                <span className="field-label">
                  <span>Read-only</span>
                </span>
                <span className="field-hint">
                  {inSession
                    ? "Only a background mount can be read-only. A terminal session mounts for reading and writing."
                    : "Files can be opened and copied out. Nothing in the cloud can be changed or deleted from this folder."}
                </span>
              </div>
              <i className="switch" />
            </button>
          </section>
        </div>
      </div>
      <div className="sheet-foot" onKeyDown={keyDown}>
        {agentButton(activity, PLACE)}
        {everyOption}
        <span className="tool-problem">{problem}</span>
        {button({
          label: names.size > 1 ? `Mount ${names.size}` : "Mount",
          glyph: "plug",
          tone: "primary",
          disabled: Boolean(block) || !fits,
          onclick: start,
        })}
      </div>
    </>
  );
}
