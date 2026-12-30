import type { ReactNode } from "react";
import { useLivePanel, type LiveHooks, type LiveOptions } from "./live_panel";

type Props<T> = {
  options: LiveOptions;
  count: (data: T, hooks: LiveHooks) => string;
  children: (data: T, hooks: LiveHooks) => ReactNode;
  busy?: boolean;
};

export function LiveCommand<T extends object>({ options, count, children, busy }: Props<T>) {
  const panel = useLivePanel<T>({
    ...options,
    busy,
    children,
    render(data, hooks) {
      hooks.setCount(count(data, hooks));
      return null;
    },
  });
  return panel.view;
}
