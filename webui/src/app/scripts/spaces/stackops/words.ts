// StackOps itself: the Toolbox collection for the tools that work on StackOps and not on this machine. It keeps its place in the Toolbox, as
// no page of the rail shows these tools, but it is a page with views of its own and not a grid of command forms (page.tsx).
export const PAGE_ADDRESS = "#/tools/devops/self";
export const PAGE_TITLE = "StackOps itself";
const GROUP = "devops self";

// The views of the page, by the word in their address. `commands` are the tools each one stands in for.
export const AREAS = [
  {
    id: "commands", emoji: "🧭", title: "Every command", blurb: "Search the whole command line, read a command's options, and export the tree.",
    commands: ["search", "run", "tree", "dot", "view", "tui"].map((name: string) => `${GROUP} explore-cli ${name}`),
  },
  {
    id: "python-api", emoji: "🐍", title: "Python API", blurb: "What StackOps offers to Python code, module by module.",
    commands: ["search", "tree", "dot", "view", "dump", "explain-filter"].map((name: string) => `${GROUP} explore-python-api ${name}`),
  },
  { id: "guide", emoji: "📚", title: "Docs and readme", blurb: "Read the readme here, and run the full documentation on this machine.", commands: [`${GROUP} readme`, `${GROUP} docs`] },
  {
    id: "offline", emoji: "📦", title: "Offline installer", blurb: "Build or download a package that installs StackOps on a machine without internet.",
    commands: [`${GROUP} build-installer`, `${GROUP} download-installer`],
  },
  {
    id: "maintain", emoji: "🛠️", title: "Release and build", blurb: "For whoever maintains StackOps: cut a release, rebuild the generated files, build the images.",
    commands: [`${GROUP} release`, `${GROUP} build-docker`, `${GROUP} build-graph`, ...["cli-graph", "charts", "skill-refs"].map((name: string) => `${GROUP} build-assets ${name}`)],
  },
  { id: "check", emoji: "🩺", title: "Web UI check", blurb: "Open every page and view of this web UI in a hidden browser, and see what did not load.", commands: [`${GROUP} check-webui`] },
] as const;
export type Area = typeof AREAS[number]["id"];

export const addressOf = (id: Area, ...more: string[]) => [PAGE_ADDRESS, id, ...more.map(encodeURIComponent)].join("/");
export const areaOf = (id: Area) => AREAS.find((area) => area.id === id)!;

// A collection of the command tree that lies inside this one leads to the view that stands in for its tools.
export const GROUP_VIEWS: Partial<Record<string, Area>> = { "explore-cli": "commands", "explore-python-api": "python-api", "build-assets": "maintain" };

// Goes to one of the views. When the address is already there it does not change, so the page is told to show itself again.
export function go(address: string) {
  if (location.hash === address) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = address;
}
