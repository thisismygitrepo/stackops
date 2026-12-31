import type { CSSProperties } from "react";
import type { TerminalLooksPresent } from "../../../../api/contracts";
import { request, state } from "../../../../scripts/state";
import { ToolCard } from "../../cards";
import type { AppContext } from "../../context";
import { useResource } from "../../hooks";
import { sectionHead, skeleton } from "../../widgets";
import { useAbsent } from "./absent";

const MEMORY = "sessions terminal-setup";
const ALWAYS = ["devops config setup multiplexer", "devops config terminal config-shell"];
// Each look with the program it styles, in the order the cards stand. `systems` are the systems that program can run on, by the name the app
// shows a system under; with none given it runs on all three.
const LOOKS: { program: keyof TerminalLooksPresent; path: string; systems?: string[] }[] = [
  { program: "starship", path: "devops config terminal starship-theme" },
  { program: "wezterm", path: "devops config terminal wezterm-theme" },
  { program: "ghostty", path: "devops config terminal ghostty-theme", systems: ["macOS", "Linux"] },
  { program: "tmux", path: "devops config terminal tmux-style status", systems: ["macOS", "Linux"] },
  { program: "powershell", path: "devops config terminal pwsh-theme" },
  { program: "windows_terminal", path: "devops config terminal windows-terminal-theme", systems: ["Windows"] },
];
const read = (signal: AbortSignal) => request<TerminalLooksPresent>("GET", "/api/terminal/looks", undefined, signal);
// How many cards share a row when there is room for four, so that no row is left with one card beside a hole.
const perRow = (count: number) => (count <= 4 ? count : count <= 6 ? 3 : 4);
const perNarrowRow = (count: number) => (count <= 3 ? count : count === 4 ? 2 : 3);

// The cards to the tools that set the terminal up. A look whose program is not on this machine is left out until the person asks for it,
// and one whose program cannot run on this system is never shown. A server that does not answer shows every look this system can have.
export function TerminalSetup({ tools }: { tools: AppContext["tools"] }) {
  const { value: present, error } = useResource(read);
  const { all, control } = useAbsent(MEMORY);
  const possible = LOOKS.filter(look => !look.systems || look.systems.includes(state.boot.platform));
  const here = possible.filter(look => !present || present[look.program]);
  const absent = possible.length - here.length;
  const paths = [...ALWAYS, ...(all ? possible : here).map(look => look.path)].filter(path => state.nodes.has(path));
  return (
    <section className="block">
      {sectionHead(
        "Terminal setup",
        <span className="spacer" />,
        control(absent, "the looks of programs that are"),
      )}
      {!present && !error ? (
        <div className="sessions-tools" style={{ "--cols": 3, "--cols-narrow": 3 } as CSSProperties}>
          {skeleton(3, "row")}
        </div>
      ) : (
        <div className="sessions-tools" style={{ "--cols": perRow(paths.length), "--cols-narrow": perNarrowRow(paths.length) } as CSSProperties}>
          {paths.map(path => (
            <ToolCard key={path} node={state.nodes.get(path)!} tools={tools} />
          ))}
        </div>
      )}
    </section>
  );
}
