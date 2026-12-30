import { Activity, Suspense, lazy, memo, useMemo, useSyncExternalStore } from "react";
import { Icon } from "../../../scripts/dom";
import { state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { explainButton } from "../explainer/open";
import { HeroOrbit } from "../hero_orbit";
import { greeting } from "../words";
import { HomeStatus } from "./home_status";
import { SettingsOverview } from "./settings/overview";

const Hero = memo(function Hero({ context }: { context: AppContext }) {
  const { user, host, platform } = state.boot;
  const name = user.charAt(0).toUpperCase() + user.slice(1);
  const explain = useMemo(() => explainButton("stackops"), []);
  const ask = useMemo(() => agentButton(context.activity, PLACES.home), [context.activity]);

  return (
    <header className="hero">
      <HeroOrbit />
      <span className="overline">
        {host} · {platform}
      </span>
      <h1>
        {greeting()}, <em>{name}</em>
      </h1>
      <p>Your machine, apps, projects, and agents — one click away.</p>
      <button className="hero-search" type="button" onClick={() => context.openSearch()}>
        <Icon name="search" size={20} />
        <span>What do you want to do?</span>
        <kbd>{navigator.platform.startsWith("Mac") ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      <div className="view-actions">
        {explain}
        {ask}
      </div>
    </header>
  );
});

const parts = {
  files: lazy(() => import("./settings/files")),
  assets: lazy(() => import("./settings/assets")),
  scripts: lazy(() => import("./settings/scripts")),
  setup: lazy(() => import("./settings/setup")),
};

function watchVisibility(update: () => void) {
  document.addEventListener("visibilitychange", update);
  return () => document.removeEventListener("visibilitychange", update);
}

export type PartProps = { context: AppContext; rest: string[] };

export function Home({ context, rest }: PartProps) {
  const visible = useSyncExternalStore(watchVisibility, () => !document.hidden);
  const key = rest[0];
  const Part = key && Object.hasOwn(parts, key) ? parts[key as keyof typeof parts] : null;

  return (
    <section className="view">
      <Activity mode={visible ? "visible" : "hidden"}>
        <Suspense fallback={<p className="boot-note">Loading settings…</p>}>
          {Part ? (
            <Part context={context} rest={rest} />
          ) : (
            <div className="home space-part swap">
              <Hero context={context} />
              <HomeStatus />
              <SettingsOverview tools={context.tools} />
            </div>
          )}
        </Suspense>
      </Activity>
    </section>
  );
}
