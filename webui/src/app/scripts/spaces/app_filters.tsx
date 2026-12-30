import { useLayoutEffect, useRef } from "react";
import type { SoftwareApp, SoftwareCatalog } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { BUNDLE_TITLES } from "../catalog";

export type Filter = {
  value: string;
  label: string;
  count: number;
  bundle?: string;
  accepts: (app: SoftwareApp) => boolean;
};

export function appFilters(catalog: SoftwareCatalog): Filter[] {
  const counts = new Map<string, number>();
  let installed = 0;
  let mine = 0;
  for (const app of catalog.apps) {
    for (const label of app.categories) counts.set(label, (counts.get(label) ?? 0) + 1);
    if (app.installed) installed++;
    if (app.mine) mine++;
  }
  return [
    { value: "all", label: "Everything", count: catalog.apps.length, accepts: () => true },
    { value: "installed", label: "Installed", count: installed, accepts: app => app.installed },
    { value: "new", label: "Not installed", count: catalog.apps.length - installed, accepts: app => !app.installed },
    ...(mine ? [{ value: "mine", label: "My catalog", count: mine, accepts: (app: SoftwareApp) => app.mine }] : []),
    ...catalog.categories
      .map<Filter>(({ label, title }) => ({
        value: label,
        label: title,
        count: counts.get(label) ?? 0,
        accepts: app => app.categories.includes(label),
      }))
      .sort((left, right) => right.count - left.count),
    ...catalog.bundles.map<Filter>(bundle => {
      const members = new Set(bundle.apps);
      return {
        value: `bundle:${bundle.name}`,
        label: BUNDLE_TITLES[bundle.name] ?? bundle.name,
        count: members.size,
        bundle: bundle.name,
        accepts: app => members.has(app.name),
      };
    }),
  ];
}

export function FilterRow({ shown, active, pick, term }: { shown: Filter[]; active: Filter; pick: (value: string) => void; term: string }) {
  const row = useRef<HTMLDivElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  useLayoutEffect(() => {
    if (!row.current || !selected.current) return;
    const bounds = row.current.getBoundingClientRect();
    const chip = selected.current.getBoundingClientRect();
    if (chip.left < bounds.left + 26 || chip.right > bounds.right - 26) row.current.scrollLeft += chip.left - bounds.left - 26;
    if (moveFocus.current) selected.current.focus({ preventScroll: true });
    moveFocus.current = false;
  }, [active, term]);

  return (
    <div className="filter-row" ref={row}>
      {shown.map(option => {
        const pressed = option === active;
        const title =
          pressed && option.value !== "all"
            ? "Click again to show everything"
            : option.bundle
              ? "A bundle: apps that are installed together"
              : undefined;
        return (
          <button
            type="button"
            className="chip-button"
            aria-pressed={pressed}
            key={option.value}
            ref={pressed ? selected : null}
            title={title}
            onClick={() => {
              moveFocus.current = true;
              pick(pressed ? "all" : option.value);
            }}
          >
            {option.bundle && <Icon name="cube" size={13} />}
            <span>{option.label}</span>
            <b>{option.count}</b>
          </button>
        );
      })}
      {!shown.some(option => option.label.toLowerCase().includes(term)) && <span className="filter-none">No category or bundle matches that.</span>}
    </div>
  );
}
