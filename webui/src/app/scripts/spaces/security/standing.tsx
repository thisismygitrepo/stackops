import type { ReactNode } from "react";
import { Icon } from "../../../../scripts/dom";
import { Button } from "../../controls";
import { PostureRing, type Standing } from "./posture_ring";
import { failureWords } from "./words";

type CardProps = { tone: string; title: string; body: ReactNode; standing: Standing; settled?: boolean; facts?: ReactNode; actions?: ReactNode };

// The answer a view opens with, for this machine and for one scan alike: the ring, a headline in the colour of what was found, a sentence
// on what to do about it, and at most one button.
export function StandingCard({ tone, title, body, standing, settled = false, facts, actions }: CardProps) {
  return (
    <div className={`posture ${tone}`}>
      <PostureRing {...standing} tone={tone} settled={settled} />
      <div className="posture-text">
        <h3>
          {tone === "bad" && <Icon name="alert" size={20} />}
          {title}
        </h3>
        <p>{body}</p>
        {facts && <div className="project-facts">{facts}</div>}
      </div>
      {actions && <div className="posture-actions">{actions}</div>}
    </div>
  );
}

// Something that did not load: what it was, in the view's own words, a way to try again, and what the program said behind "Details".
export function Failed({ title, plain, error, retry }: { title: string; plain: string; error: string; retry?(): void }) {
  const { text, detail } = failureWords(error, plain);
  return (
    <div className="notice bad">
      <span className="notice-glyph">
        <Icon name="alert" size={22} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {retry && (
        <Button small glyph="refresh" onClick={retry}>
          Try again
        </Button>
      )}
      {detail && (
        <details className="scan-said">
          <summary>Details</summary>
          <code>{detail}</code>
        </details>
      )}
    </div>
  );
}
