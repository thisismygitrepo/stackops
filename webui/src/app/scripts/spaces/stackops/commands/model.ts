import type { ARRANGEMENTS } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { type CommandNode, state } from "../../../../../scripts/state";
import { SPACES } from "../../../catalog";
import { homeOf } from "../../../tool_homes";
import { blurbOf, titleOf, trailOf } from "../../../words";

export interface BrowseEntry extends Wire.CommandNote {
  node: CommandNode;
  parent: BrowseEntry | null;
  top: CommandNode;
  depth: number;
  path: string;
  isCommand: boolean;
  title: string;
  blurb: string;
  trail: string;
  page: string;
  absent: boolean;
  children: BrowseEntry[];
  commands: number;
  needsInput: boolean;
  found: { names: string; story: string; options: string[]; file: string };
}
export type BrowseModel = ReturnType<typeof buildModel>;
export type BrowseItem = { row: BrowseEntry; held: boolean; match: NonNullable<ReturnType<typeof matchOf>> };
export type BrowseFlag = keyof typeof FLAG_TESTS;
export type BrowseFilters = { terms: string[]; tops: Set<string>; flags: Set<BrowseFlag> };
export interface BrowseState {
  filters: BrowseFilters;
  arrangement: (typeof ARRANGEMENTS)[number][0];
  level: number;
  toggled: Map<string, boolean>;
  query: string;
}
export interface BrowseOptions {
  tree: boolean;
  narrowed: boolean;
  term: string;
  picked: string;
  arrangement: BrowseState["arrangement"];
  isOpen(row: BrowseEntry): boolean;
  onToggle(row: BrowseEntry): void;
}

const NO_NOTE: Wire.CommandNote = { options: [], aliases: [], file: "", callable: "" };
// Where a word was found, most telling first: a row found by its name comes before one found by an option's description.
const PLACES = ["names", "story", "options", "file"] as const;

const pageOf = (hash: string) => SPACES.find(space => space.id === hash.replace(/^#\/?/, "").split("/")[0])?.title ?? "";

// The command tree the app holds, with what the server knows of each command laid over it: one row per collection and per command, each with
// its parent and its children, the text it is searched by, and where the app shows it. `view` is the server's answer, or null while it has
// not arrived or could not be read: the tree is then all there and only the options are missing.
export function buildModel(view: Wire.CommandsView | null) {
  const notes = view?.notes ?? {};
  const absentPaths = view?.absent ?? [];
  const isAbsent = (path: string) => absentPaths.some(gone => path === gone || path.startsWith(`${gone} `));
  const rows: BrowseEntry[] = [];
  const byPath = new Map<string, BrowseEntry>();

  function visit(node: CommandNode, depth: number, parent: BrowseEntry | null, top: CommandNode) {
    const note = notes[node.path] ?? NO_NOTE;
    const home = node.kind === "command" ? homeOf(node.path) : undefined;
    const title = titleOf(node);
    const trail = trailOf(node);
    const row: BrowseEntry = {
      node,
      depth,
      parent,
      top,
      commands: 0,
      path: node.path,
      isCommand: node.kind === "command",
      title,
      blurb: blurbOf(node),
      trail,
      options: note.options,
      aliases: note.aliases,
      file: note.file,
      callable: note.callable,
      page: home ? pageOf(home.hash) : "",
      absent: isAbsent(node.path),
      children: [],
      needsInput: note.options.some(option => option.required),
      found: {
        names: `${node.path} ${node.short_path} ${title} ${note.aliases.join(" ")}`.toLowerCase(),
        story: `${node.summary} ${node.description} ${trail}`.toLowerCase(),
        options: note.options.map(option => `${option.flags.join(" ")} ${option.name} ${option.help}`.toLowerCase()),
        file: `${note.file} ${note.callable}`.toLowerCase(),
      },
    };
    rows.push(row);
    byPath.set(row.path, row);
    row.children = node.children.map(child => visit(child, depth + 1, row, row.top));
    row.commands = row.isCommand ? 1 : row.children.reduce((total, child) => total + child.commands, 0);
    return row;
  }

  const tops = state.boot.tree.children.map(child => visit(child, 1, null, child));
  const commands = rows.filter((row: BrowseEntry) => row.isCommand);
  return {
    rows,
    byPath,
    tops,
    commands,
    // Whether the options are known. Without them nothing can be said of which commands need input.
    known: view !== null,
    deepest: Math.max(...rows.map((row: BrowseEntry) => row.depth)),
    totals: {
      commands: commands.length,
      collections: rows.length - commands.length,
      options: commands.reduce((total, row) => total + row.options.length, 0),
      onPages: commands.filter((row: BrowseEntry) => row.page).length,
      plain: commands.filter(row => !row.needsInput).length,
      absent: commands.filter((row: BrowseEntry) => row.absent).length,
    },
  };
}

// Whether a row fits every typed word, and where the least telling of those words was found. Null when a word is nowhere in it.
export function matchOf(row: BrowseEntry, terms: string[]) {
  let worst = 0;
  let option = null;
  for (const term of terms) {
    const place = PLACES.findIndex(name =>
      name === "options" ? row.found.options.some((text: string) => text.includes(term)) : row.found[name].includes(term),
    );
    if (place < 0) return null;
    if (PLACES[place] === "options") option ??= row.options[row.found.options.findIndex((text: string) => text.includes(term))];
    worst = Math.max(worst, place);
  }
  return { place: PLACES[worst], option };
}

const FLAG_TESTS = {
  page: (row: BrowseEntry) => row.page !== "",
  toolbox: (row: BrowseEntry) => row.page === "",
  plain: (row: BrowseEntry) => !row.needsInput,
  absent: (row: BrowseEntry) => row.absent,
};

// Whether a command fits the filters that are pressed: one of the picked collections, and every one of the picked properties.
export function fitsFilters(row: BrowseEntry, { tops, flags }: BrowseFilters) {
  return (tops.size === 0 || tops.has(row.top.path)) && [...flags].every(flag => FLAG_TESTS[flag](row));
}

export const isNarrowed = ({ terms, tops, flags }: BrowseFilters) => terms.length > 0 || tops.size > 0 || flags.size > 0;

const PLAIN = { place: "names", option: null } as const;

// The rows on show, each with what the search found in it. As a list, only commands are there, in the order asked for. As a tree that is
// not narrowed, a branch is there when the person opened it. Narrowed, a collection is there when it fits what is typed or holds something
// that fits, and `held` marks one that is only there for what it holds.
export function visibleRows(model: BrowseModel, filters: BrowseFilters, { arrangement, isOpen }: Pick<BrowseOptions, "arrangement" | "isOpen">) {
  const searching = filters.terms.length > 0;
  // The pressed filters are about commands, so a collection fits by what is typed alone, and never while a property is asked for.
  const fit = (row: BrowseEntry) => {
    if (
      row.isCommand ? !fitsFilters(row, filters) : !searching || filters.flags.size > 0 || (filters.tops.size > 0 && !filters.tops.has(row.top.path))
    )
      return null;
    return searching ? matchOf(row, filters.terms) : PLAIN;
  };
  if (arrangement !== "tree") {
    const byName = (left: BrowseItem, right: BrowseItem) =>
      left.row.title.localeCompare(right.row.title) || left.row.path.localeCompare(right.row.path);
    const byOptions = (left: BrowseItem, right: BrowseItem) =>
      right.row.options.length - left.row.options.length || left.row.path.localeCompare(right.row.path);
    return model.commands
      .map(row => ({ row, match: fit(row), held: false }))
      .filter((item): item is BrowseItem => item.match !== null)
      .sort(arrangement === "name" ? byName : byOptions);
  }
  if (!isNarrowed(filters)) {
    const open = (row: BrowseEntry): BrowseItem[] => [
      { row, match: PLAIN, held: false },
      ...(row.isCommand || !isOpen(row) ? [] : row.children.flatMap(open)),
    ];
    return model.tops.flatMap(open);
  }
  const narrow = (row: BrowseEntry): BrowseItem[] => {
    const match = fit(row);
    const inside = row.children.flatMap(narrow);
    return match || inside.length > 0 ? [{ row, match: match ?? PLAIN, held: !match }, ...inside] : [];
  };
  return model.tops.flatMap(narrow);
}

// How many boxes and arrows the tree has down to a level, the root among the boxes: what a Graphviz export of that depth holds.
export function sizeAt(model: BrowseModel, depth: number) {
  const boxes = 1 + model.rows.filter((row: BrowseEntry) => row.depth <= depth).length;
  return { boxes, arrows: boxes - 1 };
}

// The tree as the points of a chart: the root, then every collection and command under the top-level collection it belongs to.
export function chartPoints(model: BrowseModel, rootId: string) {
  const points = [{ id: rootId, label: rootId, parent: "", value: model.totals.commands, series: -1, line: rootId, text: state.boot.tree.summary }];
  const series = new Map(model.tops.map((top, index) => [top.node, index]));
  for (const row of model.rows) {
    points.push({
      id: row.path,
      label: row.node.name,
      parent: row.parent?.path ?? rootId,
      value: row.commands,
      series: series.get(row.top)!,
      line: `${rootId} ${row.path}`,
      text: row.blurb,
    });
  }
  return { points, legend: model.tops.map((row: BrowseEntry) => row.title) };
}
