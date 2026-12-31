import { useEffect, useEffectEvent, useRef, useState } from "react";
import { button } from "../../../widgets";

const FRAME_INTERVAL_MS = 240;
const IMAGE_LIMIT = 1920;
const VIDEO_LIMIT = 960;

export function QrReader({ onRead, busy }: { onRead: (text: string) => void; busy: boolean }) {
  const chooser = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const [source, setSource] = useState<File | "camera" | null>(null);
  const [problem, setProblem] = useState("");
  const deliver = useEffectEvent(onRead);
  const scanning = source === "camera";

  useEffect(() => {
    if (busy) {
      setSource(null);
      return;
    }
    const step = chooser.current!.closest(".share-step-body");
    function paste(event: ClipboardEvent) {
      if (event.defaultPrevented || !step?.getClientRects().length) return;
      const unfocused = event.target === document.body && !document.querySelector('[aria-modal="true"]');
      if (!unfocused && !(event.target instanceof Node && step.contains(event.target))) return;
      const file = event.clipboardData?.files[0];
      if (!file?.type.startsWith("image/")) return;
      event.preventDefault();
      setSource(file);
    }
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, [busy]);

  useEffect(() => {
    if (!source || busy) return;
    setProblem("");
    let cancelled = false;
    let stream: MediaStream | undefined;
    const stop = () => stream?.getTracks().forEach(track => track.stop());

    async function read(input: File | "camera") {
      const { default: jsQR } = await import("jsqr");
      if (cancelled) return;
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      function decode(frame: ImageBitmap | HTMLVideoElement, width: number, height: number, limit: number) {
        const scale = Math.min(1, limit / Math.max(width, height));
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(frame, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        return jsQR(pixels.data, pixels.width, pixels.height)?.data;
      }
      if (input !== "camera") {
        const image = await createImageBitmap(input);
        try {
          if (!cancelled) return decode(image, image.width, image.height, IMAGE_LIMIT);
        } finally {
          image.close();
        }
        return;
      }
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      if (cancelled) return stop();
      const video = preview.current!;
      video.srcObject = stream;
      await video.play();
      while (!cancelled && stream.active) {
        const text = decode(video, video.videoWidth, video.videoHeight, VIDEO_LIMIT);
        if (text) return text;
        await new Promise(resolve => setTimeout(resolve, FRAME_INTERVAL_MS));
      }
    }

    void read(source).then(
      text => {
        if (cancelled) return;
        setSource(null);
        if (text) deliver(text);
        else setProblem(scanning ? "The camera stopped. Start a new scan." : "No QR code found. Try a clear image with all four corners visible.");
      },
      () => {
        if (cancelled) return;
        setSource(null);
        setProblem(scanning ? "Camera unavailable. Check camera permissions or upload an image." : "Couldn’t read that image. Try a PNG or JPEG.");
      },
    );
    return () => {
      cancelled = true;
      stop();
    };
  }, [source, scanning, busy]);

  return (
    <div className="share-qr-reader">
      <div className="share-qr-actions">
        {button({
          label: scanning ? "Cancel scan" : "Scan QR code",
          glyph: scanning ? "close" : "qr",
          small: true,
          disabled: busy,
          onclick: () => setSource(scanning ? null : "camera"),
        })}
        {button({ label: "Upload image", glyph: "up", small: true, disabled: busy || scanning, onclick: () => chooser.current?.click() })}
        <input
          hidden
          type="file"
          accept="image/*"
          ref={chooser}
          onChange={event => {
            const file = event.target.files?.[0];
            if (file) setSource(file);
            event.target.value = "";
          }}
        />
        <span className="field-hint" role="status">
          {scanning ? "Hold the QR code in view." : source ? "Reading image…" : "Or paste a QR image here. Images stay on this device."}
        </span>
      </div>
      {scanning && <video ref={preview} playsInline muted aria-label="QR code camera preview" />}
      {problem && <p className="share-blocked" role="alert">{problem}</p>}
    </div>
  );
}
