import type { AppContext } from "../../context";
import { open as openStartup } from "./autostart";

// `utils machine autostart-add`, wherever it is opened: the Startup programs page with its dialog for picking the script or the layout,
// in place of a form with a box to type its name into.
export const open = (context: AppContext) => openStartup(context, { preset: { add_entry: "true" } });
