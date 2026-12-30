import { memo, type CSSProperties } from "react";
import { hueOf, initialsOf } from "../../words";

export const Avatar = memo(function Avatar({ name, size }: { name: string; size: number }) {
  const style = { "--hue": hueOf(name), "--size": `${size}px` } as CSSProperties;
  return <span className="avatar" style={style}>{initialsOf(name)}</span>;
});
