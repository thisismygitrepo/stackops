import { useState, Children } from "react";
import { Segments } from "../../../controls";
import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { button, glyphTile, sectionHead } from "../../../widgets";
import { friendlyText } from "../../../words";
import { EXTRAS, SHELLS, listOf } from "./words";

// Shells that load the same setup file get the same things, so they are shown as one.
function groupsOf(shells: W.ShellState[]) {
  const groups = new Map<string, W.ShellState[]>();
  for (const shell of shells) {
    const key = shell.files.map((file: W.ProfileFile) => file.loads).join("\n");
    groups.set(key, [...(groups.get(key) ?? []), shell]);
  }
  return [...groups.values()];
}

// The short commands as they would be typed. A command that is one of StackOps' own tools also says what that tool is for.
function terminal(shell: W.ShellState, title: string) {
  const about = (alias: W.ShellAlias) => {
    const node = state.nodes.get(alias.runs);
    return node ? friendlyText(node.summary) : "";
  };
  return (
    <div className="shellprof-term">
      <div className="shellprof-term-bar">
        <span className="shellprof-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span>{title}</span>
      </div>
      <ul className="shellprof-term-body">
        <li className="shellprof-term-note"># type the short name, get the command</li>
        {shell.aliases.map((alias: W.ShellAlias) => (
          <li key={alias.name}>
            <b aria-hidden="true">❯</b>
            <strong>{alias.name}</strong>
            <code>{alias.runs}</code>
            <em>{about(alias)}</em>
          </li>
        ))}
      </ul>
    </div>
  );
}

function extraRow(extra: W.ShellExtra, install: (app: string, name: string) => void) {
  const words = EXTRAS[extra.key];
  const used = extra.programs.find(program => program.installed);
  const names: string[] = extra.programs.map(program => program.name);
  const standing =
    names.length === 0 ? null : used ? (
      <span className="shellprof-fact good">
        {icon("check", 13)}
        <span>{`Uses ${used.name}`}</span>
      </span>
    ) : (
      [
        <span className="shellprof-fact warn">
          {icon("alert", 13)}
          <span>{`Needs ${listOf(names)}, which ${names.length > 1 ? "are" : "is"} not installed`}</span>
        </span>,
        button({ label: `Install ${names[0]}`, glyph: "download", small: true, onclick: () => install(names[0], names[0]) }),
      ]
    );
  return (
    <li key={extra.key} className="shellprof-extra">
      {glyphTile(words.glyph, words.hue, 38)}
      <div className="shellprof-extra-text">
        <strong>{words.title}</strong>
        <p>{words.text}</p>
        {standing && <div className="shellprof-extra-state">{Children.toArray(standing)}</div>}
      </div>
    </li>
  );
}

// What a terminal gains from the setup, read from the setup file itself: its short commands, and its parts with the program each one needs.
// With more than one setup on the machine (Nushell beside zsh and bash) a control picks which one to show.
export function Gives({ shells, install }: { shells: W.ShellState[]; install: (app: string, name: string) => void }) {
  const [picked, setPicked] = useState("");
  const groups = groupsOf(shells);
  if (!groups.length) return null;
  const group = groups.find((members: W.ShellState[]) => members[0].id === picked) ?? groups[0];
  const labelOf = (members: W.ShellState[]) => members.map((shell: W.ShellState) => SHELLS[shell.id].name).join(" and ");
  const shell = group[0];
  const picker = groups.length > 1 && (
    <Segments chosen={shell.id} options={groups.map(members => [members[0].id, labelOf(members)] as const)} onPick={setPicked} />
  );
  const extras = shell.extras.filter((extra: W.ShellExtra) => EXTRAS[extra.key]);
  return (
    <section className="block shellprof-gives">
      {sectionHead(`What a terminal gains in ${labelOf(group)}`, <span className="spacer" />, picker)}
      <div className="shellprof-gives-grid">
        {shell.aliases.length > 0 && (
          <div className="shellprof-gives-part">
            <span className="overline">Short commands</span>
            {terminal(shell, labelOf(group))}
          </div>
        )}
        <div className="shellprof-gives-part">
          <span className="overline">Extras</span>
          <ul className="shellprof-extras">{extras.map((extra: W.ShellExtra) => extraRow(extra, install))}</ul>
        </div>
      </div>
    </section>
  );
}
