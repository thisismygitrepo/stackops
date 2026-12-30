import { type Preset, type AppContext } from "../../context";
import { createPart, open as openVersions } from "./versions";

// `devops repos version declare` opens the Versions page with what was filled in put into its save form.
export { createPart };
export const open = (context: AppContext, given: { preset: Preset }) => openVersions(context, given, "declare");
