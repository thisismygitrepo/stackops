import { Children } from "react";
import { backLink } from "../../space_kit";
import { PAGE_ADDRESS, PAGE_TITLE } from "./words";

// The head every view of the page starts with: the way back to the page, the view's title and what it is for, and its buttons. The Toolbox
// draws the page's own title above it, so a view's title is a second-level heading.
export function partHead({ title, lede, actions }: { title: string; lede: string; actions?: React.ReactNode[] }) {
  return (
    <header className="view-head">
      <div className="view-title">
        {backLink(PAGE_ADDRESS, PAGE_TITLE)}
        <h2>{title}</h2>
        {lede && <p>{lede}</p>}
      </div>
      {actions && <div className="view-actions">{Children.toArray(actions)}</div>}
    </header>
  );
}
