export type Job = keyof typeof JOBS;
import type * as W from "../../../../../api/contracts";
import { tildify } from "../../../../../scripts/dom";
import { state as app } from "../../../../../scripts/state";
import { humanize } from "../../../words";

export const GROUP = "devops config terminal tmux-style";
export const GROUP_TOKENS = GROUP.split(" ");
export const STATUS_PATH = `${GROUP} status`;
export const ADDRESS = "#/sessions/tmux-style";
export const API = "/api/terminal/tmux-style";
// Where Oh My Tmux itself says how to install it in a place the command does not set up.
export const FRAMEWORK_GUIDE = "https://github.com/gpakosz/.tmux#installation";

// The page's five jobs, by the word that names each in the address (#/sessions/tmux-style/colours), with the command that does it.
export const JOBS = { install: "install-oh-my-tmux", look: "apply-stackops-local", colours: "preset", option: "set-option", reload: "reload" };
export const JOB_IDS = Object.keys(JOBS) as Job[];
export const pathOf = (job: Job) => `${GROUP} ${JOBS[job]}`;

const PLACES: Record<string, string> = { home: "Home folder", xdg: "Config folder" };
export const PLACE_IDS = Object.keys(PLACES);
export const placeName = (location: string) => PLACES[location] ?? humanize(location);
const PRESETS: Record<string, string> = { stackops: "StackOps", "catppuccin-mocha": "Catppuccin Mocha", "gruvbox-dark": "Gruvbox Dark" };
export const presetName = (name: string) => PRESETS[name] ?? humanize(name);
export const short = (path: string) => tildify(path, app.boot.home);

// The start of the names of the options a preset writes, and what an option's name has to look like for the command to take it.
export const COLOUR_OPTION = "tmux_conf_theme_colour_";
export const OPTION_NAME = /^tmux_conf_[A-Za-z0-9_]+$/;
// Only a colour written as a hex number is drawn. Anything else in the file is left as text and never reaches a style.
const HEX_COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
export const drawable = (colours: string[]) => [...new Set(colours.map((colour) => colour.toLowerCase()))].filter((colour) => HEX_COLOUR.test(colour));

// Why each job cannot work as things stand, as a sentence to show beside its greyed-out control. Empty for a job that can.
// `found` is the server's answer for the place that is picked.
export function blockersOf(found: W.TmuxStyleState) {
  const missing = found.location === "home" ? "Oh My Tmux is not installed yet, and without it tmux reads none of this. Install it first." : "Oh My Tmux is not in this place, and without it tmux reads none of this. The first card says how it gets there.";
  const noFramework = found.framework.exists ? "" : missing;
  const noLook = found.look.problem ? `Your look could not be read. ${found.look.problem}` : found.look.exists ? "" : "There is no look to change yet. Use the StackOps look first.";
  return {
    install: found.location === "home" ? "" : `StackOps only installs Oh My Tmux in the ${placeName("home").toLowerCase()}. Pick that place above, or put the framework in ${short(found.framework.path)} by hand.`,
    look: noFramework,
    colours: noFramework || noLook,
    option: noFramework || noLook,
    reload: !found.tmux.installed
      ? "tmux is not installed."
      : found.tmux.sessions === 0
        ? "tmux is not running, so there is nothing to reload. It reads its settings when it starts."
        : found.settings.exists
          ? ""
          : `tmux has no settings file at ${short(found.settings.path)} to read again.`,
  };
}

// The jobs that have nothing to act on yet, which the page leaves out until the step before them is done, and a line on what that step
// brings. A job that is only held up for now (tmux is not running, the look cannot be read) stays, with its reason.
export function waitingJobs(found: W.TmuxStyleState): { jobs: Job[]; next: string } {
  // A framework kept where its own installer put it is neither installed nor updated from here, so that job has nothing to do.
  const noReload: Job[] = [...(found.tmux.installed && found.settings.exists ? [] : ["reload" as const]), ...(found.framework.exists && found.framework.elsewhere ? ["install" as const] : [])];
  if (!found.framework.exists) return { jobs: ["look", "colours", "option", ...noReload], next: "With Oh My Tmux in place you can put the StackOps look on it, pick its colours and set single options from here." };
  if (!found.look.exists) return { jobs: ["colours", "option", ...noReload], next: "With a look in place you can pick its colours and set single options from here." };
  // A look that is already the one StackOps ships leaves that job nothing to do; the row above says so.
  return { jobs: found.look.stackops ? ["look", ...noReload] : noReload, next: "" };
}
