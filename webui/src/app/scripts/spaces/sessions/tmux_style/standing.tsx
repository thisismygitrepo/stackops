import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { emojiTile, pathChip, pill } from "../../../widgets";
import { plural } from "../../../words";
import { drawable, presetName, short } from "./words";

// A row of dots, one for each colour a look uses. A colour used twice shows once.
export function colourDots(colours: string[]) {
  return (
    <span className="sessions-tmux-dots" aria-hidden="true">
      {drawable(colours).map(colour => (
        <i key={colour} style={{ background: colour }} />
      ))}
    </span>
  );
}

// How tmux's status bar looks in a set of theme colours: the session and uptime on the left, three windows with the one in front lit and
// the one before it marked, and the clock, the user and the machine on the right. Each part takes the colours Oh My Tmux gives it, by
// their place in the set. Colours that are not all plain hex cannot be drawn, and show as dots.
export function statusBar(colours: string[]) {
  const [c1, c2, c3, c4, , c6, c7, , c9, c10, , c12, c13, c14, c15, c16, c17] = colours;
  if (colours.length < 17 || drawable(colours).length !== new Set(colours.map(colour => colour.toLowerCase())).size) return colourDots(colours);
  const part = (text: string, color: string, background: string, bold = false) => <b style={{ color, background, fontWeight: bold ? 700 : 500 }}>{text}</b>;
  return (
    <span className="sessions-tmux-statusbar" style={{ color: c3, background: c1 }} aria-hidden="true">
      {part("❐ work", c6, c9, true)}
      {part("↑ 3d", c7, c10)}
      <i>1 sh</i>
      <i style={{ color: c4, background: c2 }}>2 logs</i>
      <i style={{ color: c1, background: c4, fontWeight: 700 }}>3 vim</i>
      <span />
      {part("14:05", c12, c15)}
      {part("you", c13, c16)}
      {part("host", c14, c17, true)}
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
  return { ...row, about: colours, extra: look.colours.length > 0 && statusBar(look.colours), mark: pill("In place", "good") };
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
      about: found.framework.elsewhere
        ? "The framework that draws the status bar and gives tmux its colours, kept where its own installer put it. It is updated there, not from this page."
        : "The framework that draws the status bar and gives tmux its colours.",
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
