import type * as Wire from "../../../../../api/contracts";
import type { createActions } from "./actions";
import { type GROUPINGS, type ORDERS, KINDS, MANNERS, SCOPES, whoseWords } from "./words";

export type StartupModel = ReturnType<typeof buildModel>;
export type StartupItem = StartupModel["entries"][number];
export type StartupGroup = ReturnType<typeof groupsOf>[number];
export type StartupFacet = keyof typeof FACETS;
export interface StartupView {
  system: boolean;
  term: string;
  picks: Record<StartupFacet, Set<string>>;
  group: typeof GROUPINGS[number][0];
  order: typeof ORDERS[number][0];
  shown: Map<string, number>;
  busy: Set<string>;
}
export type StartupHandlers = ReturnType<typeof createActions> & {
  open(entry: StartupItem): void;
  more(group: string, limit: number): void;
};
export interface StartupSummary {
  view: StartupView;
  toggle(facet: StartupFacet, value: string): void;
  pickCell(scope: Wire.AutostartScope, manner: Wire.StartManner): void;
  setSystem(on: boolean, whose?: Wire.Whose): void;
}

// Off comes first: an entry that is turned off is not loaded, and saying "not running" about it would hide the reason.
const stateOf = (entry: Wire.StartupEntry): keyof typeof STATE_RANK => (!entry.enabled ? "off" : entry.live === "running" ? "running" : entry.live === "unknown" ? "" : (entry.last_exit ?? 0) > 0 ? "trouble" : "resting");

export function buildModel(picture: Wire.StartupPicture) {
  const entries = picture.entries.map((entry) => ({
    ...entry,
    state: stateOf(entry),
    hay: [entry.title, entry.name, entry.description, entry.source, entry.owner, entry.program, entry.file].join("\n").toLowerCase(),
  }));
  return { platform: picture.platform, notes: picture.notes, entries, readAt: Date.now(), tellsState: entries.some((entry) => entry.state !== "") };
}

// The ways the list can be narrowed, each by one fact about an entry. Several values of one fact widen it, different facts narrow it.
export const FACETS = {
  scopes: (entry: StartupItem) => entry.scope,
  manners: (entry: StartupItem) => entry.manner,
  whose: (entry: StartupItem) => entry.whose,
  kinds: (entry: StartupItem) => entry.category,
  states: (entry: StartupItem) => entry.state,
};

export const emptyPicks = (): StartupView["picks"] => ({ scopes: new Set(), manners: new Set(), whose: new Set(), kinds: new Set(), states: new Set() });
export const isNarrowed = (view: StartupView) => view.term.trim() !== "" || Object.values(view.picks).some((picked) => picked.size > 0);

// What the page is about: everything, or everything but the standard parts of the system. The picture at the top counts these.
export const inUniverse = (model: StartupModel, view: StartupView) => model.entries.filter((entry) => view.system || !entry.stock);

export function matching(model: StartupModel, view: StartupView) {
  const term = view.term.trim().toLowerCase();
  const active = (Object.keys(FACETS) as StartupFacet[]).filter((id) => view.picks[id].size);
  return inUniverse(model, view).filter((entry) => (!term || entry.hay.includes(term)) && active.every((id) => view.picks[id].has(FACETS[id](entry))));
}

export function tally(entries: StartupItem[], of: (entry: StartupItem) => string) {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(of(entry), (counts.get(of(entry)) ?? 0) + 1);
  return counts;
}

const byTitle = (left: StartupItem, right: StartupItem) => left.title.localeCompare(right.title, undefined, { sensitivity: "base" }) || left.name.localeCompare(right.name);
const STATE_RANK = { running: 0, trouble: 1, resting: 2, "": 3, off: 4 };
const ORDER: Record<StartupView["order"], typeof byTitle> = {
  name: byTitle,
  // Entries nobody can be named for go last.
  owner: (left, right) => Number(left.owner === "") - Number(right.owner === "") || left.owner.localeCompare(right.owner, undefined, { sensitivity: "base" }) || byTitle(left, right),
  running: (left, right) => STATE_RANK[left.state] - STATE_RANK[right.state] || byTitle(left, right),
};

// The list in sections, by what `view.group` says. A section nothing falls in is left out.
export function groupsOf(entries: StartupItem[], view: StartupView, platform: string) {
  const whose = whoseWords(platform);
  const plans: Record<StartupView["group"], { id: string; title: string; hint: string; glyph?: string; has(entry: StartupItem): boolean }[]> = {
    when: (Object.keys(SCOPES) as (keyof typeof SCOPES)[]).flatMap((scope) =>
      (Object.keys(MANNERS) as (keyof typeof MANNERS)[]).map((manner) => ({ id: `${scope} ${manner}`, title: `${SCOPES[scope].label}, ${MANNERS[manner].lower}`, hint: MANNERS[manner].hint, glyph: SCOPES[scope].glyph, has: (entry: StartupItem) => entry.scope === scope && entry.manner === manner })),
    ),
    whose: (Object.keys(whose) as (keyof typeof whose)[]).map((id) => ({ id, title: whose[id].label, hint: whose[id].hint, has: (entry: StartupItem) => entry.whose === id })),
    kind: (Object.keys(KINDS) as (keyof typeof KINDS)[]).map((id) => ({ id, title: KINDS[id].long, hint: "", glyph: KINDS[id].glyph, has: (entry: StartupItem) => entry.category === id })),
    none: [{ id: "all", title: "", hint: "", has: () => true }],
  };
  const sorted = [...entries].sort(ORDER[view.order]);
  return plans[view.group].map((plan) => ({ ...plan, entries: sorted.filter(plan.has) })).filter((group) => group.entries.length > 0);
}
