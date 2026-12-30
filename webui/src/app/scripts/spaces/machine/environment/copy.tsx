import { useEffect, useState } from "react";
import { copyText, iconButton } from "../../../widgets";

export function CopyValue({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1200);
    return () => clearTimeout(timer);
  }, [copied]);
  return iconButton(copied ? "check" : "copy", label, async event => {
    event.stopPropagation();
    if (await copyText(text)) setCopied(true);
  });
}
