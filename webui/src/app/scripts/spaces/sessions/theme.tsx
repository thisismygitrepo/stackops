import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ApiPath } from "../../../../api/contracts";
import { asError, HttpError, request, state } from "../../../../scripts/state";
import { icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import type { AppContext, Preset } from "../../context";
import { type Capture, capture, query, software } from "../../data";
import { type Close, confirmAction, showSheet } from "../../overlays";
import { olderServer } from "../../server_restart";
import { button, copyChip, emojiTile, sectionHead, skeleton } from "../../widgets";
import { friendlyText, titleOf } from "../../words";
import "../../../styles/terminal_theme.css";
import { failure, readFailure } from "./failure";

export interface ThemeProps {
  context: AppContext;
  preset: Preset;
  path: string;
  close: Close;
}

export function openTheme(context: AppContext, preset: Preset, path: string, View: React.ComponentType<ThemeProps>, label?: string) {
  return showSheet({ label: label ?? titleOf(state.nodes.get(path)!), className: "theme-sheet" }, close => (
    <View context={context} close={close} path={path} preset={preset} />
  ));
}

// The frame every look's sheet stands in: what the tool is, the sheet's own content, and a foot that holds Ask an agent and what the
// sheet itself puts there, which is the one button that applies the theme in hand.
export function ThemeSheet({
  context: { activity },
  path,
  lead,
  glyph,
  title,
  children,
  actions,
}: ThemeProps & { lead: string; glyph: string; title?: string; children: ReactNode; actions?: ReactNode }) {
  const node = state.nodes.get(path)!;
  return (
    <>
      <div className="sheet-body">
        <header className="tool-head">
          {emojiTile(node.icon || glyph, path, 56)}
          <div>
            <span className="overline">Sessions</span>
            <h1>{title ?? titleOf(node)}</h1>
            <p>{lead}</p>
          </div>
        </header>
        {children}
      </div>
      <div className="sheet-foot theme-foot">
        {agentButton(activity, { commands: [path] })}
        <span className="spacer" />
        {actions}
      </div>
    </>
  );
}

// The button in a sheet's foot that applies the theme in hand. `blocked` is why it cannot be applied here, when it cannot.
export function applyButton({ picked, inUse, blocked, working, onclick }: { picked: string; inUse: string[]; blocked?: string; working: boolean; onclick: () => void }) {
  const used = inUse.includes(picked);
  return button({
    label: picked ? (used ? `${picked} is in use` : `Apply ${picked}`) : "Apply",
    glyph: "check",
    tone: "primary",
    className: "theme-apply",
    title: blocked || (used ? "This one is in use already" : undefined),
    disabled: !picked || used || !!blocked || working,
    onclick,
  });
}

// What applying said, under the list it was picked from.
export function outcomeLine(outcome?: { tone: string; message: ReactNode }) {
  return (
    outcome && (
      <p className={`theme-outcome ${outcome.tone}`} role="status">
        {icon(outcome.tone === "good" ? "check" : "alert", 15)}
        <span>{outcome.message}</span>
      </p>
    )
  );
}

// Applies a theme by its name through the tool's own command. `question` is what to ask first where applying loses something, and
// `applied` reads the state again and gives the words to say once it is in place.
export function useApply({
  tokens,
  noun,
  question,
  applied,
}: {
  tokens: string[];
  noun: string;
  question: (name: string) => Parameters<typeof confirmAction>[0] | null;
  applied: (name: string) => Promise<ReactNode>;
}) {
  const [working, setWorking] = useState(false);
  const [outcome, setOutcome] = useState<{ tone: string; message: ReactNode }>();
  async function apply(name: string) {
    if (working || !name) return;
    setWorking(true);
    try {
      const ask = question(name);
      if (ask && !(await confirmAction(ask))) return;
      setOutcome(undefined);
      const answer = await capture<{ applied: boolean }>([...tokens, `--theme=${name}`, "--json"]);
      if (!answer.json?.applied) throw new Error(lastLine(answer) || `The command ended without saying that the ${noun} is in place.`);
      setOutcome({ tone: "good", message: await applied(name) });
    } catch (cause) {
      setOutcome({ tone: "bad", message: `${name} was not set. ${friendlyText(asError(cause).message)}` });
    } finally {
      setWorking(false);
    }
  }
  return { apply, working, outcome };
}

export function runPicker({ context, close, path }: ThemeProps, task: { title: string; emoji?: string; arguments: string[]; wide?: boolean }) {
  close();
  void context.activity
    .start({ ...task, emoji: task.emoji ?? state.nodes.get(path)?.icon ?? "🎨", interactive: true, reveal: true })
    .catch((error: Error) => toast(error.message));
}

export function useThemeState<T>(address: ApiPath<"GET">) {
  const [found, setFound] = useState<T>();
  const [error, setError] = useState<Error>();
  const pending = useRef<AbortController>(null);
  const load = useCallback(
    async (quiet?: boolean) => {
      if (!pending.current) return;
      pending.current.abort();
      const { signal } = (pending.current = new AbortController());
      setError(undefined);
      try {
        const data = await request<T>("GET", address, undefined, signal);
        if (!signal.aborted) {
          setFound(data);
          return data;
        }
      } catch (cause) {
        if (!signal.aborted && !quiet) {
          setFound(undefined);
          setError(asError(cause));
        }
      }
    },
    [address],
  );
  useEffect(() => {
    pending.current = new AbortController();
    void load();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [load]);
  const placeholder = error
    ? failure({
        title: "This could not be read",
        body: error instanceof HttpError && error.status === 404 ? olderServer() : readFailure(error, "how this stands on this machine").body,
        detail: error instanceof HttpError && error.status === 404 ? "" : readFailure(error, "how this stands on this machine").detail,
        retry: () => void load(),
      })
    : !found && skeleton(3, "row");
  return { found, setFound, error, load, placeholder };
}

export function GetIt({
  app,
  label,
  address,
  externalLabel,
}: {
  app: string;
  label: string;
  address: string;
  externalLabel?: string;
}) {
  const [available, setAvailable] = useState<boolean>();
  useEffect(() => {
    let current = true;
    if (app)
      void software()
        .then(
          catalog => catalog.apps.some(item => item.name === app),
          () => false,
        )
        .then(value => {
          if (current) setAvailable(value);
        });
    return () => {
      current = false;
    };
  }, [app]);
  return (
    <div className="theme-get">
      {app && available === undefined ? (
        <div className="skeleton" />
      ) : available ? (
        <a className="btn primary" href={`#/apps/${encodeURIComponent(app)}`} title="Opens it in Apps, where one click installs it">
          {icon("download", 16)}
          <span>{label}</span>
        </a>
      ) : (
        <a className="btn" href={address} target="_blank" rel="noopener noreferrer">
          {icon("external", 16)}
          <span>{externalLabel ?? label}</span>
        </a>
      )}
    </div>
  );
}

export const lastLine = (answer: Capture) =>
  (answer.notes || answer.text)
    .split("\n")
    .filter(line => line.trim() !== "")
    .at(-1) ?? "";

// The names the tool's own command lists. `wanted` is false while there is nothing to ask the command yet, such as a program that is not installed.
export function useThemeNames(tokens: string[], noun: string, wanted: boolean) {
  const [names, setNames] = useState<string[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    setError("");
    void query<{ themes: string[] }>([...tokens, "--list", "--json"], attempt > 0)
      .then(answer => {
        if (!active) return;
        if (!Array.isArray(answer.json?.themes)) throw new Error(lastLine(answer) || `The command printed no ${noun}s.`);
        setNames(answer.json.themes);
      })
      .catch(cause => {
        if (active) setError(friendlyText(asError(cause).message));
      });
    return () => {
      active = false;
    };
  }, [tokens, noun, attempt, wanted]);
  const placeholder = error
    ? failure({ title: `The ${noun}s could not be listed`, body: "The command that lists them did not give a list.", detail: error, retry: () => setAttempt(n => n + 1) })
    : !names && skeleton(1, "row");
  return { names, placeholder };
}

// The other way to choose: the tool's own picker, which shows each theme in a real terminal. It is offered second, under the list, with
// the command to run it anywhere and a button that runs it in the activity panel. `blocked` is why it cannot start, when it cannot.
export function TerminalWay({
  lead,
  command,
  label = "Open the picker here",
  blocked,
  hint,
  extra,
  onStart,
}: {
  lead: ReactNode;
  command: string;
  label?: string;
  blocked: string;
  hint?: ReactNode;
  extra?: ReactNode;
  onStart: () => void;
}) {
  return (
    <section className="theme-section theme-way">
      {sectionHead("Or choose in your own terminal")}
      <p>{lead}</p>
      {!blocked && <div className="theme-way-command">{copyChip(command)}</div>}
      <div className="theme-way-run">
        {button({ label, glyph: "terminal", disabled: !!blocked, title: blocked || "Runs the picker in the activity panel of this app", onclick: onStart })}
        {extra}
      </div>
      {blocked ? (
        <p className="theme-reason">
          {icon("alert", 15)}
          <span>{blocked}</span>
        </p>
      ) : (
        hint && <p className="theme-hint">{hint}</p>
      )}
    </section>
  );
}
