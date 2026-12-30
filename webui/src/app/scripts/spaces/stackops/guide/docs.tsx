import { useState, useEffect, useRef } from "react";
import type { PageProps } from "../../../Panel";
import { useResource, useVisibleInterval, useStale } from "../../../hooks";
import type * as W from "../../../../../api/contracts";
import { icon, toast } from "../../../../../scripts/dom";
import { asError, api, on, state } from "../../../../../scripts/state";
import { button, copyChip, keyValue, pathChip, pill, skeleton } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { blockedWords, optionHint, OPTION_TITLES, phaseOf, STATUS } from "./docs_words";
import { takeArrival, DOCS_PATH, SOURCE_PATH, docsRuns, readDocs } from "./words";
import type { GuideLink } from "./markdown_inline";

const POLL_MILLISECONDS = 2500;

// The documentation as it can be served from this machine: whether it can, whether a server started from here is running and where, one
// button to start it as a task and one to stop it. The command behind it (`devops self docs`) only exists where StackOps runs from a source
// folder, so on an installed package this card says so and points at the source and the online copy.
async function read(signal: AbortSignal) {
  const [docs, runs] = await Promise.all([readDocs(signal), docsRuns(signal)]);
  return { docs, runs };
}

export function DocsCard({ context: { activity, tools }, rest, links }: PageProps & { links: GuideLink[] }) {
  const [options, setOptions] = useState<Record<string, boolean>>({ rebuild: false, create_artifacts: false });
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState("");
  const section = useRef<HTMLElement>(null);
  const { value, error: failure, reload: load } = useResource(read);
  const docs = value?.docs;
  const runs = value?.runs ?? [];
  const live = runs.some(run => run.exit_code === null);
  const online = links.find(link => /^https?:/.test(link.href) && /\bdocs\b|documentation/i.test(link.label))?.href ?? "";
  useStale(load);
  useVisibleInterval(load, live ? POLL_MILLISECONDS : null);
  useEffect(() => {
    const arrival = takeArrival();
    if (arrival?.part === "docs")
      setOptions(before => Object.fromEntries(Object.keys(before).map(id => [id, id in arrival.preset ? Boolean(arrival.preset[id]) : before[id]])));
    if (rest[0] === "docs") section.current?.scrollIntoView({ block: "start" });
  }, [rest]);
  useEffect(() => {
    let timer: number;
    const remove = on("runs", () => {
      clearTimeout(timer);
      timer = window.setTimeout(load, 300);
    });
    return () => {
      clearTimeout(timer);
      remove();
    };
  }, [load]);
  function addressOf(host: string) {
    return `http://${host}:${docs!.port}${docs!.site_path}`;
  }
  const nearHost = () =>
    state.boot.opened_from && docs?.network_address
      ? docs.network_address
      : ["localhost", "[::1]"].includes(location.hostname)
        ? "127.0.0.1"
        : location.hostname;
  const webLink = (href: string, label: string, classes?: string) => (
    <a className={classes} href={href} target="_blank" rel="noopener noreferrer">
      <span>{label}</span>
      {icon("external", 14)}
    </a>
  );
  const remark = (tone: string, text: string, ...more: React.ReactNode[]) => (
    <p className={`stackops-guide-remark ${tone}`}>
      {icon(tone === "" ? "info" : "alert", 15)}
      <span>
        {text}
        {more}
      </span>
    </p>
  );

  async function start() {
    if (starting) return;
    setStarting(true);
    try {
      const fresh = await load();
      if (!fresh) return;
      const { docs, runs } = fresh;
      if (!["idle", "failed"].includes(phaseOf(docs, runs).name)) return;
      const flags = [options.rebuild && "--rebuild", options.create_artifacts && docs.map_possible && "--create-artifacts"].filter(
        flag => flag !== false,
      );
      await activity.start({ title: "Docs server", emoji: "📚", arguments: [...DOCS_PATH.split(" "), ...flags], interactive: false, reveal: true });
      await load();
    } catch (cause) {
      const error = asError(cause);
      toast(error.message);
    } finally {
      setStarting(false);
    }
  }

  async function stop(run: W.RunSummary) {
    setStopping(run.id);
    await api.stopRun(run.id).catch((error: Error) => toast(error.message));
    await load();
    setStopping("");
  }

  // A task that starts, ends or is removed anywhere in the app can be this card's server.

  const heading = <span className="stackops-guide-docs-tile">{icon("book", 22)}</span>;
  if (!docs || failure)
    return (
      <section ref={section} className="stackops-guide-docs">
        <header>
          {heading}
          <div>
            <h3>Documentation on this machine</h3>
            {!failure && <p className="stackops-guide-docs-status">Reading this machine</p>}
          </div>
        </header>
        <div className="stackops-guide-docs-main">
          {failure ? (
            <>
              {remark("bad", "The state of the documentation could not be read. " + failure)}
              {button({ label: "Try again", glyph: "refresh", small: true, onclick: () => load() })}
            </>
          ) : (
            skeleton(2, "row")
          )}
        </div>
      </section>
    );
  const phase = phaseOf(docs, runs);
  const words = STATUS[phase.name];
  const near = addressOf(nearHost());
  const answering = phase.name === "running" || phase.name === "elsewhere";
  const far = docs.network_address && docs.network_address !== nearHost() ? addressOf(docs.network_address) : "";
  const main = (
    <div className="stackops-guide-docs-main">
      {[
        answering && (
          <div className="stackops-guide-docs-address">
            {webLink(near, near.replace(/^http:\/\//, ""), "stackops-guide-docs-link")}
            {copyChip(near, "Copy the address")}
          </div>
        ),
        answering && far && (
          <p className="stackops-guide-docs-far">
            <span>{"From another device on your network: "}</span>
            {copyChip(far)}
          </p>
        ),
        phase.name === "starting" &&
          remark("", "The pages are built before the address answers. This card follows the task and shows the address once it does."),
        phase.name === "elsewhere" && remark("", "This page did not start that server, so it cannot stop it. Stop it in the terminal it runs in."),
        phase.name === "taken" &&
          remark("warn", `Another program answers on port ${docs!.port}, the port the docs server uses. Stop that program, then check again.`),
        phase.name === "failed" && remark("bad", "The task ended on its own before the address answered. Its output says why."),
        phase.name === "idle" &&
          remark(
            "",
            `It answers on port ${docs!.port} of this machine and stays open to your whole network while it runs, so other devices can read it too.`,
          ),
        phase.name === "blocked" && remark("warn", blockedWords(docs)),
      ].filter(node => !!node)}
    </div>
  );

  const startLabel =
    options.rebuild || (options.create_artifacts && docs.map_possible) ? "Prepare and start the docs server" : "Start the docs server";
  const actions = (
    <div className="stackops-guide-docs-actions">
      {[
        answering && webLink(near, "Open the docs", "btn primary"),
        ["idle", "failed"].includes(phase.name) &&
          button({ label: starting ? "Starting" : startLabel, glyph: "play", tone: "primary", disabled: starting, onclick: start }),
        phase.run?.exit_code === null &&
          button({
            label: stopping === phase.run.id ? "Stopping" : "Stop the server",
            glyph: "stop",
            disabled: !!stopping,
            onclick: () => stop(phase.run!),
          }),
        phase.run &&
          button({
            label: "Show the task",
            glyph: "terminal",
            title: "The server's own output, in the Activity panel",
            onclick: () => activity.reveal(phase.run!.id),
          }),
        phase.name === "taken" && button({ label: "Check again", glyph: "refresh", onclick: load }),
        phase.name === "taken" && (
          <a className="btn" href="#/machine/processes">
            {icon("cpu", 16)}
            <span>Find it in Processes</span>
          </a>
        ),
        docs.blocker === "no_source" &&
          state.nodes.has(SOURCE_PATH) &&
          button({ label: "Get the StackOps source", glyph: "download", tone: "primary", onclick: () => tools.open(SOURCE_PATH) }),
        !answering && (docs.online || online) && webLink(docs.online || online, "Read the docs online", "btn"),
        // The command itself is only there with a source folder, so its form is only offered with one.
        docs.source &&
          state.nodes.has(DOCS_PATH) &&
          button({
            label: "All options",
            glyph: "sliders",
            tone: "ghost",
            title: "The command's own form, with every option it has",
            onclick: () => tools.open(DOCS_PATH, { plain: true }),
          }),
      ].filter(node => !!node)}
    </div>
  );
  const facts = (
    <div className="stackops-guide-docs-facts">
      {keyValue([
        ["Source folder", docs.source && pathChip(docs.source)],
        ["Written as", docs.source && docs.pages > 0 && `${plural(docs.pages, "page")} of text`],
        ["Last built", docs.source && !docs.blocker && (docs.built_at ? relativeTime(docs.built_at) : "Never on this machine")],
        [
          "Docs tool",
          docs.source &&
            !docs.blocker &&
            (docs.tool_ready ? "Installed in the source folder" : "Not installed yet. The first start fetches it, which takes longer."),
        ],
        [
          "Online copy",
          answering &&
            (docs.online || online) &&
            webLink(docs.online || online, (docs.online || online).replace(/^https?:\/\//, ""), "stackops-guide-md-link"),
        ],
      ])}
    </div>
  );
  return (
    <section ref={section} className={"stackops-guide-docs" + (phase.name === "blocked" ? " stackops-guide-off" : "")} data-phase={phase.name}>
      <header>
        {heading}
        <div>
          <h3>Documentation on this machine</h3>
          <p className="stackops-guide-docs-status">
            <i className={phase.name === "starting" ? "ring" : "stackops-guide-dot " + words.tone} />
            <span>{words.line}</span>
          </p>
        </div>
        <span className="stackops-guide-docs-tag">{pill(words.tag, words.tone)}</span>
      </header>
      {main}
      {["idle", "failed"].includes(phase.name) && (
        <div className="stackops-guide-docs-options">
          <h4>Before it starts</h4>
          <div>
            {Object.keys(OPTION_TITLES).map(id => {
              const off = id === "create_artifacts" && !docs.map_possible;
              return (
                <button
                  key={id}
                  type="button"
                  className={"field toggle-row" + (off ? " stackops-guide-off" : "")}
                  role="switch"
                  disabled={off}
                  aria-checked={options[id] && !off}
                  onClick={() => setOptions({ ...options, [id]: !options[id] })}
                >
                  <div>
                    <div className="field-label">
                      <span>{OPTION_TITLES[id]}</span>
                    </div>
                    <p className="field-hint">{optionHint(id, docs)}</p>
                  </div>
                  <i className="switch" />
                </button>
              );
            })}
          </div>
        </div>
      )}
      {actions}
      {facts}
    </section>
  );
}
