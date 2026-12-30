import { Segments } from "../controls";
import { Fragment, lazy, useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { BackupStatus } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { on, state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { filePlace, PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { query } from "../data";
import { explainButton } from "../explainer/open";
import { recall, remember } from "../memory";
import { editButton, linkCard, toolButton, toolGrid } from "../space_kit";
import { glyphTile, notice, skeleton, stat } from "../widgets";
import { friendlyText, plural, titleOf } from "../words";
import { appliesHere, BackupGroup, type Backup, type Source } from "./data_backups";

const Explorer = lazy(() => import("./data/explorer"));
const BACKUP_LIST = { title: "the backup list", kind: "data" };
const MEMORY_ID = "devops data list|What is backed up";
const SOURCES = [
  ["library", "Library"],
  ["user", "User"],
  ["all", "All"],
] as const;
type Listing = { source: Source; entries: Backup[] };
type Result = { list: Listing; status?: BackupStatus; warning?: string } | { error: string };
type Page = { context: AppContext };

function useBackups() {
  const [request, setRequest] = useState(() => {
    const saved = recall(MEMORY_ID).get("source");
    return { source: SOURCES.find(([source]) => source === saved)?.[0] ?? "all", fresh: false };
  });
  const [result, setResult] = useState<Result>();
  const [loading, setLoading] = useState(true);
  useEffect(() => on("data-stale", () => setRequest(current => ({ ...current, fresh: false }))), []);
  useEffect(() => {
    let active = true;
    const { source, fresh } = request;
    const read = async () => {
      setLoading(true);
      try {
        const flags = source === "all" ? [] : ["--source", source];
        const { json: list } = await query<Listing>(["devops", "data", "list", "--json", ...flags], fresh);
        if (!active) return;
        if (!list) throw new Error("The backup list could not be read.");
        setResult({ list });
        setLoading(false);
        if (!list.entries.length) return;
        try {
          const { json } = await query<{ backup: { details: BackupStatus | { error: string } } }>(
            ["devops", "self", "status", "--backup", "--json"],
            true,
          );
          const status = json?.backup.details;
          if (!status || "error" in status) throw new Error(status?.error ?? "Backup status unavailable.");
          if (active) setResult({ list, status });
        } catch (error) {
          if (active) setResult({ list, warning: error instanceof Error ? error.message : String(error) });
        }
      } catch (error) {
        if (!active) return;
        setLoading(false);
        setResult({ error: error instanceof Error ? error.message : String(error) });
      }
    };
    void read();
    return () => {
      active = false;
    };
  }, [request]);

  const picker = (
    <Segments
      options={SOURCES}
      chosen={request.source}
      onPick={source => {
        remember(MEMORY_ID, source === "all" ? new Map() : new Map([["source", source]]));
        setRequest({ source, fresh: false });
      }}
    />
  );
  return { loading, picker, result, refresh: () => setRequest(current => ({ ...current, fresh: true })) };
}

function Stats({ shown, local, others, groups, every }: { shown: Backup[]; local: number; others: number; groups: number; every: boolean }) {
  const encrypted = shown.filter(item => item.entry.encryption).length;
  const links = shown.filter(item => item.entry.share_url).length;
  return (
    <div className="stats">
      {stat({ glyph: "database", hue: 252, label: "Backed up", value: shown.length, note: `in ${plural(groups, "group")}` })}
      {stat({
        glyph: "cpu",
        hue: 200,
        label: "For this machine",
        value: local,
        note: !others ? "all of them apply here" : every ? `${others} are for other systems` : `${others} for other systems are hidden`,
      })}
      {stat({
        glyph: "lock",
        hue: 155,
        label: "Encrypted",
        value: encrypted,
        note: encrypted < shown.length ? `${shown.length - encrypted} kept as they are` : encrypted ? "everything is protected" : "nothing listed",
      })}
      {stat({ glyph: "share", hue: 30, label: "Share links", value: links, note: links ? "retrievable without signing in" : "none set up yet" })}
    </div>
  );
}

function Backups({ context }: Page) {
  const { activity, tools } = context;
  const { result, loading, picker, refresh } = useBackups();
  const [every, setEvery] = useState(false);
  const [opened] = useState(() => new Set<string>());
  const [actions] = useState(() => [
    explainButton("data-backup", { small: true }),
    agentButton(activity, filePlace(BACKUP_LIST, { ideas: PLACES.data.ideas }), { small: true }),
    editButton(activity, BACKUP_LIST, { label: "Edit the list", small: true }),
  ]);
  const data = result && "list" in result ? result : undefined;
  const { status, list, warning } = data ?? {};
  const { local, others, shown, groups } = useMemo(() => {
    const entries = list?.entries ?? [];
    const local = entries.filter(appliesHere);
    const others = entries.length - local.length;
    const shown = every ? [...local, ...entries.filter(item => !appliesHere(item))] : local;
    return { local, others, shown, groups: Map.groupBy(shown, item => item.group) };
  }, [list, every]);
  const kept = status ? ` · ${status.cloud_config ? `kept in ${status.cloud_config}` : "no cloud chosen"}` : "";

  return (
    <section className={loading ? "panel loading" : "panel"}>
      <header className="panel-head">
        <h2>What is backed up</h2>
        <span className="count">{list && list.entries.length > 0 && `${plural(shown.length, "item")} · ${plural(groups.size, "group")}${kept}`}</span>
        <span className="spacer" />
        {actions.map((action, index) => (
          <Fragment key={index}>{action}</Fragment>
        ))}
        <div className="panel-quick">{picker}</div>
        <button className="icon-btn" type="button" aria-label="Refresh what is backed up" title="Refresh what is backed up" onClick={refresh}>
          <Icon name="refresh" />
        </button>
      </header>
      <div className="panel-body">
        {!result && skeleton(3, "row").map((node, index) => <Fragment key={index}>{node}</Fragment>)}
        {result && "error" in result && (
          <div className="notice bad">
            <Icon name="alert" size={22} />
            <h3>This didn't load</h3>
            <p>{result.error}</p>
            <button className="btn plain small" type="button" onClick={refresh}>
              Try again
            </button>
          </div>
        )}
        {list &&
          (!list.entries.length ? (
            notice({
              glyph: "database",
              title: "Nothing is backed up yet",
              body: "Add a file or folder and StackOps keeps a copy of it in your cloud storage.",
              action: toolButton(tools, "devops data register", { label: "Add a backup", tone: "primary" }),
            })
          ) : (
            <div className="stack">
              {warning && <p className="dim">Could not tell which groups are yours, or where your backups are kept: {warning}</p>}
              {status?.cloud_selection_required && (
                <div className="session-row">
                  {glyphTile("alert", 30, 40)}
                  <div className="session-text">
                    <strong>No cloud is chosen for your backups</strong>
                    <span className="dim">Until one is, backing up or retrieving asks which cloud to use every time.</span>
                  </div>
                  <button className="btn primary" type="button" onClick={() => tools.open("devops config setup cloud")}>
                    Choose a cloud
                  </button>
                </div>
              )}
              <Stats shown={shown} local={local.length} others={others} groups={groups.size} every={every} />
              {others > 0 && (
                <div className="table-bar">
                  <Segments
                    chosen={every ? "all" : "local"}
                    options={[
                      ["local", "This machine · " + local.length],
                      ["all", "All systems · " + (local.length + others)],
                    ]}
                    onPick={value => setEvery(value === "all")}
                  />
                </div>
              )}
              <div className="session-list">
                {!groups.size &&
                  notice({
                    glyph: "database",
                    title: "Nothing here is for this machine",
                    body: "Everything on the list is for other systems. Choose All systems to see it.",
                  })}
                {[...groups].map(([name, items]) => (
                  <BackupGroup
                    key={name}
                    context={context}
                    items={items}
                    opened={opened}
                    source={list.source}
                    mine={status && list.source !== "library" && Object.hasOwn(status.backup_items, name)}
                  />
                ))}
              </div>
            </div>
          ))}
      </div>
    </section>
  );
}

function Overview({ context }: Page) {
  const { activity, tools } = context;
  const [cloud] = useState(() => {
    const node = state.nodes.get("cloud onedrive");
    return toolGrid(
      tools,
      ["cloud sync", "cloud copy", "cloud mount", "cloud transfer"],
      node &&
        linkCard({
          href: "#/tools/cloud/onedrive",
          emoji: node.icon || "🗂️",
          name: node.path,
          title: titleOf(node),
          blurb: friendlyText(node.summary),
        }),
    );
  });
  const [protect] = useState(() => toolGrid(tools, ["devops data encrypt", "devops data decrypt", "devops data subset", "devops data validate"]));
  return (
    <div className="space-part">
      <header className="view-head">
        <div className="view-title">
          <h1>Data</h1>
          <p>The files and folders StackOps keeps safe in your cloud storage, and ways to move them around.</p>
        </div>
        <div className="view-actions">
          {agentButton(activity, PLACES.data)}
          <a className="btn plain" href="#/data/explorer" title="Walk through the folders of this machine and look inside files">
            <Icon name="folder" />
            <span>Explorer</span>
          </a>
          <button className="btn plain" type="button" onClick={() => tools.open("devops data register")}>
            <Icon name="plus" />
            <span>Add a backup</span>
          </button>
          <button className="btn plain" type="button" onClick={() => tools.open("devops data sync", { preset: { direction: "down", which: "all" } })}>
            <Icon name="download" />
            <span>Retrieve everything</span>
          </button>
          <button className="btn primary" type="button" onClick={() => tools.open("devops data sync", { preset: { direction: "up", which: "all" } })}>
            <Icon name="up" />
            <span>Back up everything</span>
          </button>
        </div>
      </header>
      <Backups context={context} />
      <section className="block">
        <div className="section-head">
          <h2>Protect and tidy</h2>
        </div>
        {protect}
      </section>
      <section className="block">
        <div className="section-head">
          <h2>Cloud storage</h2>
        </div>
        {cloud}
      </section>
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
