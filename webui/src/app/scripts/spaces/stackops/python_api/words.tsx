import type * as Wire from "../../../../../api/contracts";
import { addressOf, areaOf } from "../words";

export const AREA = areaOf("python-api");
export const API = "/api/stackops/explore/python-api";
// The package every entry belongs to: the first word of every dotted name, and the root of the chart.
export const PACKAGE = "stackops";
const GROUP = "devops self explore-python-api";
export const TOOLS = {
  search: `${GROUP} search`,
  tree: `${GROUP} tree`,
  dot: `${GROUP} dot`,
  view: `${GROUP} view`,
  dump: `${GROUP} dump`,
  explain: `${GROUP} explain-filter`,
};
export const TABS = [
  ["browse", "Browse"],
  ["chart", "Chart"],
  ["export", "Export"],
] as const;
// Where each of the six tools lands: the tab, and the part of it to bring into view.
export type LandingTab = (typeof TABS)[number][0];
export type Landing = { tab: LandingTab; part: string; name?: string };
export const LANDINGS: Record<string, Landing> = {
  [TOOLS.search]: { tab: "browse", part: "search" },
  [TOOLS.tree]: { tab: "browse", part: "modules" },
  [TOOLS.explain]: { tab: "browse", part: "explain" },
  [TOOLS.dot]: { tab: "export", part: "dot" },
  [TOOLS.view]: { tab: "chart", part: "" },
  [TOOLS.dump]: { tab: "export", part: "dump" },
};
export const ARRANGEMENTS = [
  ["module", "By module"],
  ["name", "A to Z"],
] as const;
export const MODULE_KINDS = ["module", "package"];
// What an entry is, in a word, with the letter its row is marked by and the colour of that mark.
export const KINDS: Record<string, { word: string; letter: string; hue: number }> = {
  package: { word: "Package", letter: "P", hue: 215 },
  module: { word: "Module", letter: "M", hue: 200 },
  class: { word: "Class", letter: "C", hue: 275 },
  function: { word: "Function", letter: "F", hue: 155 },
  "async-function": { word: "Async function", letter: "F", hue: 172 },
  method: { word: "Method", letter: "m", hue: 95 },
  constant: { word: "Constant", letter: "K", hue: 42 },
};
// The kinds a list can be narrowed to, each with its chip's words and what one and several of it are called. A function that is awaited
// counts as a function.
export const KIND_CHIPS = [
  ["class", "Classes", "class", "classes"],
  ["function", "Functions", "function", "functions"],
  ["method", "Methods", "method", "methods"],
  ["constant", "Constants", "constant", "constants"],
] as const;
export const kindOf = (entry: Wire.ApiEntry) => KINDS[entry.kind] ?? { word: entry.kind, letter: "?", hue: 230 };
export const chipKindOf = (entry: Wire.ApiEntry) => (entry.kind === "async-function" ? "function" : entry.kind);

export const countEntries = (count: number) => `${count.toLocaleString()} ${count === 1 ? "entry" : "entries"}`;

export const tabAddress = (tab: LandingTab, ...more: string[]) =>
  tab === "browse" && more.length === 0 ? addressOf("python-api") : addressOf("python-api", tab, ...more);
export const entryAddress = (name: string) => tabAddress("browse", name);

// The line that brings an entry into a Python file. A method is reached through its class, so the class is what is imported.
export function importLine(entry: Wire.ApiEntry) {
  if (MODULE_KINDS.includes(entry.kind)) {
    const cut = entry.name.lastIndexOf(".");
    return cut < 0 ? `import ${entry.name}` : `from ${entry.name.slice(0, cut)} import ${entry.name.slice(cut + 1)}`;
  }
  const owner = entry.kind === "method" ? entry.owner : entry.name;
  return `from ${entry.module} import ${owner.slice(entry.module.length + 1)}`;
}

// A text of the server's, with what it wrote between backticks set as code.
export function codeMarked(text: string) {
  return text.split("`").map((part, index: number) => (index % 2 === 1 ? <code key={index}>{part}</code> : part));
}
