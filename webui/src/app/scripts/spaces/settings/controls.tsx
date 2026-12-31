import { memo, useMemo, type ReactNode } from "react";
import { agentButton } from "../../agent_ask";
import type { AppContext } from "../../context";
import { replay } from "../../motion";
import { backLink, refreshButton } from "../../space_kit";
import { pathChip, problemNotice } from "../../widgets";
import { reasonOf } from "./model";
import { BACK_LABEL, HASH } from "./words";

type HeaderProps = {
  context: AppContext;
  title: string;
  lede: string;
  place: { commands: string[]; title?: string; ideas?: string[]; about?: string };
  children?: ReactNode;
  refresh?: () => Promise<void>;
};

// The head the four settings views share: the way back to Home, the title, then Ask an agent, the refresh icon and the view's own action.
export function Header({ context, title, lede, place, children, refresh }: HeaderProps) {
  const ask = useMemo(() => agentButton(context.activity, place), [context.activity, place]);
  const again = useMemo(() => refresh && refreshButton(() => void refresh()), [refresh]);
  return (
    <header className="view-head">
      <div className="view-title">
        {backLink(HASH, BACK_LABEL)}
        <h1>{title}</h1>
        <p>{lede}</p>
      </div>
      <div className="view-actions">
        {ask}
        {again}
        {children}
      </div>
    </header>
  );
}

export const Path = memo(function Path({ path }: { path: string }) {
  const chip = useMemo(() => pathChip(path), [path]);
  return chip;
});

// A view that could not be read: the shared notice, which says the failure in plain words and keeps the original behind Details.
export function Retry({ title, error, retry }: { title: string; error: unknown; retry: () => void }) {
  return problemNotice({ title, error: reasonOf(error), retry });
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
