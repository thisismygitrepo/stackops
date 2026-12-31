import type { CSSProperties, ReactNode } from "react";
import type { AssetsState, SetupState } from "../../../../api/contracts";
import { Icon } from "../../../../scripts/dom";
import type { AppContext } from "../../context";
import { hueOf, plural } from "../../words";
import { reasonOf, type FileOverview, type Reading } from "./model";
import { ASSETS_HASH, FILES, FILES_HASH, SCRIPTS_HASH, SETUP_HASH, STEPS, WIZARD_PATH, WIZARD_TITLE, needsAttention, standingOf, stepsDone } from "./words";

const LOADING = "Reading this machine…";

export function Emoji({ emoji, name, size }: { emoji: string; name: string; size: number }) {
  const style = { "--hue": hueOf(name), "--size": `${size}px` } as CSSProperties;
  return (
    <span className="tile emoji" style={style}>
      {emoji}
    </span>
  );
}

// The settings files that are on this machine, each with how it stands. One that was never created is not listed here: its page offers to.
function FilesBoard({ value, failure }: Reading<FileOverview>) {
  const entries = value?.files.map(file => ({ id: file.id, standing: standingOf(file, value.checks.get(file.id)) }));
  const present = entries?.filter(({ standing }) => !["missing", "unavailable"].includes(standing.id));
  let summary = LOADING;
  if (failure && !entries) summary = `They could not be read. ${reasonOf(failure)}`;
  else if (entries && present) {
    const waiting = present.some(({ standing }) => standing.id === "checking");
    const valid = present.filter(({ standing }) => standing.id === "valid").length;
    const trouble = present.filter(({ standing }) => needsAttention(standing)).length;
    summary = [
      `${present.length} of ${entries.length} on this machine`,
      waiting ? "checking them now" : valid === present.length ? "all pass their check" : `${valid} pass their check`,
      trouble > 0 && `${trouble} ${trouble === 1 ? "needs" : "need"} attention`,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return (
    <section className="settings-ov-files">
      <header>
        <Emoji emoji="🗂️" name="settings files" size={42} />
        <div className="settings-ov-title">
          <h3>Settings files</h3>
          <p>{summary}</p>
        </div>
        <a className="btn plain" href={FILES_HASH}>
          <span>{entries ? `See all ${entries.length}` : "See all"}</span>
          <Icon name="arrow" size={15} />
        </a>
      </header>
      {present?.length === 0 ? (
        <p className="settings-ov-none">None of them is on this machine yet. Guided setup creates the first ones.</p>
      ) : (
        <div className="settings-ov-map">
          {present?.map(({ id, standing }) => (
            <a key={id} className={`settings-ov-file ${standing.id}`} href={`${FILES_HASH}/${id}`} title={`${FILES[id].title}: ${standing.label.toLowerCase()}`}>
              <span className="settings-ov-emoji">{FILES[id].emoji}</span>
              <strong>{FILES[id].title}</strong>
              {needsAttention(standing) && <span>{standing.label}</span>}
              <i className={`settings-dot ${standing.id}`} />
            </a>
          )) ?? (!failure && [0, 1, 2, 3, 4, 5].map(i => <div className="skeleton" style={{ "--i": i } as CSSProperties} key={i} />))}
        </div>
      )}
    </section>
  );
}

type CardProps = { emoji: string; name: string; title: string; children: ReactNode } & ({ href: string } | { onClick: () => void });

function Card(props: CardProps) {
  const { emoji, name, title, children } = props;
  const content = (
    <>
      <Emoji emoji={emoji} name={name} size={40} />
      <span className="tool-card-text">
        <strong>{title}</strong>
        <span>{children}</span>
      </span>
      <Icon name="arrow" size={14} />
    </>
  );
  return "href" in props ? (
    <a className="tool-card lit" href={props.href}>
      {content}
    </a>
  ) : (
    <button className="tool-card lit" type="button" onClick={props.onClick}>
      {content}
    </button>
  );
}

function setupLine({ value, failure }: Reading<SetupState>) {
  if (failure && !value) return `It could not be read. ${reasonOf(failure)}`;
  if (!value) return LOADING;
  if (value.settings_problem) return "The StackOps defaults file does not pass its check, so some steps cannot be read.";
  const done = stepsDone(value);
  const next = STEPS.find(step => done[step.id] === false);
  const finished = STEPS.filter(step => done[step.id]).length;
  return next ? `${finished} of ${STEPS.length} set up. Next: ${next.title.toLowerCase()}.` : `All ${STEPS.length} are set up.`;
}

function packagedLine({ value, failure }: Reading<AssetsState>) {
  if (failure && !value) return `They could not be compared. ${reasonOf(failure)}`;
  if (!value) return LOADING;
  if (!value.supported) return "StackOps has no packaged files for this system.";
  const counts = { changed: 0, missing: 0, extra: 0, offered: 0 };
  for (const group of value.sets.flatMap(set => set.groups)) for (const key of ["changed", "missing", "extra", "offered"] as const) counts[key] += group[key];
  const { changed, missing, extra, offered } = counts;
  const differs = [changed && `${changed} changed here`, missing && `${missing} not copied yet`, extra && `${extra} only on this machine`].filter(Boolean);
  return differs.length ? `${plural(offered, "file")}: ${differs.join(", ")}.` : `All ${plural(offered, "file")} here match what StackOps ships.`;
}

type Props = Pick<AppContext, "tools"> & { listing: Reading<FileOverview>; steps: Reading<SetupState>; packaged: Reading<AssetsState> };

export function SettingsOverview({ tools, listing, steps, packaged }: Props) {
  return (
    <section className="block settings-ov">
      <div className="section-head">
        <h2>Settings</h2>
      </div>
      <FilesBoard {...listing} />
      <div className="settings-ov-grid">
        <Card href={SETUP_HASH} emoji="🧭" name="devops config setup" title="Guided setup">
          {setupLine(steps)}
        </Card>
        <Card href={ASSETS_HASH} emoji="📋" name="devops config copy-assets" title="Packaged files">
          {packagedLine(packaged)}
        </Card>
        <Card href={SCRIPTS_HASH} emoji="🚀" name="devops config init-script" title="Setup scripts">
          Read what a new terminal or a new machine would run.
        </Card>
        <Card onClick={() => tools.open(WIZARD_PATH)} emoji="🤖" name={WIZARD_PATH} title={WIZARD_TITLE}>
          One guided run for a new machine. You tick what you want.
        </Card>
      </div>
    </section>
  );
}
