import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { avatar, button, copyChip, notice, pathChip, pill } from "../../../widgets";
import { formatBytes, relativeTime } from "../../../words";
import { CHANGE_WORDS } from "./words";

export type CopyStatus = { asked: string } & ({ phase: "looking" } | { phase: "failed"; message: string } | { phase: "done"; look: W.CopyLook });

// Whether the encrypted copy is in the cloud, as a mark and two lines. `copy.phase` is "looking", "done" or "failed"; before the cloud is
// asked there is no `copy` yet. A cloud that is not `reachable` (no rclone, no account) is never asked, and the line says so.
function copyLine(target: W.GuardTarget, copy: CopyStatus | null, reachable: boolean) {
  if (target.cloud === "")
    return ["bad", "alert", "No cloud to keep it in", "StackOps has not been told which cloud to use when none is named, and none is picked below."];
  if (!reachable)
    return [
      "",
      "info",
      `${target.cloud} has not been asked`,
      "Whether the copy is there shows once what is said at the top of the page is put right.",
    ];
  if (!copy || copy.phase === "looking") return ["", "", `Looking in ${target.cloud}`, "Asking the cloud whether the copy is there."];
  if (copy.phase === "failed" || copy.look.problem)
    return ["bad", "alert", `${target.cloud} could not be asked`, copy.phase === "failed" ? copy.message : copy.look.problem];
  if (!copy.look.found)
    return [
      "warn",
      "info",
      `${target.cloud} holds no copy of it yet`,
      target.state === "Missing" ? "Nothing is at this path either, so there is nothing to sync." : "The first sync creates it from this folder.",
    ];
  return [
    "good",
    "check",
    `Its encrypted copy is in ${target.cloud}`,
    [copy.look.size !== null && formatBytes(copy.look.size), copy.look.modified && `uploaded ${relativeTime(copy.look.modified)}`]
      .filter(Boolean)
      .join(" · "),
  ];
}

// The picked repository at a glance: what is on this machine, and whether its encrypted copy is in the cloud and where.
interface Props {
  target: W.GuardTarget | null;
  copy: CopyStatus | null;
  reachable: boolean;
  onLook: () => void;
}

export function Status(props: Props) {
  return (
    <section className="projects-guard-card projects-guard-status">
      <header>
        <h2>Where it stands</h2>
      </header>
      <div className="projects-guard-status-body">
        <Summary {...props} />
      </div>
    </section>
  );
}

function Summary({ target, copy, reachable, onLook }: Props) {
  if (!target)
    return notice({
      glyph: "lock",
      title: "Pick a repository",
      body: "Where it stands on this machine, and whether its encrypted copy is in the cloud, show here.",
    });
  const [tone, glyph, headline, detail] = target.blocked
    ? ["bad", "alert", "It cannot be given a copy from here", target.blocked]
    : copyLine(target, copy, reachable);
  const changes =
    target.changes &&
    target.changes
      .split("/")
      .map(part => `${part.slice(0, -1)} ${CHANGE_WORDS[part.slice(-1)]}`)
      .join(" · ");
  return (
    <>
      <div className="projects-guard-local">
        {avatar(target.name, 44)}
        <div>
          <h3>{target.name}</h3>
          {pathChip(target.path)}
          <div className="project-facts">
            {target.branch && (
              <span className="fact">
                {icon("branch", 13)}
                {target.branch}
              </span>
            )}
            {pill(
              target.state === "Missing"
                ? "Not on this machine"
                : target.state === "Changed"
                  ? "Uncommitted work"
                  : target.state === "Clean"
                    ? "Nothing uncommitted"
                    : target.state,
              target.state === "Clean" ? "good" : "warn",
            )}
            {changes && <span className="fact">{changes}</span>}
            {target.committed_at && (
              <span className="fact" title="Last commit">
                {icon("clock", 13)}
                {relativeTime(target.committed_at)}
              </span>
            )}
            {target.guarded ? (
              <span className="pill accent" title="Your project list says this one is kept as an encrypted copy">
                {icon("lock", 12)}Kept as an encrypted copy
              </span>
            ) : (
              pill(target.registered ? "Synced through Git" : "Not in your project list")
            )}
          </div>
        </div>
      </div>
      <div className={`projects-guard-copy ${tone}`}>
        <span className="projects-guard-copy-mark">{glyph ? icon(glyph, 20) : <i className="ring" />}</span>
        <div className="projects-guard-copy-text">
          <strong>{headline}</strong>
          <span>{detail}</span>
          {!target.blocked && target.cloud !== "" && (
            <div className="projects-guard-place">
              {copyChip(`${target.cloud}:${target.remote_path}`)}
              <span className="dim">
                {target.remote_from === "saved"
                  ? "The place saved with the repository in your project list."
                  : "Worked out from where the folder sits under your home folder."}
              </span>
            </div>
          )}
        </div>
        {!target.blocked &&
          target.cloud !== "" &&
          copy &&
          copy.phase !== "looking" &&
          button({ label: "Look again", glyph: "refresh", small: true, tone: "ghost", onclick: onLook })}
      </div>
    </>
  );
}
