import { Component, lazy, Suspense, type ReactNode } from "react";
import type { SpaceId } from "./context";

import type { PageProps } from "./Panel";

const pages = {
  home: lazy(() => import("./spaces/home").then(m => ({ default: m.Home }))),
  scripts: lazy(() => import("./spaces/scripts").then(m => ({ default: m.Scripts }))),
  apps: lazy(() => import("./spaces/apps").then(m => ({ default: m.Apps }))),
  data: lazy(() => import("./spaces/data").then(m => ({ default: m.Data }))),
  dotfiles: lazy(() => import("./spaces/dotfiles").then(m => ({ default: m.Dotfiles }))),
  vault: lazy(() => import("./spaces/vault").then(m => ({ default: m.Vault }))),
  projects: lazy(() => import("./spaces/projects").then(m => ({ default: m.Projects }))),
  sessions: lazy(() => import("./spaces/sessions").then(m => ({ default: m.Sessions }))),
  agents: lazy(() => import("./spaces/agents").then(m => ({ default: m.Agents }))),
  network: lazy(() => import("./spaces/network").then(m => ({ default: m.Network }))),
  machine: lazy(() => import("./spaces/machine").then(m => ({ default: m.Machine }))),
  security: lazy(() => import("./spaces/security").then(m => ({ default: m.Security }))),
  tools: lazy(() => import("./spaces/toolbox").then(m => ({ default: m.Toolbox }))),
} satisfies Record<SpaceId, React.ComponentType<PageProps>>;

class PageError extends Component<{children: ReactNode}> {
  state = { message: "" };
  static getDerivedStateFromError(error: Error) {
    return { message: error.message };
  }
  render() {
    if (!this.state.message) return this.props.children;
    return <section role="alert" className="notice bad">
      <h3>Couldn’t open this page</h3><p>{this.state.message}</p>
      <button type="button" className="btn primary" onClick={() => location.reload()}>Reload</button>
    </section>;
  }
}

export function Page({ space, context, rest }: PageProps & { space: SpaceId }) {
  const Current = pages[space];
  return <PageError key={space}>
    <Suspense fallback={<section className="view" role="status" aria-label="Loading"><div className="skeleton card" /></section>}>
      <Current context={context} rest={rest} />
    </Suspense>
  </PageError>;
}
