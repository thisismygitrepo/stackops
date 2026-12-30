import type { CSSProperties, ReactNode } from "react";
import type { AssetsState, SetupState } from "../../../../api/contracts";
import { Icon } from "../../../../scripts/dom";
import type { AppContext } from "../../context";
import { hueOf, plural } from "../../words";
import { assets, files, reasonOf, setup, useReading, type FileOverview, type Reading } from "./model";
import {
  ASSETS_HASH,
  ASSET_SETS,
  FILES,
  FILES_HASH,
  SCRIPTS,
  SCRIPTS_HASH,
  SETUP_HASH,
  STEPS,
  WIZARD_PATH,
  WIZARD_TITLE,
  needsAttention,
  standingOf,
  stepsDone,
} from "./words";

const LOADING = "Reading this machine…";

export function Emoji({ emoji, name, size }: { emoji: string; name: string; size: number }) {
  const style = { "--hue": hueOf(name), "--size": `${size}px` } as CSSProperties;
  return (
    <span className="tile emoji" style={style}>
      {emoji}
    </span>
  );
}

function FilesBoard({ value, failure }: Reading<FileOverview>) {
  const entries = value?.files.map(file => ({
    id: file.id,
    standing: standingOf(file, value.checks.get(file.id)),
  }));
  let summary = LOADING;
  if (failure) summary = `This could not be read. ${reasonOf(failure)}`;
  else if (entries) {
    const present = entries.filter(({ standing }) => !["missing", "unavailable"].includes(standing.id)).length;
    const waiting = entries.some(({ standing }) => standing.id === "checking");
    const valid = entries.filter(({ standing }) => standing.id === "valid").length;
    const trouble = entries.filter(({ standing }) => needsAttention(standing)).length;
    summary = [
      `${present} of ${entries.length} on this machine`,
      waiting ? "checking them now" : `${valid} pass their check`,
      trouble > 0 && `${trouble} ${trouble === 1 ? "needs" : "need"} attention`,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return (
    <section className="settings-ov-files">
      <header>
        <Emoji emoji="🗂️" name="settings files" size={46} />
        <div className="settings-ov-title">
          <h2>Settings files</h2>
          <p>{summary}</p>
        </div>
        <a className="btn" href={FILES_HASH}>
          <span>Open</span>
          <Icon name="arrow" size={15} />
        </a>
      </header>
      <div className="settings-ov-map">
        {!failure &&
          (entries?.map(({ id, standing }) => (
            <a key={id} className={`settings-ov-file ${standing.id}`} href={`${FILES_HASH}/${id}`}>
              <Emoji emoji={FILES[id].emoji} name={id} size={34} />
              <span className="settings-ov-file-text">
                <strong>{FILES[id].title}</strong>
                <span>{standing.label}</span>
              </span>
              <i className={`settings-dot ${standing.id}`} />
            </a>
          )) ??
            Object.keys(FILES).map((name, i) => <div className="skeleton row" style={{ "--i": i } as CSSProperties} key={name} />))}
      </div>
    </section>
  );
}

type CardProps = {
  emoji: string;
  name: string;
  title: string;
  index: number;
  children: ReactNode;
} & ({ href: string } | { onClick: () => void });

function Card(props: CardProps) {
  const { emoji, name, title, index, children } = props;
  const content = (
    <>
      <header>
        <Emoji emoji={emoji} name={name} size={42} />
        <strong>{title}</strong>
        <Icon name="arrow" size={15} />
      </header>
      {children}
    </>
  );
  const shared = { className: "settings-ov-card lit rise", style: { "--i": index } as CSSProperties };
  return "href" in props ? (
    <a {...shared} href={props.href}>
      {content}
    </a>
  ) : (
    <button {...shared} type="button" onClick={props.onClick}>
      {content}
    </button>
  );
}

function SetupProgress({ value, failure }: Reading<SetupState>) {
  const done = value && stepsDone(value);
  const finished = STEPS.filter(step => done?.[step.id]).length;
  const next = STEPS.find(step => done?.[step.id] === false);
  let summary = LOADING;
  if (failure) summary = `This could not be read. ${reasonOf(failure)}`;
  else if (value?.settings_problem) summary = "The StackOps defaults file does not pass its check, so some steps cannot be read.";
  else if (value) summary = next ? `${finished} of ${STEPS.length} set up. Next: ${next.title.toLowerCase()}.` : `All ${STEPS.length} are set up.`;
  return (
    <>
      <div className="settings-ov-visual">
        {done && (
          <div className="settings-ov-steps">
            {STEPS.map(({ id, title }) => (
              <i key={id} className={done[id] ? "done" : done[id] === null ? "unknown" : ""} title={title} />
            ))}
          </div>
        )}
      </div>
      <p>{summary}</p>
    </>
  );
}

function PackagedFiles({ value, failure }: Reading<AssetsState>) {
  const groups = value?.sets.flatMap(set => set.groups) ?? [];
  const counts = { same: 0, changed: 0, missing: 0, extra: 0, offered: 0 };
  for (const group of groups) {
    counts.same += group.same;
    counts.changed += group.changed;
    counts.missing += group.missing;
    counts.extra += group.extra;
    counts.offered += group.offered;
  }
  let summary = LOADING;
  if (failure) summary = `This could not be read. ${reasonOf(failure)}`;
  else if (value && !value.supported) summary = "StackOps has no packaged files for this system.";
  else if (value) {
    const { changed, missing, extra, offered } = counts;
    const differs = [changed && `${changed} changed here`, missing && `${missing} not copied yet`, extra && `${extra} only on this machine`].filter(
      Boolean,
    );
    const names = Object.values(ASSET_SETS)
      .map(set => set.title.toLowerCase())
      .join(" and ");
    summary = `${plural(offered, "file")} for ${names}. ${differs.length ? differs.join(", ") + "." : "The copies here match what StackOps ships."}`;
  }
  return (
    <>
      <div className="settings-ov-visual">
        {value?.supported && (
          <div className="settings-bar">
            {(["same", "changed", "missing", "extra"] as const).map(
              key => counts[key] > 0 && <i key={key} className={key} style={{ flexGrow: counts[key] }} />,
            )}
          </div>
        )}
      </div>
      <p>{summary}</p>
    </>
  );
}

export function SettingsOverview({ tools }: Pick<AppContext, "tools">) {
  const listing = useReading(files);
  const steps = useReading(setup);
  const packaged = useReading(assets);
  const loading = listing.loading || steps.loading || packaged.loading;
  const reload = () => {
    for (const source of [files, setup, assets]) void source.reload();
  };
  return (
    <section className={`block settings-ov${loading ? " loading" : ""}`}>
      <div className="section-head">
        <h2>Settings</h2>
        <span className="spacer" />
        <button
          type="button"
          className="btn plain small settings-again"
          title="Read the files on this machine and check each one again"
          onClick={reload}
        >
          <Icon name="refresh" size={14} />
          <span>Check again</span>
        </button>
      </div>
      <FilesBoard {...listing} />
      <div className="settings-ov-grid">
        <Card index={0} href={SETUP_HASH} emoji="🧭" name="devops config setup" title="Guided setup">
          <SetupProgress {...steps} />
        </Card>
        <Card index={1} href={ASSETS_HASH} emoji="📋" name="devops config copy-assets" title="Packaged files">
          <PackagedFiles {...packaged} />
        </Card>
        <Card index={2} href={SCRIPTS_HASH} emoji="🚀" name="devops config init-script" title="Setup scripts">
          <div className="settings-ov-visual">
            <ul className="settings-ov-chips">
              {SCRIPTS.map(script => (
                <li key={script.id}>{script.title}</li>
              ))}
            </ul>
          </div>
          <p>Read what each one does before anything runs.</p>
        </Card>
        <Card index={3} onClick={() => tools.open(WIZARD_PATH)} emoji="🤖" name={WIZARD_PATH} title={WIZARD_TITLE}>
          <div className="settings-ov-visual">
            <ul className="settings-ov-chips">
              {["Apps", "Shell profile", "Settings", "Projects", "Data"].map(word => (
                <li key={word}>{word}</li>
              ))}
            </ul>
          </div>
          <p>One guided run for a new machine. You tick what you want in a checklist.</p>
        </Card>
      </div>
    </section>
  );
}
