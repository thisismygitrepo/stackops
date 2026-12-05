import { addressOf, go } from "../words.js";
import { PATH } from "./words.js";

// What the command can be asked for that the view has no button for: another copy of the files to check, and the result as JSON.
const FORM_ONLY = ["assets", "json_output"];
const isSet = (value) => value !== undefined && value !== null && value !== "" && value !== false && value !== "false";

// `devops self check-webui`, wherever it is opened (feature_lists/stackops_check.js): the view of the check, in place of a form. A request
// for something only the command's own form offers goes to that form.
export function open({ tools }, given) {
  const preset = given?.preset ?? {};
  if (FORM_ONLY.some((name) => isSet(preset[name]))) return tools.open(PATH, { plain: true, preset });
  go(addressOf("check"));
}
