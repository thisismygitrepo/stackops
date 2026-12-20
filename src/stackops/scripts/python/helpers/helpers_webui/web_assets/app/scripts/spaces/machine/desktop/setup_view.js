import { h, toast } from "/assets/scripts/dom.js";
import { button, copyChip, copyText, notice } from "../../../widgets.js";

export function renderSetupCard({ status, busy, onRunSetup, onPeekNow, onOpenTerminal, onRefresh }) {
  const setup = status.setup;
  if (!status.has_desktop) {
    return notice({
      glyph: "server",
      title: "Headless machine",
      body: status.summary,
      action: button({ label: "Open Terminal", glyph: "terminal", tone: "primary", onclick: onOpenTerminal }),
    });
  }
  if (!setup) {
    return notice({
      glyph: "monitor",
      title: "Desktop ready",
      body: status.summary,
      action: button({ label: "Refresh", glyph: "refresh", onclick: onRefresh }),
    });
  }

  const actions = [];
  if (setup.kind === "open_macos_sharing" || setup.kind === "start_x11vnc") {
    const primary = button({ label: setup.button_label, glyph: "wrench", tone: "primary", onclick: () => onRunSetup(setup.kind) });
    primary.disabled = busy;
    actions.push(primary);
  } else if (setup.command) {
    actions.push(
      button({
        label: setup.button_label || "Copy command",
        glyph: "copy",
        tone: "primary",
        onclick: async () => {
          if (await copyText(setup.command)) toast("Command copied to clipboard.", "good");
        },
      }),
    );
    actions.push(button({ label: "Open Terminal", glyph: "terminal", onclick: onOpenTerminal }));
  }

  if (status.peek_ready) {
    actions.push(button({ label: "Peek now (view-only)", glyph: "eye", onclick: onPeekNow }));
  }
  actions.push(button({ label: "Check again", glyph: "refresh", onclick: onRefresh }));

  return h(
    "section",
    { class: "machine-desk-setup" },
    h("div", { class: "machine-desk-setup-head" }, h("h2", { text: setup.title }), h("p", { text: setup.summary })),
    setup.command && h("div", { class: "machine-desk-cmd" }, copyChip(setup.command)),
    setup.steps?.length > 0 && h("ol", { class: "machine-desk-steps" }, setup.steps.map((step) => h("li", { text: step }))),
    !status.peek_ready && status.peek_reason && h("p", { class: "machine-desk-note", text: status.peek_reason }),
    h("div", { class: "machine-desk-setup-actions" }, actions),
  );
}
