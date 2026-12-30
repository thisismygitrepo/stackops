import { type Preset, type AppContext } from "../../../context";
import { addressOf, go } from "../words";
import { PATH } from "./words";

// What the command can be asked for that the view has no button for: another copy of the files to check, and the result as JSON.
const FORM_ONLY = ["assets", "json_output"];
const isSet = (value: unknown) => value !== undefined && value !== null && value !== "" && value !== false && value !== "false";

// `devops self check-webui`, wherever it is opened (feature_lists/stackops_check.ts): the view of the check, in place of a form. A request
// for something only the command's own form offers goes to that form.
export function open({ tools }: { tools: AppContext["tools"] }, given: { preset: Preset }) {
  const preset = given?.preset ?? {};
  if (FORM_ONLY.some((name: string) => isSet(preset[name]))) return tools.open(PATH, { plain: true, preset });
  go(addressOf("check"));
}
