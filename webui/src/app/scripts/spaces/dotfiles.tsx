import "../../styles/dotfiles.css";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "../../../scripts/dom";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { Search, Segments } from "../controls";
import { explainButton } from "../explainer/open";
import { pageLoaders } from "../features";
import { Parts, type PageProps } from "../Panel";
import { editButton, toolButton, viewHead } from "../space_kit";
import { button, skeleton } from "../widgets";
import { Moves, Stats, summarize, type Status } from "./dotfiles/overview_parts";
import { collect, Groups, type Scope } from "./dotfiles_groups";
import { usePanelQuery } from "./query_panel";

const loaders = pageLoaders("dotfiles");
const STATUS = ["devops", "config", "dotfiles", "status", "--json"];
const SYNC_PATH = "devops config dotfiles sync";
const DOTFILES_LIST = { title: "your dotfiles list", kind: "dotfiles" };
type Page = { context: AppContext };

// `found` is true when the address asks for what was found on this machine, which is where collecting is done.
function Overview({ context, found }: Page & { found: boolean }) {
  const { activity, tools } = context;
  const [header] = useState(() =>
    viewHead({
      title: "Dotfiles",
      lede: "Your settings files, kept in one safe place and applied wherever you work.",
      actions: [
        explainButton("dotfiles"),
        agentButton(activity, PLACES.dotfiles),
        toolButton(tools, SYNC_PATH, { label: "Apply to this machine", glyph: "download", tone: "primary", preset: { direction: "down" } }),
      ],
    }),
  );
  const [actions] = useState(() => [
    button({
      key: "save",
      label: "Save from this machine",
      glyph: "up",
      small: true,
      title: "Keep what is on this machine now in your dotfiles folder",
      onclick: () => tools.open(SYNC_PATH, { preset: { direction: "up" } }),
    }),
    button({
      key: "add",
      label: "Add one file",
      glyph: "plus",
      small: true,
      title: "Keep one more settings file in your dotfiles folder and on your list",
      onclick: () => tools.open("devops config dotfiles register"),
    }),
    <span key="edit">{editButton(activity, DOTFILES_LIST, { label: "Edit my list", small: true })}</span>,
  ]);
  const { data, error, loading, refresh } = usePanelQuery<Status>(STATUS);
  const summary = useMemo(() => data && summarize(data), [data]);
  const [scope, setScope] = useState<Scope>(found ? "found" : "user");
  useEffect(() => {
    if (found) setScope("found");
  }, [found]);
  const [typed, setTyped] = useState("");
  const [showUnused, setUnused] = useState(false);
  const [opened] = useState(() => ({ user: new Set<string>(), library: new Set<string>(), found: new Set<string>() }));

  return (
    <div className="space-part">
      {header}
      <section className={loading ? "panel dotfiles-panel loading" : "panel dotfiles-panel"}>
        <header className="panel-head">
          <h2>What is managed</h2>
          <span className="spacer" />
          <div className="dotfiles-head-actions">
            {actions}
            <button type="button" className="icon-btn" title="Read this again" aria-label="Refresh what is managed" onClick={refresh}>
              <Icon name="refresh" />
            </button>
          </div>
        </header>
        <div className="panel-body">
          {error ? (
            <div className="notice bad">
              <span className="notice-glyph">
                <Icon name="alert" size={22} />
              </span>
              <h3>Your dotfiles could not be read</h3>
              <p>If your list has a mistake in it, open it and put it right. It is checked again when you close the editor.</p>
              <details className="dotfiles-details">
                <summary>Details</summary>
                <p>{error}</p>
              </details>
              <div className="dialog-actions">
                {button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh })}
                {editButton(activity, DOTFILES_LIST, { label: "Edit my list", small: true })}
              </div>
            </div>
          ) : !data || !summary ? (
            skeleton(3, "row")
          ) : (
            <div className="stack">
              {summary.count + summary.found.length > 0 && <Stats summary={summary} />}
              <div className="table-bar dotfiles-bar-row" hidden={summary.count + summary.found.length === 0}>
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
                {scope === "found"
                  ? summary.foundGroups > 1 &&
                    button({
                      label: `Collect all ${summary.foundGroups}`,
                      glyph: "plus",
                      small: true,
                      title: "Keep every group found here in your dotfiles folder",
                      onclick: () => collect(context, null, summary.foundGroups),
                    })
                  : summary.unused > 0 && (
                      <button
                        type="button"
                        className="mini-toggle"
                        role="switch"
                        aria-checked={showUnused}
                        title="Also list files that are neither on this machine nor in your dotfiles folder"
                        onClick={() => setUnused(!showUnused)}
                      >
                        <i className="switch" />
                        <span>Not used here · {summary.unused}</span>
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
                  first={
                    scope === "user" &&
                    (summary.found.length
                      ? button({ label: `See the ${summary.found.length} found on this machine`, glyph: "search", small: true, onclick: () => setScope("found") })
                      : button({ label: "Add one file", glyph: "plus", small: true, onclick: () => tools.open("devops config dotfiles register") }))
                  }
                />
              </div>
            </div>
          )}
        </div>
      </section>
      <Moves context={context} size={summary?.footprint?.size_bytes ?? 0} />
    </div>
  );
}

export function Dotfiles(props: PageProps) {
  return (
    <Parts {...props} loaders={loaders}>
      <Overview context={props.context} found={props.rest[0] === "found"} />
    </Parts>
  );
}
