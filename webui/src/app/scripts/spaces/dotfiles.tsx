import "../../styles/dotfiles.css";
import { memo, useMemo, useState, type CSSProperties } from "react";
import type { CollectEntryPlan, ConfigFileStatus, Footprint, SyncStatus } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { Search, Segments } from "../controls";
import { explainButton } from "../explainer/open";
import { pageLoaders } from "../features";
import { Parts, type PageProps } from "../Panel";
import { toolButton, viewHead } from "../space_kit";
import { formatBytes, hueOf, plural } from "../words";
import { collectable, Groups, type Scope } from "./dotfiles_groups";
import { QueryPanel, usePanelQuery } from "./query_panel";

const loaders = pageLoaders("dotfiles");
const STATUS = ["devops", "config", "dotfiles", "status", "--json"];
type Status = { sync: SyncStatus; radar: CollectEntryPlan[]; storage: { dotfiles_root_footprint: Footprint | null } };
type Page = { context: AppContext };

const MORE_TOOLS = [
  {
    path: "devops config dotfiles export",
    title: "Move to a new machine",
    blurb: "Pack the whole folder into one protected archive to carry, share or send.",
  },
  {
    path: "devops config dotfiles import",
    title: "Bring settings from another machine",
    blurb: "See what an archive from the other machine would change here, then put it in place.",
  },
  { path: "devops config dotfiles register", title: "Add one file", blurb: "Keep one more settings file in your dotfiles folder and on your list." },
];

const More = memo(function More({ context, size }: Page & { size: number }) {
  return (
    <div className="tool-grid">
      {MORE_TOOLS.map(({ path, title, blurb }) => {
        const node = state.nodes.get(path);
        if (!node) return null;
        const text =
          size > 0 && path === "devops config dotfiles export" ? `${formatBytes(size)} in one protected archive to carry, share or send.` : blurb;
        return (
          <button key={path} type="button" className="tool-card lit" onClick={() => context.tools.open(path)}>
            <span className="tile emoji" style={{ "--hue": hueOf(path), "--size": "40px" } as CSSProperties}>
              {node.icon || "✨"}
            </span>
            <span className="tool-card-text">
              <strong>{title}</strong>
              <span>{text}</span>
            </span>
            <Icon name="arrow" size={14} />
          </button>
        );
      })}
    </div>
  );
});

function summarize({ sync, radar, storage }: Status) {
  const files = [...sync.user, ...sync.library];
  const synced = files.filter(file => file.configured).length;
  const unused = (entries: ConfigFileStatus[]) => entries.filter(file => file.status === "Missing both paths").length;
  const mine = unused(sync.user);
  const library = unused(sync.library);
  return {
    count: files.length,
    synced,
    mine,
    library,
    unused: mine + library,
    found: radar.filter(collectable),
    footprint: storage.dotfiles_root_footprint,
  };
}

type Summary = ReturnType<typeof summarize>;

const Stats = memo(function Stats({ summary, total, showUnused }: { summary: Summary; total: number; showUnused: boolean }) {
  const { synced, unused, count, found, footprint } = summary;
  const difference = unused === 0 ? "differ or are missing" : showUnused ? `${unused} more are not used here` : `${unused} not used here are hidden`;
  const tiles = [
    { glyph: "check", hue: 155, label: "In sync", value: synced, hint: `of ${total} managed files` },
    { glyph: "alert", hue: 30, label: "Need attention", value: count - unused - synced, hint: difference },
    { glyph: "plus", hue: 252, label: "Ready to collect", value: found.length, hint: "listed under Found here" },
    {
      glyph: "folder",
      hue: 200,
      label: "Stored",
      value: formatBytes(footprint?.size_bytes ?? 0),
      hint: `${(footprint?.files ?? 0).toLocaleString()} files kept safe`,
    },
  ];
  return (
    <div className="stats">
      {tiles.map(({ glyph, hue, label, value, hint }) => (
        <div className="stat lit ready" key={label}>
          <span className="tile" style={{ "--hue": hue, "--size": "38px" } as CSSProperties}>
            <Icon name={glyph} size={17} />
          </span>
          <div className="stat-text">
            <span className="stat-label">{label}</span>
            <strong>{value.toLocaleString()}</strong>
            <span className="stat-hint">{hint}</span>
          </div>
        </div>
      ))}
    </div>
  );
});

function Overview({ context }: Page) {
  const { activity, tools } = context;
  const [header] = useState(() =>
    viewHead({
      title: "Dotfiles",
      lede: "Your settings files, kept in one safe place and applied wherever you work.",
      actions: [
        explainButton("dotfiles"),
        agentButton(activity, PLACES.dotfiles),
        toolButton(tools, "devops config dotfiles collect", { label: "Collect", glyph: "plus" }),
        toolButton(tools, "devops config dotfiles sync", { label: "Save from this machine", glyph: "up", preset: { direction: "up" } }),
        toolButton(tools, "devops config dotfiles sync", {
          label: "Apply to this machine",
          glyph: "download",
          tone: "primary",
          preset: { direction: "down" },
        }),
      ],
    }),
  );
  const result = usePanelQuery<Status>(STATUS);
  const { data } = result;
  const summary = useMemo(() => data && summarize(data), [data]);
  const [scope, setScope] = useState<Scope>("user");
  const [typed, setTyped] = useState("");
  const [showUnused, setUnused] = useState(false);
  const [opened] = useState(() => ({ user: new Set<string>(), library: new Set<string>(), found: new Set<string>() }));
  const total = summary ? summary.count - (showUnused ? 0 : summary.unused) : 0;

  return (
    <div className="space-part">
      {header}
      <QueryPanel context={context} kind="dotfiles" result={result} count={summary && `${plural(total, "file")} · ${summary.synced} in sync`}>
        {data && summary && (
          <div className="stack">
            <Stats summary={summary} total={total} showUnused={showUnused} />
            <div className="table-bar">
              <Segments<Scope>
                options={[
                  ["user", `Yours · ${data.sync.user.length - (showUnused ? 0 : summary.mine)}`],
                  ["library", `Built in · ${data.sync.library.length - (showUnused ? 0 : summary.library)}`],
                  ["found", `Found here · ${summary.found.length}`],
                ]}
                chosen={scope}
                onPick={setScope}
              />
              <Search label="Search groups and files" text={typed} change={setTyped} />
              <span className="spacer" />
              {summary.unused > 0 && scope !== "found" && (
                <button
                  type="button"
                  className="mini-toggle"
                  role="switch"
                  aria-checked={showUnused}
                  title="Also list files that are neither on this machine nor in your dotfiles folder"
                  onClick={() => setUnused(!showUnused)}
                >
                  <i className="switch" />
                  <span>Show unused · {summary.unused}</span>
                </button>
              )}
            </div>
            <div className="session-list">
              <Groups
                key={scope}
                context={context}
                scope={scope}
                typed={typed}
                files={scope === "found" ? summary.found : data.sync[scope]}
                showUnused={showUnused}
                opened={opened[scope]}
              />
            </div>
          </div>
        )}
      </QueryPanel>
      <More context={context} size={summary?.footprint?.size_bytes ?? 0} />
    </div>
  );
}

export function Dotfiles(props: PageProps) {
  return (
    <Parts {...props} loaders={loaders}>
      <Overview context={props.context} />
    </Parts>
  );
}
