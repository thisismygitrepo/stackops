import { useRef, useState } from "react";
import type { Activity } from "./activity";
import { type AgentPlace, briefingFor, describePlace } from "./agent_brief";
import { toast } from "../../scripts/dom";
import { Combo } from "./combo";
import { commandDetail } from "./data";
import { closeAll, hasUnsavedWork, openPopover } from "./overlays";
import { button, glyphTile } from "./widgets";

const AGENT_KEY = "stackops-webui-ask-agent";
const CHAT_PATH = "agents run-prompt";
const LABEL = "Ask an agent";
// What every place offers to start from, ahead of its own ideas.
const IDEAS = ["Explain what this is and how I use it", "What can I change here, and where is it kept?"];
// What was typed and not sent, by place: a click beside the box closes it, and the words are there again when it is opened.
const drafts = new Map<string, string>();

export function agentButton(activity: Activity, place: AgentPlace | (() => AgentPlace), { small = false, disabled = false } = {}) {
  return button({
    label: small ? "" : LABEL,
    glyph: "sparkle",
    tone: "agent",
    small,
    disabled,
    "data-action": "ask",
    "aria-label": LABEL,
    title: LABEL + ": it explains this, or makes the change for you. It is told where you are.",
    onclick: event =>
      openPopover(event.currentTarget, <Ask activity={activity} place={typeof place === "function" ? place() : place} />, { align: "start" }),
  });
}

function Ask({ activity, place }: { activity: Activity; place: AgentPlace }) {
  const { title, where } = describePlace(place);
  const [agent, setAgent] = useState(() => localStorage.getItem(AGENT_KEY) ?? "");
  const [text, setText] = useState(() => place.request || drafts.get(where) || "");
  const [launching, setLaunching] = useState(false);
  const [problem, setProblem] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  function change(value: string) {
    setText(value);
    if (value) drafts.set(where, value);
    else drafts.delete(where);
  }
  async function start() {
    const request = text.trim();
    if (!request || launching) return;
    setLaunching(true);
    try {
      await activity.start({
        title: `Ask an agent · ${title}`,
        emoji: "✨",
        interactive: true,
        reveal: true,
        arguments: [...CHAT_PATH.split(" "), "--interactive", ...(agent ? ["--agent", agent] : []), "--context", briefingFor(place), "--", request],
      });
      drafts.delete(where);
      // The chat is in the Activity panel, which a sheet or dialog would lie over: whatever the button stood in is put away with the box.
      // A window that holds unsaved work stays, and the person is told where the chat is.
      closeAll();
      if (document.getElementById("app")?.inert && hasUnsavedWork())
        toast("The chat has started in the Activity panel, behind this window. Save or close the window to get to it.", "info");
    } catch (error) {
      setLaunching(false);
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <div className="agent-ask">
      <header>
        {glyphTile("sparkle", 252, 38)}
        <div>
          <h3>{LABEL}</h3>
          <p>About {where}</p>
        </div>
      </header>
      <textarea
        autoFocus
        ref={box}
        className="text-input"
        rows={3}
        placeholder="What should it do, or explain?"
        aria-label="Your request"
        spellCheck
        value={text}
        onChange={event => change(event.target.value)}
        onKeyDown={event => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void start();
        }}
      />
      <div className="chip-row">
        {[...(place.ideas ?? []), ...IDEAS].map(idea => (
          <button
            type="button"
            key={idea}
            className="chip-button"
            onClick={() => {
              const value = idea.replace(/…$/, "");
              change(value);
              box.current?.focus();
              requestAnimationFrame(() => box.current?.setSelectionRange(value.length, value.length));
            }}
          >
            {idea}
          </button>
        ))}
      </div>
      <div className="agent-ask-foot">
        <Combo
          value={agent}
          label="Agent"
          glyph="bot"
          readOnly
          placeholder="Your default agent"
          emptyText="The list of agents could not be read"
          suggest={async () => {
            const { parameters } = await commandDetail(CHAT_PATH);
            const names = (parameters ?? []).find(spec => spec.name === "agent")?.choices ?? [];
            return names.length > 0 ? [{ value: "", label: "Your default agent" }, ...names.map(name => ({ value: name, label: name }))] : [];
          }}
          onPick={option => {
            setAgent(option.value);
            localStorage.setItem(AGENT_KEY, option.value);
          }}
        />
        {button({
          label: "Start chat",
          glyph: "chat",
          tone: "primary",
          small: true,
          title: "Enter starts it too. Shift and Enter make a new line.",
          onclick: start,
          disabled: !text.trim() || launching,
        })}
      </div>
      <span className="tool-problem">{problem}</span>
      <p className="agent-ask-note">
        Opens a chat in the Activity panel, where you can go on talking. The agent is told where you are, and has StackOps' own guide to look the rest
        up in.
      </p>
    </div>
  );
}
