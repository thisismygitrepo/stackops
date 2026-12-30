import { Fragment, useMemo, useState } from "react";
import { type EnvironmentReport, prepare } from "./environment/model";
import type { AppContext, Preset } from "../../context";
import type { PageProps } from "../../Panel";
import { HttpError, request } from "../../../../scripts/state";
import "../../../styles/machine_environment.css";
import { agentButton } from "../../agent_ask";
import { Search, Segments, Button } from "../../controls";
import { backLink } from "../../space_kit";
import { button, notice, skeleton, stat } from "../../widgets";
import { plural } from "../../words";
import { pathTab } from "./environment/path";
import { variablesTab } from "./environment/variables";
import { ADDRESS, ENVIRONMENT_HASH, PATH_HASH, TABS, TOOL_PATH } from "./environment/words";
import { olderServer } from "../../server_restart";
import { toggled, usePageRead } from "../read";

export function open(_context: AppContext, { preset }: { preset: Preset }) {
  location.hash = ["PATH", "p"].includes(preset?.which) ? PATH_HASH : ENVIRONMENT_HASH;
}

async function readEnvironment(signal: AbortSignal) {
  try {
    return prepare(await request<EnvironmentReport>("GET", ADDRESS, undefined, signal));
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) throw new Error(olderServer());
    throw error;
  }
}

const none = () => ({ variables: new Set<string>(), path: new Set<string>() });

export function Page({ context: { activity }, rest }: PageProps) {
  const { data, loading, refresh, error } = usePageRead(readEnvironment);
  const shown = rest[0] === "path" ? "path" : "variables";
  const [typed, setTyped] = useState("");
  const [active, setActive] = useState(none);
  const [opened, setOpened] = useState(none);
  const tab = useMemo(() => {
    if (!data) return;
    const toggle = (id: string) => setOpened(previous => ({ ...previous, [shown]: toggled(previous[shown], id) }));
    return (shown === "path" ? pathTab : variablesTab)(data, opened[shown], toggle);
  }, [data, opened, shown]);
  const filters = new Set(tab?.chips.filter(chip => active[shown].has(chip.key)).map(chip => chip.key));
  const rows = tab?.rows(typed.toLowerCase().split(/\s+/).filter(Boolean), filters) ?? [];
  const clear = () => {
    setTyped("");
    setActive({ ...active, [shown]: new Set<string>() });
  };
  return (
    <div className={loading ? "machine-environment loading" : "machine-environment"}>
      <header className="view-head">
        <div className="view-title">
          {backLink("#/machine", "Machine")}
          <h1>Environment</h1>
          <p>What a task started from here runs with: its variables, and the folders it searches for programs, in order.</p>
        </div>
        <div className="view-actions">
          {agentButton(activity, { commands: [TOOL_PATH], ideas: ["Where is this variable set, and how do I change it?"] })}
          <Button glyph="refresh" disabled={loading} title="Read the variables and the folders again" onClick={refresh}>
            Read again
          </Button>
        </div>
      </header>
      <div className="table-bar env-bar">
        <Segments options={TABS} chosen={shown} onPick={id => (location.hash = id === "path" ? PATH_HASH : ENVIRONMENT_HASH)} />
        <Search label={tab?.placeholder ?? "Search"} text={typed} change={setTyped} />
        <span className="spacer" />
        {tab && (
          <span className="count">
            {rows.length !== tab.total && rows.length.toLocaleString() + " of "}
            {plural(tab.total, tab.unit)}
          </span>
        )}
      </div>
      {tab && (
        <>
          <div className="stats env-tiles">
            {tab.tiles.map(tile => (
              <Fragment key={tile.label}>{stat(tile)}</Fragment>
            ))}
          </div>
          {tab.chips.length > 0 && (
            <div className="chip-row env-chips">
              {tab.chips.map(chip => (
                <button
                  key={chip.key}
                  className="chip-button"
                  type="button"
                  aria-pressed={filters.has(chip.key)}
                  onClick={() => setActive({ ...active, [shown]: toggled(filters, chip.key) })}
                >
                  <span>{chip.label}</span>
                  <b>{chip.count.toLocaleString()}</b>
                </button>
              ))}
            </div>
          )}
          {tab.note && <p className="env-note">{tab.note}</p>}
        </>
      )}
      <div className="env-body">
        {error ? (
          notice({
            glyph: "alert",
            tone: "bad",
            title: "The environment could not be read",
            body: error.message,
            action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }),
          })
        ) : !tab ? (
          skeleton(6, "row")
        ) : rows.length ? (
          <ul className="env-list">{rows}</ul>
        ) : (
          notice({
            glyph: "search",
            title: tab.emptyText,
            body: "Nothing fits what is typed and the filters that are on.",
            action: button({ label: "Show everything", small: true, onclick: clear }),
          })
        )}
      </div>
    </div>
  );
}
