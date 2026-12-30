
// Machine › Routines. What it shows is what `devops routines status --json` prints, and what it changes goes through the same commands a
// person would type, so the page and the CLI cannot drift apart. Dagu runs the routines; StackOps only sets it up and writes starter files.
export const ROUTINES_HASH = "#/machine/routines";
export const STARTUP_HASH = "#/machine/autostart";
export const COMMANDS = ["devops routines status", "devops routines setup", "devops routines new", "devops routines path"];
export const STATUS_ARGUMENTS = ["devops", "routines", "status", "--json"];
export const SETUP_ARGUMENTS = ["devops", "routines", "setup"];
export const NEW_ARGUMENTS = ["devops", "routines", "new"];
// The two ways the workflow folder gets into the dotfiles: moved there from this machine, or linked here from where another machine put it.
export const COLLECT_ARGUMENTS = ["devops", "config", "dotfiles", "collect", "--which", "dagu"];
export const LINK_ARGUMENTS = ["devops", "config", "dotfiles", "sync", "down", "--source", "user", "--which", "dagu"];
export const START_COMMAND = "dagu start-all";
// What Dagu takes as a workflow's name, which is also the name of its file.
export const NAME_PATTERN = /^[A-Za-z0-9_.][A-Za-z0-9_.-]{0,39}$/;

// What a routine can run, with the words the page uses for each and where a person makes one.
export const KINDS = {
  prompt: {
    label: "A saved prompt", pill: "Prompt", search: "Search your saved prompts", pick: "Pick the prompt to run.", glyph: "bot", none: "No saved prompt yet",
    about: "A saved prompt is one of the prompts kept in your prompts file. An agent runs it without asking anything. Save one on the Agents page, then come back.", open: "Open Agents", hash: "#/agents",
  },
  script: {
    label: "A script", pill: "Script", search: "Search your scripts", pick: "Pick the script to run.", glyph: "terminal", none: "No script to run yet",
    about: "A routine can run one of the scripts StackOps keeps: a Python file, or a shell script written for this system. Write one on the Scripts page, then come back.", open: "Open Scripts", hash: "#/scripts",
  },
  layout: {
    label: "A layout", pill: "Layout", search: "Search your layouts", pick: "Pick the layout to launch.", glyph: "layers", none: "No layout to launch yet",
    about: "A routine can launch one of the terminal layouts saved in your dotfiles: its tabs and panes are started in the background. Save one on the Sessions page, then come back.", open: "Open Sessions", hash: "#/sessions",
  },
};

// When a new routine runs: what the choice is called, and the schedule Dagu is given for it. `clock` is true where a time of day goes with it.
export const RHYTHMS = [
  ["daily", "Every day"],
  ["weekdays", "Weekdays"],
  ["hourly", "Every hour"],
  ["custom", "Custom"],
  ["none", "By hand"],
] as const;
export type Rhythm = typeof RHYTHMS[number][0];
export const CLOCKED = ["daily", "weekdays"];
export const DEFAULT_TIME = "07:30";

export function scheduleOf(rhythm: Rhythm, time: string, custom: string) {
  const [hours, minutes] = time.split(":").map(Number);
  if (rhythm === "daily") return `${minutes} ${hours} * * *`;
  if (rhythm === "weekdays") return `${minutes} ${hours} * * 1-5`;
  if (rhythm === "hourly") return "0 * * * *";
  return rhythm === "custom" ? custom.trim() : "";
}

export function whenWords(rhythm: Rhythm, time: string, custom: string) {
  if (rhythm === "daily") return `every day at ${time}`;
  if (rhythm === "weekdays") return `Monday to Friday at ${time}`;
  if (rhythm === "hourly") return "at the start of every hour";
  if (rhythm === "custom") return custom.trim() ? `on the schedule ${custom.trim()}` : "on the schedule you type";
  return "only when you start it by hand";
}

// A name for a new routine from what it runs: the letters, digits, dashes, dots and underscores of it, forty at most.
export const nameFrom = (title: string) => title.replace(/\.[A-Za-z0-9]+$/, "").replace(/[^A-Za-z0-9_.-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 40);

// Where Dagu's own page can be opened from this browser, or nothing when it cannot. Dagu serves it on the machine itself unless its settings
// say otherwise, so a browser on another device cannot reach an address that names the machine as "local".
export function reachable(address: string) {
  const page = new URL(address);
  const local = (host: string) => ["127.0.0.1", "localhost", "[::1]"].includes(host);
  if (page.hostname === "0.0.0.0") page.hostname = location.hostname;
  else if (local(page.hostname) && !local(location.hostname)) return null;
  return page.href.replace(/\/$/, "");
}
