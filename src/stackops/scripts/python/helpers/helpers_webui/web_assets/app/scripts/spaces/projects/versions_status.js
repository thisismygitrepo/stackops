import { createPart, open as openVersions } from "./versions.js";

// `devops repos version status` opens the Versions page and compares the version that was named with now.
export { createPart };
export const open = (context, given) => openVersions(context, given, "status");
