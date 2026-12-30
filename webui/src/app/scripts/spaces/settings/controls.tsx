import { memo, useMemo, type ReactNode } from "react";
import { Icon } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import type { AppContext } from "../../context";
import { Button } from "../../controls";
import { replay } from "../../motion";
import { pathChip } from "../../widgets";
import { reasonOf } from "./model";
import { BACK_LABEL, HASH } from "./words";

type HeaderProps = {
  context: AppContext;
  title: string;
  lede: string;
  place: { commands: string[]; title?: string; ideas?: string[]; about?: string };
  children: ReactNode;
  refresh?: { title: string; reload: () => Promise<void> };
};

export function Header({ context, title, lede, place, children, refresh }: HeaderProps) {
  const ask = useMemo(() => agentButton(context.activity, place), [context.activity, place]);
  return (
    <header className="view-head">
      <div className="view-title">
        <a href={HASH} className="part-back" title={`Back to ${BACK_LABEL}`}>
          <Icon name="back" size={18} />
          <span>{BACK_LABEL}</span>
        </a>
        <h1>{title}</h1>
        <p>{lede}</p>
      </div>
      <div className="view-actions">
        {ask}
        {children}
        {refresh && (
          <Button glyph="refresh" title={refresh.title} className="settings-again" onClick={refresh.reload}>
            Check again
          </Button>
        )}
      </div>
    </header>
  );
}

export const Path = memo(function Path({ path }: { path: string }) {
  const chip = useMemo(() => pathChip(path), [path]);
  return chip;
});

export function Retry({ title, error, retry }: { title: string; error: unknown; retry: () => void }) {
  return (
    <div className="notice bad">
      <span className="notice-glyph">
        <Icon name="alert" size={22} />
      </span>
      <h3>{title}</h3>
      <p>{reasonOf(error)}</p>
      <Button glyph="refresh" small onClick={retry}>
        Try again
      </Button>
    </div>
  );
}

export function navigate(address: string) {
  if (location.hash === address) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = address;
}

export function focusCard(card: HTMLElement, action: string) {
  card.scrollIntoView({ block: "center" });
  replay(card, "settings-spot");
  const control = card.querySelector<HTMLElement>(`[data-action="${action}"]:enabled, a[data-action="${action}"]`) ?? card.querySelector("input");
  (control ?? card).focus({ preventScroll: true });
}
