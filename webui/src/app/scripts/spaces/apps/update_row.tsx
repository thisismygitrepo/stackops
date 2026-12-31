import { memo } from "react";
import type { SoftwareApp, SoftwareVersion } from "../../../../api/contracts";
import { Icon } from "../../../../scripts/dom";
import { relativeTime } from "../../words";
import { Avatar } from "./avatar";
import { PickButton } from "./selection";
import { versionText } from "./version_text";

// What the check of one app gave: its versions, or why the check failed.
export type Answer = SoftwareVersion | { error: string };

export function groupOf(answer: Answer) {
  if ("error" in answer || answer.standing === "unknown") return "unknown";
  return answer.standing === "outdated" ? "outdated" : "current";
}

function Versions({ answer }: { answer?: Answer }) {
  if (!answer) return <span className="skeleton version-wait" />;
  if ("error" in answer)
    return (
      <>
        <span className="pill bad">Check failed</span>
        <span className="dim update-problem" title={answer.error}>
          {answer.error}
        </span>
      </>
    );
  const { installed_version: installed, latest_version: latest, standing } = answer;
  const mine = installed ? <span className="version">{versionText(installed)}</span> : <span className="pill warn">Version unknown</span>;
  if (!latest)
    return (
      <>
        {mine}
        <span className="pill">No release published</span>
      </>
    );
  if (standing === "current")
    return (
      <>
        {mine}
        <span className="pill good">Up to date</span>
      </>
    );
  if (standing === "ahead")
    return (
      <>
        {mine}
        <span className="pill">Newer than the latest release, {versionText(latest)}</span>
      </>
    );
  return (
    <>
      {mine}
      <Icon name="arrow" size={13} />
      <span className={standing === "outdated" ? "version new" : "version"}>{versionText(latest)}</span>
      {standing === "unknown" && installed && <span className="pill warn">Different numbering</span>}
    </>
  );
}

type RowProps = { app: SoftwareApp; answer?: Answer; selected: boolean; toggle: (app: SoftwareApp) => void; openApp: (name: string) => void };

export const UpdateRow = memo(function UpdateRow({ app, answer, selected, toggle, openApp }: RowProps) {
  const version = answer && !("error" in answer) ? answer : null;
  const date = version?.released_at;
  return (
    <li
      className={`session-row update-row${selected ? " picked" : ""}`}
      tabIndex={0}
      role="button"
      aria-label={`${app.name}. Opens the app.`}
      onClick={() => openApp(app.name)}
      onKeyDown={event => {
        if (event.key === "Enter" && event.target === event.currentTarget) openApp(app.name);
      }}
    >
      <Avatar name={app.name} size={36} />
      <div className="session-text">
        <strong>{app.name}</strong>
        <span className="update-repo">{app.repository}</span>
      </div>
      <div className="update-versions">
        <Versions answer={answer} />
      </div>
      <span className="update-when">
        {version && (
          <a
            className="link"
            href={version.release_url}
            target="_blank"
            rel="noopener noreferrer"
            title={`Opens the release on GitHub${date ? `. Released ${new Date(date).toLocaleString()}` : ""}`}
            onClick={event => event.stopPropagation()}
          >
            {date ? `Released ${relativeTime(date)}` : version.latest_version ? "Release notes" : "Releases"}
            <Icon name="external" size={12} />
          </a>
        )}
      </span>
      <span className="update-pick">
        {version && groupOf(version) !== "current" && version.latest_version && (
          <PickButton name={app.name} installed picked={selected} toggle={() => toggle(app)} />
        )}
      </span>
    </li>
  );
});
