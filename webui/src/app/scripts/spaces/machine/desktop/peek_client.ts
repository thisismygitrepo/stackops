import { desktopApi } from "./api";

interface PeekOptions {
  screen: HTMLElement;
  signal: AbortSignal;
  onFrame: (width: number, height: number) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

export function connectPeekStream({ screen, signal, onFrame, onError, onClose }: PeekOptions) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 0;
  canvas.className = "machine-desk-peek-canvas";
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("This browser cannot display the desktop stream.");
  screen.replaceChildren(canvas);
  let socket: WebSocket | undefined;
  let drawing = false;

  function stop() {
    if (socket) {
      socket.onmessage = null;
      socket.onclose = null;
      socket.close();
      socket = undefined;
    }
    canvas.width = canvas.height = 0;
  }

  function handleVisibility() {
    if (document.hidden) return stop();
    if (socket || signal.aborted) return;
    const stream = new WebSocket(desktopApi.peekSocketUrl());
    socket = stream;
    stream.binaryType = "blob";
    stream.onclose = onClose;
    stream.onmessage = async ({ data }: MessageEvent<string | Blob>) => {
      if (typeof data === "string") {
        try {
          const payload: { error: string } = JSON.parse(data);
          onError(payload.error);
        } catch {
          onError("Peek stream ended with an error.");
        }
        return;
      }
      if (drawing) return;
      drawing = true;
      let frame: ImageBitmap | undefined;
      try {
        frame = await createImageBitmap(data);
        if (stream !== socket) return;
        if (canvas.width !== frame.width || canvas.height !== frame.height) {
          canvas.width = frame.width;
          canvas.height = frame.height;
          onFrame(frame.width, frame.height);
        }
        context!.drawImage(frame, 0, 0);
      } catch {
        // A malformed frame can be skipped without closing the stream.
      } finally {
        frame?.close();
        drawing = false;
      }
    };
  }

  signal.addEventListener("abort", () => { stop(); canvas.remove(); }, { once: true });
  document.addEventListener("visibilitychange", handleVisibility, { signal });
  handleVisibility();
}
