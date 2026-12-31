import { Children, Fragment } from "react";
import { type CurrentState, type SourceState, type Latest, dirtyCount, incomingCount, remoteName, shortId } from "./words";
import { formatClock, icon } from "../../../../../scripts/dom";
import { copyChip, keyValue, pathChip, pill } from "../../../widgets";
import { plural, relativeTime } from "../../../words";

const since = (seconds: number) => <span title={new Date(seconds * 1000).toLocaleString()}>{relativeTime(seconds)}</span>;
const lines = (...parts: React.ReactNode[]) => <div className="machine-update-lines">{Children.toArray(parts)}</div>;
const small = (text: string) => <small className="dim">{text}</small>;

function installFacts(state: CurrentState) {
  const install = state.installed;
  const served = state.served_by_installed
    ? `This install, since ${formatClock(state.started_at)}`
    : lines(
        <span>{state.served_from ? "Another copy" : "Source files with no install record"}</span>,
        state.served_from && pathChip(state.served_from),
        small("The update leaves that copy alone. It changes the tool."),
      );
  if (!install) {
    return keyValue([
      ["Installed by", "Nothing on record. StackOps runs here from its source files."],
      ["Version running", state.started_version],
      ["This page comes from", served],
    ]);
  }
  return keyValue([
    [
      "Installed by",
      install.uv_tool
        ? "uv, as one of its tools"
        : lines(<span>Something other than uv's tools</span>, small("The update installs StackOps as a uv tool. This copy stays as it is.")),
    ],
    ["Lives in", pathChip(install.location)],
    ["Python", install.python],
    ["Last installed", since(install.installed_at)],
    ["This page comes from", served],
  ]);
}

// Three counts that say at a glance how the source folder stands against the place it follows.
function tallies(state: SourceState, latest: Latest | null) {
  const { checkout } = state;
  const dirty = dirtyCount(checkout);
  const incoming = incomingCount(checkout, latest);
  const tally = (glyph: string, tone: string, number: number, label: string, hint: string) => (
    <div className={`machine-update-tally ${number > 0 ? tone : ""}`} title={hint}>
      {icon(glyph, 16)}
      <strong className="num">{String(number)}</strong>
      <span>{label}</span>
    </div>
  );
  return (
    <div className="machine-update-tallies">
      {tally(
        "pencil",
        "warn",
        dirty,
        dirty === 1 ? "file not committed" : "files not committed",
        dirty ? `${plural(checkout.changed, "changed file")} and ${plural(checkout.untracked, "new file")}` : "Nothing is waiting to be committed",
      )}
      {tally(
        "up",
        "accent",
        checkout.ahead,
        checkout.ahead === 1 ? "commit not pushed" : "commits not pushed",
        "Commits of yours that the place this branch follows does not have",
      )}
      {tally("down", "accent", incoming, incoming === 1 ? "commit waiting" : "commits waiting", "Commits the update would bring in")}
    </div>
  );
}

function checkoutFacts(state: SourceState) {
  const { checkout } = state;
  const head = checkout.head;
  const declared = checkout.version && state.installed && checkout.version !== state.installed.version;
  return keyValue([
    ["Folder", pathChip(checkout.path)],
    [
      "Branch",
      checkout.branch
        ? lines(<span>{checkout.branch}</span>, checkout.upstream ? small(`Follows ${checkout.upstream}`) : pill("Follows nothing", "warn"))
        : pill("None checked out", "warn"),
    ],
    [
      "Last commit",
      head &&
        lines(
          <span>{head.title}</span>,
          <small className="dim">
            {since(head.committed_at)}
            {" · "}
            <code>{shortId(head.sha)}</code>
          </small>,
        ),
    ],
    ["Pushes to", checkout.origin ? copyChip(checkout.origin, remoteName(checkout.origin)) : pill("No remote called origin", "warn")],
    ["Last fetched", checkout.fetched_at === null ? "Never" : since(checkout.fetched_at)],
    [
      "Version in the folder",
      declared &&
        state.installed &&
        lines(
          <span>{checkout.version}</span>,
          small(`The install record still says ${state.installed.version}. The next update brings them in line.`),
        ),
    ],
  ]);
}

// Two cards: how StackOps is installed here, and for an install from a source folder, how that folder stands. Everything here is read from this
// machine. Where the install comes from is said by the card that switches it, so it is not repeated here.
export function facts({ state, latest }: { state: CurrentState; latest: Latest | null }) {
  const installBody = <div>{installFacts(state)}</div>;
  const folderBody = state.route === "checkout" && (
    <div className="machine-update-checkout">
      {state.checkout.problem !== "" ? (
        keyValue([
          ["Folder", pathChip(state.checkout.path)],
          ["State", pill(state.checkout.problem === "not_repository" ? "No git history" : "Git could not read it", "bad")],
        ])
      ) : (
        <Fragment>
          {tallies(state, latest)}
          {checkoutFacts(state)}
        </Fragment>
      )}
    </div>
  );
  const install = (
    <section className="machine-update-card machine-update-install">
      <header className="machine-update-card-head">
        <h2>How it is installed</h2>
      </header>
      {installBody}
    </section>
  );
  const folder = state.route === "checkout" && (
    <section className="machine-update-card machine-update-folder">
      <header className="machine-update-card-head">
        <h2>The source folder</h2>
      </header>
      {folderBody}
    </section>
  );

  return { install, folder };
}
