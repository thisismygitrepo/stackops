import { h } from "/assets/scripts/dom.js";
import { TERMINAL_THEME } from "/assets/scripts/presets.js";
import { shellApi } from "./api.js";

const TERMINAL_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "DejaVu Sans Mono", monospace';
const TERMINAL_STYLES = "/vendor/xterm.css";
const LINK_PATTERN = /https?:\/\/[^\s"'<>]+[^\s"'<>.,;:!?)\]]/g;
let terminalLibrary = null;

function loadTerminalStyles() {
  if (document.querySelector(`link[href="${TERMINAL_STYLES}"]`)) return null;
  return new Promise((resolve, reject) => {
    const link = h("link", { rel: "stylesheet", href: TERMINAL_STYLES, onload: resolve });
    link.addEventListener("error", () => {
      link.remove();
      reject(new Error("The terminal styles did not load."));
    });
    document.head.append(link);
  });
}

function loadTerminalLibrary() {
  terminalLibrary ??= Promise.all([import("/vendor/xterm.mjs"), import("/vendor/addon-fit.mjs"), loadTerminalStyles()]).then(([terminal, fit]) => ({
    Terminal: terminal.Terminal,
    FitAddon: fit.FitAddon,
  }));
  return terminalLibrary;
}

function linkProvider(terminal) {
  return {
    provideLinks(row, callback) {
      const buffer = terminal.buffer.active;
      let first = row - 1;
      while (first > 0 && buffer.getLine(first).isWrapped) first -= 1;
      let text = buffer.getLine(first).translateToString(false);
      for (let next = first + 1; buffer.getLine(next)?.isWrapped; next += 1) text += buffer.getLine(next).translateToString(false);
      const place = (offset) => ({ x: (offset % terminal.cols) + 1, y: first + 1 + Math.floor(offset / terminal.cols) });
      const links = [...text.matchAll(LINK_PATTERN)].map((match) => ({
        text: match[0],
        range: { start: place(match.index), end: place(match.index + match[0].length - 1) },
        activate: () => window.open(match[0], "_blank", "noopener"),
      }));
      callback(links.filter((link) => link.range.start.y <= row && row <= link.range.end.y));
    },
  };
}

export async function mountShellSession({ pane, shellId, onExit, onDrop }) {
  let library;
  try {
    library = await loadTerminalLibrary();
  } catch {
    terminalLibrary = null;
    pane.replaceChildren(h("p", { class: "machine-term-error", text: "The terminal library could not be loaded. Check the connection and try again." }));
    return null;
  }
  pane.replaceChildren();
  const background = getComputedStyle(pane.parentElement).backgroundColor;
  const terminal = new library.Terminal({
    fontFamily: TERMINAL_FONT,
    fontSize: 13.5,
    lineHeight: 1.28,
    cursorBlink: true,
    scrollback: 20000,
    theme: { ...TERMINAL_THEME, background },
  });
  const fit = new library.FitAddon();
  terminal.loadAddon(fit);
  terminal.registerLinkProvider(linkProvider(terminal));
  terminal.open(pane);

  const socket = new WebSocket(shellApi.socketUrl(shellId));
  socket.binaryType = "arraybuffer";
  let ended = false;
  let disposed = false;

  const send = (message) => socket.readyState === WebSocket.OPEN && (socket.send(JSON.stringify(message)), true);
  const fitNow = () => {
    if (disposed || !pane.isConnected || pane.clientWidth === 0 || pane.clientHeight === 0) return false;
    fit.fit();
    return true;
  };

  socket.addEventListener("open", () => {
    if (fitNow()) send({ type: "resize", rows: terminal.rows, columns: terminal.cols });
    terminal.focus();
  });
  socket.addEventListener("message", (event) => {
    if (disposed) return;
    if (typeof event.data !== "string") {
      terminal.write(new Uint8Array(event.data));
      return;
    }
    ended = true;
    terminal.options.disableStdin = true;
    onExit(JSON.parse(event.data));
    socket.close();
  });
  socket.addEventListener("close", () => {
    if (!disposed && !ended) onDrop();
  });

  terminal.onData((data) => !ended && send({ type: "input", data }));
  terminal.onResize(({ rows, cols }) => send({ type: "resize", rows, columns: cols }));

  const observer = new ResizeObserver(() => {
    if (fitNow()) send({ type: "resize", rows: terminal.rows, columns: terminal.cols });
  });
  observer.observe(pane);

  function dispose() {
    disposed = true;
    observer.disconnect();
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
    terminal.dispose();
  }

  return { terminal, fitNow, dispose };
}
