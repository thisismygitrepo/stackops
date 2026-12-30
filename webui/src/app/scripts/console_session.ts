import type { Terminal } from "@xterm/xterm";
import type { RunSummary } from "../../api/contracts";
import { machinePath } from "../../scripts/state";
import { mountTerminal, type TerminalMessage } from "./terminal";

const ECHO_PREFIX = [0x1b, 0x5b, 0x32, 0x6d, 0x24, 0x20];
const ADMIN_ASK_SEQUENCE = 7717;

function withoutCommandEcho(bytes: Uint8Array) {
  const lineEnd = bytes.indexOf(0x0a);
  return ECHO_PREFIX.every((byte, index) => bytes[index] === byte) && lineEnd > 0 ? bytes.subarray(lineEnd + 1) : bytes;
}

// Everything the console holds, as text. It goes through the selection because that is what joins wrapped lines; a selection the user had is lost.
export function consoleText(terminal: Terminal | null) {
  if (!terminal) return "";
  terminal.selectAll();
  const text = terminal.getSelection().trimEnd();
  terminal.clearSelection();
  return text;
}

interface ConsoleOptions {
  pane: HTMLElement;
  runId: string;
  fitNow(): boolean;
  onSummary(summary: RunSummary): void;
  onDrop(): void;
  onAdminAsk(): void;
}

export async function openConsole({ pane, runId, fitNow, onSummary, onDrop, onAdminAsk }: ConsoleOptions) {
  const session = await mountTerminal(pane, "console");
  if (!session) return null;
  const { terminal, fit } = session;
  terminal.parser.registerOscHandler(ADMIN_ASK_SEQUENCE, () => {
    onAdminAsk();
    return true;
  });
  const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${machinePath(`/ws/runs/${runId}`)}`);
  socket.binaryType = "arraybuffer";
  const send = (message: TerminalMessage) => socket.readyState === WebSocket.OPEN && (socket.send(JSON.stringify(message)), true);
  let first = true;
  let ended = false;
  socket.addEventListener("open", () => fitNow() && send({ type: "resize", rows: terminal.rows, columns: terminal.cols }));
  socket.addEventListener("message", (event) => {
    if (typeof event.data !== "string") {
      const bytes = new Uint8Array(event.data);
      terminal.write(first ? withoutCommandEcho(bytes) : bytes);
      first = false;
      return;
    }
    ended = true;
    const summary: RunSummary = JSON.parse(event.data);
    terminal.options.disableStdin = true;
    // Consumers read the buffer as soon as the task settles. The write callback waits for parsing even when painting is suspended.
    terminal.write("\x1b[?25l", () => onSummary(summary));
    // The summary is the last thing a run sends, so the connection has nothing left to carry.
    socket.close();
  });
  socket.addEventListener("close", () => ended || onDrop());
  const sendKeys = (data: string) => !ended && send({ type: "input", data });
  terminal.onData(sendKeys);
  terminal.onResize(({ rows, cols }) => send({ type: "resize", rows, columns: cols }));
  return { terminal, fit, socket, sendKeys };
}
