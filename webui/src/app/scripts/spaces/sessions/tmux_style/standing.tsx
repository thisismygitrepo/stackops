import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { emojiTile, pathChip, pill } from "../../../widgets";
import { plural } from "../../../words";
import { drawable, presetName, short } from "./words";

// A row of dots, one for each colour a look or a preset uses. A colour used twice shows once. Enough to tell the presets apart; how they
// look on a status bar is for tmux to show.
export function colourDots(colours: string[]) {
  return (
    <span className="sessions-tmux-dots" aria-hidden="true">
      {drawable(colours).map(colour => (
        <i key={colour} style={{ background: colour }} />
      ))}
    </span>
  );
}

function tmuxRow({ tmux }: { tmux: W.TmuxProgram }) {
  if (!tmux.installed) {
    return {
      emoji: "🖥️",
      title: "tmux",
      about: "tmux itself is not on this machine. The first job below installs it too.",
      mark: pill("Not installed", "warn"),
      extra: (
        <a className="btn small" href="#/apps/tmux">
          {icon("download", 14)}
          <span>Install tmux alone</span>
        </a>
      ),
    };
  }
  const running = tmux.sessions > 0 ? `${plural(tmux.sessions, "session")} running.` : "Not running right now.";
  return { emoji: "🖥️", title: "tmux", about: `Version ${tmux.version}. ${running}`, mark: pill("Installed", "good") };
}

function settingsRow({ settings, location }: { settings: W.TmuxSettingsFile; location: string }) {
  const row = { emoji: "📄", title: "The file tmux reads", path: settings.path };
  if (settings.leads_to_framework)
    return { ...row, about: "A link to Oh My Tmux, which is how the framework gets loaded.", mark: pill("Linked", "good") };
  if (settings.link_target)
    return { ...row, about: `A link to ${short(settings.link_target)}, which is not Oh My Tmux.`, mark: pill("Leads elsewhere", "warn") };
  if (settings.exists) return { ...row, about: "A file of its own, not a link to Oh My Tmux.", mark: pill("Not a link", "warn") };
  return {
    ...row,
    about: location === "home" ? "Not there yet. Installing Oh My Tmux puts it there, as a link to the framework." : "Not there yet.",
    mark: pill("Missing", "warn"),
  };
}

function lookRow({ look }: { look: W.TmuxLook }) {
  const row = { emoji: "🎨", title: "Your look", path: look.path };
  if (look.problem) return { ...row, about: `It is there, but could not be read. ${look.problem}`, mark: pill("Unreadable", "bad") };
  if (!look.exists)
    return { ...row, about: "Not created yet. Your colours and options go in this file, laid over the framework.", mark: pill("Not created yet") };
  const colours = look.stackops
    ? "The look StackOps ships, unchanged."
    : look.preset
      ? `Its colours are the ${presetName(look.preset)} preset.`
      : look.colours.length > 0
        ? "Its colours are its own and match none of the presets."
        : "It does not set every colour of the theme, so no preset matches.";
  return { ...row, about: colours, extra: look.colours.length > 0 && colourDots(look.colours), mark: pill("In place", "good") };
}

// What styles tmux in the place that is picked, in the order the parts build on each other: tmux, the framework, the file that loads it,
// and the person's own look on top.
export function standingRows(found: W.TmuxStyleState) {
  const rows = [
    tmuxRow(found),
    {
      emoji: "🧰",
      title: "Oh My Tmux",
      path: found.framework.path,
      about: "The framework that draws the status bar and gives tmux its colours.",
      mark: found.framework.exists ? pill("Installed", "good") : pill("Not installed", "warn"),
    },
    settingsRow(found),
    lookRow(found),
  ];
  return rows.map(row => (
    <li key={row.title} className="sessions-tmux-row">
      {emojiTile(row.emoji, row.title, 40)}
      <div className="sessions-tmux-row-text">
        <strong>{row.title}</strong>
        <span>{row.about}</span>
        {"path" in row && row.path && pathChip(row.path)}
        {"extra" in row && row.extra}
      </div>
      {row.mark}
    </li>
  ));
}
