import "../../styles/agents_running.css";
import "../../styles/agents_workbench.css";
import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { Panel, type PageProps, type PanelLoader } from "../Panel";
import { Tile } from "../cards";
import { Button, Segments } from "../controls";
import type { Preset } from "../context";
import { blurbOf } from "../words";

const SECTIONS = [
  ["running", "Running"],
  ["prompts", "Prompts"],
  ["health", "Health"],
  ["workbench", "Workbench"],
] as const;
type Section = (typeof SECTIONS)[number][0];
const sections = {
  running: async () => (await import("./agents/running")).Page,
  prompts: async () => (await import("./agents/prompts")).Page,
  health: async () => (await import("./agents/health")).Page,
} satisfies Record<Exclude<Section, "workbench">, PanelLoader>;
const PLACES = {
  running: {
    title: "Running agents",
    commands: ["agents status", "agents"],
    about:
      "The coding agents running in this machine's terminal sessions and what each is doing, with ways to start a chat, hand one a prompt, or ask one a side question. The list also holds the agents of the other machines the person switched on under Other machines, each read over SSH with `stackops agents status --json` and marked with its machine.",
    ideas: ["Which of my agents are waiting for me?"],
  },
  prompts: {
    title: "Saved prompts",
    commands: ["agents run-prompt"],
    settings: "prompts",
    about:
      "Named pieces of context and instructions kept in prompts files, the person's own, this project's and the ones StackOps ships, ready to be handed to a coding agent.",
    ideas: ["Save a prompt that …"],
  },
  health: {
    title: "Agent health",
    commands: ["agents doctor", "agents add-skill", "agents add-mcp", "agents reset"],
    about:
      "How each coding agent's setup stands on this machine and in this project: its program, settings, skills, MCP servers, hooks, plugins and instruction files, and where each of those comes from.",
    ideas: ["Add an MCP server for …", "What is slowing my agents down at start?"],
  },
  browser: { commands: ["agents browser"] },
  desktop: { commands: ["agents computer"] },
  models: { commands: ["agents local", "devops config setup local-model"] },
  "second-brain": { commands: ["agents second-brain"] },
  loops: { commands: ["agents iter"] },
  setup: {
    title: "Setup and cleanup",
    commands: ["agents init", "agents config", "agents reset"],
    about: "Getting a project ready for coding agents, the lists agents draw from (prompts and MCP servers), and what a clean slate would remove.",
  },
};

const areas = [
  {
    id: "browser",
    label: "Browser automation",
    caption: "A browser for agents",
    glyph: "browser",
    hue: 205,
    load: async () => (await import("./agents/workbench_browser")).BrowserArea,
  },
  {
    id: "desktop",
    label: "Desktop control",
    caption: "Use of this computer",
    glyph: "monitor",
    hue: 262,
    load: async () => (await import("./agents/workbench_computer")).ComputerArea,
  },
  {
    id: "models",
    label: "Local models",
    caption: "AI on this machine",
    glyph: "server",
    hue: 160,
    load: async () => (await import("./agents/workbench_local")).LocalArea,
  },
  {
    id: "second-brain",
    label: "Second Brain",
    caption: "Ask and remember",
    glyph: "book",
    hue: 330,
    load: async () => (await import("./agents/workbench_brain")).BrainArea,
  },
  {
    id: "loops",
    label: "Loops",
    caption: "Agents working in rounds",
    glyph: "lanes",
    hue: 32,
    load: async () => (await import("./agents/workbench_loops")).LoopsArea,
  },
  {
    id: "setup",
    label: "Setup and cleanup",
    caption: "Prepare, start fresh",
    glyph: "wrench",
    hue: 290,
    load: async () => (await import("./agents/workbench_setup")).SetupArea,
  },
] as const;
type Area = (typeof areas)[number]["id"];
type Status = { text: string; tone: string };
let statuses: Partial<Record<Area, Status>> = {};
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const workbench = areas.map(({ load, ...area }) => ({
  ...area,
  load: async () => {
    const Area = await load();
    const setStatus = (text: string, tone?: string) => {
      statuses = { ...statuses, [area.id]: { text, tone: tone || "quiet" } };
      listeners.forEach(notify => notify());
    };
    return function WorkbenchArea({ context }: PageProps) {
      return (
        <Area
          context={context}
          setStatus={setStatus}
          failStatus={() => setStatus("Couldn't check", "warn")}
          ask={agentButton(context.activity, PLACES[area.id], { small: true })}
        />
      );
    };
  },
}));

function WorkbenchTabs({ here }: { here: Area }) {
  const tabs = useRef<HTMLElement>(null);
  const last = useRef(here);
  const status = useSyncExternalStore(subscribe, () => statuses);
  useLayoutEffect(() => {
    if (here !== last.current) tabs.current?.scrollIntoView({ block: "nearest" });
    last.current = here;
  }, [here]);
  return (
    <nav ref={tabs} className="wb-tabs" aria-label="Workbench">
      {areas.map(({ id, glyph, hue, label, caption }) => (
        <a key={id} className="wb-tab" href={`#/agents/${id}`} aria-current={here === id ? "page" : undefined}>
          <Tile icon={glyph} hue={hue} size={32} />
          <span className="wb-tab-text">
            <strong>{label}</strong>
            <span className="wb-tab-status" data-tone={status[id]?.tone}>
              {status[id]?.text ?? caption}
            </span>
          </span>
        </a>
      ))}
    </nav>
  );
}

const left: Partial<Record<Section, string>> = {};
const starts: Partial<Record<Section, string>> = { running: "#/agents", workbench: `#/agents/${areas[0].id}` };

export function Agents({ context, rest }: PageProps) {
  const view = useRef<HTMLElement>(null);
  const area = workbench.find(({ id }) => id === rest[0]);
  const id = rest[0] === "prompts" || rest[0] === "health" ? rest[0] : "running";
  const current = area ? "workbench" : id;
  const here = area?.id ?? id;
  const ask = useMemo(() => agentButton(context.activity, PLACES[here]), [context.activity, here]);
  useLayoutEffect(() => {
    view.current?.closest(".stage")?.scrollTo(0, 0);
  }, [current]);

  function select(section: Section) {
    left[current] = location.hash;
    location.hash = (section !== current && left[section]) || starts[section] || `#/agents/${section}`;
  }

  function tool(path: string, label: string, glyph: string, options?: { preset?: Preset; primary?: boolean }) {
    const node = state.nodes.get(path);
    return (
      node && (
        <Button glyph={glyph} primary={options?.primary} title={blurbOf(node)} onClick={() => context.tools.open(path, { preset: options?.preset })}>
          {label}
        </Button>
      )
    );
  }

  return (
    <section className="view" ref={view}>
      <header className="view-head">
        <div className="view-title">
          <h1>Agents</h1>
          <p>See what your coding agents are doing, and give them more to work with.</p>
        </div>
        <div className="view-actions">
          {ask}
          {tool("agents ask", "Ask a question", "chat")}
          {tool("agents run-prompt", "Run a prompt", "sparkle")}
          {tool("agents run-interactive", "Continue a session", "clock", { preset: { followup: "on" } })}
          {tool("agents run-interactive", "Start a chat", "play", { primary: true })}
        </div>
      </header>
      <div className="section-bar">
        <Segments options={SECTIONS} chosen={current} onPick={select} />
      </div>
      {area ? (
        <>
          <WorkbenchTabs here={area.id} />
          <div className="agents-section workbench">
            <Panel load={area.load} context={context} rest={rest.slice(1)} />
          </div>
        </>
      ) : (
        <Panel load={sections[id]} context={context} rest={rest.slice(1)} />
      )}
    </section>
  );
}
