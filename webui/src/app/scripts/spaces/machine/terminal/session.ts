import type { ShellSummary } from "../../../../../api/contracts";
import { mountTerminal, type TerminalMessage } from "../../../terminal";
import { shellApi } from "./api";

interface ShellOptions {
  pane: HTMLElement;
  shellId: string;
  onExit(shell: ShellSummary): void;
  onDrop(): void;
}

export async function mountShellSession({ pane, shellId, onExit, onDrop }: ShellOptions) {
  const session = await mountTerminal(pane, "machine-term");
  if (!session) return null;
  const { terminal, fit } = session;
  const socket = new WebSocket(shellApi.socketUrl(shellId));
  socket.binaryType = "arraybuffer";
  let ended = false;
  let disposed = false;

  const send = (message: TerminalMessage) => socket.readyState === WebSocket.OPEN && (socket.send(JSON.stringify(message)), true);
  const fitNow = () => {
    if (disposed || !pane.isConnected || pane.clientWidth === 0 || pane.clientHeight === 0) return false;
    fit.fit();
    return true;
  };

  socket.addEventListener("open", () => {
    if (disposed) return;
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

  const observer = new ResizeObserver(fitNow);
  observer.observe(pane);

  function dispose() {
    disposed = true;
    observer.disconnect();
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
    terminal.dispose();
  }

  return { terminal, fitNow, dispose };
}
