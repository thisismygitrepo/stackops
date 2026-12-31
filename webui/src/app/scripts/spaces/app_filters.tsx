import type { SoftwareApp, SoftwareCatalog } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { BUNDLE_TITLES } from "../catalog";
import { Combo, type ComboOption } from "../combo";
import { Segments } from "../controls";
import { plural } from "../words";
import type { Picked } from "./apps/selection";

// What narrows the catalog besides the search box: where an app stands on this machine, and one topic, which is a category or a bundle.
// Picking a bundle lets go of the category and the other way round, so the number beside a name is what the list then shows.
export type Status = "all" | "installed" | "new" | "mine" | "picked";
export type Filters = { status: Status; category: string; bundle: string };
export const NO_FILTERS: Filters = { status: "all", category: "", bundle: "" };
const STATUSES = ["all", "installed", "new", "mine", "picked"] as const;
const STATUS_WORDS: Record<Status, string> = { all: "All", installed: "Installed", new: "Not installed", mine: "My catalog", picked: "Selected" };

export const bundleTitle = (name: string) => BUNDLE_TITLES[name] ?? name;

export function inTopic(catalog: SoftwareCatalog, { category, bundle }: Filters) {
  const members = bundle ? new Set(catalog.bundles.find(candidate => candidate.name === bundle)?.apps) : null;
  return (app: SoftwareApp) => (members ? members.has(app.name) : !category || app.categories.includes(category));
}

export function inStatus(status: Status, picked: Picked) {
  return (app: SoftwareApp) =>
    status === "installed" ? app.installed : status === "new" ? !app.installed : status === "mine" ? app.mine : status !== "picked" || picked.has(app.name);
}

type Props = { catalog: SoftwareCatalog; filters: Filters; change: (next: Filters) => void };

// `pool` is what the search box and the topic leave before the status narrows it: what the numbers on the buttons count.
export function StatusPicker({ catalog, filters, change, pool, picked }: Props & { pool: SoftwareApp[]; picked: Picked }) {
  const offered = STATUSES.filter(
    status => status === filters.status || (status === "mine" ? catalog.apps.some(app => app.mine) : status !== "picked" || picked.size > 0),
  );
  return (
    <Segments
      options={offered.map(status => [status, `${STATUS_WORDS[status]} · ${pool.filter(inStatus(status, picked)).length.toLocaleString()}`] as const)}
      chosen={filters.status}
      onPick={status => change({ ...filters, status })}
    />
  );
}

export function TopicPickers({ catalog, filters, change }: Props) {
  const mark = (current: boolean) => current && <Icon name="check" size={14} />;
  const sizes = new Map<string, number>();
  for (const app of catalog.apps) for (const label of app.categories) sizes.set(label, (sizes.get(label) ?? 0) + 1);
  const installed = new Set(catalog.apps.filter(app => app.installed).map(app => app.name));
  const category = (value: string, label: string, amount: number, current: boolean): ComboOption => ({
    value,
    label,
    fill: false,
    trail: (
      <span className="pick-tally">
        {mark(current)}
        <b>{amount.toLocaleString()}</b>
      </span>
    ),
  });
  return (
    <>
      <Combo<ComboOption>
        readOnly
        label="Category"
        glyph="layers"
        value={catalog.categories.find(candidate => candidate.label === filters.category)?.title ?? "All categories"}
        suggest={() => [
          category("", "All categories", catalog.apps.length, !filters.category && !filters.bundle),
          ...catalog.categories.map(({ label, title }) => category(label, title, sizes.get(label) ?? 0, label === filters.category)),
        ]}
        onPick={({ value }) => change({ ...filters, category: value, bundle: "" })}
      />
      <Combo<ComboOption>
        readOnly
        label="Bundle"
        glyph="cube"
        value={filters.bundle ? bundleTitle(filters.bundle) : "Bundles"}
        suggest={() => [
          ...(filters.bundle ? [{ value: "", label: "No bundle", fill: false }] : []),
          ...catalog.bundles.map(({ name, apps }) => {
            const missing = apps.filter(app => !installed.has(app)).length;
            return {
              value: name,
              label: bundleTitle(name),
              hint: `${plural(apps.length, "app")} · ${missing ? `${missing} not installed` : "all installed"}`,
              fill: false,
              trail: <span className="pick-tally">{mark(name === filters.bundle)}</span>,
            };
          }),
        ]}
        onPick={({ value }) => change({ ...filters, bundle: value, category: "" })}
      />
    </>
  );
}

// The apps that hold every word typed, the ones whose name is or starts with the first word ahead of the rest.
export function searchIndex(catalog: SoftwareCatalog | undefined) {
  const rows =
    catalog?.apps.map(app => ({
      app,
      name: app.name.toLowerCase(),
      haystack: `${app.name} ${app.summary} ${app.categories.join(" ")}`.toLowerCase(),
    })) ?? [];
  return (text: string) => {
    const terms = text.trim().toLowerCase().split(/\s+/);
    if (!terms[0]) return catalog?.apps ?? [];
    const rank = (name: string) => (name === terms[0] ? 0 : name.startsWith(terms[0]) ? 1 : name.includes(terms[0]) ? 2 : 3);
    return rows
      .filter(({ haystack }) => terms.every(term => haystack.includes(term)))
      .sort((left, right) => rank(left.name) - rank(right.name))
      .map(({ app }) => app);
  };
}
