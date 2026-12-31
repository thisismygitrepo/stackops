import "../../styles/home.css";
import { Activity, Suspense, lazy, useMemo, useSyncExternalStore } from "react";
import type { SetupState } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { markStale } from "../data";
import { explainButton } from "../explainer/open";
import { refreshButton } from "../space_kit";
import { greeting } from "../words";
import { CHECKS, HomeStatus, readHealth, useOverviewValue, type Health } from "./home_status";
import { assets, files, setup, useReading, type FileOverview, type Reading } from "./settings/model";
import { SettingsOverview } from "./settings/overview";
import { FILES, FILES_HASH, SETUP_HASH, STEPS, needsAttention, standingOf, stepsDone, tidyProblem } from "./settings/words";

type Concern = { id: string; tone: "warn" | "bad"; title: string; detail: string; href: string };

// What is wrong on this machine, each with the page that puts it right: a check that does not pass, and a settings file with a problem.
// A step of the guided setup that was never taken is not one of these, as nothing is wrong and an alert that stays for a step someone
// does not want would teach them to look past the list. Home does not call the machine "in order" over an unfinished setup either: the
// line under the greeting then says how many steps are left, and leads to them.
function concernsOf(health: Health | null | undefined, listing: Reading<FileOverview>): Concern[] {
  const found: Concern[] = [];
  if (health === null) found.push({ id: "checks", tone: "warn", title: "This machine's checks", detail: "They could not be read.", href: "#/machine" });
  for (const [key, title, href] of CHECKS) {
    const status = health?.[key];
    if (status && status.level !== "ready") found.push({ id: key, tone: status.level === "error" ? "bad" : "warn", title, detail: status.summary, href });
  }
  const { value, failure } = listing;
  if (failure && !value) found.push({ id: "files", tone: "warn", title: "Settings files", detail: "They could not be read.", href: FILES_HASH });
  for (const file of value?.files ?? []) {
    const check = value?.checks.get(file.id);
    const standing = standingOf(file, check);
    if (!needsAttention(standing)) continue;
    const said = check?.problem ? tidyProblem(check.problem, file.path) : "";
    found.push({ id: file.id, tone: standing.tone === "bad" ? "bad" : "warn", title: FILES[file.id].title, detail: said || standing.label, href: `${FILES_HASH}/${file.id}` });
  }
  return found;
}

// How many steps of the guided setup were never taken; none while the setup has not been read or cannot be.
function stepsLeft({ value }: Reading<SetupState>) {
  if (!value) return 0;
  const done = stepsDone(value);
  return STEPS.filter(step => done[step.id] === false).length;
}

function Standing({ concerns, checking, left }: { concerns: Concern[]; checking: boolean; left: number }) {
  if (concerns.length > 0) {
    const worst = concerns.some(concern => concern.tone === "bad") ? "bad" : "warn";
    return (
      <p className={`home-standing ${worst}`}>
        <Icon name="alert" size={17} />
        <strong>{concerns.length === 1 ? "1 thing needs a look" : `${concerns.length} things need a look`}</strong>
      </p>
    );
  }
  if (checking)
    return (
      <p className="home-standing">
        <i className="ring" />
        <span>Checking this machine…</span>
      </p>
    );
  if (left > 0)
    return (
      <p className="home-standing good">
        <Icon name="check" size={17} />
        <strong>Nothing is wrong.</strong>
        <span>
          The guided setup has {left} of {STEPS.length} steps left.
        </span>
        <a className="home-standing-link" href={SETUP_HASH}>
          <span>Continue the setup</span>
          <Icon name="arrow" size={13} />
        </a>
      </p>
    );
  return (
    <p className="home-standing good">
      <Icon name="check" size={17} />
      <strong>Everything is in order.</strong>
      <span>Your shell profile, SSH, backups and settings files all check out.</span>
    </p>
  );
}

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

// Reads everything Home shows again. The settings files are also checked again, not taken from the last check.
function readAgain() {
  markStale();
  for (const source of [files, setup, assets]) void source.reload();
}

function Overview({ context }: { context: AppContext }) {
  const { user, host, platform } = state.boot;
  const name = user.charAt(0).toUpperCase() + user.slice(1);
  const health = useOverviewValue(readHealth);
  const listing = useReading(files);
  const steps = useReading(setup);
  const packaged = useReading(assets);
  const explain = useMemo(() => explainButton("stackops", { label: "Map of StackOps" }), []);
  const ask = useMemo(() => agentButton(context.activity, PLACES.home), [context.activity]);
  const refresh = useMemo(() => refreshButton(readAgain), []);
  const concerns = concernsOf(health, listing);
  const unchecked = listing.value?.files.some(file => standingOf(file, listing.value?.checks.get(file.id)).id === "checking") ?? !listing.failure;
  const loading = listing.loading || steps.loading || packaged.loading;

  return (
    <div className="home space-part swap">
      <header className={`home-head${loading ? " loading" : ""}`}>
        <div className="home-greeting">
          <span className="overline">
            {host} · {platform}
          </span>
          <h1>
            {greeting()}, <em>{name}</em>
          </h1>
          <Standing concerns={concerns} checking={health === undefined || unchecked} left={stepsLeft(steps)} />
        </div>
        <div className="view-actions">
          {explain}
          {ask}
          {refresh}
        </div>
        {concerns.length > 0 && (
          <ul className="home-concerns">
            {concerns.map(concern => (
              <li key={concern.id}>
                <a href={concern.href} className={concern.tone}>
                  <Icon name="alert" size={15} />
                  <strong>{concern.title}</strong>
                  <span>{concern.detail}</span>
                  <Icon name="arrow" size={14} />
                </a>
              </li>
            ))}
          </ul>
        )}
      </header>
      <HomeStatus health={health} />
      <SettingsOverview tools={context.tools} listing={listing} steps={steps} packaged={packaged} />
    </div>
  );
}

export type PartProps = { context: AppContext; rest: string[] };

export function Home({ context, rest }: PartProps) {
  const visible = useSyncExternalStore(watchVisibility, () => !document.hidden);
  const key = rest[0];
  const Part = key && Object.hasOwn(parts, key) ? parts[key as keyof typeof parts] : null;

  return (
    <section className="view">
      <Activity mode={visible ? "visible" : "hidden"}>
        <Suspense fallback={<p className="boot-note">Loading settings…</p>}>{Part ? <Part context={context} rest={rest} /> : <Overview context={context} />}</Suspense>
      </Activity>
    </section>
  );
}
