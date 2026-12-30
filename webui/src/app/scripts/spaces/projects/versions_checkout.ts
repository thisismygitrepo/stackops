import { type Preset, type AppContext } from "../../context";
import { createPart, open as openVersions } from "./versions";

// `devops repos version checkout` opens the Versions page with the preview of going back to the version that was named.
export { createPart };
export const open = (context: AppContext, given: { preset: Preset }) => openVersions(context, given, "checkout");
