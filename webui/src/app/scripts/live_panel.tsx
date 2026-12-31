import { useCallback, useEffect, useEffectEvent, useReducer, useRef, useState, type ReactNode } from "react";
import { asError } from "../../scripts/state";
import { icon } from "../../scripts/dom";
import { Search, Segments } from "./controls";
import { HIDDEN_FLAGS } from "./catalog";
import { commandDetail, formDetail, query, type FormSpec } from "./data";
import { configureForm } from "./form_model";
import { FriendlyForm } from "./friendly_form";
import { useStale } from "./hooks";
import { recall, remember } from "./memory";
import { openPopover } from "./overlays";
import { button, iconButton, problemNotice, skeleton } from "./widgets";
import { humanize } from "./words";

const RELOAD_DELAY_MILLISECONDS = 350;
type Controls = { setCount: (text: string) => void; reload: () => void };
type PanelHooks = Controls & { fresh: boolean };
export type LiveHooks = PanelHooks & { options: ReadonlyMap<string, string> };
type PanelOptions = {
  title: string;
  actions?: ReactNode;
  explain?: (error: Error, hooks: Controls) => ReactNode;
  onFail?: () => void;
  skeletonShape?: string;
  lasting?: boolean;
  className?: string;
  busy?: boolean;
  count?: string;
};
type Panel<T> = PanelOptions & {
  load: (fresh: boolean) => Promise<T>;
  render: (data: T, hooks: PanelHooks) => ReactNode;
  children?: (data: T, hooks: PanelHooks) => ReactNode;
};
export type LiveOptions = PanelOptions & {
  path: string;
  extra?: string[] | (() => string[]);
  locked?: string[];
  surface?: Record<string, string>;
  tunable?: boolean;
};
type Live<T> = LiveOptions & { children?: (data: T, hooks: LiveHooks) => ReactNode; render: (data: T, hooks: LiveHooks) => ReactNode };

export function usePanel<T>({
  title,
  load,
  render,
  children,
  explain,
  onFail,
  actions,
  skeletonShape = "row",
  lasting,
  className,
  busy,
  count: caption,
}: Panel<T>) {
  const [content, setContent] = useState<{ node: ReactNode } | { data: T; hooks: PanelHooks }>();
  const [count, setCount] = useState("");
  const [loading, setLoading] = useState(true);
  const ticket = useRef(0);
  const run = useEffectEvent(async (fresh: boolean) => {
    const mine = ++ticket.current;
    setLoading(true);
    const controls = { setCount, reload };
    try {
      const data = await load(fresh);
      if (mine !== ticket.current) return;
      const hooks = { ...controls, fresh };
      const node = render(data, hooks);
      setContent(children ? { data, hooks } : { node });
    } catch (cause) {
      if (mine !== ticket.current) return;
      const error = asError(cause);
      const explained = explain?.(error, controls);
      setCount("");
      if (!explained) onFail?.();
      setContent({ node: explained ?? problemNotice({ error, retry: reload }) });
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  });
  const [request, schedule] = useState({ fresh: false });
  const refresh = useCallback((fresh = false) => {
    schedule({ fresh });
  }, []);
  const reload = useCallback(() => refresh(true), [refresh]);
  useStale(() => {
    if (!lasting) refresh();
  });
  useEffect(() => {
    void run(request.fresh);
    return () => {
      ticket.current++;
    };
  }, [request]);
  const view = (
    <section className={["panel", className, (loading || busy) && "loading"].filter(Boolean).join(" ")}>
      <header className="panel-head">
        <h2>{title}</h2>
        <span className="count">{caption ?? count}</span>
        <span className="spacer" />
        {actions}
        {iconButton("refresh", "Refresh " + title.toLowerCase(), reload)}
      </header>
      <div className="panel-body">
        {!content ? (
          // Cards arrive side by side, so their stand-ins are side by side too.
          skeletonShape === "card" ? (
            <div className="card-grid">{skeleton(3, "card")}</div>
          ) : (
            skeleton(3, skeletonShape)
          )
        ) : "node" in content ? (
          content.node
        ) : (
          children?.(content.data, content.hooks)
        )}
      </div>
    </section>
  );
  return { view, refresh, reload };
}

type Form = ReturnType<typeof configureForm>;
function Tuning({
  title,
  form,
  reset,
  subscribe,
}: {
  title: string;
  form: Form;
  reset: () => void;
  subscribe: (listener: () => void) => () => void;
}) {
  const [, draw] = useReducer(n => n + 1, 0);
  useEffect(() => subscribe(draw), [subscribe]);
  return (
    <div className="tune-panel">
      <div className="tune-head">
        <h3>{title} options</h3>
        {form.count > 0 && button({ label: "Reset", small: true, tone: "ghost", onclick: reset })}
      </div>
      {form.count > 0 ? (
        <div className="form">
          <FriendlyForm form={form} />
        </div>
      ) : (
        <p className="dim">There is nothing to adjust for this view.</p>
      )}
    </div>
  );
}

export function useLivePanel<T>({
  title,
  path,
  extra = [],
  locked = [],
  surface = {},
  render,
  children,
  actions,
  tunable = true,
  ...props
}: Live<T>) {
  const memoryId = path + "|" + title;
  const [values] = useState(() => (tunable ? recall(memoryId) : new Map<string, string>()));
  const [fields, setFields] = useState<FormSpec[]>([]);
  const [form, setForm] = useState<Form>();
  const [, draw] = useReducer(n => n + 1, 0);
  const pending = useRef<Promise<Form> | null>(null);
  const timer = useRef<number>(undefined);
  const listeners = useRef(new Set<() => void>());
  const surfaced = Object.keys(surface);
  const inHead = () => new Map([...values].filter(([name]) => surfaced.includes(name)));
  function changed(current: Form) {
    remember(memoryId, new Map([...current.filled(), ...inHead()]));
    draw();
    listeners.current.forEach(refresh => refresh());
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => panel.refresh(), RELOAD_DELAY_MILLISECONDS);
  }
  function buildForm() {
    pending.current ??= formDetail(path)
      .then(({ parameters }) => {
        const specs = parameters ?? [];
        const current = configureForm({
          parameters: specs,
          values,
          essentials: null,
          locked: [...locked, ...surfaced],
          onChange: () => changed(current),
        });
        const offered = new Map([...current.filled(), ...inHead()]);
        for (const name of values.keys()) if (!offered.has(name)) values.delete(name);
        setForm(current);
        setFields(specs.filter(spec => surfaced.includes(spec.name)));
        return current;
      })
      .catch((error: unknown) => {
        pending.current = null;
        throw error;
      });
    return pending.current;
  }
  // A command that takes nothing a person could set here has no Options button: it would open on an empty box.
  const [bare, setBare] = useState(false);
  useEffect(() => {
    if (!tunable || surfaced.length) return;
    let current = true;
    commandDetail(path).then(
      ({ parameters }) => {
        const open = (parameters ?? []).filter(spec => !spec.flags.some(flag => HIDDEN_FLAGS.has(flag)) && !locked.includes(spec.name));
        if (current) setBare(open.length === 0);
      },
      () => {},
    );
    return () => {
      current = false;
    };
  }, [path, tunable]);
  const popup = useRef<ReturnType<typeof openPopover>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      popup.current?.close();
    },
    [],
  );
  async function tune(anchor: HTMLButtonElement) {
    const current = form ?? (await buildForm());
    if (!anchor.isConnected || anchor.classList.contains("open")) return;
    popup.current = openPopover(
      anchor,
      <Tuning
        title={title}
        form={current}
        reset={() => current.reset(inHead())}
        subscribe={listener => {
          listeners.current.add(listener);
          return () => {
            listeners.current.delete(listener);
          };
        }}
      />,
    );
  }
  const size = form?.filled().size;
  const controls = (
    <>
      {form && fields.length > 0 && (
        <div className="panel-quick">
          {fields.map(spec => {
            const caption = surface[spec.name];
            const value = values.get(spec.name);
            function write(next: string) {
              if (next) values.set(spec.name, next);
              else values.delete(spec.name);
              changed(form!);
            }
            if (spec.control === "switch")
              return (
                <button
                  key={spec.name}
                  className="mini-toggle"
                  type="button"
                  role="switch"
                  title={caption}
                  aria-checked={Boolean(value)}
                  onClick={() => write(value ? "" : "on")}
                >
                  <i className="switch" />
                  <span>{caption}</span>
                </button>
              );
            if (spec.control === "choice")
              return (
                <Segments
                  key={spec.name}
                  options={spec.choices.map(choice => [choice, humanize(choice)])}
                  chosen={value ?? spec.default}
                  onPick={choice => write(choice === spec.default ? "" : choice)}
                />
              );
            return <Search key={spec.name} label={caption} text={value ?? ""} change={write} />;
          })}
        </div>
      )}
      {actions}
      {tunable && !bare && (!surfaced.length || form?.count !== 0) && (
        <button className="btn small ghost tune" type="button" title="Change what this shows" onClick={event => tune(event.currentTarget)}>
          {icon("sliders", 14)}
          <span>Options</span>
          {!!size && <b>{size}</b>}
        </button>
      )}
    </>
  );
  const panel = usePanel({
    ...props,
    title,
    actions: controls,
    children: children ? (data: T, hooks) => children(data, { ...hooks, options: values }) : undefined,
    load: async fresh => {
      const current = form ?? (values.size || surfaced.length ? await buildForm() : undefined);
      const tokens = current?.collect().tokens ?? [];
      const result = await query<T>([...path.split(" "), ...(typeof extra === "function" ? extra() : extra), ...tokens], fresh);
      if (result.json === undefined) throw new Error(result.text || "Nothing came back to show.");
      return result.json;
    },
    render: (data, hooks) => render(data, { ...hooks, options: values }),
  });
  return panel;
}
