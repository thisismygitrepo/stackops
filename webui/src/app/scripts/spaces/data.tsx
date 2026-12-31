import "../../styles/data.css";
import { Segments } from "../controls";
import { Fragment, lazy, useLayoutEffect, useMemo, useState } from "react";
import type { BackupStatus } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { explainButton } from "../explainer/open";
import { editButton } from "../space_kit";
import { button, glyphTile, notice, skeleton, stat } from "../widgets";
import { plural } from "../words";
import { SOURCES, useBackups } from "./data/list";
import { Tools } from "./data/tools";
import { appliesHere, BackupGroup, type Backup } from "./data_backups";

const Explorer = lazy(() => import("./data/explorer"));
const BACKUP_LIST = { title: "the backup list", kind: "data" };
const SYNC_PATH = "devops data sync";
const REGISTER_PATH = "devops data register";
type Page = { context: AppContext };

// Four things worth knowing before reading the list: how much is on it, whether it is all on this machine, whether it is all protected, and
// which cloud holds the copies. `status` is missing while it is read; `unknown` says it could not be read. With no cloud chosen the last one
// is left out: the line above the tiles says so, and has the button that chooses one.
function Stats({ shown, groups, status, unknown }: { shown: Backup[]; groups: number; status?: BackupStatus; unknown: boolean }) {
  const here = shown.filter(appliesHere);
  const absent = here.filter(item => !item.local_exists).length;
  const encrypted = shown.filter(item => item.entry.encryption).length;
  const open = shown.length - encrypted;
  return (
    <div className="stats">
      {stat({ glyph: "database", hue: 252, label: "Backed up", value: shown.length, note: `in ${plural(groups, "group")}` })}
      {stat({
        glyph: absent ? "alert" : "check",
        hue: absent ? 30 : 155,
        label: "On this machine",
        value: here.length - absent,
        note: absent ? `${absent} not here yet` : "all of them",
      })}
      {stat({
        glyph: "lock",
        hue: open ? 30 : 155,
        label: "Encrypted",
        value: encrypted,
        note: open ? `${open} not encrypted` : "all of them",
      })}
      {!status?.cloud_selection_required &&
        stat({
          glyph: "sync",
          hue: 200,
          label: "Kept in",
          value: unknown ? "Unknown" : status && (status.cloud_config ?? "None"),
          note: unknown ? "could not be read" : status?.cloud_config ? "your usual cloud" : "",
        })}
    </div>
  );
}

function Backups({ context }: Page) {
  const { activity, tools } = context;
  const { result, loading, source, pick, refresh } = useBackups();
  const [every, setEvery] = useState(false);
  const [opened] = useState(() => new Set<string>());
  const [edit] = useState(() => editButton(activity, BACKUP_LIST, { label: "Edit the list", small: true }));
  const data = result && "list" in result ? result : undefined;
  const { status, list, warning } = data ?? {};
  const { others, shown, groups } = useMemo(() => {
    const entries = list?.entries ?? [];
    const local = entries.filter(appliesHere);
    const shown = every ? [...local, ...entries.filter(item => !appliesHere(item))] : local;
    return { others: entries.length - local.length, shown, groups: Map.groupBy(shown, item => item.group) };
  }, [list, every]);
  const filled = Boolean(list?.entries.length);

  return (
    <section className={loading ? "panel data-panel loading" : "panel data-panel"}>
      <header className="panel-head">
        <h2>What is backed up</h2>
        <span className="spacer" />
        <div className="data-head-actions">
          {filled &&
            button({
              label: "Retrieve everything",
              glyph: "download",
              small: true,
              title: "Bring the copies in the cloud back to this machine",
              onclick: () => tools.open(SYNC_PATH, { preset: { direction: "down", which: "all", source } }),
            })}
          {button({
            label: "Add a backup",
            glyph: "plus",
            small: true,
            title: "Put a file or folder on your backup list",
            onclick: () => tools.open(REGISTER_PATH),
          })}
          {edit}
          <button className="icon-btn" type="button" aria-label="Refresh what is backed up" title="Read this again" onClick={refresh}>
            <Icon name="refresh" />
          </button>
        </div>
      </header>
      <div className="panel-body">
        {!result && skeleton(3, "row").map((node, index) => <Fragment key={index}>{node}</Fragment>)}
        {result && "error" in result && (
          <div className="notice bad">
            <span className="notice-glyph">
              <Icon name="alert" size={22} />
            </span>
            <h3>Your backup list could not be read</h3>
            <p>The list is a file you can open and put right. It is checked again when you close the editor.</p>
            <details className="data-details">
              <summary>Details</summary>
              <p>{result.error}</p>
            </details>
            <div className="dialog-actions">
              {button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh })}
              {edit}
            </div>
          </div>
        )}
        {list && (
          <div className="stack">
            {status?.cloud_selection_required && filled && (
              <div className="session-row">
                {glyphTile("alert", 30, 40)}
                <div className="session-text">
                  <strong>No cloud is chosen for your backups</strong>
                  <span className="dim">Until one is, backing up or retrieving asks which cloud to use every time.</span>
                </div>
                {button({ label: "Choose a cloud", onclick: () => tools.open("devops config setup cloud") })}
              </div>
            )}
            {filled && <Stats shown={shown} groups={groups.size} status={status} unknown={Boolean(warning)} />}
            <div className="table-bar data-bar" hidden={!filled && source === "all"}>
              <Segments options={SOURCES} chosen={source} onPick={pick} />
              <span className="spacer" />
              {others > 0 && (
                <button
                  type="button"
                  className="mini-toggle"
                  role="switch"
                  aria-checked={every}
                  title="Also list what is backed up on Linux, macOS or Windows only and does not apply to this machine"
                  onClick={() => setEvery(!every)}
                >
                  <i className="switch" />
                  <span>Other systems · {others}</span>
                </button>
              )}
            </div>
            {!filled ? (
              source === "library" ? (
                notice({ glyph: "database", title: "StackOps backs up nothing by itself here", body: "Choose All or Yours to see your own backups." })
              ) : (
                notice({
                  glyph: "database",
                  title: source === "user" ? "Nothing of your own is backed up yet" : "Nothing is backed up yet",
                  body: "Add a file or folder and StackOps keeps a copy of it in your cloud storage.",
                  action: button({ label: "Add a backup", glyph: "plus", small: true, onclick: () => tools.open(REGISTER_PATH) }),
                })
              )
            ) : (
              <div className="session-list">
                {!groups.size &&
                  notice({
                    glyph: "database",
                    title: "Nothing here is for this machine",
                    body: "Everything on this list is for other systems. Turn on Other systems to see it.",
                  })}
                {[...groups].map(([name, items]) => (
                  <BackupGroup
                    key={name}
                    context={context}
                    items={items}
                    opened={opened}
                    source={list.source}
                    every={every}
                    mine={status && list.source !== "library" && Object.hasOwn(status.backup_items, name)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Overview({ context }: Page) {
  const { activity, tools } = context;
  const [cards] = useState(() => <Tools context={context} />);
  return (
    <div className="space-part">
      <header className="view-head">
        <div className="view-title">
          <h1>Data</h1>
          <p>The files and folders StackOps keeps a copy of in your cloud storage.</p>
        </div>
        <div className="view-actions">
          {explainButton("data-backup")}
          {agentButton(activity, PLACES.data)}
          <button className="btn primary" type="button" onClick={() => tools.open(SYNC_PATH, { preset: { direction: "up", which: "all" } })}>
            <Icon name="up" />
            <span>Back up everything</span>
          </button>
        </div>
      </header>
      <Backups context={context} />
      {cards}
    </div>
  );
}

export function Data({ context, rest }: Page & { rest: string[] }) {
  const explorer = rest[0] === "explorer" || rest[0] === "finder";
  useLayoutEffect(() => {
    if (rest[0] === "finder") history.replaceState(null, "", ["#/data/explorer", ...rest.slice(1).map(encodeURIComponent)].join("/"));
    document.querySelector(".stage")?.scrollTo(0, 0);
  }, [explorer, rest]);
  return <section className="view enter">{explorer ? <Explorer path={rest[1] ?? ""} /> : <Overview context={context} />}</section>;
}
