import { useState, useEffect } from "react";
import { button, copyText } from "../../../widgets";

// A Copy button for a line of text, which says "Copied" for a moment once it has. `read` gives the text when the button is pressed.
export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1200);
    return () => clearTimeout(timer);
  }, [copied]);
  return button({
    label: copied ? "Copied" : "Copy",
    glyph: "copy",
    small: true,
    onclick: async () => setCopied(await copyText(text, "Select the line and copy it by hand.")),
  });
}
