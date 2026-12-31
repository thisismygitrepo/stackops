import type { ReactNode } from "react";
import { icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { copyChip } from "../../widgets";
import { layerGuide, listed } from "./mount_words";

const MARKS = { good: "check", note: "info", bad: "close", idle: "info" };
const installLink = (name: string, label: string) => (
  <a className="btn small primary" href={`#/apps/${name}`}>
    {icon("download", 14)}
    <span>{label}</span>
  </a>
);

// One thing a mount needs: a mark for how it stands, its name, a line about it, and the way to get it when it is missing.
function need({ tone, title, text, fix }: { tone: keyof typeof MARKS; title: string; text: string; fix?: ReactNode | ReactNode[] }) {
  return (
    <li className={`cloud-mount-need ${tone}`}>
      <span className="cloud-mount-need-mark">{icon(MARKS[tone], 14)}</span>
      <div className="cloud-mount-need-text">
        <strong>{title}</strong>
        <span>{text}</span>
        {fix && <div className="cloud-mount-need-fix">{fix}</div>}
      </div>
    </li>
  );
}

function rcloneNeed({ rclone }: Wire.MountNeeds) {
  if (!rclone.found)
    return need({
      tone: "bad",
      title: "rclone is not installed",
      text: "It is the program that talks to cloud storage. Nothing can be mounted without it.",
      fix: installLink("rclone", "Install rclone"),
    });
  if (!rclone.can_mount) {
    return need({
      tone: "bad",
      title: `rclone ${rclone.version} cannot mount`,
      text: "This copy was built without the part that mounts, as the one from Homebrew is. The one in Apps has it.",
      fix: (
        <>
          {installLink("rclone", "Install rclone from Apps")}
          {copyChip(rclone.path)}
        </>
      ),
    });
  }
  return need({ tone: "good", title: `rclone ${rclone.version}`, text: "Talks to the cloud and serves its files as a folder." });
}

function layerNeed({ system, needs: { layer } }: Wire.MountState) {
  if (layer.found) {
    // macFUSE starts its part of the system at the first mount. Until then nothing tells whether macOS has allowed it, so the page says what may come.
    if (layer.loaded === false)
      return need({
        tone: "note",
        title: `${layer.name} is installed, not running yet`,
        text: "The first mount starts it. macOS may ask you to allow it under System Settings › Privacy & Security.",
      });
    return need({ tone: "good", title: layer.name, text: "Lets rclone add a folder to this system." });
  }
  const guide = layerGuide(system, layer.installer);
  return need({
    tone: "bad",
    title: `${guide.name} is not installed`,
    text: guide.body,
    fix: (
      <>
        {guide.command && copyChip(guide.command)}
        {guide.link && (
          <a className="link" href={guide.link} target="_blank" rel="noopener noreferrer">
            {guide.link.replace("https://", "")}
            {icon("external", 12)}
          </a>
        )}
      </>
    ),
  });
}

function sessionNeed({ system, needs: { sessions } }: Wire.MountState) {
  if (sessions.found.length > 0)
    return need({ tone: "good", title: listed(sessions.found), text: "Can keep a mount in a terminal session, with a dashboard beside it." });
  return need({
    tone: "idle",
    title: "No terminal session program",
    text: "Only needed to keep a mount in a terminal session. A background mount works without one.",
    fix: system !== "Windows" && (
      <a className="link" href="#/apps/tmux">
        Get tmux{icon("arrow", 12)}
      </a>
    ),
  });
}

// What this machine needs before a mount can work, each checked on arrival: rclone, the layer that adds folders to the system, and a
// terminal program for mounts kept in a session. Said in full when a mount cannot work, as one line when the first mount will ask for
// something, and not at all when everything is there.
export function needsStrip(found: Wire.MountState) {
  const { rclone, layer } = found.needs;
  const blocked = !rclone.found || !rclone.can_mount || !layer.found;
  if (!blocked && layer.loaded !== false) return null;
  return (
    <section className={`cloud-mount-needs${blocked ? " blocked" : ""}`} aria-label="What a mount needs on this machine">
      {blocked && <h2>Something a mount needs is missing</h2>}
      <ul>
        {blocked && rcloneNeed(found.needs)}
        {layerNeed(found)}
        {blocked && sessionNeed(found)}
      </ul>
    </section>
  );
}
