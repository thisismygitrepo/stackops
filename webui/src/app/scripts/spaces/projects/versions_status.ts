import { type Preset, type AppContext } from "../../context";
import { createPart, open as openVersions } from "./versions";

// `devops repos version status` opens the Versions page and compares the version that was named with now.
export { createPart };
export const open = (context: AppContext, given: { preset: Preset }) => openVersions(context, given, "status");
