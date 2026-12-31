import type { ActivityView, CatalogId, CatalogView } from "../../../../api/contracts";
import { YEAR_DAYS, bandOf, daysSince, type Band, type Scope, type Sort } from "./activity_words";

// `installed` keeps only the apps on this machine. `others` lets in the apps that cannot be installed on this system, which stay out otherwise.
export type Flag = "installed" | "others";
export type Filters = { term: string; flags: Set<Flag>; bands: Set<Band>; catalog: Scope };
export type Model = ReturnType<typeof prepare>;
export type Project = Model["projects"][number];

export function prepare(view: ActivityView) {
  const now = Date.now();
  const projects = view.projects.map((project) => {
    const days = daysSince(project.last_commit, now);
    return { ...project, days, band: bandOf(days), haystack: `${project.name} ${project.repository} ${project.summary}`.toLowerCase() };
  });
  const catalogs = new Map<CatalogId, CatalogView>(view.catalogs.map((catalog) => [catalog.id, catalog]));
  return { projects, catalogs, reportPath: view.report_path };
}

function inCatalog(project: Project, catalog: Scope) {
  return catalog === "both" ? !(project.catalog === "library" && project.replaced) : project.catalog === catalog;
}

export function narrow(projects: Project[], filters: Filters) {
  const terms = filters.term.toLowerCase().split(/\s+/).filter(Boolean);
  const catalogCounts = { both: 0, library: 0, user: 0 };
  const bandCounts: Record<Band, number> = { month: 0, half: 0, year: 0, two: 0, older: 0, none: 0 };
  const flagCounts = { installed: 0, others: 0 };
  const rows: Project[] = [];
  let longest = YEAR_DAYS;
  for (const project of projects) {
    const here = filters.flags.has("others") || project.offered;
    if (here && inCatalog(project, "both")) catalogCounts.both++;
    if (here) catalogCounts[project.catalog]++;
    if (!inCatalog(project, filters.catalog)) continue;
    if (here) longest = Math.max(longest, project.days ?? 0);
    if (!terms.every((term) => project.haystack.includes(term))) continue;
    const installed = !filters.flags.has("installed") || project.installed;
    const banded = !filters.bands.size || filters.bands.has(project.band);
    if (banded && project.installed && here) flagCounts.installed++;
    if (banded && !project.offered && installed) flagCounts.others++;
    if (!installed || !here) continue;
    bandCounts[project.band]++;
    if (banded) rows.push(project);
  }
  return { rows, longest, catalogCounts, bandCounts, flagCounts };
}

const collator = new Intl.Collator(undefined, { sensitivity: "base" });

export function sortRows(rows: Project[], by: Sort) {
  return rows.toSorted((left, right) => {
    if (by !== "name") {
      if (left.days === null && right.days !== null) return 1;
      if (left.days !== null && right.days === null) return -1;
      if (left.days !== null && right.days !== null && left.days !== right.days) return by === "oldest" ? right.days - left.days : left.days - right.days;
    }
    return collator.compare(left.name, right.name);
  });
}

export function readingOf(projects: Project[], catalog: CatalogId) {
  const byDay = new Map<string, string[]>();
  let unread = 0;
  for (const project of projects) {
    if (project.catalog !== catalog) continue;
    if (!project.last_commit) unread++;
    const moment = project.checked_at;
    if (!moment) continue;
    const day = moment.slice(0, 10);
    const readings = byDay.get(day);
    if (readings) readings.push(moment);
    else byDay.set(day, [moment]);
  }
  const [common = []] = [...byDay.values()].sort((left, right) => right.length - left.length);
  return { usual: common.sort().at(-1) ?? "", mixed: byDay.size > 1, unread };
}
