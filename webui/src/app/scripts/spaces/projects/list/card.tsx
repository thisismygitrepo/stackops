import { memo, useMemo } from "react";
import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import type { AppContext } from "../../../context";
import { avatar, button, highlight, pathChip } from "../../../widgets";
import { relativeTime } from "../../../words";
import { PATHS } from "../words";
import { commit, pull, push, sync } from "./actions";
import type { Standing } from "./standing";

interface Props {
  context: AppContext;
  project: W.ProjectView;
  standing: Standing;
  term: string;
}

// One project: what it is, where it stands in a few marks, and the one or two things to do with it. A project kept as an encrypted copy
// has one way to save its work, Sync; one synced through Git is pulled and pushed.
export const ProjectCard = memo(function ProjectCard({ context, project, standing, term }: Props) {
  const { activity, tools } = context;
  const { name, path, guarded, cloud, branch, committed_at, state, staged, ahead, behind } = project;
  const here = state === "Clean" || state === "Changed";
  const chip = useMemo(() => pathChip(path), [path]);
  const small = { small: true } as const;
  const actions = !here
    ? state === "Missing" && [
        guarded
          ? button({
              ...small,
              key: "back",
              label: "Bring back",
              glyph: "download",
              title: `Brings it back from its encrypted copy in ${cloud}`,
              onclick: () => sync(activity, project, "Bring back"),
            })
          : button({
              ...small,
              key: "clone",
              label: "Clone",
              glyph: "download",
              title: "Clones it from its Git host",
              onclick: () => sync(activity, project, "Clone"),
            }),
      ]
    : guarded
      ? [
          button({
            ...small,
            key: "sync",
            label: "Sync",
            glyph: "sync",
            title: `Commits what is not committed, merges it with the encrypted copy in ${cloud}, and uploads the result`,
            onclick: () => sync(activity, project, "Sync"),
          }),
        ]
      : branch !== null && [
          button({
            ...small,
            key: "pull",
            label: behind ? `Pull ${behind.toLocaleString()}` : "Pull",
            glyph: "download",
            tone: behind ? "plain" : "ghost",
            title: "Asks the Git host for new commits and merges them in",
            onclick: () => pull(activity, project),
          }),
          button({
            ...small,
            key: "push",
            label: ahead ? `Push ${ahead.toLocaleString()}` : "Push",
            glyph: "up",
            tone: ahead || standing.unpushed ? "plain" : "ghost",
            title: "Sends what is committed to the Git host. It asks first.",
            onclick: () => push(activity, project),
          }),
          staged > 0 &&
            button({
              ...small,
              key: "commit",
              label: "Commit",
              glyph: "check",
              title: `Commits the ${staged === 1 ? "file that is" : `${staged} files that are`} staged. It asks for a note first.`,
              onclick: () => commit(activity, project),
            }),
        ];
  return (
    <article className={`projects-item lit${here ? "" : " away"}`}>
      <header>
        {avatar(name, 40)}
        <div className="projects-item-name">
          <h3 title={name}>{highlight(name, term)}</h3>
          {chip}
        </div>
        {guarded && (
          <span
            className="projects-item-kind"
            role="img"
            aria-label="Kept as an encrypted copy"
            title={`Kept as one encrypted file in ${cloud}, not on a Git host`}
          >
            {icon("lock", 13)}
          </span>
        )}
      </header>
      <div className="projects-item-marks">
        {standing.marks.map(mark => (
          <span key={mark.id + mark.text} className={`pill ${mark.tone}`} title={mark.title}>
            {mark.busy ? <i className="ring" /> : icon(mark.glyph, 12)}
            {mark.text}
          </span>
        ))}
      </div>
      {here && (
        <p className="projects-item-meta">
          {branch && (
            <span title="The branch it is on">
              {icon("branch", 13)}
              {branch}
            </span>
          )}
          {committed_at && <span title={`Last commit: ${new Date(committed_at).toLocaleString()}`}>committed {relativeTime(committed_at)}</span>}
          {guarded && <span title="The cloud its encrypted copy is kept in">copy in {cloud}</span>}
        </p>
      )}
      <footer>
        {actions}
        {guarded && (
          <>
            <span className="spacer" />
            {button({
              ...small,
              label: "Its copy",
              glyph: "arrow",
              tone: "ghost",
              className: "projects-item-more",
              title: "Where its encrypted copy is, how it is locked, and letting one side replace the other",
              onclick: () => tools.open(PATHS.guard, { preset: { repo: path } }),
            })}
          </>
        )}
      </footer>
    </article>
  );
});
