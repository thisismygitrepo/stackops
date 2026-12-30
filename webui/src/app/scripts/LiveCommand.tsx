import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createLivePanel, type LiveHooks, type LiveOptions } from "./live_panel";

type Props<T> = {
  options: LiveOptions;
  count: (data: T, hooks: LiveHooks) => string;
  children: (data: T, hooks: LiveHooks) => ReactNode;
  busy?: boolean;
};
type Result<T> = { data: T; hooks: LiveHooks; into: HTMLElement };

export function LiveCommand<T extends object>({ options, count, children, busy }: Props<T>) {
  const host = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<Result<T>>();
  useLayoutEffect(() => {
    const into = document.createElement("div");
    into.style.display = "contents";
    const panel = createLivePanel<T>({
      ...options,
      render(data, hooks) {
        if (typeof data === "string") throw new Error(data || "The command returned no details.");
        hooks.setCount(count(data, hooks));
        setResult({ data, hooks, into });
        return into;
      },
      explain(error, hooks) {
        setResult(undefined);
        return options.explain?.(error, hooks) ?? null;
      },
    });
    host.current!.append(panel.element);
    panel.ensure();
    return () => {
      panel.dispose();
      panel.element.remove();
    };
  }, [options, count]);
  useLayoutEffect(() => {
    if (busy !== undefined) host.current?.firstElementChild?.classList.toggle("loading", busy);
  }, [busy]);
  return <div ref={host} style={{ display: "contents" }}>
    {result && createPortal(children(result.data, result.hooks), result.into)}
  </div>;
}
