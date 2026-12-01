import { createPart, open as openVersions } from "./versions.js";

// `devops repos version checkout` opens the Versions page with the preview of going back to the version that was named.
export { createPart };
export const open = (context, given) => openVersions(context, given, "checkout");
