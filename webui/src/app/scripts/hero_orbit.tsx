import { memo, type CSSProperties } from "react";
import { Icon } from "../../scripts/DomNode";
import { SPACES } from "./catalog";

const RINGS = [
  { inset: 0, start: "-24deg", tone: "--violet" },
  { inset: 34, start: "36deg", tone: "--azure" },
  { inset: 70, start: "-54deg", tone: "--mint" },
];
const spaces = SPACES.filter((space) => space.id !== "home");

export const HeroOrbit = memo(function HeroOrbit() {
  return (
    <div className="hero-orbit" aria-hidden="true">
      {RINGS.map((ring, ringIndex) => {
        const radius = 125 - ring.inset;
        const members = spaces.filter((_, index) => index % RINGS.length === ringIndex);
        const style = {
          inset: ring.inset,
          "--tone": `var(${ring.tone})`,
          "--start": ring.start,
        } satisfies CSSProperties & Record<`--${string}`, string>;
        return (
          <i className="orbit-ring" style={style} key={ring.tone}>
            <i className="orbit-spin">
              {members.map((space, index) => {
                const angle = (index / members.length) * Math.PI * 2 + ringIndex * 0.7;
                const left = `calc(50% + ${Math.cos(angle) * radius}px)`;
                const top = `calc(50% + ${Math.sin(angle) * radius}px)`;
                return (
                  <span className="orbit-chip" key={space.id} style={{ left, top }}>
                    <Icon name={space.glyph} size={15} />
                  </span>
                );
              })}
            </i>
          </i>
        );
      })}
      <img className="orbit-core" src="/assets/favicon.svg" alt="" />
    </div>
  );
});
