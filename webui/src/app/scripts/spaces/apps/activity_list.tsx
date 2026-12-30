import { memo } from "react";
import { Icon } from "../../../../scripts/dom";
import { relativeTime } from "../../words";
import type { Project } from "./activity_model";
import { dayText, spanText } from "./activity_words";
import { Avatar } from "./avatar";

type Props = { projects: Project[]; longest: number; onOpen: (name: string) => void };

const ProjectRow = memo(function ProjectRow({ project, longest, onOpen }: Omit<Props, "projects"> & { project: Project }) {
  const lastCommit = project.days !== null ? relativeTime(project.last_commit) : null;
  const open = () => onOpen(project.name);
  return (
    <li
      className={`session-row apps-activity-row${project.offered ? " opens" : ""}`}
      tabIndex={project.offered ? 0 : undefined}
      role={project.offered ? "button" : undefined}
      aria-label={project.offered ? `${project.name}, last commit ${lastCommit ?? "not saved"}. Opens the app.` : undefined}
      onClick={project.offered ? open : undefined}
      onKeyDown={event => {
        if (project.offered && event.key === "Enter" && event.target === event.currentTarget) open();
      }}
    >
      <Avatar name={project.name} size={36} />
      <div className="apps-activity-name">
        <strong>
          <span>{project.name}</span>
          {project.installed && <span className="pill good">Installed</span>}
          {project.catalog === "user" && <span className="pill accent">Mine</span>}
          {project.replaced && <span className="pill">Replaced by mine</span>}
          {!project.offered && <span className="pill">Not for this system</span>}
        </strong>
        <a
          className="link update-repo"
          href={`https://github.com/${project.repository}`}
          target="_blank"
          rel="noopener noreferrer"
          title="Opens the project on GitHub"
          onClick={event => event.stopPropagation()}
        >
          {project.repository}
        </a>
      </div>
      <span className="apps-activity-meter" data-band={project.band}>
        {project.days !== null && <i style={{ width: `${Math.max(1.5, (project.days / longest) * 100).toFixed(2)}%` }} />}
      </span>
      <span className="apps-activity-when" title={project.last_commit && new Date(project.last_commit).toLocaleString()}>
        <strong>{lastCommit ?? "No date saved"}</strong>
        <span className="dim">{lastCommit ? dayText(project.last_commit) : "Refresh the dates to get one"}</span>
      </span>
      <span className="dim apps-activity-read" title={project.checked_at && new Date(project.checked_at).toLocaleString()}>
        {project.checked_at ? `read ${relativeTime(project.checked_at)}` : "never read"}
      </span>
      <span className="apps-activity-go">{project.offered && <Icon name="chevron" size={15} />}</span>
    </li>
  );
});

export function ProjectList({ projects, longest, onOpen }: Props) {
  return (
    <div className="apps-activity-list">
      <div className="apps-activity-row apps-activity-heads">
        <span />
        <span>App</span>
        <span>
          Quiet for<span className="dim"> · a full bar is {spanText(longest)}</span>
        </span>
        <span>Last commit</span>
        <span>Date read</span>
        <span />
      </div>
      <ul className="session-list apps-activity-rows">
        {projects.map(project => (
          <ProjectRow key={`${project.catalog}:${project.name}`} project={project} longest={longest} onOpen={onOpen} />
        ))}
      </ul>
    </div>
  );
}
