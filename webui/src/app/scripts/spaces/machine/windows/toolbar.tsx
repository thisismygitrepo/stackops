import { type WindowModel, type WindowControls, appCounts, filterChoices } from "./model";
import { Combo } from "../../../combo";
import { Search, Segments } from "../../../controls";
import { remember } from "../../../memory";
import { avatar } from "../../../widgets";
import { plural } from "../../../words";
import { EVERY_APP, MEMORY_ID } from "./words";

export function WindowsToolbar({ model, view, typed }: { model: WindowModel; view: WindowControls; typed: string }) {
  const apps = appCounts(model);
  return (
    <div className="windows-tools">
      <div className="chip-row">
        {filterChoices(model).map(choice => (
          <button
            key={choice.id}
            className="chip-button"
            type="button"
            aria-pressed={view.filter === choice.id}
            onClick={() => view.change({ filter: choice.id })}
          >
            <span>{choice.label}</span>
            <b>{choice.count}</b>
          </button>
        ))}
      </div>
      <div className="windows-tools-side">
        {apps.length >= 2 && (
          <Combo
            value={view.app || EVERY_APP}
            label="Show the windows of one app"
            glyph="apps"
            readOnly
            suggest={async () => [
              { value: "", label: EVERY_APP, hint: plural(model.windows.length, "window"), fill: false },
              ...apps.map(([name, count]) => ({ value: name, label: name, hint: plural(count, "window"), lead: avatar(name, 26), fill: false })),
            ]}
            onPick={option => view.change({ app: option.value })}
          />
        )}
        {model.located && (
          <Segments
            options={
              [
                ["app", "By app"],
                ["size", "Biggest first"],
              ] as const
            }
            chosen={view.order}
            onPick={order => {
              view.change({ order });
              remember(MEMORY_ID, new Map([["order", order]]));
            }}
          />
        )}
        <Search label="Find a window or app" text={typed} change={term => view.change({ term })} />
      </div>
    </div>
  );
}
