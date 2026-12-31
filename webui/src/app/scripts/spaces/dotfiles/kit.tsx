import { Children, useRef, useEffect, useState } from "react";
import type { Activity } from "../../activity";
import type { ActivityTask } from "../../activity_console";
import { icon } from "../../../../scripts/dom";
import type { AppContext, Preset } from "../../context";
import { backLink } from "../../space_kit";
import { agentButton } from "../../agent_ask";
import { button } from "../../widgets";
import { DOTFILES_HASH } from "./words";

const PROMPT_WAIT_MILLISECONDS = 20000;
const PROMPT_POLL_MILLISECONDS = 120;
const REASON_LIMIT = 320;

// The head of a page of this space: the way back, the title, then Ask an agent and the button that reads the page again. `busy` holds the
// refresh back while the page is reading or a task of its own runs.
export function partHead({ title, lede, activity, path, onRefresh, busy }: { title: string; lede: string; activity: Activity; path: string; onRefresh(): void; busy: boolean }) {
  return (
    <header className="view-head">
      <div className="view-title">
        {backLink(DOTFILES_HASH, "Dotfiles")}
        <h1>{title}</h1>
        <p>{lede}</p>
      </div>
      <div className="view-actions">
        {agentButton(activity, { title, commands: [path] })}
        {button({ glyph: "refresh", title: "Read this again", "aria-label": "Refresh", onclick: onRefresh, disabled: busy })}
      </div>
    </header>
  );
}

export const stepTitle = (number: number, text: string) => (
  <h3 className="dotfiles-step-title">
    <b className="dotfiles-step">{String(number)}</b>
    {text}
  </h3>
);

export function PasswordBox({
  label,
  placeholder,
  value,
  shown,
  onInput,
  onEnter,
}: {
  label: string;
  placeholder: string;
  value: string;
  shown: boolean;
  onInput(text: string): void;
  onEnter?(): void;
}) {
  return (
    <label className="field">
      <span className="field-label">
        <span>{label}</span>
      </span>
      <input
        className="text-input"
        type={shown ? "text" : "password"}
        placeholder={placeholder}
        aria-label={label}
        autoComplete={onEnter ? "off" : "new-password"}
        spellCheck={false}
        autoCapitalize="off"
        value={value}
        onChange={e => onInput(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter") onEnter?.();
        }}
      />
    </label>
  );
}

export function Reveal({ shown, toggle }: { shown: boolean; toggle(value: boolean): void }) {
  return (
    <button className="mini-toggle" type="button" role="switch" aria-checked={shown} onClick={() => toggle(!shown)}>
      <i className="switch" />
      <span>Show what I type</span>
    </button>
  );
}

export function route(hash: string) {
  let pending: Preset | undefined;
  let active: ((preset: Preset) => void) | undefined;
  function open(_context: AppContext, { preset }: { preset: Preset }) {
    if (active && location.hash === hash) active({ ...preset });
    else {
      pending = preset;
      location.hash = hash;
    }
  }
  function usePreset() {
    const [preset, setPreset] = useState(pending);
    useEffect(() => {
      active = setPreset;
      if (pending) setPreset(pending);
      pending = undefined;
      return () => {
        active = undefined;
      };
    }, []);
    return preset;
  }
  return { open, usePreset };
}

export function useTask(activity: Activity) {
  const current = useRef<string>(null);
  const element = useRef<HTMLDivElement>(null);
  useEffect(
    () => () => {
      if (current.current) activity.reveal(current.current);
    },
    [activity],
  );
  function update(id: string | null) {
    if (id && !element.current) {
      activity.reveal(id);
      return;
    }
    current.current = id;
    element.current?.closest(".stage")?.scrollTo({ top: 0, behavior: "smooth" });
  }
  return { element, update };
}

const readConsole = (terminal: ActivityTask["terminal"]) => {
  if (!terminal) return "";
  const buffer = terminal.buffer.active;
  return Array.from({ length: buffer.length }, (_, index: number) => buffer.getLine(index)?.translateToString(true) ?? "")
    .join("\n")
    .trimEnd();
};

// Types the archive's password into a running task when the command asks for it, the way the person would in the Activity panel. A design
// choice: the commands take a password from a prompt, a file or an environment variable, and a task started from the page can be given
// neither a file that is safe to leave on disk nor a variable. The prompt reads with the terminal's echo off, so what is typed never shows
// in the console and is kept nowhere. It is typed once, only at the end of the output and only after the exact prompt, and not at all when
// the command warns that it could not switch the echo off. Resolves to "typed", or to why it was not: "unsafe", "unseen", "ended".
export function typeWhenAsked(task: ActivityTask, prompt: string, secret: string, signal: AbortSignal) {
  return new Promise<"ended" | "unsafe" | "typed" | "unseen" | "aborted">(resolve => {
    const started = Date.now();
    let over = false;
    task.done.then(() => (over = true));
    const look = () => {
      if (signal.aborted) return resolve("aborted");
      if (over) return resolve("ended");
      const text = task.terminal ? readConsole(task.terminal) : "";
      if (/may be echoed/i.test(text)) return resolve("unsafe");
      if (text.endsWith(prompt) && task.sendKeys?.(`${secret}\r`)) return resolve("typed");
      if (Date.now() - started > PROMPT_WAIT_MILLISECONDS) return resolve("unseen");
      setTimeout(look, PROMPT_POLL_MILLISECONDS);
    };
    look();
  });
}

// What a task said went wrong, from its console: what stands from its first "Error" line on, or its last line. The line the server closes
// every run with ("[exit 1 · 0.9s]") ends it.
export function reasonOf(task: ActivityTask) {
  if (!task.terminal) return "";
  const lines = readConsole(task.terminal)
    .split("\n")
    .map(line => line.replace(/[│╭╮╰╯─┃┏┓┗┛━]/g, "").trim())
    .filter(Boolean);
  const closing = lines.findIndex(line => /^\[(exit \d+|stopped|done) · /.test(line));
  const said = closing < 0 ? lines : lines.slice(0, closing);
  const error = said.findIndex(line => /^(❌ )?error(:|$)/i.test(line));
  const reason = (error < 0 ? said.slice(-1) : said.slice(/^error$/i.test(said[error]) ? error + 1 : error))
    .join(" ")
    .replace(/^(❌ )?error:\s*/i, "");
  return reason.length > REASON_LIMIT ? `${reason.slice(0, REASON_LIMIT)}…` : reason;
}

// A banner over a page for a task of its own: a spinner or a mark, what happened, and what can be done about it.
export function runBanner({
  tone,
  busy,
  title,
  text,
  extra,
  actions,
}: {
  tone: string;
  busy?: boolean;
  title: string;
  text?: string;
  extra?: React.ReactNode;
  actions: React.ReactNode[];
}) {
  return (
    <div className={`dotfiles-banner ${tone}`}>
      <span className="dotfiles-banner-mark">
        {busy ? <i className="ring" /> : icon(tone === "bad" ? "alert" : tone === "good" ? "check" : "info", 18)}
      </span>
      <div className="dotfiles-banner-text">
        <strong>{title}</strong>
        {text && <p>{text}</p>}
        {extra}
      </div>
      <div className="dotfiles-banner-actions">{Children.toArray(actions)}</div>
    </div>
  );
}
