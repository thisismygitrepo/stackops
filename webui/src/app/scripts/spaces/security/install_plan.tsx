import { useState } from "react";
import { Search } from "../../controls";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { avatar, button, notice, pill } from "../../widgets";
import { plural } from "../../words";
import { pathWord } from "./tools_kit";
import { INSTALL_REASONS } from "./tools_words";
import { RUN_STATES, VERDICTS } from "./words";

const FILTERS: ["all" | "ready" | "skip", string, (row: Wire.InstallRow) => boolean][] = [
  ["all", "Everything", () => true],
  ["ready", "Can be installed", row => row.reason === "ready"],
  ["skip", "Left alone", row => row.reason !== "ready"],
];
// The install command finds an app by its name without regard to case, so that is how the page tells the chosen ones apart.
export const keyOf = (row: Wire.InstallRow) => row.name.toLowerCase();

// Why a scan has nothing to install, when it has nothing: the scan did not finish, it kept no copies, or every file has a reason of its own.
function nothingToInstall(plan: Wire.SecurityScanPlansInstallPlan, { onScanWithUpload }: { onScanWithUpload(): void }) {
  if (plan.rows.length === 0) return notice({ glyph: "shield", title: "This scan checked no files", body: "There is nothing in it to install." });
  if (plan.rows.every(row => row.reason === "unfinished")) {
    return notice({
      glyph: "clock",
      title: "This scan did not finish",
      body: `Only a scan that ran to its end can be installed from. This one is marked "${RUN_STATES[plan.run.status][0]}". Choose another scan above.`,
    });
  }
  if (plan.rows.some(row => row.reason === "no_copy")) {
    return notice({
      glyph: "up",
      title: "This scan kept no cloud copies",
      body: "Installing downloads the copy a scan uploads of each clean app. This scan uploaded none, because uploading is off unless a scan is started with it. Run a scan with uploading on, then install from that one.",
      action: button({ label: "Scan with uploading on", glyph: "shield", tone: "primary", onclick: onScanWithUpload }),
    });
  }
  return notice({
    glyph: "info",
    title: "Nothing in this scan can be installed",
    body: "Every file in it is left alone. The reason for each one is in the list below.",
  });
}

// What installing from one scan would do, before anything is installed: which apps are clean and have a copy to download, which are left
// alone and why, and where they go. The apps to install are ticked; `onChange` hears every change of the choice.

export function InstallPlan({
  plan,
  chosen,
  onChange,
  onScanWithUpload,
}: {
  plan: Wire.SecurityScanPlansInstallPlan;
  chosen: Set<string>;
  onChange(values: Set<string>): void;
  onScanWithUpload(): void;
}) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [query, search] = useState("");
  const term = query.trim().toLowerCase();
  const choose = (keys: string[]) => onChange(new Set(keys));
  function row(entry: Wire.InstallRow) {
    const able = entry.reason === "ready";
    const ticked = able && chosen.has(keyOf(entry));
    const [verdict, tone] = VERDICTS[entry.verdict];
    const text = (
      <span className="sec-install-text">
        <strong>
          <span>{entry.name}</span>
          {entry.version && <span className="version">{entry.version}</span>}
        </strong>
        <span>
          {entry.reason === "ready" ? `Clean. None of ${plural(entry.verdict_engines, "engine")} flagged it.` : INSTALL_REASONS[entry.reason](entry)}
        </span>
      </span>
    );
    const mark = able
      ? pill(entry.installed_at === null ? "New here" : "Replaces the one here", entry.installed_at === null ? "accent" : "")
      : pill(verdict, tone);
    if (!able)
      return (
        <li key={entry.file_name} className="sec-install-row skipped">
          <i className="sec-tick off">{icon("close", 11)}</i>
          {avatar(entry.name, 34)}
          {text}
          {mark}
        </li>
      );
    return (
      <li key={entry.file_name}>
        <button
          className="sec-install-row"
          type="button"
          role="checkbox"
          aria-checked={ticked}
          title={`Goes to ${entry.destination}`}
          onClick={() => choose(ticked ? [...chosen].filter(key => key !== keyOf(entry)) : [...chosen, keyOf(entry)])}
        >
          <i className="sec-tick">{icon("check", 12)}</i>
          {avatar(entry.name, 34)}
          {text}
          {mark}
        </button>
      </li>
    );
  }

  const accepts = FILTERS.find(([id]) => id === filter)![2];
  const found = plan.rows.filter(entry => accepts(entry) && `${entry.name} ${entry.file_name}`.toLowerCase().includes(term));

  const able = plan.rows.filter(entry => entry.reason === "ready");
  const going = able.filter(entry => chosen.has(keyOf(entry)));
  const replaced = going.filter(entry => entry.installed_at !== null).length;
  const share = (count: number) => ({ "--share": count / plan.rows.length }) as React.CSSProperties;
  return (
    <div className="sec-install-plan">
      <div className="sec-install-summary">
        {!able.length ? (
          nothingToInstall(plan, { onScanWithUpload })
        ) : (
          <>
            <span
              className="sec-meter"
              title={`${going.length} chosen · ${able.length - going.length} not chosen · ${plan.rows.length - able.length} left alone`}
            >
              <i className="go" style={share(going.length)} />
              <i className="wait" style={share(able.length - going.length)} />
            </span>
            <div className="sec-install-counts">
              <span>
                <strong>{String(going.length)}</strong>
                {` of ${able.length} chosen`}
              </span>
              <span>
                <strong>{String(replaced)}</strong>
                {replaced === 1 ? " replaces a file" : " replace a file"}
              </span>
              <span>
                <strong>{String(going.length - replaced)}</strong>
                {" new here"}
              </span>
              <span>
                <strong>{String(plan.rows.length - able.length)}</strong>
                {" left alone"}
              </span>
            </div>
            <p className="sec-install-where">
              {"Each one is downloaded, checked against the fingerprint the scan recorded, and put in "}
              {pathWord(plan.folder)}.
            </p>
          </>
        )}
      </div>
      <div className="sec-install-bar">
        <div className="chip-row">
          {FILTERS.map(([id, label, test]) => (
            <button key={id} className="chip-button" type="button" aria-pressed={id === filter} onClick={() => setFilter(id)}>
              <span>{label}</span>
              <b>{plan.rows.filter(test).length}</b>
            </button>
          ))}
        </div>
        <span className="spacer" />
        <Search label="Filter apps" text={query} change={search} />
      </div>
      <div className="sec-install-picks">
        {able.length > 1 && (
          <>
            {button({ label: "Choose all " + able.length, small: true, tone: "ghost", onclick: () => choose(able.map(keyOf)) })}
            {button({ label: "Choose none", small: true, tone: "ghost", onclick: () => choose([]) })}
          </>
        )}
      </div>
      <ul className="sec-install-list">
        {found.length ? found.map(row) : <li className="sec-runs-none">{term ? "No app matches that." : "No app is in this group."}</li>}
      </ul>
    </div>
  );
}
