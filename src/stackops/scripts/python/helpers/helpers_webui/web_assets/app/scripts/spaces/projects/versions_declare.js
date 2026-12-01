import { createPart, open as openVersions } from "./versions.js";

// `devops repos version declare` opens the Versions page with what was filled in put into its save form.
export { createPart };
export const open = (context, given) => openVersions(context, given, "declare");
