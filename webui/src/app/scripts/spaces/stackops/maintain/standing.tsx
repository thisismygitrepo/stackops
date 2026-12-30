import { Children } from "react";
import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { copyChip, keyValue, pathChip, pill } from "../../../widgets";
import { plural } from "../../../words";
import { dirtyCount, remoteName, shortId } from "../../machine/update/words";
import { describeVersion, lines, since, small } from "./words";

// How the version in the folder stands against the newest one on the package index, in a sentence and a tone.
function verdictOf(state: W.BenchState, latest: import("../maintain").Bench["latest"]) {
  const { version, next_version: next } = state;
  const then = next ? ` The next release would be ${next}.` : "";
  if (state.committed_version && state.committed_version !== version) {
    return {
      tone: "warn",
      title: `${version} is in the folder and not committed`,
      detail: `The last commit still says ${state.committed_version}. A bump was run here and its files are waiting to be committed.`,
    };
  }
  if (latest === null) return { tone: "", title: `The source says ${version}`, detail: `Asking PyPI which release is the newest.${then}` };
  if (latest.trouble)
    return {
      tone: "",
      title: `The source says ${version}`,
      detail: `${latest.trouble === "offline" ? "PyPI did not answer" : "PyPI refused the question"}, so this is from the folder alone.${then}`,
    };
  if (latest.standing === "ahead")
    return {
      tone: "accent",
      title: `${version} is not on PyPI yet`,
      detail: `The newest release there is ${latest.version}. Either this version was never published, or the workflow that publishes it has not finished.`,
    };
  if (latest.standing === "outdated")
    return {
      tone: "warn",
      title: `PyPI already has ${latest.version}`,
      detail: `That is newer than the ${version} in this folder. Bring the folder up to date before you release from it.`,
    };
  return { tone: "good", title: `${version} is the newest release on PyPI`, detail: `The folder and the package index agree.${then}` };
}

function versionTrack(state: W.BenchState, latest: import("../maintain").Bench["latest"]) {
  const stop = (label: string, value: React.ReactNode, sub: React.ReactNode | React.ReactNode[], tone: string) => (
    <div className={`stackops-maintain-stop ${tone}`}>
      <span className="overline">{label}</span>
      <strong className="num">{value}</strong>
      <small>{sub}</small>
    </div>
  );
  const onIndex =
    latest === null
      ? stop("On PyPI", <i className="ring" />, "asking", "")
      : latest.version
        ? stop("On PyPI", latest.version, <>came out {since(latest.released_at)}</>, "")
        : stop("On PyPI", "?", "no answer", "");
  const pending = state.committed_version && state.committed_version !== state.version;
  return [
    onIndex,
    icon("arrow", 20),
    stop("In the source", state.version || "?", pending ? "not committed yet" : "as committed", pending ? "warn" : ""),
    icon("arrow", 20),
    stop("Next release", state.next_version || "?", state.next_version ? describeVersion(state.next_version) : "cannot be worked out", "next"),
  ];
}

function tallies(checkout: W.CheckoutView) {
  const dirty = dirtyCount(checkout);
  const tally = (glyph: string, tone: string, number: number, label: string) => (
    <div className={`stackops-maintain-tally ${number > 0 ? tone : ""}`}>
      {icon(glyph, 16)}
      <strong className="num">{String(number)}</strong>
      <span>{label}</span>
    </div>
  );
  return [
    tally("pencil", "warn", dirty, dirty === 1 ? "file not committed" : "files not committed"),
    tally("up", "accent", checkout.ahead, checkout.ahead === 1 ? "commit not pushed" : "commits not pushed"),
    tally("down", "accent", checkout.behind, checkout.behind === 1 ? "commit behind" : "commits behind"),
  ];
}

// The top of the view: where the source folder stands in git, and the three versions that matter for a release, in the order a release
// moves through them. The version on PyPI arrives after the rest, so its place shows that it is still being asked for.

export function Standing({ state, latest }: { state: W.BenchState; latest: import("../maintain").Bench["latest"] }) {
  const { checkout } = state;
  if (!checkout) return null;
  const { head, problem } = checkout;
  const verdict = verdictOf(state, latest);
  const dirty = dirtyCount(checkout);
  const title = !problem
    ? verdict.title
    : problem === "not_repository"
      ? "The source folder is not a git repository"
      : "Git could not read the source folder";
  const detail = !problem
    ? verdict.detail
    : `Its files say version ${state.version || "nothing readable"}. A release, and git's view of the generated files, need git to read the folder.`;
  return (
    <section className="stackops-maintain-hero" data-tone={problem ? "warn" : verdict.tone}>
      <div className="stackops-maintain-hero-main">
        <div className="stackops-maintain-hero-top">
          <span className="overline">The source folder</span>
          <div className="stackops-maintain-marks">
            {problem ? (
              pill(problem === "not_repository" ? "No git history" : "Git could not read it", "bad")
            ) : (
              <>
                {checkout.branch ? pill(`On ${checkout.branch}`) : pill("No branch checked out", "warn")}
                {dirty === 0 ? pill("Clean", "good") : pill(`${plural(dirty, "file")} not committed`, "warn")}
                {checkout.unfinished && pill(`An unfinished ${checkout.unfinished}`, "bad")}
              </>
            )}
          </div>
        </div>
        <div className="stackops-maintain-track">{Children.toArray(versionTrack(state, latest))}</div>
        <h3>{title}</h3>
        <p>{detail}</p>
      </div>
      <div className="stackops-maintain-hero-side">
        {!problem && (
          <>
            <div className="stackops-maintain-tallies">{Children.toArray(tallies(checkout))}</div>
            <p className="stackops-maintain-fetched">
              {checkout.upstream ? (
                <>
                  Counted against {checkout.upstream} as of the last fetch,{" "}
                  {checkout.fetched_at === null ? "which never happened here" : since(checkout.fetched_at)}.
                </>
              ) : (
                "This branch follows no other, so there is nothing to count commits against."
              )}
            </p>
          </>
        )}
        <div>
          {problem
            ? keyValue([
                ["Folder", pathChip(checkout.path)],
                [
                  "Git",
                  problem === "not_repository"
                    ? "The folder is not a git repository, so there is no branch to release from."
                    : "Git did not answer for this folder.",
                ],
              ])
            : keyValue([
                ["Folder", pathChip(checkout.path)],
                [
                  "Last commit",
                  head &&
                    lines(
                      <span>{head.title}</span>,
                      <small className="dim">
                        {since(head.committed_at)} · <code>{shortId(head.sha)}</code>
                      </small>,
                    ),
                ],
                ["Pushes to", checkout.origin ? copyChip(checkout.origin, remoteName(checkout.origin)) : pill("No remote called origin", "warn")],
                [
                  "This web UI runs",
                  !state.runs_from_folder && lines(pathChip(state.served_from), small("Another copy of StackOps than this folder.")),
                ],
              ])}
        </div>
      </div>
    </section>
  );
}
