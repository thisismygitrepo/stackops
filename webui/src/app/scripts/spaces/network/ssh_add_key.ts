import type { AppContext, Preset } from "../../context";
import { Page, open as openSsh } from "./ssh";

// `devops network ssh add-key` opens the SSH page with the keyboard on its "Add a key" part.
export { Page };
export const open = (context: AppContext, given: { preset: Preset }) => openSsh(context, given, "keys");
