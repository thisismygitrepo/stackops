import type * as Wire from "../../../../../api/contracts";
import { addressOf, areaOf } from "../words";

export const AREA = areaOf("commands");
export const API = "/api/stackops/explore/commands";
// What every line starts with: the program the commands belong to.
export const PROGRAM = "stackops";
const GROUP = "devops self explore-cli";
export const TOOLS = { search: `${GROUP} search`, run: `${GROUP} run`, tree: `${GROUP} tree`, dot: `${GROUP} dot`, view: `${GROUP} view`, tui: `${GROUP} tui` };
export const TABS = [["browse", "Browse"], ["chart", "Chart"], ["export", "Export"]] as const;
// Where each of the six tools lands: the tab, and the part of it to bring into view.
export type LandingTab = typeof TABS[number][0];
export type Landing = { tab: LandingTab; part: string };
export const LANDINGS: Record<string, Landing> = {
  [TOOLS.search]: { tab: "browse", part: "search" }, [TOOLS.run]: { tab: "browse", part: "search" }, [TOOLS.tree]: { tab: "browse", part: "tree" },
  [TOOLS.dot]: { tab: "export", part: "dot" }, [TOOLS.view]: { tab: "chart", part: "" }, [TOOLS.tui]: { tab: "export", part: "tui" },
};
// The two commands that open a chart in a browser on the machine that serves this page, unless they are given a file to write.
export const WINDOW_RUNS = ["devops self explore-cli view", "devops self explore-python-api view"];
export const WINDOW_SAVERS = ["--output", "-o"];
export const ARRANGEMENTS = [["tree", "Tree"], ["name", "A to Z"], ["options", "Most options"]] as const;
export const LEVELS: readonly (readonly [string, string])[] = [["1", "1"], ["2", "2"], ["3", "3"], ["all", "All"]] as const;

// The view's addresses. Browse is the view's own address, and a collection or a command picked there follows it word by word.
export const tabAddress = (tab: LandingTab, ...more: string[]) => (tab === "browse" && more.length === 0 ? addressOf("commands") : addressOf("commands", tab, ...more));
export const nodeAddress = (path: string) => tabAddress("browse", ...path.split(" ").filter(Boolean));

// What an option takes, in words, from the way the form would ask for it.
export function takesOf(spec: Wire.ParameterSpec) {
  const several = spec.multiple ? ", more than one allowed" : "";
  if (spec.control === "switch") return spec.off_flags.length > 0 ? "On or off" : "A switch, on when it is there";
  if (spec.control === "choice") return `One of ${spec.choices.join(", ")}${several}`;
  if (spec.control === "path") return `A file or a folder${several}`;
  if (spec.control === "number") return `A number${several}`;
  return `Text${several}`;
}
