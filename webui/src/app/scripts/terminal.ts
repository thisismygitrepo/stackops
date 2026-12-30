import type { ILinkProvider, Terminal } from "@xterm/xterm";
import { TERMINAL_THEME } from "../../scripts/presets";

type Library = Pick<typeof import("@xterm/xterm"), "Terminal"> & Pick<typeof import("@xterm/addon-fit"), "FitAddon">;
let library: Promise<Library> | undefined;
const LINK_PATTERN = /https?:\/\/[^\s"'<>]+[^\s"'<>.,;:!?)\]]/g;

function loadLibrary(): Promise<Library> {
  if (library) return library;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "/vendor/xterm.css";
  const styles = new Promise<void>((resolve, reject) => {
    link.onload = () => resolve();
    link.onerror = () => reject(new Error("The terminal styles did not load."));
    document.head.append(link);
  });
  library = Promise.all([import("/vendor/xterm.mjs"), import("/vendor/addon-fit.mjs"), styles])
    .then(([{ Terminal }, { FitAddon }]) => ({ Terminal, FitAddon }))
    .catch((error: unknown) => {
      link.remove();
      library = undefined;
      throw error;
    });
  return library;
}

function linkProvider(terminal: Terminal): ILinkProvider {
  return {
    provideLinks(row, callback) {
      const buffer = terminal.buffer.active;
      let first = row - 1;
      while (first > 0 && buffer.getLine(first)?.isWrapped) first--;
      let text = buffer.getLine(first)?.translateToString(false) ?? "";
      for (let next = first + 1; buffer.getLine(next)?.isWrapped; next++) text += buffer.getLine(next)!.translateToString(false);
      const place = (offset: number) => ({ x: (offset % terminal.cols) + 1, y: first + 1 + Math.floor(offset / terminal.cols) });
      const links = [...text.matchAll(LINK_PATTERN)].map(match => ({
        text: match[0],
        range: { start: place(match.index), end: place(match.index + match[0].length - 1) },
        activate: () => window.open(match[0], "_blank", "noopener"),
      }));
      callback(links.filter(link => link.range.start.y <= row && row <= link.range.end.y));
    },
  };
}

export type TerminalMessage = { type: "input"; data: string } | { type: "resize"; rows: number; columns: number };

export async function mountTerminal(pane: HTMLElement, kind: "console" | "machine-term") {
  const loaded = await loadLibrary().catch(() => null);
  if (!pane.isConnected || !pane.parentElement) return null;
  pane.replaceChildren();
  if (!loaded) {
    const note = document.createElement("p");
    note.className = kind + "-error";
    note.textContent = "The terminal library could not be loaded. Check the connection and try again.";
    pane.append(note);
    return null;
  }
  const terminal = new loaded.Terminal({
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "DejaVu Sans Mono", monospace',
    fontSize: kind === "console" ? 13 : 13.5,
    lineHeight: kind === "console" ? 1.25 : 1.28,
    cursorBlink: true,
    scrollback: 4000,
    theme: { ...TERMINAL_THEME, background: getComputedStyle(pane.parentElement).backgroundColor },
  });
  const fit = new loaded.FitAddon();
  terminal.loadAddon(fit);
  terminal.registerLinkProvider(linkProvider(terminal));
  terminal.open(pane);
  return { terminal, fit };
}
