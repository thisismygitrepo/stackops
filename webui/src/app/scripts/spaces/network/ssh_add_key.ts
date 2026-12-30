import type { AppContext, Preset } from "../../context";
import { createPart, open as openSsh } from "./ssh";

// `devops network ssh add-key` opens the SSH page with the keyboard on its "Add a key" part.
export { createPart };
export const open = (context: AppContext, given: {preset: Preset}) => openSsh(context, given, "keys");
