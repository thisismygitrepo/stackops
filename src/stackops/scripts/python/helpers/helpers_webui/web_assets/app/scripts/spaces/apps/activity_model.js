import { BANDS, YEAR_DAYS, bandOf, daysSince } from "./activity_words.js";

// The switches beside the search box. Each narrows the list to the apps it is true of.
export const FLAGS = {
  installed: (project) => project.installed,
  offered: (project) => project.offered,
};

// What the server read, with what the page works out once per reading: how long ago each last commit was, which step that falls in, and
// the words a search looks through.
export function prepare(view, now) {
  const projects = view.projects.map((project) => {
    const days = daysSince(project.last_commit, now);
    return { ...project, days, band: bandOf(days), haystack: `${project.name} ${project.repository} ${project.summary}`.toLowerCase() };
  });
  return { projects, catalogs: Object.fromEntries(view.catalogs.map((catalog) => [catalog.id, catalog])), reportPath: view.report_path };
}

// With both catalogs shown, an app that is in both is listed once, as the entry of the person's own catalog: that is the one every command uses.
export const inCatalog = (project, catalog) => (catalog === "both" ? !(project.catalog === "library" && project.replaced) : project.catalog === catalog);

export const catalogCounts = (projects) => Object.fromEntries(["both", "library", "user"].map((catalog) => [catalog, projects.filter((project) => inCatalog(project, catalog)).length]));

// The longest silence in the catalog on show, which is what a full bar stands for. Never under a year, so a catalog of lively projects does
// not draw a week as a full bar.
export const longestQuiet = (projects, catalog) => Math.max(YEAR_DAYS, ...projects.filter((project) => inCatalog(project, catalog)).map((project) => project.days ?? 0));

export const isNarrowed = (filters) => filters.term.trim() !== "" || filters.flags.size > 0 || filters.bands.size > 0;

// The list, and the numbers on the controls. Each number says how many apps the list would hold with that control on and the others left
// as they are, so the steps of the bar describe what the search and the switches have left.
export function narrow(projects, filters) {
  const terms = filters.term.toLowerCase().split(/\s+/).filter(Boolean);
  const base = projects.filter((project) => inCatalog(project, filters.catalog) && terms.every((word) => project.haystack.includes(word)));
  const flagged = (project, except) => [...filters.flags].every((flag) => flag === except || FLAGS[flag](project));
  const banded = (project) => filters.bands.size === 0 || filters.bands.has(project.band);
  const pool = base.filter((project) => flagged(project));
  const bandCounts = Object.fromEntries(BANDS.map((band) => [band.id, 0]));
  for (const project of pool) bandCounts[project.band] += 1;
  const flagCounts = Object.fromEntries(Object.keys(FLAGS).map((flag) => [flag, base.filter((project) => FLAGS[flag](project) && flagged(project, flag) && banded(project)).length]));
  return { rows: pool.filter(banded), pool, bandCounts, flagCounts };
}

const byName = (left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" });

// Apps with no date saved go last in either order: there is nothing to rank them by.
export function sortRows(rows, by) {
  if (by === "name") return [...rows].sort(byName);
  const dated = rows.filter((project) => project.days !== null).sort((left, right) => (by === "oldest" ? right.days - left.days : left.days - right.days) || byName(left, right));
  return [...dated, ...rows.filter((project) => project.days === null).sort(byName)];
}

// When a catalog's dates were read from GitHub. A refresh reads them all at once, and an app added since has a later reading of its own, so
// the answer is the day most of them were read on: `usual` is the last reading of that day, and `mixed` says some were read on another day.
// `unread` counts the apps with no date at all.
export function readingOf(projects, catalog) {
  const mine = projects.filter((project) => project.catalog === catalog);
  const byDay = new Map();
  for (const { checked_at: moment } of mine) if (moment) byDay.set(moment.slice(0, 10), [...(byDay.get(moment.slice(0, 10)) ?? []), moment]);
  const [common = []] = [...byDay.values()].sort((left, right) => right.length - left.length);
  return { usual: [...common].sort().at(-1) ?? "", mixed: byDay.size > 1, unread: mine.filter((project) => project.last_commit === "").length };
}
