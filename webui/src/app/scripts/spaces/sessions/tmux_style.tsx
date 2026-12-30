import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ADDRESS, API, FRAMEWORK_GUIDE, GROUP, JOBS, JOB_IDS, PLACE_IDS, STATUS_PATH, blockersOf, placeName, short } from "./tmux_style/words";
import type * as W from "../../../../api/contracts";
import { HttpError, request, state } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import type { PageProps } from "../../Panel";
import "../../../styles/terminal_tmux.css";
import { icon } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { Combo } from "../../combo";
import { recall, remember } from "../../memory";
import { replay } from "../../motion";
import { backLink, editFile } from "../../space_kit";
import { button, notice, sectionHead, skeleton } from "../../widgets";
import { titleOf } from "../../words";
import { PresetButtons, JobCard } from "./tmux_style/cards";
import { useChanges, installWords } from "./tmux_style/changes";
import { OptionForm } from "./tmux_style/option";
import { standingRows } from "./tmux_style/standing";
import { olderServer } from "../../server_restart";
import { toolArrival } from "../arrival";
import { usePageRead } from "../read";

const MEMORY = "sessions tmux-style";
const RELOAD_HINT = " On, tmux reads its settings again straight after a change made on this page, so the terminal shows it at once.";
const { open, openAt, useArrival } = toolArrival(ADDRESS);
export { open };
export function openJob(command: string, { preset }: { preset: Preset }) {
  const job = JOB_IDS.find(key => JOBS[key] === command);
  openAt(`${ADDRESS}/${job}`, preset);
}

export function Page(props: PageProps) {
  const arrival = useArrival();
  return <Style {...props} key={arrival?.index} initial={arrival?.preset ?? {}} />;
}

function Style({ context, rest, initial }: PageProps & { initial: Preset }) {
  const [kept] = useState(() => recall(MEMORY));
  const [place, setPlace] = useState(() =>
    PLACE_IDS.includes(initial.location) ? initial.location : (PLACE_IDS.find(id => id === kept.get("location")) ?? ""),
  );
  const [reloadAfter, setReloadAfter] = useState(kept.get("reload") !== "off");
  const read = useCallback(
    (signal: AbortSignal) => request<W.TmuxStyleState>("GET", place ? `${API}?location=${encodeURIComponent(place)}` : API, undefined, signal),
    [place],
  );
  const { data: found, error, loading, load, refresh } = usePageRead(read);

  function keep(location: string, reload: boolean) {
    const values = new Map<string, string>();
    if (found && location !== found.default_location) values.set("location", location);
    if (!reload) values.set("reload", "off");
    remember(MEMORY, values);
    setPlace(location);
    setReloadAfter(reload);
  }

  return (
    <div className={loading ? "sessions-tmux loading" : "sessions-tmux"}>
      <header className="view-head">
        <div className="view-title">
          {backLink("#/sessions", "Sessions")}
          <h1>{titleOf(state.nodes.get(STATUS_PATH)!)}</h1>
          <p>How tmux looks, through the Oh My Tmux framework. What is in place on this machine, and the five things that change it.</p>
        </div>
        <div className="view-actions">
          {agentButton(context.activity, () => ({
            title: "tmux style",
            commands: [GROUP],
            files: found?.look.exists ? [{ label: "the tmux look", path: found.look.path }] : [],
            ideas: ["Make my tmux status bar show …"],
          }))}
          {button({
            label: "Check again",
            glyph: "refresh",
            className: "sessions-tmux-again",
            title: "Read what is in place once more",
            onclick: refresh,
          })}
        </div>
      </header>
      {error ? (
        notice({
          glyph: "alert",
          tone: "bad",
          title: "This didn't load",
          body: error instanceof HttpError && error.status === 404 ? olderServer() : error.message,
          action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }),
        })
      ) : !found || (place && found.location !== place && loading) ? (
        skeleton(4, "row")
      ) : !found.supported ? (
        notice({
          glyph: "terminal",
          title: "tmux styling is not for Windows itself",
          body: "tmux does not run on Windows itself, so there is nothing here to style. It does run inside WSL. Open StackOps there and this page works.",
        })
      ) : (
        <Settings
          key={found.location}
          context={context}
          found={found}
          initial={initial}
          reloadAfter={reloadAfter}
          keep={keep}
          reload={() => load(false)}
          spot={rest[0]}
        />
      )}
    </div>
  );
}

function Settings({
  context: { activity, tools },
  found,
  initial,
  spot,
  reloadAfter,
  keep,
  reload,
}: {
  context: AppContext;
  found: W.TmuxStyleState;
  initial: Preset;
  spot?: string;
  reloadAfter: boolean;
  keep: (location: string, reloadAfter: boolean) => void;
  reload: () => Promise<W.TmuxStyleState | undefined>;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const changes = useChanges(activity, found, reload, reloadAfter);
  const { busy, receipt } = changes;
  const blocked = blockersOf(found);
  const label = (location: string) => (location === found.default_location ? `Default: ${placeName(location)}` : placeName(location));
  const edit = () => editFile(activity, { title: "your tmux look", kind: "file", path: found.look.path });
  const openForm = (path: string) =>
    tools.open(path, { preset: found.location !== found.default_location ? { location: found.location } : {}, plain: true });
  useLayoutEffect(() => {
    if (!spot) return;
    const card = grid.current?.querySelector<HTMLElement>(`[data-job="${CSS.escape(spot)}"]`);
    if (!card) return;
    card.scrollIntoView({ block: "center" });
    replay(card, "spot");
    (
      card.querySelector<HTMLElement>(".suggested") ??
      card.querySelector<HTMLElement>(".sessions-tmux-job-body :is(button, input):enabled:not(.current)") ??
      card
    ).focus({
      preventScroll: true,
    });
  }, [spot]);

  const controls = {
    install: (
      <>
        {button({
          label: installWords(found).label,
          glyph: "download",
          tone: !found.framework.exists || !found.settings.leads_to_framework ? "primary" : "plain",
          disabled: busy || !!blocked.install,
          onclick: changes.install,
        })}
        {blocked.install && (
          <a className="link sessions-tmux-guide" href={FRAMEWORK_GUIDE} target="_blank" rel="noopener noreferrer">
            How Oh My Tmux says to install it there{icon("external", 12)}
          </a>
        )}
      </>
    ),
    look: found.look.stackops ? (
      <span className="sessions-tmux-done">Your look is the one StackOps ships, unchanged.</span>
    ) : (
      button({ label: "Use the StackOps look", glyph: "check", disabled: busy || !!blocked.look, onclick: changes.applyLook })
    ),
    colours: (
      <PresetButtons
        presets={found.presets}
        onPick={changes.applyPreset}
        current={found.look.preset}
        off={busy || !!blocked.colours}
        suggested={initial.which}
      />
    ),
    option: (
      <>
        <OptionForm options={found.options} initial={initial} off={busy || !!blocked.option} onSet={changes.setOption} onEdit={edit} />
        {found.look.exists &&
          button({
            label: "Open the file",
            glyph: "terminal",
            small: true,
            tone: "ghost",
            title: "Opens your look in a text editor inside the activity panel",
            onclick: edit,
          })}
      </>
    ),
    reload: (
      <>
        {button({ label: "Reload now", glyph: "refresh", disabled: busy || !!blocked.reload, onclick: changes.reloadNow })}
        <button
          className="toggle-row sessions-tmux-after"
          type="button"
          role="switch"
          aria-checked={reloadAfter}
          disabled={busy}
          onClick={() => keep(found.location, !reloadAfter)}
        >
          <span>
            <strong>Reload after each change.</strong>
            <span className="field-hint">{RELOAD_HINT}</span>
          </span>
          <i className="switch" />
        </button>
      </>
    ),
  };
  return (
    <>
      <div className="sessions-tmux-bar">
        <span className="sessions-tmux-bar-label">Where tmux keeps its settings</span>
        <Combo
          value={label(found.location)}
          label="Where tmux keeps its settings"
          glyph="folder"
          readOnly
          disabled={busy}
          suggest={() =>
            [...found.places]
              .sort((left, right) => Number(right.location === found.default_location) - Number(left.location === found.default_location))
              .map(({ location, path }) => ({ value: label(location), hint: short(path), location }))
          }
          onPick={({ location }) => {
            if (location !== found.location) keep(location, reloadAfter);
          }}
        />
        <span className="dim">Everything below reads and changes this place.</span>
      </div>
      <section className="sessions-tmux-standing">
        {sectionHead("What is in place")}
        <ul className="sessions-tmux-rows">{standingRows(found)}</ul>
      </section>
      <section className="block">
        {sectionHead("Change it")}
        <div ref={grid} className="sessions-tmux-jobs">
          {JOB_IDS.map(job => (
            <JobCard key={job} job={job} openForm={openForm} reason={blocked[job]} receipt={receipt}>
              {controls[job]}
            </JobCard>
          ))}
        </div>
      </section>
    </>
  );
}
