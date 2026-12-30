import type { CSSProperties, ReactNode } from "react";
import type { CommandNode } from "../../scripts/state";
import { Icon } from "../../scripts/dom";
import type { AppContext } from "./context";
import { blurbOf, hueOf, titleOf } from "./words";

export function Tile({ size, icon, hue, emoji }: { size: number; icon: string; hue: number; emoji?: boolean }) {
  return (
    <span className={emoji ? "tile emoji" : "tile"} style={{ "--size": size + "px", "--hue": hue } as CSSProperties}>
      {emoji ? icon : <Icon name={icon} size={Math.round(size * 0.46)} />}
    </span>
  );
}

type Card = { emoji: string; name: string; title: string; blurb: string; children?: ReactNode };

function CardContent({ emoji, name, title, blurb, children }: Card) {
  return (
    <>
      <Tile emoji icon={emoji} hue={hueOf(name)} size={40} />
      <span className="tool-card-text">
        <strong>{title}</strong>
        <span>{blurb}</span>
        {children}
      </span>
      <Icon name="arrow" size={14} />
    </>
  );
}

export function LinkCard({ href, ...card }: Card & { href: string }) {
  return (
    <a className="tool-card lit" href={href}>
      <CardContent {...card} />
    </a>
  );
}

export function ToolCard({
  tools,
  node,
  label,
  title,
  className,
  children,
}: {
  tools: AppContext["tools"];
  node: CommandNode;
  label?: string;
  title?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <button type="button" title={title} className={className ? `tool-card lit ${className}` : "tool-card lit"} onClick={() => tools.open(node.path)}>
      <CardContent name={node.path} title={label ?? titleOf(node)} blurb={blurbOf(node)} emoji={node.icon || "✨"}>
        {children}
      </CardContent>
    </button>
  );
}
