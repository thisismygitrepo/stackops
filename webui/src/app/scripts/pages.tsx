import { Component, lazy, Suspense, type ReactNode } from "react";
import type { SpaceId } from "./context";

import type { PageProps } from "./Panel";
import { button, pageLoading, problemNotice } from "./widgets";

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

// A page that threw while drawing itself. Going to another address clears it, as does Try again; Reload is for the case where the app's own
// files changed under an open tab.
class PageError extends Component<{ address: string; children: ReactNode }> {
  state = { message: "" };
  static getDerivedStateFromError(error: Error) {
    return { message: error.message || String(error) };
  }
  componentDidUpdate(previous: { address: string }) {
    if (previous.address !== this.props.address && this.state.message) this.setState({ message: "" });
  }
  render() {
    if (!this.state.message) return this.props.children;
    return (
      <section className="view">
        {problemNotice({
          title: "This page could not be shown",
          error: this.state.message,
          retry: () => this.setState({ message: "" }),
          action: button({ label: "Reload", small: true, title: "Loads the app again from the server", onclick: () => location.reload() }),
        })}
      </section>
    );
  }
}

export function Page({ space, context, rest }: PageProps & { space: SpaceId }) {
  const Current = pages[space];
  return (
    <PageError key={space} address={[space, ...rest].join("/")}>
      <Suspense fallback={<section className="view">{pageLoading}</section>}>
        <Current context={context} rest={rest} />
      </Suspense>
    </PageError>
  );
}
