import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { icon } from "../../scripts/dom";
import { button } from "./widgets";
import { Popover, type PopoverOptions } from "./popover";

type Options = { label: string; size?: string; wide?: boolean; className?: string; canDismiss?: () => boolean; holdsWork?: () => boolean };
type Layer = {
  id: number;
  kind: "sheet" | "dialog" | "popover";
  options: Options;
  content: ReactNode;
  close: () => void;
  dismiss: () => void;
  closing?: boolean;
};
let nextId = 0;
let stack: Layer[] = [];
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function replace(layers: Layer[]) {
  stack = layers;
  listeners.forEach(listener => listener());
}

export const hasModal = () => stack.some(layer => !layer.closing && layer.kind !== "popover");
export const hasUnsavedWork = () => stack.some(layer => !layer.closing && layer.options.holdsWork?.());

export function closeAll() {
  for (const layer of [...stack].reverse()) if (!layer.closing && !layer.options.holdsWork?.()) layer.close();
}

function Modal({ layer, covered }: { layer: Layer; covered: boolean }) {
  const { kind, options, closing, content, dismiss } = layer;
  const sheet = kind === "sheet";
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current!.firstElementChild as HTMLElement;
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
  }, []);
  const props = { role: "dialog", "aria-label": options.label, "aria-modal": true, tabIndex: -1 };
  return (
    <div
      ref={ref}
      className={"backdrop " + (sheet ? "side" : "center") + (closing ? " closing" : "")}
      inert={closing || covered}
      onPointerDown={event => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      {sheet ? (
        <aside {...props} className={"sheet" + (options.wide ? " wide" : "") + (options.className ? " " + options.className : "")}>
          <button className="icon-btn sheet-close" type="button" title="Close" aria-label="Close" onClick={dismiss}>
            {icon("close")}
          </button>
          {content}
        </aside>
      ) : (
        <div {...props} className={"dialog " + (options.size ?? "")}>
          <div className="dialog-body">{content}</div>
        </div>
      )}
    </div>
  );
}

export function Layers() {
  const layers = useSyncExternalStore(subscribe, () => stack);
  const active = layers.findLast(layer => !layer.closing && layer.kind !== "popover");
  const modal = !!active;
  useLayoutEffect(() => {
    const app = document.getElementById("app")!;
    app.inert = modal;
    return () => {
      app.inert = false;
    };
  }, [modal]);
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const top = stack.findLast(layer => !layer.closing);
      if (!top) return;
      event.preventDefault();
      top.dismiss();
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, []);
  return createPortal(
    layers.map(layer => (layer.kind === "popover" ? layer.content : <Modal key={layer.id} layer={layer} covered={active !== layer} />)),
    document.body,
  );
}

export type Close<T = void> = (value?: T) => void;
type Render<T> = (close: Close<T>, dismiss: () => void) => ReactNode;

function show<T>(kind: "sheet" | "dialog", options: Options, render: Render<T>) {
  const { promise, resolve } = Promise.withResolvers<T | undefined>();
  for (const layer of stack) if (layer.kind === "popover") layer.close();
  const previous = document.activeElement;
  const id = nextId++;
  const close: Close<T> = value => {
    if (!stack.some(layer => layer.id === id && !layer.closing)) return;
    replace(stack.map(layer => (layer.id === id ? { ...layer, closing: true } : layer)));
    window.setTimeout(() => replace(stack.filter(layer => layer.id !== id)), 220);
    window.setTimeout(() => {
      const focused = document.activeElement;
      if (previous instanceof HTMLElement && previous.isConnected && (focused === document.body || focused?.closest(".backdrop.closing"))) {
        previous.focus({ preventScroll: true });
      }
      resolve(value);
    });
  };
  const dismiss = () => {
    if (!options.canDismiss || options.canDismiss()) close();
  };
  const content = render(close, dismiss);
  replace([...stack, { id, kind, options, close, dismiss, content }]);
  return promise;
}

export function showSheet<T = void>(options: Options, render: Render<T>) {
  return show("sheet", options, render);
}
export function showDialog<T = void>(options: Options, render: Render<T>) {
  return show("dialog", options, render);
}

type Question = { title: string; body: string };
type AskMaker = (question: Question) => ReactNode;
let askMaker: AskMaker = () => null;
export const setQuestionAsk = (maker: AskMaker) => {
  askMaker = maker;
};
export const questionAsk = (question: Question) => askMaker(question);

// A question with two answers. Enter gives the answer that holds the focus: the confirming one, or Cancel when confirming cannot be undone
// (`tone: "danger"`).
export async function confirmAction({
  title,
  body,
  confirm,
  tone = "primary",
  ask = askMaker({ title, body }),
}: Question & { confirm: string; tone?: string; ask?: ReactNode }) {
  return (
    (await showDialog<boolean>({ label: title, size: "small" }, close => (
      <>
        <h2>{title}</h2>
        <p>{body}</p>
        <div className="dialog-actions">
          {ask}
          {button({ label: "Cancel", autoFocus: tone === "danger", onclick: () => close(false) })}
          {button({ label: confirm, tone, autoFocus: tone !== "danger", onclick: () => close(true) })}
        </div>
      </>
    ))) === true
  );
}

export function openPopover(anchor: HTMLElement, content: ReactNode, options?: PopoverOptions) {
  const id = nextId++;
  function close() {
    if (!stack.some(layer => layer.id === id)) return;
    replace(stack.filter(layer => layer.id !== id));
    options?.onClose?.();
  }
  replace([
    ...stack,
    {
      id,
      kind: "popover",
      close,
      dismiss: close,
      options: { label: "" },
      content: (
        <Popover key={id} anchor={anchor} align={options?.align} close={close}>
          {content}
        </Popover>
      ),
    },
  ]);
  return { close };
}
