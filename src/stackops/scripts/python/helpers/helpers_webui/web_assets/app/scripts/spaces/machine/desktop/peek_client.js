import { h } from "/assets/scripts/dom.js";
import { desktopApi } from "./api.js";

export function connectPeekStream({ screen, onFrame, onError, onClose }) {
  const canvas = h("canvas", { class: "machine-desk-peek-canvas" });
  const ctx = canvas.getContext("2d");
  screen.replaceChildren(canvas);

  const socket = new WebSocket(desktopApi.peekSocketUrl());
  socket.binaryType = "blob";
  let disposed = false;
  let drawing = false;
  let first = true;

  socket.addEventListener("message", async (event) => {
    if (disposed) return;
    if (typeof event.data === "string") {
      try {
        const payload = JSON.parse(event.data);
        if (payload?.error) onError(payload.error);
      } catch {
        onError("Peek stream ended with an error.");
      }
      return;
    }
    if (drawing) return;
    drawing = true;
    try {
      const bitmap = await createImageBitmap(event.data);
      if (!disposed && ctx) {
        if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
        }
        ctx.drawImage(bitmap, 0, 0);
        if (first) {
          first = false;
          onFrame({ width: bitmap.width, height: bitmap.height });
        }
      }
      bitmap.close();
    } catch {
      // Ignore malformed frame.
    } finally {
      drawing = false;
    }
  });

  socket.addEventListener("close", () => {
    if (!disposed) onClose();
  });

  return {
    disconnect() {
      disposed = true;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
    },
  };
}
