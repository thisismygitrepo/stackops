import { h, icon, toast } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { backLink } from "../../space_kit.js";
import { button, iconButton, notice, pill, segmented } from "../../widgets.js";
import { desktopApi } from "./desktop/api.js";
import { connectPeekStream } from "./desktop/peek_client.js";
import { renderSetupCard } from "./desktop/setup_view.js";
import { connectVnc } from "./desktop/vnc_client.js";

export const DESKTOP_HASH = "#/machine/desktop";

export function createPart() {
  let status = null;
  let selectedPort = null;
  let peekOnly = false;
  let scaleToFit = true;
  let activeVnc = null;
  let activePeek = null;
  let connectedKind = "idle";
  let setupBusy = false;

  const subtitle = h("p", { text: "Live desktop session with full control by default, or switch to peek-only at any time." });
  const statusPill = pill("Checking…");
  const modePicker = segmented(
    [
      ["control", "Full control"],
      ["peek", "Peek only"],
    ],
    (choice) => applyMode(choice === "peek"),
  );
  modePicker.set("control");

  const targetSelect = h("select", { class: "machine-desk-select", "aria-label": "Desktop display", hidden: true });
  targetSelect.addEventListener("change", () => {
    selectedPort = Number(targetSelect.value);
    if (connectedKind === "vnc") startVnc();
  });

  const connectButton = button({ label: "Connect", glyph: "play", tone: "primary", onclick: () => (isConnected() ? disconnectAll() : connectDefault()) });
  const scaleButton = button({ label: "Fit", glyph: "expand", small: true, title: "Toggle viewport scaling", onclick: toggleScale });
  const cadButton = button({ label: "Ctrl+Alt+Del", glyph: "key", small: true, title: "Send Ctrl+Alt+Del to the remote desktop", onclick: () => activeVnc?.sendCtrlAltDel() });
  const pasteButton = iconButton("copy", "Send clipboard text to remote desktop", sendClipboard);
  const fullscreenButton = iconButton("expand", "Fullscreen desktop", toggleFullscreen);
  const refreshButton = iconButton("refresh", "Re-check desktop availability", () => loadStatus(false));

  const toolbar = h(
    "div",
    { class: "machine-desk-bar", hidden: true },
    statusPill,
    modePicker.element,
    targetSelect,
    h("div", { class: "machine-desk-bar-actions" }, scaleButton, cadButton, pasteButton, fullscreenButton, connectButton),
  );

  const screen = h("div", { class: "machine-desk-screen" });
  const overlay = h("div", { class: "machine-desk-overlay", hidden: true });
  const stage = h("div", { class: "machine-desk-stage", hidden: true }, screen, overlay);
  const bodyHolder = h("div", { class: "machine-desk-body" });

  const element = h(
    "div",
    { class: "machine-desk", hidden: true },
    h(
      "header",
      { class: "view-head" },
      h("div", { class: "view-title" }, backLink("#/machine", "Machine"), h("h1", { text: "Desktop" }), subtitle),
      h("div", { class: "view-actions" }, refreshButton),
    ),
    toolbar,
    stage,
    bodyHolder,
  );

  window.addEventListener("hashchange", () => {
    if (!location.hash.startsWith(DESKTOP_HASH) && isConnected()) disconnectAll();
  });

  function isConnected() {
    return connectedKind !== "idle";
  }

  function setPill(text, tone = "") {
    statusPill.textContent = text;
    statusPill.className = `pill ${tone}`.trim();
  }

  function syncToolbar() {
    const connected = isConnected();
    const vncLive = connectedKind === "vnc";
    const controlsAllowed = vncLive && !peekOnly;
    connectButton.replaceChildren(icon(connected ? "stop" : "play", 16), h("span", { text: connected ? "Disconnect" : status?.vnc_ready ? "Connect" : "Peek now" }));
    connectButton.className = `btn ${connected ? "plain" : "primary"}`;
    scaleButton.hidden = !vncLive;
    scaleButton.lastElementChild.textContent = scaleToFit ? "Fit" : "1:1";
    cadButton.hidden = !vncLive;
    cadButton.disabled = !controlsAllowed;
    pasteButton.hidden = !vncLive;
    pasteButton.disabled = !controlsAllowed;
    fullscreenButton.hidden = !connected;
    modePicker.element.hidden = !status?.vnc_ready;
  }

  function applyMode(nextPeekOnly) {
    peekOnly = nextPeekOnly;
    modePicker.set(peekOnly ? "peek" : "control");
    activeVnc?.setPeekOnly(peekOnly);
    if (connectedKind === "vnc") {
      setPill(peekOnly ? "Live · Peek only" : "Live · Full control", "good");
    }
    syncToolbar();
  }

  function toggleScale() {
    scaleToFit = !scaleToFit;
    activeVnc?.setScale(scaleToFit);
    syncToolbar();
  }

  function toggleFullscreen() {
    if (document.fullscreenElement === stage) document.exitFullscreen().catch(() => {});
    else stage.requestFullscreen?.().catch(() => {});
  }

  async function sendClipboard() {
    if (!activeVnc || peekOnly) return;
    if (!navigator.clipboard?.readText) {
      toast("Clipboard read requires HTTPS or localhost.");
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      activeVnc.sendClipboard(text);
      toast("Sent clipboard text to desktop.", "good");
    } catch {
      toast("Browser blocked clipboard read.");
    }
  }

  function showOverlay(content) {
    overlay.hidden = false;
    overlay.replaceChildren(content);
  }

  function hideOverlay() {
    overlay.hidden = true;
    overlay.replaceChildren();
  }

  function showCredentialsForm(types, submitCredentials, errorMessage = "") {
    const inputs = new Map();
    const fields = types.map((kind) => {
      const isPassword = kind === "password";
      const initial = kind === "username" ? (state.boot?.user ?? "") : "";
      const input = h("input", {
        class: "text-input",
        type: isPassword ? "password" : "text",
        value: initial,
        autocomplete: isPassword ? "current-password" : "username",
        required: true,
      });
      inputs.set(kind, input);
      const label = kind === "username" ? "Username" : kind === "password" ? "Password" : kind;
      return h("label", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: label })), input);
    });
    const form = h(
      "form",
      {
        class: "machine-desk-auth",
        onsubmit: (event) => {
          event.preventDefault();
          const credentials = {};
          for (const [kind, input] of inputs) credentials[kind] = input.value;
          showOverlay(h("p", { class: "machine-desk-phase", text: "Signing in…" }));
          submitCredentials(credentials);
        },
      },
      h("h3", { text: "Desktop sign-in" }),
      h("p", { text: `Enter your ${state.boot?.host || "machine"} desktop credentials to open the session.` }),
      errorMessage && h("p", { class: "machine-desk-auth-error", text: errorMessage }),
      fields,
      h(
        "div",
        { class: "machine-desk-auth-actions" },
        button({ label: "Cancel", onclick: () => disconnectAll() }),
        h("button", { class: "btn primary", type: "submit" }, icon("lock", 15), h("span", { text: "Sign in" })),
      ),
    );
    showOverlay(form);
    const focusTarget = inputs.get("password") ?? inputs.values().next().value;
    requestAnimationFrame(() => focusTarget?.focus());
  }

  function disconnectAll() {
    activeVnc?.disconnect();
    activeVnc = null;
    activePeek?.disconnect();
    activePeek = null;
    connectedKind = "idle";
    hideOverlay();
    screen.replaceChildren();
    stage.hidden = true;
    if (status) {
      setPill(status.vnc_ready ? "Ready" : status.peek_ready ? "Peek ready" : "Not ready");
      renderIdleBody();
    }
    syncToolbar();
  }

  async function startVnc() {
    if (!status?.vnc_ready) return;
    disconnectAll();
    const port = selectedPort ?? status.vnc_targets[0]?.port;
    if (!port) return;
    stage.hidden = false;
    bodyHolder.replaceChildren();
    connectedKind = "vnc";
    setPill("Connecting…");
    syncToolbar();
    showOverlay(h("p", { class: "machine-desk-phase", text: "Preparing desktop viewer…" }));
    let lastSecurityError = "";

    try {
      activeVnc = await connectVnc({
        screen,
        port,
        peekOnly,
        scaleViewport: scaleToFit,
        onPhase: (text) => showOverlay(h("p", { class: "machine-desk-phase", text })),
        onConnect() {
          hideOverlay();
          setPill(peekOnly ? "Live · Peek only" : "Live · Full control", "good");
          syncToolbar();
        },
        onDisconnect({ clean }) {
          activeVnc = null;
          connectedKind = "idle";
          hideOverlay();
          stage.hidden = true;
          setPill(clean ? "Disconnected" : "Connection lost", clean ? "" : "warn");
          if (!clean && lastSecurityError) toast(lastSecurityError);
          renderIdleBody();
          syncToolbar();
        },
        onCredentials(types, submit) {
          setPill("Sign-in required");
          showCredentialsForm(types, submit, lastSecurityError);
        },
        onSecurityFailure(reason) {
          lastSecurityError = reason;
          setPill("Sign-in failed", "warn");
          toast(reason);
        },
        onDesktopName(name) {
          subtitle.textContent = `${name} · loopback port ${port}`;
        },
        onClipboard(text) {
          if (navigator.clipboard?.writeText && text) navigator.clipboard.writeText(text).catch(() => {});
        },
      });
    } catch (error) {
      activeVnc = null;
      connectedKind = "idle";
      hideOverlay();
      stage.hidden = true;
      setPill("Failed", "warn");
      toast(error.message);
      renderIdleBody();
      syncToolbar();
    }
  }

  function startPeek() {
    if (!status?.peek_ready) return;
    disconnectAll();
    stage.hidden = false;
    connectedKind = "peek";
    setPill("Connecting peek…");
    syncToolbar();
    showOverlay(h("p", { class: "machine-desk-phase", text: "Capturing desktop…" }));
    activePeek = connectPeekStream({
      screen,
      onFrame({ width, height }) {
        hideOverlay();
        setPill(`Live · Peek only (${width}×${height})`, "good");
      },
      onError(message) {
        toast(message);
      },
      onClose() {
        activePeek = null;
        connectedKind = "idle";
        hideOverlay();
        stage.hidden = true;
        setPill("Disconnected");
        renderIdleBody();
        syncToolbar();
      },
    });
  }

  function connectDefault() {
    if (status?.vnc_ready) startVnc();
    else if (status?.peek_ready) startPeek();
  }

  async function runSetupAction(kind) {
    setupBusy = true;
    renderIdleBody();
    try {
      const answer = await desktopApi.runSetup(kind);
      if (answer?.message) toast(answer.message, "good");
      await loadStatus(kind === "start_x11vnc");
    } catch (error) {
      toast(error.message);
    } finally {
      setupBusy = false;
      renderIdleBody();
    }
  }

  function renderIdleBody() {
    if (!status) return;
    if (status.vnc_ready && connectedKind === "idle") {
      const target = status.vnc_targets.find((item) => item.port === selectedPort) ?? status.vnc_targets[0];
      const ardHint = target?.apple_ard ? " Ensure 'VNC viewers may control screen with password' is enabled in macOS Screen Sharing." : "";
      bodyHolder.replaceChildren(
        notice({
          glyph: "monitor",
          title: `${target.label} ready`,
          body: `${status.summary} Opens in ${peekOnly ? "peek-only" : "full control"} mode.${ardHint}`,
          action: button({ label: "Connect to desktop", glyph: "play", tone: "primary", onclick: () => startVnc() }),
        }),
      );
      return;
    }
    bodyHolder.replaceChildren(
      renderSetupCard({
        status,
        busy: setupBusy,
        onRunSetup: runSetupAction,
        onPeekNow: startPeek,
        onOpenTerminal: () => (location.hash = "#/machine/terminal/new"),
        onRefresh: () => loadStatus(false),
      }),
    );
  }

  async function loadStatus(autoConnect) {
    if (isConnected()) disconnectAll();
    try {
      status = await desktopApi.status();
    } catch (error) {
      toolbar.hidden = true;
      stage.hidden = true;
      bodyHolder.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "Could not check desktop", body: error.message }));
      return;
    }
    subtitle.textContent = status.summary;
    toolbar.hidden = !status.has_desktop;
    const targets = status.vnc_targets ?? [];
    targetSelect.hidden = targets.length <= 1;
    targetSelect.replaceChildren(...targets.map((item) => h("option", { value: String(item.port), text: item.label })));
    selectedPort = targets[0]?.port ?? null;
    if (selectedPort !== null) targetSelect.value = String(selectedPort);
    setPill(status.vnc_ready ? "Ready" : status.peek_ready ? "Peek ready" : status.has_desktop ? "Setup needed" : "Headless");
    syncToolbar();
    renderIdleBody();
    if (autoConnect && status.vnc_ready) await startVnc();
  }

  async function show(rest = []) {
    const autoConnect = rest[0] === "connect";
    if (autoConnect) history.replaceState(null, "", DESKTOP_HASH);
    await loadStatus(autoConnect);
  }

  return { element, show };
}
