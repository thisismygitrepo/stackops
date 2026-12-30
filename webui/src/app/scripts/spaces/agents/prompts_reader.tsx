import { useState, useLayoutEffect, useRef, useEffect, useMemo } from "react";
import { Segments } from "../../controls";
import type { Preset, AppContext } from "../../context";
import type * as Wire from "../../../../api/contracts";
import type { Activity } from "../../activity";
import { icon, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { editButton } from "../../space_kit";
import { button, copyChip, copyText, pathChip, pill } from "../../widgets";
import { hueOf, initialsOf, plural } from "../../words";
import { type TextView, TEXT_VIEWS, markAll, readingStats, renderLooseText } from "./loose_text";
import { canChange, editTarget, sourceLabel } from "./prompts_files";
export function samePrompt(a: Wire.PromptCatalogEntry, b: Wire.PromptCatalogEntry) {
  return (
    a.source === b.source &&
    a.name === b.name &&
    a.path === b.path &&
    a.group === b.group &&
    a.description === b.description &&
    a.agent === b.agent &&
    a.directory === b.directory &&
    a.text === b.text
  );
}

const COPIED_MILLISECONDS = 1400;
const NAMED_SOURCES = new Set(["workspace", "user", "library"]);

// "team.updateDocs" reads as "Update docs"; the exact name stays available to copy.
export function titleOfPrompt(name: string) {
  const words = name
    .slice(name.lastIndexOf(".") + 1)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[-_\s]+/)
    .filter(Boolean);
  const text = words.map((word: string) => (word.length > 1 && /^[A-Z0-9]+$/.test(word) ? word : word.toLowerCase())).join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const promptFace = (prompt: Wire.PromptCatalogEntry, size: number) => (
  <span className="avatar" style={{ "--hue": hueOf(prompt.group ?? prompt.name), "--size": `${size}px` } as React.CSSProperties}>
    {initialsOf(titleOfPrompt(prompt.name))}
  </span>
);

// What the "Run a prompt" tool needs to pick up exactly this saved prompt, from exactly the file it was read from.
function runPreset(prompt: Wire.PromptCatalogEntry): Preset {
  const where: Preset = NAMED_SOURCES.has(prompt.source) ? { source: prompt.source } : { custom_path: prompt.path };
  return { context_name: prompt.name, ...where, ...(prompt.agent ? { agent: prompt.agent } : {}) };
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MILLISECONDS);
    return () => clearTimeout(timer);
  }, [copied]);
  return button({
    label: copied ? "Copied" : "Copy",
    glyph: copied ? "check" : "copy",
    title: "Copy the whole prompt",
    onclick: async () => setCopied(await copyText(text)),
  });
}

export function PromptReader({
  activity,
  tools,
  onBack,
  prompt,
  term,
}: {
  activity: Activity;
  tools: AppContext["tools"];
  onBack: () => void;
  prompt: Wire.PromptCatalogEntry;
  term: string;
}) {
  const [view, setView] = useState<TextView>("formatted");
  const holder = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLElement>(null);
  const track = () => {
    const scroll = holder.current!;
    const range = scroll.scrollHeight - scroll.clientHeight;
    progress.current!.style.transform = "scaleX(" + (range > 0 ? Math.min(scroll.scrollTop / range, 1) : 0) + ")";
  };
  useLayoutEffect(() => {
    const scroll = holder.current!;
    const hit = term ? scroll.querySelector("mark") : null;
    scroll.scrollTop = hit ? Math.max(0, hit.offsetTop - scroll.clientHeight / 3) : 0;
    track();
  }, [term, prompt.source, prompt.name, prompt.text, view]);
  const body = useMemo(
    () => (view === "plain" ? <pre className="prompt-plain">{markAll(prompt.text, term)}</pre> : renderLooseText(prompt.text, term)),
    [view, prompt.text, term],
  );
  const stats = readingStats(prompt.text);
  const head = (
    <header className="prompt-head">
      <button className="icon-btn prompt-back" type="button" title="Back to all prompts" aria-label="Back to all prompts" onClick={onBack}>
        {icon("back", 16)}
      </button>
      {promptFace(prompt, 46)}
      <div className="prompt-title">
        <span className="overline">
          {[sourceLabel(prompt.source), ...prompt.name.split(".").slice(0, -1), prompt.group].filter(Boolean).join(" · ")}
        </span>
        <h2>{titleOfPrompt(prompt.name)}</h2>
      </div>
      <div className="prompt-actions">
        {<CopyButton text={prompt.text} />}
        {canChange(prompt) &&
          agentButton(
            activity,
            filePlace(editTarget(prompt), { notes: [`The prompt on screen is “${prompt.name}”.`], ideas: ["Rewrite this prompt so that …"] }),
            { small: true },
          )}
        {canChange(prompt) && editButton(activity, editTarget(prompt))}
        {button({
          label: "Run this prompt",
          glyph: "play",
          tone: "primary",
          title: "Hand this prompt to an agent",
          onclick: () => tools.open("agents run-prompt", { preset: runPreset(prompt) }),
        })}
      </div>
    </header>
  );
  const meta = (
    <div className="prompt-meta">
      {[
        copyChip(prompt.name),
        <span className="dim">{`${plural(stats.words, "word")} · about ${stats.minutes} min to read`}</span>,
        prompt.agent && pill(`Written for ${prompt.agent}`, "accent"),
        prompt.directory && (
          <span className="fact" title="The folder this prompt is meant for">
            {icon("folder", 12)}
            {tildify(prompt.directory, state.boot.home)}
          </span>
        ),
        <span className="spacer" />,
        <Segments options={TEXT_VIEWS} chosen={view} onPick={setView} />,
      ].filter(child => !!child)}
    </div>
  );

  return (
    <article className="prompt-reader">
      {head}
      {prompt.description && <p className="prompt-blurb">{prompt.description}</p>}
      {meta}
      <div className="prompt-progress" aria-hidden="true">
        <i ref={progress} />
      </div>
      <div className="prompt-scroll" tabIndex={0} ref={holder} onScroll={track}>
        {body}
        <footer className="prompt-origin">
          <span>Kept in</span>
          {pathChip(prompt.path)}
        </footer>
      </div>
    </article>
  );
}
