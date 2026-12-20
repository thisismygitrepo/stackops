import { h, icon, tildify, toast } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { consoleText } from "../../console_session.js";
import { backLink } from "../../space_kit.js";
import { button, copyText, iconButton, notice, pill } from "../../widgets.js";
import { shellApi } from "./terminal/api.js";
import { mountShellSession } from "./terminal/session.js";

export const TERMINAL_HASH = "#/machine/terminal";

export function createPart() {
  let shells = [];
  let activeId = null;
  let defaultLabel = "shell";
  let mounted = null;
  let busy = false;

  const statusPill = pill("Ready");
  const subtitle = h("p", { text: "Fresh interactive login shell on this machine." });
  const tabsBar = h("div", { class: "machine-term-tabs", hidden: true });
  const emptyHolder = h("div", { class: "machine-term-empty" });
  const pane = h("div", { class: "machine-term-pane" });
  const stage = h("div", { class: "machine-term-stage", hidden: true }, pane);

  const newButton = button({ label: "New shell", glyph: "plus", tone: "primary", onclick: () => startFresh() });
  const clearButton = iconButton("trash", "Clear screen", () => mounted?.terminal.clear());
  const copyButton = iconButton("copy", "Copy terminal output", async () => {
    if (!mounted) return;
    if (await copyText(consoleText(mounted.terminal))) toast("Copied terminal output.", "good");
  });
  const closeButton = button({ label: "Close shell", glyph: "close", onclick: () => activeId && closeShell(activeId) });

  const toolbarActions = h("div", { class: "machine-term-bar-actions" }, clearButton, copyButton, closeButton);
  const toolbar = h("div", { class: "machine-term-bar", hidden: true }, statusPill, tabsBar, toolbarActions);

  const element = h(
    "div",
    { class: "machine-term", hidden: true },
    h(
      "header",
      { class: "view-head" },
      h("div", { class: "view-title" }, backLink("#/machine", "Machine"), h("h1", { text: "Terminal" }), subtitle),
      h("div", { class: "view-actions" }, newButton),
    ),
    toolbar,
    emptyHolder,
    stage,
  );

  function unmount() {
    mounted?.dispose();
    mounted = null;
    pane.replaceChildren();
  }

  function currentShell() {
    return shells.find((item) => item.id === activeId) ?? null;
  }

  function updateStatus() {
    const active = currentShell();
    if (!active) {
      statusPill.textContent = "No shell open";
      statusPill.className = "pill";
      subtitle.textContent = `Fresh interactive ${defaultLabel} login shell in ${tildify(state.settings.workingDirectory, state.boot.home)}.`;
      return;
    }
    const ended = active.exit_code !== null;
    statusPill.textContent = ended ? (active.exit_code === 0 ? "Exited" : `Exit ${active.exit_code}`) : `Live · ${active.label}`;
    statusPill.className = `pill ${ended ? "" : "good"}`;
    subtitle.textContent = `${active.program} · ${tildify(active.working_directory, state.boot.home)}`;
  }

  function renderTabs() {
    tabsBar.hidden = shells.length <= 1;
    tabsBar.replaceChildren(
      ...shells.map((item, index) => {
        const running = item.exit_code === null;
        return h(
          "button",
          {
            class: `machine-term-tab${item.id === activeId ? " active" : ""}`,
            type: "button",
            onclick: () => selectShell(item.id),
          },
          icon("terminal", 13),
          h("span", { text: `${item.label} #${index + 1}` }),
          h("i", { class: `machine-term-dot${running ? " live" : ""}` }),
        );
      }),
    );
  }

  function renderEmpty() {
    emptyHolder.hidden = false;
    stage.hidden = true;
    toolbar.hidden = true;
    emptyHolder.replaceChildren(
      notice({
        glyph: "terminal",
        title: "Interactive login shell",
        body: `Open a fresh ${defaultLabel} login session in ${tildify(state.settings.workingDirectory, state.boot.home)}. Works on both headed and headless machines.`,
        action: button({ label: "Start login shell", glyph: "terminal", tone: "primary", onclick: () => startFresh() }),
      }),
    );
  }

  async function selectShell(id) {
    if (activeId === id && mounted) {
      mounted.terminal.focus();
      return;
    }
    unmount();
    activeId = id;
    const active = currentShell();
    if (!active) {
      renderEmpty();
      updateStatus();
      return;
    }
    emptyHolder.hidden = true;
    toolbar.hidden = false;
    stage.hidden = false;
    renderTabs();
    updateStatus();
    mounted = await mountShellSession({
      pane,
      shellId: active.id,
      onExit(summary) {
        shells = shells.map((item) => (item.id === summary.id ? summary : item));
        renderTabs();
        updateStatus();
      },
      onDrop() {
        statusPill.textContent = "Disconnected";
        statusPill.className = "pill warn";
      },
    });
    if (mounted) requestAnimationFrame(() => mounted?.fitNow());
  }

  async function startFresh() {
    if (busy) return;
    busy = true;
    newButton.disabled = true;
    try {
      const created = await shellApi.create({
        workingDirectory: state.settings.workingDirectory,
        rows: 30,
        columns: 110,
      });
      shells = [...shells, created];
      await selectShell(created.id);
    } catch (error) {
      toast(error.message);
    } finally {
      busy = false;
      newButton.disabled = false;
    }
  }

  async function closeShell(id) {
    try {
      await shellApi.remove(id);
    } catch (error) {
      toast(error.message);
      return;
    }
    shells = shells.filter((item) => item.id !== id);
    if (activeId === id) {
      unmount();
      activeId = null;
      const next = shells.at(-1);
      if (next) await selectShell(next.id);
      else {
        renderEmpty();
        updateStatus();
      }
    } else {
      renderTabs();
    }
  }

  async function show(rest = []) {
    const wantNew = rest[0] === "new";
    if (wantNew) history.replaceState(null, "", TERMINAL_HASH);
    try {
      const data = await shellApi.list();
      defaultLabel = data.default_label || "shell";
      shells = data.shells ?? [];
    } catch (error) {
      toast(error.message);
      renderEmpty();
      return;
    }
    if (wantNew) {
      await startFresh();
      return;
    }
    if (activeId && shells.some((item) => item.id === activeId)) {
      if (!mounted) await selectShell(activeId);
      else requestAnimationFrame(() => mounted?.fitNow());
      return;
    }
    const latest = shells.findLast((item) => item.exit_code === null) ?? shells.at(-1);
    if (latest) await selectShell(latest.id);
    else {
      unmount();
      activeId = null;
      renderEmpty();
      updateStatus();
    }
  }

  return { element, show };
}
