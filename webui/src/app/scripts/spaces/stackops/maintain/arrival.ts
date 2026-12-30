import type { Preset, AppContext } from "../../../context";
import { toolArrival } from "../../arrival";
import { partAddress } from "./words";

// What each command can be asked for that the view does not do itself: the graph's preview, which opens a browser on the machine that runs
// it, and the ways to pick a registry sign-in other than by the names of an entry, its secret and its value.
const FORM_ONLY: Record<string, string[]> = {
  "devops self build-graph": ["view"],
  "devops self build-docker": ["docker_secret_tags", "docker_scopes", "docker_secrets_path", "json_output"],
};
const isSet = (value: unknown) =>
  Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== "" && value !== false && value !== "false";

const route = toolArrival(partAddress());
export const useArrival = route.useArrival;

// One of the view's commands, wherever it is opened (feature_lists/stackops_maintain.ts): the view comes up at the part that stands in for
// it, with what the opener asked for. A request for something only the command's own form offers goes to that form.
export function arrive(path: string, part: readonly string[], { tools }: { tools: AppContext["tools"] }, given: { preset: Preset }) {
  const preset = given?.preset ?? {};
  if ((FORM_ONLY[path] ?? []).some((name: string) => isSet(preset[name]))) return tools.open(path, { plain: true, preset });
  route.openAt(partAddress(...part), preset);
}
