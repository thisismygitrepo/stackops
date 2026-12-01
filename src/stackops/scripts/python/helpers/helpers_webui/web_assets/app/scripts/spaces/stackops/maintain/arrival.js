import { go } from "../words.js";
import { partAddress } from "./words.js";

// What each command can be asked for that the view does not do itself: the graph's preview, which opens a browser on the machine that runs
// it, and the ways to pick a registry sign-in other than by the names of an entry, its secret and its value.
const FORM_ONLY = { "devops self build-graph": ["view"], "devops self build-docker": ["docker_secret_tags", "docker_scopes", "docker_secrets_path", "json_output"] };
const isSet = (value) => (Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== "" && value !== false && value !== "false");

let waiting = null;

// One of the view's commands, wherever it is opened (feature_lists/stackops_maintain.js): the view comes up at the part that stands in for
// it, with what the opener asked for. A request for something only the command's own form offers goes to that form.
export function arrive(path, part, { tools }, given) {
  const preset = given?.preset ?? {};
  if ((FORM_ONLY[path] ?? []).some((name) => isSet(preset[name]))) return tools.open(path, { plain: true, preset });
  waiting = { part, preset };
  go(partAddress(...part));
}

// Read once by the view when it is shown.
export function takeArrival() {
  const found = waiting;
  waiting = null;
  return found;
}
