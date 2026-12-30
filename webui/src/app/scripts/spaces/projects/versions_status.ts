import type { Preset, AppContext } from "../../context";
import { Page, open as openVersions } from "./versions";

// `devops repos version status` opens the Versions page and compares the version that was named with now.
export { Page };
export const open = (context: AppContext, given: { preset: Preset }) => openVersions(context, given, "status");
