import type * as W from "../../../../../api/contracts";
import { h, icon } from "../../../../../scripts/dom";
import { avatar, button, copyChip, notice, pathChip, pill } from "../../../widgets";
import { formatBytes, relativeTime } from "../../../words";
import { CHANGE_WORDS } from "./words";

export type CopyStatus = { asked: string } & ({ phase: "looking" } | { phase: "failed"; message: string } | { phase: "done"; look: W.CopyLook });

// Whether the encrypted copy is in the cloud, as a mark and two lines. `copy.phase` is "looking", "done" or "failed"; before the cloud is
// asked there is no `copy` yet.
function copyLine(target: W.GuardTarget, copy: CopyStatus | null) {
  if (target.cloud === "") return ["bad", "alert", "No cloud to keep it in", "StackOps has not been told which cloud to use when none is named, and none is picked below."];
  if (!copy || copy.phase === "looking") return ["", "", `Looking in ${target.cloud}`, "Asking the cloud whether the copy is there."];
  if (copy.phase === "failed" || copy.look.problem) return ["bad", "alert", `${target.cloud} could not be asked`, copy.phase === "failed" ? copy.message : copy.look.problem];
  if (!copy.look.found) return ["warn", "info", `${target.cloud} holds no copy of it yet`, target.state === "Missing" ? "Nothing is at this path either, so there is nothing to sync." : "The first sync creates it from this folder."];
  return ["good", "check", `Its encrypted copy is in ${target.cloud}`, [copy.look.size !== null && formatBytes(copy.look.size), copy.look.modified && `uploaded ${relativeTime(copy.look.modified)}`].filter(Boolean).join(" · ")];
}

// The picked repository at a glance: what is on this machine, and whether its encrypted copy is in the cloud and where.
export function createStatus({ onLook }: { onLook: () => void }) {
  const body = h("div", { class: "projects-guard-status-body" });

  function paint({ target, copy }: { target: W.GuardTarget | null; copy: CopyStatus | null }) {
    if (!target) return body.replaceChildren(notice({ glyph: "lock", title: "Pick a repository", body: "Where it stands on this machine, and whether its encrypted copy is in the cloud, show here." }));
    const [tone, glyph, headline, detail] = target.blocked ? ["bad", "alert", "It cannot be given a copy from here", target.blocked] : copyLine(target, copy);
    const changes = target.changes && target.changes.split("/").map((part) => `${part.slice(0, -1)} ${CHANGE_WORDS[part.slice(-1)]}`).join(" · ");
    body.replaceChildren(
      h(
        "div",
        { class: "projects-guard-local" },
        avatar(target.name, 44),
        h(
          "div",
          {},
          h("h3", { text: target.name }),
          pathChip(target.path),
          h(
            "div",
            { class: "project-facts" },
            target.branch && h("span", { class: "fact" }, icon("branch", 13), target.branch),
            pill(target.state === "Missing" ? "Not on this machine" : target.state === "Changed" ? "Uncommitted work" : target.state === "Clean" ? "Nothing uncommitted" : target.state, target.state === "Clean" ? "good" : "warn"),
            changes && h("span", { class: "fact", text: changes }),
            target.committed_at && h("span", { class: "fact", title: "Last commit" }, icon("clock", 13), relativeTime(target.committed_at)),
            target.guarded ? h("span", { class: "pill accent" }, icon("lock", 12), "Registered as guarded") : pill(target.registered ? "Registered, synced through Git" : "Not registered"),
          ),
        ),
      ),
      h(
        "div",
        { class: `projects-guard-copy ${tone}` },
        h("span", { class: "projects-guard-copy-mark" }, glyph ? icon(glyph, 20) : h("i", { class: "ring" })),
        h(
          "div",
          { class: "projects-guard-copy-text" },
          h("strong", { text: headline }),
          h("span", { text: detail }),
          !target.blocked && target.cloud !== "" && h("div", { class: "projects-guard-place" }, copyChip(`${target.cloud}:${target.remote_path}`), h("span", { class: "dim", text: target.remote_from === "saved" ? "The place saved with the repository in your project list." : "Worked out from where the folder sits under your home folder." })),
        ),
        !target.blocked && target.cloud !== "" && copy && copy.phase !== "looking" && button({ label: "Look again", glyph: "refresh", small: true, tone: "ghost", onclick: onLook }),
      ),
    );
  }

  paint({ target: null, copy: null });
  return { element: h("section", { class: "projects-guard-card projects-guard-status" }, h("header", {}, h("h2", { text: "Where it stands" })), body), paint };
}
