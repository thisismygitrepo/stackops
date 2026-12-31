import { useState } from "react";
import { Search } from "../../../controls";
import type * as Wire from "../../../../../api/contracts";
import { icon, toast } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { copyChip, notice, pill } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { cardHead } from "../kit";
import { API } from "../words";

const ORIGINS = {
  stackops: { label: "Started by StackOps", tone: "accent" },
  switcher: { label: "Shows another machine here", tone: "" },
  other: { label: "Started outside StackOps", tone: "" },
};
const FILTERS: [string, string, (forward: Wire.RunningForward) => boolean][] = [
  ["all", "All", () => true],
  ["stackops", "Started by StackOps", forward => forward.origin === "stackops"],
  ["other", "Everything else", forward => forward.origin !== "stackops"],
];
const FILTER_FROM = 5;
const LOOPBACK = ["127.0.0.1", "localhost", "::1"];
const LOCAL_BROWSER = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
const OUTCOMES = {
  stopped: "The forward was stopped.",
  already_gone: "That forward had already ended.",
  still_running: "The forward did not stop in time. Stop it from the Processes page.",
  not_allowed: "This forward belongs to another account, so StackOps may not stop it.",
  failed: "The forward could not be stopped.",
};

// What stopping takes away, said before it happens. A forward StackOps started is only a forward, so it stops at one click.
function stopQuestion(forward: Wire.RunningForward) {
  if (forward.origin === "stackops") return null;
  if (forward.origin === "switcher")
    return `This is the connection that shows ${forward.destination} inside this app. Stopping it closes that machine's page.`;
  return `This ends an SSH connection to ${forward.destination} that was started outside StackOps. If a terminal session runs over the same connection, it ends too.`;
}

export function ForwardList({ forwards, onStopped }: { forwards: Wire.RunningForward[]; onStopped: () => void }) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [stopping, setStopping] = useState<number>();
  const show = forwards.length >= FILTER_FROM;
  const term = show ? query.trim().toLowerCase() : "";
  async function stop(forward: Wire.RunningForward) {
    const question = stopQuestion(forward);
    if (question && !(await confirmAction({ title: "Stop this forward?", body: question, confirm: "Stop it", tone: "danger" }))) return;
    setStopping(forward.pid);
    try {
      const { outcome } = await request<Wire.NetworkForwardsStopAnswer>("POST", `${API}/forwards/stop`, {
        pid: forward.pid,
        started: forward.started,
      });
      toast(OUTCOMES[outcome], ["stopped", "already_gone"].includes(outcome) ? "info" : "error");
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
    setStopping(undefined);
    onStopped();
  }

  const row = (forward: Wire.RunningForward) => (
    <li key={forward.pid} className="network-fwd-row">
      <div className="network-fwd-pairs">
        {forward.mappings.map(mapping => {
          const address = `${mapping.listens_on.includes(":") ? `[${mapping.listens_on}]` : mapping.listens_on}:${mapping.local_port}`;
          return (
            <div key={address} className="network-fwd-pair">
              {copyChip(address)}
              {icon("arrow", 15)}
              <strong>{`${LOOPBACK.includes(mapping.remote_host) ? forward.destination : mapping.remote_host}:${mapping.remote_port}`}</strong>
              {!LOOPBACK.includes(mapping.listens_on) && (
                <span className="pill warn" title="It listens on every address of this machine, so other machines on the network can use it too">
                  Open to the network
                </span>
              )}
              {LOCAL_BROWSER && ["127.0.0.1", "localhost"].includes(mapping.listens_on) && (
                <a
                  className="link network-fwd-open"
                  href={`http://127.0.0.1:${mapping.local_port}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Opens it in a new tab, which works when a website answers there"
                >
                  Open
                </a>
              )}
            </div>
          );
        })}
        <div className="network-fwd-meta">
          {forward.mappings.some(mapping => !LOOPBACK.includes(mapping.remote_host)) && (
            <span>{`through ${forward.destination || "an unnamed machine"}`}</span>
          )}
          <span>{`started ${relativeTime(forward.started)}`}</span>
          {pill(ORIGINS[forward.origin].label, ORIGINS[forward.origin].tone)}
        </div>
      </div>
      <button type="button" className="btn plain small" disabled={stopping !== undefined} onClick={() => stop(forward)}>
        {icon("stop", 14)}
        <span>Stop</span>
      </button>
    </li>
  );

  const accepts = FILTERS.find(([id]) => id === (show ? filter : "all"))![2];
  const found = forwards.filter(
    forward =>
      accepts(forward) &&
      `${forward.destination} ${forward.mappings.map(mapping => `${mapping.local_port} ${mapping.remote_host} ${mapping.remote_port}`).join(" ")}`
        .toLowerCase()
        .includes(term),
  );
  return (
    <section className="network-card network-fwd-running">
      {cardHead("Running now", forwards.length > 0 && <span className="count">{plural(forwards.length, "forward")}</span>)}
      {show && (
        <div className="network-toolbar">
          <div className="chip-row">
            {FILTERS.map(([id, label, accepts]) => (
              <button className="chip-button" type="button" key={id} aria-pressed={id === filter} onClick={() => setFilter(id)}>
                <span>{label}</span>
                <b>{forwards.filter(accepts).length}</b>
              </button>
            ))}
          </div>
          <span className="spacer" />
          <Search label="Filter forwards" text={query} change={setQuery} />
        </div>
      )}
      <ul className="network-fwd-list">
        {!forwards.length ? (
          <li>
            {notice({
              glyph: "plug",
              title: "Nothing is being forwarded",
              body: "A forward started here, or with ssh -L in any terminal on this machine, shows up in this list.",
            })}
          </li>
        ) : found.length ? (
          found.map(row)
        ) : (
          <li>{notice({ glyph: "search", title: "No forward matches", body: "Try another word, or show all of them." })}</li>
        )}
      </ul>
    </section>
  );
}
