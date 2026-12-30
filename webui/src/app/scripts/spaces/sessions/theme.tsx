import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ApiPath } from "../../../../api/contracts";
import { asError, HttpError, request, state } from "../../../../scripts/state";
import { icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import type { AppContext, Preset } from "../../context";
import { type Capture, query, software } from "../../data";
import { type Close, showSheet } from "../../overlays";
import { olderServer } from "../../server_restart";
import { button, copyChip, emojiTile, notice, sectionHead, skeleton } from "../../widgets";
import { friendlyText, titleOf, trailOf } from "../../words";

export interface ThemeProps {
  context: AppContext;
  preset: Preset;
  path: string;
  close: Close;
}

export function openTheme(
  context: AppContext,
  preset: Preset,
  path: string,
  View: React.ComponentType<ThemeProps>,
  options?: { label: string; className: string },
) {
  return showSheet(options ?? { label: titleOf(state.nodes.get(path)!) }, close => (
    <View context={context} close={close} path={path} preset={preset} />
  ));
}

export function ThemeSheet({
  context: { activity, tools },
  path,
  close,
  preset,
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
            <span className="overline">{trailOf(node) || "StackOps"}</span>
            <h1>{title ?? titleOf(node)}</h1>
            <p>{lead}</p>
          </div>
        </header>
        {children}
      </div>
      <div className="sheet-foot">
        {agentButton(activity, { commands: [path] })}
        {button({
          label: "All options",
          glyph: "sliders",
          tone: "ghost",
          title: "This tool's own form, with every option the command has",
          onclick() {
            close();
            void tools.open(path, { preset, plain: true });
          },
        })}
        {actions}
      </div>
    </>
  );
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
    ? notice({
        glyph: "alert",
        tone: "bad",
        title: "This didn't load",
        body: error instanceof HttpError && error.status === 404 ? olderServer() : error.message,
        action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => load() }),
      })
    : !found && skeleton(3, "row");
  return { found, setFound, error, load, placeholder };
}

export function GetIt({
  prefix,
  app,
  label,
  address,
  externalLabel,
}: {
  prefix: string;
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
    <div className={prefix}>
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

export function useThemeNames(tokens: string[], noun: string) {
  const [names, setNames] = useState<string[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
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
  }, [tokens, noun, attempt]);
  const placeholder = error
    ? notice({
        glyph: "alert",
        tone: "bad",
        title: `The ${noun}s could not be listed`,
        body: error,
        action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => setAttempt(n => n + 1) }),
      })
    : !names && skeleton(1, "row");
  return { names, placeholder };
}

export function PickerSection({
  prefix,
  lead,
  command,
  label,
  blocked,
  hint,
  extra,
  onStart,
}: {
  prefix: string;
  lead: string;
  command: string;
  label: string;
  blocked: string;
  hint: string;
  extra?: ReactNode;
  onStart: () => void;
}) {
  return (
    <section className={`${prefix}-section`}>
      {sectionHead("Choose in a terminal")}
      <p>{lead}</p>
      {!blocked && (
        <div className={`${prefix}-command`}>
          <span>Run this in a terminal</span>
          {copyChip(command)}
        </div>
      )}
      <div className={`${prefix}-run`}>
        {button({
          label,
          glyph: "terminal",
          tone: "primary",
          disabled: !!blocked,
          title: blocked || "Runs the picker in the activity panel of this app",
          onclick: onStart,
        })}
        {extra}
      </div>
      {blocked ? (
        <p className={`${prefix}-reason`}>
          {icon("alert", 15)}
          <span>{blocked}</span>
        </p>
      ) : (
        <p className={`${prefix}-hint`}>{hint}</p>
      )}
    </section>
  );
}
