import { memo, useLayoutEffect, useRef } from "react";
import { ICONS } from "./dom";

export const DomNode = memo(function DomNode({ node }: { node: Node }) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const container = host.current!;
    container.append(node);
    return () => container.replaceChildren();
  }, [node]);
  return <span ref={host} style={{ display: "contents" }} />;
});

export const Icon = memo(function Icon({ name, size = 16 }: { name: string; size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="icon"
    dangerouslySetInnerHTML={{ __html: ICONS[name] }} />;
});
