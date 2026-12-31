import { memo } from "react";
import type { SoftwareApp, SoftwareCategory } from "../../../../api/contracts";
import { plainText } from "../../words";
import { Avatar } from "./avatar";
import { PickButton } from "./selection";

type CardProps = {
  app: SoftwareApp;
  categories: SoftwareCategory[];
  selected: boolean;
  // The first match of what is typed in the search box: Enter there selects it, and the card says so.
  first: boolean;
  toggle: (app: SoftwareApp) => void;
  openDetail: (app: SoftwareApp, categories: SoftwareCategory[]) => Promise<void>;
};

export const Card = memo(function Card({ app, categories, selected, first, toggle, openDetail }: CardProps) {
  const open = () => openDetail(app, categories);
  return (
    <article
      className={`app-card lit${selected ? " picked" : ""}`}
      data-name={app.name}
      tabIndex={0}
      onClick={open}
      onKeyDown={event => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter") void open();
        if (event.key === " ") {
          event.preventDefault();
          toggle(app);
        }
      }}
    >
      <Avatar name={app.name} size={40} />
      <div className="app-text">
        <h3>
          <span>{app.name}</span>
          {app.installed && <span className="pill good">Installed</span>}
        </h3>
        <p>{plainText(app.summary)}</p>
      </div>
      {first && <kbd title="Enter selects this one">↵</kbd>}
      <PickButton name={app.name} installed={app.installed} picked={selected} toggle={() => toggle(app)} />
    </article>
  );
});
