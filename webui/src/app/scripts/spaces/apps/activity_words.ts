import type { CatalogId } from "../../../../api/contracts";
import { plural } from "../../words";

export const ACTIVITY_HASH = "#/apps/activity";
export const ADDRESS = "/api/software/activity";
export const REPORT_PATH = "devops software report";
export const REFRESH_PATH = "devops software update-attrs";
export const UPDATE_HASH = "#/machine/update";
export const MY_CATALOG_HASH = "#/home/files/software";
export const MY_CATALOG = { title: "my app catalog", kind: "software" };

const DAY_MILLISECONDS = 86400000;
export const YEAR_DAYS = 365;

// How long ago the last commit was, in steps: the parts of the bar above the list, and what its colours stand for. The order is the order
// on screen, from the projects that are worked on now to the ones nobody has touched for years. `none` is an app with no date saved.
export const BANDS = [
  { id: "month", label: "Past month", upTo: 30 },
  { id: "half", label: "1 to 6 months", upTo: 182 },
  { id: "year", label: "6 to 12 months", upTo: YEAR_DAYS },
  { id: "two", label: "1 to 2 years", upTo: 2 * YEAR_DAYS },
  { id: "older", label: "Over 2 years", upTo: Infinity },
  { id: "none", label: "No date saved", upTo: null },
] as const;
// "Quiet for over a year" is these two steps together.
export const QUIET_BANDS = ["two", "older"] as const;

export const CATALOGS = {
  library: { title: "Built-in catalog", short: "Built in", glyph: "cube", hue: 252 },
  user: { title: "My catalog", short: "Mine", glyph: "pencil", hue: 155 },
};
export const CATALOG_CHOICES = ["both", "library", "user"] as const;
// By the date of the last commit, or by name. "Oldest first" puts the projects that have been quiet longest at the top.
export const SORTS = [["oldest", "Oldest first"], ["newest", "Newest first"], ["name", "By name"]] as const;
export type Band = typeof BANDS[number]["id"];
export type Scope = CatalogId | "both";
export type Sort = typeof SORTS[number][0];

export const daysSince = (moment: string, now: number) => (moment ? Math.max(0, (now - Date.parse(moment)) / DAY_MILLISECONDS) : null);
export const bandOf = (days: number | null): Band => days === null ? "none" : BANDS.find((band) => band.upTo !== null && days <= band.upTo)?.id ?? "none";
const dateFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
export const dayText = (moment: string) => dateFormat.format(new Date(moment));
export const appCount = (count: number) => plural(count, "app");

// A length of time in the largest unit that fits, for the scale the bars are drawn on. Years go in halves.
export function spanText(days: number) {
  if (days < 60) return plural(Math.max(1, Math.round(days)), "day");
  if (days < 345) return plural(Math.round(days / 30.44), "month");
  return plural(Math.round(days / 182.6) / 2, "year");
}

// Which catalog a command was pointed at, from the value of its catalog option. Nothing for a value that names none.
export function catalogOf(source: string | undefined): Scope | undefined {
  const word = String(source ?? "").trim().toLowerCase();
  if (word === "library" || word === "l") return "library";
  if (word === "user" || word === "u") return "user";
  if (word === "all" || word === "a") return "both";
}
