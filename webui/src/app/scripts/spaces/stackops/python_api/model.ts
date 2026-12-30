import { type ARRANGEMENTS, KIND_CHIPS, MODULE_KINDS, PACKAGE, chipKindOf } from "./words";
import type * as Wire from "../../../../../api/contracts";

export interface BrowseEntry extends Wire.ApiEntry {
  short: string;
  top: string;
  isModule: boolean;
  fresh: boolean;
  children: BrowseEntry[];
  members: BrowseEntry[];
  leaves: number;
  holds: string;
  found: Record<(typeof PLACES)[number], string>;
}
export type BrowseModel = ReturnType<typeof buildModel>;
export type BrowseItem = { entry: BrowseEntry; match: { place: (typeof PLACES)[number] }; depth: number; held?: boolean; shown?: number };
export type BrowseFilters = { terms: string[]; tops: Set<string>; kinds: Set<string>; flags: Set<keyof typeof FLAG_TESTS> };
export interface BrowseState {
  filters: BrowseFilters;
  arrangement: (typeof ARRANGEMENTS)[number][0];
  opened: Set<string>;
  query: string;
  limit: number;
}
export interface BrowseOptions {
  narrowed: boolean;
  term: string;
  picked: string;
  flat: boolean;
  isOpen(entry: BrowseEntry): boolean;
  onToggle(entry: BrowseEntry): void;
}

// Where a word was found, most telling first: a row found by its name comes before one found by its description.
const PLACES = ["names", "summary", "story", "file"] as const;
const PLAIN = { place: "names" } as const;

// The server's flat list, made ready to show: every entry with its short name, what it is searched by, the entries it holds and the
// top-level package it is under; the modules, which the list is grouped by; and the counts the page shows.
export function buildModel(view: Wire.ApiView) {
  const missing = new Set(view.shipped?.missing ?? []);
  const byName = new Map<string, BrowseEntry>();
  const entries = view.entries.map(raw => {
    const short = raw.name.slice(raw.name.lastIndexOf(".") + 1);
    // A summary that only repeats the name says nothing, which is what the graph writes when there is no docstring.
    const help = raw.help === short || raw.help === raw.name ? "" : raw.help;
    const entry: BrowseEntry = {
      ...raw,
      short,
      help,
      top: raw.name.split(".")[1] ?? "",
      isModule: MODULE_KINDS.includes(raw.kind),
      fresh: missing.has(raw.name),
      children: [],
      leaves: 1,
      members: [],
      holds: "",
      found: {
        names: `${raw.name} ${raw.kind}`.toLowerCase(),
        summary: `${help} ${raw.signature}`.toLowerCase(),
        story: raw.doc.toLowerCase(),
        file: `${raw.file} ${raw.pages.join(" ")}`.toLowerCase(),
      },
    };
    byName.set(entry.name, entry);
    return entry;
  });
  for (const entry of entries) byName.get(entry.owner)?.children.push(entry);
  // What is counted and listed: the things to import. A package that only holds modules is a heading, not an entry of its own.
  const modules = entries.filter(entry => entry.isModule && entry.file !== "");
  const members = entries.filter(entry => !entry.isModule);
  const topCounts = new Map<string, number>();
  const kinds: Record<string, number> = { class: 0, function: 0, method: 0, constant: 0 };
  for (const member of members) {
    byName.get(member.module)?.members.push(member);
    topCounts.set(member.top, (topCounts.get(member.top) ?? 0) + 1);
    const kind = chipKindOf(member);
    kinds[kind] = (kinds[kind] ?? 0) + 1;
  }
  for (const entry of entries) {
    if (!entry.isModule) continue;
    // What a module holds, in a line, for one that says nothing of itself.
    entry.holds = KIND_CHIPS.map(([kind, , one, many]) => [entry.members.filter(member => chipKindOf(member) === kind).length, one, many] as const)
      .filter(([count]) => count > 0)
      .map(([count, one, many]) => `${count} ${count === 1 ? one : many}`)
      .join(", ");
  }
  const sized = (entry: BrowseEntry): number =>
    (entry.leaves = entry.children.length === 0 ? 1 : entry.children.reduce((total, child) => total + sized(child), 0));
  const roots = entries.filter(entry => entry.owner === "");
  roots.forEach(sized);
  const tops = [...new Set(modules.map(module => module.top))].map((name: string) => ({ name, count: topCounts.get(name) ?? 0 }));
  const depthOf = (entry: BrowseEntry) => entry.name.split(".").length - 1;
  return {
    entries,
    byName,
    modules,
    members,
    roots,
    tops,
    deepest: Math.max(...entries.map(depthOf)),
    counts: {
      entries: members.length,
      modules: modules.length,
      pages: new Set(modules.flatMap(module => module.pages)).size,
      fresh: members.filter(entry => entry.fresh).length,
      described: members.filter(entry => entry.doc !== "").length,
      kinds,
    },
  };
}

function matchOf(entry: BrowseEntry, terms: string[]) {
  let worst = 0;
  for (const term of terms) {
    const place = PLACES.findIndex(name => entry.found[name].includes(term));
    if (place < 0) return null;
    worst = Math.max(worst, place);
  }
  return { place: PLACES[worst] };
}

const FLAG_TESTS = { fresh: (entry: BrowseEntry) => entry.fresh, described: (entry: BrowseEntry) => entry.doc !== "" };

export const isNarrowed = ({ terms, tops, kinds, flags }: BrowseFilters) => terms.length > 0 || tops.size > 0 || kinds.size > 0 || flags.size > 0;

// The rows on show. By module, each module that fits or holds something that fits comes with those members under it, a class's methods
// after the class; one that is not narrowed shows its members only when it was opened. A to Z, the members alone, by their short names.
export function visibleRows(
  model: BrowseModel,
  filters: BrowseFilters,
  { arrangement, isOpen }: { arrangement: BrowseState["arrangement"]; isOpen(entry: BrowseEntry): boolean },
) {
  const narrowed = isNarrowed(filters);
  const searching = filters.terms.length > 0;
  const passes = (entry: BrowseEntry) =>
    (filters.tops.size === 0 || filters.tops.has(entry.top)) &&
    (filters.kinds.size === 0 || filters.kinds.has(chipKindOf(entry))) &&
    [...filters.flags].every(flag => FLAG_TESTS[flag](entry));
  const fit = (entry: BrowseEntry) => (passes(entry) ? (searching ? matchOf(entry, filters.terms) : PLAIN) : null);
  if (arrangement === "name") {
    return model.members
      .map(entry => ({ entry, match: fit(entry), depth: 0 }))
      .filter((item): item is BrowseItem => item.match !== null)
      .sort((left, right) => left.entry.short.localeCompare(right.entry.short) || left.entry.name.localeCompare(right.entry.name));
  }
  const rows: BrowseItem[] = [];
  for (const module of model.modules) {
    // A module fits by what is typed alone, as the kinds and the properties are about what it holds.
    const own =
      searching && filters.kinds.size === 0 && filters.flags.size === 0 && (filters.tops.size === 0 || filters.tops.has(module.top))
        ? matchOf(module, filters.terms)
        : null;
    const inside = narrowed
      ? module.members
          .map(entry => ({ entry, match: fit(entry), depth: entry.kind === "method" ? 2 : 1 }))
          .filter((item): item is BrowseItem => item.match !== null)
      : [];
    if (narrowed && !own && inside.length === 0) continue;
    rows.push({ entry: module, match: own ?? PLAIN, depth: 0, held: narrowed && !own, shown: narrowed ? inside.length : module.members.length });
    if (narrowed) rows.push(...inside);
    else if (isOpen(module)) rows.push(...module.members.map(entry => ({ entry, match: PLAIN, depth: entry.kind === "method" ? 2 : 1 })));
  }
  return rows;
}

// How many boxes and arrows the graph has down to a level, the root among the boxes: what a Graphviz export of that depth holds.
export function sizeAt(model: BrowseModel, depth: number) {
  const boxes = 1 + model.entries.filter(entry => entry.name.split(".").length - 1 <= depth).length;
  return { boxes, arrows: boxes - 1 };
}

// The graph as the points of a chart: the package, then every entry under the one that holds it, coloured by its top-level package.
export function chartPoints(model: BrowseModel) {
  const legend = model.roots.map(entry => entry.short);
  const points = [
    {
      id: PACKAGE,
      label: PACKAGE,
      parent: "",
      value: model.roots.reduce((total, entry) => total + entry.leaves, 0),
      series: -1,
      line: PACKAGE,
      text: "What StackOps offers to Python code",
    },
  ];
  const series = new Map(legend.map((name, index) => [name, index]));
  for (const entry of model.entries) {
    points.push({
      id: entry.name,
      label: entry.short,
      parent: entry.owner || PACKAGE,
      value: entry.leaves,
      series: series.get(entry.top) ?? -1,
      line: entry.name,
      text: entry.help || entry.signature,
    });
  }
  return { points, legend };
}
