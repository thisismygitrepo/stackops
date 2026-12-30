import type * as W from "../../../../../api/contracts";
import { type DomChild, debounce, h, icon, toast } from "../../../../../scripts/dom";
import type { AppContext, Preset } from "../../../context";
import type { Activity } from "../../../activity";
import { asError, api, on, state } from "../../../../../scripts/state";
import { button, copyChip, keyValue, pathChip, pill, skeleton } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { blockedWords, optionHint, OPTION_TITLES, phaseOf, STATUS } from "./docs_words";
import { DOCS_PATH, SOURCE_PATH, docsRuns, readDocs } from "./words";

import type { GuideLink } from "./markdown_inline";

const POLL_MILLISECONDS = 2500;

// The documentation as it can be served from this machine: whether it can, whether a server started from here is running and where, one
// button to start it as a task and one to stop it. The command behind it (`devops self docs`) only exists where StackOps runs from a source
// folder, so on an installed package this card says so and points at the source and the online copy.
export function createDocsCard({ activity, tools }: { activity: Activity; tools: AppContext["tools"] }) {
  const options: Record<string, boolean> = { rebuild: false, create_artifacts: false };
  let docs: W.DocsState | null = null;
  let runs: W.RunSummary[] = [];
  let failure = "";
  let online = "";
  let starting = false;
  let stopping = "";
  let ticket = 0;
  let timer = 0;

  const status = h("p", { class: "stackops-guide-docs-status" });
  const tag = h("span", { class: "stackops-guide-docs-tag" });
  const main = h("div", { class: "stackops-guide-docs-main" }, skeleton(2, "row"));
  const rows = Object.fromEntries(
    Object.keys(OPTION_TITLES).map((id: string) => {
      const hint = h("p", { class: "field-hint" });
      const toggle = h("button", { class: "field toggle-row", type: "button", role: "switch", onclick: () => ((options[id] = !options[id]), paint()) }, h("div", {}, h("div", { class: "field-label" }, h("span", { text: OPTION_TITLES[id] })), hint), h("i", { class: "switch" }));
      return [id, { toggle, hint }];
    }),
  );
  const choices = h("div", { class: "stackops-guide-docs-options", hidden: true }, h("h4", { text: "Before it starts" }), h("div", {}, Object.values(rows).map((row) => row.toggle)));
  const actions = h("div", { class: "stackops-guide-docs-actions" });
  const facts = h("div", { class: "stackops-guide-docs-facts" });
  const element = h(
    "section",
    { class: "stackops-guide-docs" },
    h("header", {}, h("span", { class: "stackops-guide-docs-tile" }, icon("book", 22)), h("div", {}, h("h3", { text: "Documentation on this machine" }), status), tag),
    main,
    choices,
    actions,
    facts,
  );

  // The address the docs answer at for whoever reads this page: this machine's own, or its address on the network when the page shows a
  // machine reached from another one.
  function addressOf(host: string) {
    return `http://${host}:${docs!.port}${docs!.site_path}`;
  }
  const nearHost = () => (state.boot.opened_from && docs?.network_address ? docs.network_address : ["localhost", "[::1]"].includes(location.hostname) ? "127.0.0.1" : location.hostname);
  const webLink = (href: string, label: string, classes?: string) => h("a", { class: classes, href, target: "_blank", rel: "noopener noreferrer" }, h("span", { text: label }), icon("external", 14));
  const remark = (tone: string, text: string, ...more: DomChild[]) => h("p", { class: `stackops-guide-remark ${tone}` }, icon(tone === "" ? "info" : "alert", 15), h("span", {}, text, ...more));

  function paintOptions(phase: ReturnType<typeof phaseOf>) {
    // The switches are for the next start, so they step aside while a server is up.
    if (!docs) return;
    choices.hidden = !["idle", "failed"].includes(phase.name);
    for (const [id, row] of Object.entries(rows)) {
      const off = id === "create_artifacts" && !docs.map_possible;
      row.toggle.disabled = off;
      row.toggle.setAttribute("aria-checked", String(options[id] && !off));
      row.toggle.classList.toggle("stackops-guide-off", off);
      row.hint.textContent = optionHint(id, docs);
    }
  }

  function paint() {
    if (docs === null) {
      status.textContent = failure ? "" : "Reading this machine";
      if (failure) main.replaceChildren(remark("bad", `The state of the documentation could not be read. ${failure}`), button({ label: "Try again", glyph: "refresh", small: true, onclick: load }));
      return;
    }
    const phase = phaseOf(docs, runs);
    const words = STATUS[phase.name];
    element.dataset.phase = phase.name;
    element.classList.toggle("stackops-guide-off", phase.name === "blocked");
    status.replaceChildren(phase.name === "starting" ? h("i", { class: "ring" }) : h("i", { class: `stackops-guide-dot ${words.tone}` }), h("span", { text: words.line }));
    tag.replaceChildren(pill(words.tag, words.tone));
    const near = addressOf(nearHost());
    const answering = phase.name === "running" || phase.name === "elsewhere";
    const far = docs.network_address && docs.network_address !== nearHost() ? addressOf(docs.network_address) : "";
    main.replaceChildren(
      ...[
        answering && h("div", { class: "stackops-guide-docs-address" }, webLink(near, near.replace(/^http:\/\//, ""), "stackops-guide-docs-link"), copyChip(near, "Copy the address")),
        answering && far && h("p", { class: "stackops-guide-docs-far" }, h("span", { text: "From another device on your network: " }), copyChip(far)),
        phase.name === "starting" && remark("", "The pages are built before the address answers. This card follows the task and shows the address once it does."),
        phase.name === "elsewhere" && remark("", "This page did not start that server, so it cannot stop it. Stop it in the terminal it runs in."),
        phase.name === "taken" && remark("warn", `Another program answers on port ${docs!.port}, the port the docs server uses. Stop that program, then check again.`),
        phase.name === "failed" && remark("bad", "The task ended on its own before the address answered. Its output says why."),
        phase.name === "idle" && remark("", `It answers on port ${docs!.port} of this machine and stays open to your whole network while it runs, so other devices can read it too.`),
        phase.name === "blocked" && remark("warn", blockedWords(docs)),
      ].filter(node => !!node),
    );
    paintOptions(phase);
    const startLabel = options.rebuild || (options.create_artifacts && docs.map_possible) ? "Prepare and start the docs server" : "Start the docs server";
    actions.replaceChildren(
      ...[
        answering && webLink(near, "Open the docs", "btn primary"),
        ["idle", "failed"].includes(phase.name) && button({ label: starting ? "Starting" : startLabel, glyph: "play", tone: "primary", onclick: start }),
        phase.run?.exit_code === null && button({ label: stopping === phase.run.id ? "Stopping" : "Stop the server", glyph: "stop", onclick: () => stop(phase.run!) }),
        phase.run && button({ label: "Show the task", glyph: "terminal", title: "The server's own output, in the Activity panel", onclick: () => activity.reveal(phase.run!.id) }),
        phase.name === "taken" && button({ label: "Check again", glyph: "refresh", onclick: load }),
        phase.name === "taken" && h("a", { class: "btn", href: "#/machine/processes" }, icon("cpu", 16), h("span", { text: "Find it in Processes" })),
        docs.blocker === "no_source" && state.nodes.has(SOURCE_PATH) && button({ label: "Get the StackOps source", glyph: "download", tone: "primary", onclick: () => tools.open(SOURCE_PATH) }),
        !answering && (docs.online || online) && webLink(docs.online || online, "Read the docs online", "btn"),
        // The command itself is only there with a source folder, so its form is only offered with one.
        docs.source && state.nodes.has(DOCS_PATH) && button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with every option it has", onclick: () => tools.open(DOCS_PATH, { plain: true }) }),
      ].filter(node => !!node),
    );
    for (const control of actions.querySelectorAll<HTMLButtonElement>("button.primary")) control.disabled = starting;
    facts.replaceChildren(
      keyValue([
        ["Source folder", docs.source && pathChip(docs.source)],
        ["Written as", docs.source && docs.pages > 0 && `${plural(docs.pages, "page")} of text`],
        ["Last built", docs.source && !docs.blocker && (docs.built_at ? relativeTime(docs.built_at) : "Never on this machine")],
        ["Docs tool", docs.source && !docs.blocker && (docs.tool_ready ? "Installed in the source folder" : "Not installed yet. The first start fetches it, which takes longer.")],
        ["Online copy", answering && (docs.online || online) && webLink(docs.online || online, (docs.online || online).replace(/^https?:\/\//, ""), "stackops-guide-md-link")],
      ]),
    );
  }

  // While a server started from here is coming up or running, the card reads again every few seconds, and only while it is on screen.
  function follow() {
    clearTimeout(timer);
    const live = runs.some((run: W.RunSummary) => run.exit_code === null);
    if (!live) stopping = "";
    if (live && element.isConnected && !element.closest("[hidden]")) timer = window.setTimeout(load, POLL_MILLISECONDS);
  }

  async function load() {
    const mine = (ticket += 1);
    try {
      const [fresh, found] = await Promise.all([readDocs(), docsRuns()]);
      if (mine !== ticket) return;
      docs = fresh;
      runs = found;
      failure = "";
    } catch (cause) {
      const error = asError(cause);
      if (mine !== ticket) return;
      docs = null;
      failure = error.message;
    }
    paint();
    follow();
  }

  // What is agreed to is read at this moment: the port can have been taken, or a server started elsewhere, since the card was drawn.
  async function start() {
    if (starting) return;
    starting = true;
    paint();
    try {
      await load();
      if (docs === null || !["idle", "failed"].includes(phaseOf(docs, runs).name)) return;
      const flags = [options.rebuild && "--rebuild", options.create_artifacts && docs.map_possible && "--create-artifacts"].filter(flag => flag !== false);
      await activity.start({ title: "Docs server", emoji: "📚", arguments: [...DOCS_PATH.split(" "), ...flags], interactive: false, reveal: true });
      await load();
    } catch (cause) {
      const error = asError(cause);
      toast(error.message);
    } finally {
      starting = false;
      paint();
    }
  }

  async function stop(run: W.RunSummary) {
    stopping = run.id;
    paint();
    await api.stopRun(run.id).catch((error: Error) => toast(error.message));
    load();
  }

  // A task that starts, ends or is removed anywhere in the app can be this card's server.
  on("runs", debounce(() => element.isConnected && !element.closest("[hidden]") && load(), 300));

  return {
    element, load,
    adopt(preset: Preset) {
      for (const id of Object.keys(options)) if (id in preset) options[id] = Boolean(preset[id]);
      if (docs) paint();
    },
    // The readme's own link to the documentation, for a machine whose source folder is not there to name it.
    noteLinks(links: GuideLink[]) {
      online = links.find((link) => /^https?:/.test(link.href) && /\bdocs\b|documentation/i.test(link.label))?.href ?? "";
      if (docs) paint();
    },
  };
}
