import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast, Toasts } from "../../scripts/dom";
import { state } from "../../scripts/state";
import { createActivity, ActivityPanel } from "./activity";
import { agentButton } from "./agent_ask";
import { PLACES } from "./agent_places";
import { SPACES } from "./catalog";
import type { AppContext, Guides } from "./context";
import { createGuides, partLoaders } from "./features";
import { Effects, installPointerEffects } from "./motion";
import { closeAll, Layers, setQuestionAsk } from "./overlays";
import { Page } from "./pages";
import { Rail, Topbar } from "./shell";

function route() {
  let parts: string[];
  try {
    parts = location.hash.slice(1).split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    parts = [];
  }
  const space = SPACES.find(candidate => candidate.id === parts[0]) ?? SPACES[0];
  return { space, rest: parts.slice(1) };
}

export function createContext(): AppContext {
  const activity = createActivity();
  setQuestionAsk(({ title, body }) =>
    agentButton(
      activity,
      () => ({
        title: title.replace(/\?$/, ""),
        ideas: ["Explain what this would do before I decide"],
        notes: [...(location.hash.startsWith("#/vault") ? PLACES.vault.notes : []), `The web UI is asking the person: ${title} ${body}`],
      }),
      { small: true },
    ),
  );

  const guides: Guides = {};
  const context: AppContext = {
    activity,
    tools: {
      async open(path, options) {
        const { createToolSheet } = await import("./tool_sheet");
        await createToolSheet({ activity, guides }).open(path, options);
      },
    },
    async openSearch(initial) {
      const { openSearch } = await import("./spotlight");
      openSearch(context, initial);
    },
  };
  Object.assign(guides, createGuides(context));
  if ("__stackopsCheck" in window) {
    Object.assign(window.__stackopsCheck as object, {
      async addresses() {
        const { inToolbox, toolboxHash } = await import("./tool_homes");
        const nodes = [...state.nodes.values()];
        return {
          home: state.boot.home,
          addresses: [
            ...SPACES.map(space => ({ kind: "page", address: space.hash })),
            ...SPACES.flatMap(space =>
              Object.keys(partLoaders(space.id)).map(part => ({ kind: "view", address: `#/${space.id}/${encodeURIComponent(part)}` })),
            ),
            ...nodes.filter(node => node.kind === "group" && inToolbox(node)).map(node => ({ kind: "collection", address: toolboxHash(node) })),
            ...nodes
              .filter(node => node.kind === "command" && Object.hasOwn(guides, node.path))
              .map(node => ({ kind: "tool", address: toolboxHash(node) })),
          ],
        };
      },
    });
  }
  return context;
}

export function App({ context }: { context: AppContext }) {
  const [{ space, rest }, navigate] = useState(route);
  const stage = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    document.body.classList.add("booted");
    const change = () => {
      closeAll();
      navigate(route());
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useLayoutEffect(() => {
    stage.current!.scrollTop = 0;
    const machine = state.boot.opened_from?.machine;
    document.title = `${space.title} · StackOps${machine ? " on " + machine : ""}`;
  }, [space, rest[0]]);

  useEffect(installPointerEffects, []);
  useEffect(() => {
    void context.activity.restore().catch((error: Error) => toast(error.message));
    function shortcut(event: KeyboardEvent) {
      const console = event.target instanceof Element && event.target.closest(".xterm");
      const typing = event.target instanceof Element && event.target.closest("input, select, textarea, [contenteditable]");
      if ((event.key.toLowerCase() === "k" && (event.metaKey || (event.ctrlKey && !console))) || (event.key === "/" && !typing && !console)) {
        event.preventDefault();
        context.openSearch();
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [context]);

  return (
    <>
      <div className="aurora" aria-hidden="true" />
      <div className="frame">
        <Rail active={space.id} />
        <div className="column">
          <Topbar context={context} />
          <main className="stage" ref={stage}>
            <Page space={space.id} rest={rest} context={context} />
          </main>
        </div>
      </div>
      <ActivityPanel activity={context.activity} />
      <Layers />
      <Toasts />
      <Effects />
    </>
  );
}
