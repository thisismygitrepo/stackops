import { KIND_CHIPS, MODULE_KINDS, PACKAGE, chipKindOf } from "./words.js";

// Where a word was found, most telling first: a row found by its name comes before one found by its description.
const PLACES = ["names", "summary", "story", "file"];
const PLAIN = { place: "names" };

// The server's flat list, made ready to show: every entry with its short name, what it is searched by, the entries it holds and the
// top-level package it is under; the modules, which the list is grouped by; and the counts the page shows.
export function buildModel(view) {
  const missing = new Set(view.shipped?.missing ?? []);
  const byName = new Map();
  const entries = view.entries.map((raw) => {
    const short = raw.name.slice(raw.name.lastIndexOf(".") + 1);
    // A summary that only repeats the name says nothing, which is what the graph writes when there is no docstring.
    const help = raw.help === short || raw.help === raw.name ? "" : raw.help;
    const entry = { ...raw, short, help, top: raw.name.split(".")[1] ?? "", isModule: MODULE_KINDS.includes(raw.kind), fresh: missing.has(raw.name), children: [], leaves: 1 };
    entry.found = { names: `${raw.name} ${raw.kind}`.toLowerCase(), summary: `${help} ${raw.signature}`.toLowerCase(), story: raw.doc.toLowerCase(), file: `${raw.file} ${raw.pages.join(" ")}`.toLowerCase() };
    byName.set(entry.name, entry);
    return entry;
  });
  for (const entry of entries) byName.get(entry.owner)?.children.push(entry);
  // What is counted and listed: the things to import. A package that only holds modules is a heading, not an entry of its own.
  const modules = entries.filter((entry) => entry.isModule && entry.file !== "");
  const members = entries.filter((entry) => !entry.isModule);
  for (const entry of entries) {
    if (!entry.isModule) continue;
    entry.members = members.filter((member) => member.module === entry.name);
    // What a module holds, in a line, for one that says nothing of itself.
    entry.holds = KIND_CHIPS.map(([kind, , one, many]) => [entry.members.filter((member) => chipKindOf(member) === kind).length, one, many]).filter(([count]) => count > 0).map(([count, one, many]) => `${count} ${count === 1 ? one : many}`).join(", ");
  }
  const sized = (entry) => (entry.leaves = entry.children.length === 0 ? 1 : entry.children.reduce((total, child) => total + sized(child), 0));
  const roots = entries.filter((entry) => entry.owner === "");
  roots.forEach(sized);
  const tops = [...new Set(modules.map((module) => module.top))].map((name) => ({ name, count: members.filter((entry) => entry.top === name).length }));
  const depthOf = (entry) => entry.name.split(".").length - 1;
  return {
    entries, byName, modules, members, roots, tops,
    deepest: Math.max(...entries.map(depthOf)),
    counts: {
      entries: members.length, modules: modules.length, pages: new Set(modules.flatMap((module) => module.pages)).size, fresh: members.filter((entry) => entry.fresh).length,
      described: members.filter((entry) => entry.doc !== "").length, kinds: Object.fromEntries(KIND_CHIPS.map(([kind]) => [kind, members.filter((entry) => chipKindOf(entry) === kind).length])),
    },
  };
}

function matchOf(entry, terms) {
  let worst = 0;
  for (const term of terms) {
    const place = PLACES.findIndex((name) => entry.found[name].includes(term));
    if (place < 0) return null;
    worst = Math.max(worst, place);
  }
  return { place: PLACES[worst] };
}

const FLAG_TESTS = { fresh: (entry) => entry.fresh, described: (entry) => entry.doc !== "" };

export const isNarrowed = ({ terms, tops, kinds, flags }) => terms.length > 0 || tops.size > 0 || kinds.size > 0 || flags.size > 0;

// The rows on show. By module, each module that fits or holds something that fits comes with those members under it, a class's methods
// after the class; one that is not narrowed shows its members only when it was opened. A to Z, the members alone, by their short names.
export function visibleRows(model, filters, { arrangement, isOpen }) {
  const narrowed = isNarrowed(filters);
  const searching = filters.terms.length > 0;
  const passes = (entry) => (filters.tops.size === 0 || filters.tops.has(entry.top)) && (filters.kinds.size === 0 || filters.kinds.has(chipKindOf(entry))) && [...filters.flags].every((flag) => FLAG_TESTS[flag](entry));
  const fit = (entry) => (passes(entry) ? (searching ? matchOf(entry, filters.terms) : PLAIN) : null);
  if (arrangement === "name") {
    return model.members.map((entry) => ({ entry, match: fit(entry), depth: 0 })).filter((item) => item.match).sort((left, right) => left.entry.short.localeCompare(right.entry.short) || left.entry.name.localeCompare(right.entry.name));
  }
  const rows = [];
  for (const module of model.modules) {
    // A module fits by what is typed alone, as the kinds and the properties are about what it holds.
    const own = searching && filters.kinds.size === 0 && filters.flags.size === 0 && (filters.tops.size === 0 || filters.tops.has(module.top)) ? matchOf(module, filters.terms) : null;
    const inside = narrowed ? module.members.map((entry) => ({ entry, match: fit(entry), depth: entry.kind === "method" ? 2 : 1 })).filter((item) => item.match) : [];
    if (narrowed && !own && inside.length === 0) continue;
    rows.push({ entry: module, match: own ?? PLAIN, depth: 0, held: narrowed && !own, shown: narrowed ? inside.length : module.members.length });
    if (narrowed) rows.push(...inside);
    else if (isOpen(module)) rows.push(...module.members.map((entry) => ({ entry, match: PLAIN, depth: entry.kind === "method" ? 2 : 1 })));
  }
  return rows;
}

// How many boxes and arrows the graph has down to a level, the root among the boxes: what a Graphviz export of that depth holds.
export function sizeAt(model, depth) {
  const boxes = 1 + model.entries.filter((entry) => entry.name.split(".").length - 1 <= depth).length;
  return { boxes, arrows: boxes - 1 };
}

// The graph as the points of a chart: the package, then every entry under the one that holds it, coloured by its top-level package.
export function chartPoints(model) {
  const legend = model.roots.map((entry) => entry.short);
  const points = [{ id: PACKAGE, label: PACKAGE, parent: "", value: model.roots.reduce((total, entry) => total + entry.leaves, 0), series: -1, line: PACKAGE, text: "What StackOps offers to Python code" }];
  for (const entry of model.entries) {
    points.push({ id: entry.name, label: entry.short, parent: entry.owner || PACKAGE, value: entry.leaves, series: legend.indexOf(entry.top), line: entry.name, text: entry.help || entry.signature });
  }
  return { points, legend };
}
