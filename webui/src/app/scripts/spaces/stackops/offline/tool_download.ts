import type { AppContext, Preset } from "../../../context";
import { openJob } from "./words";

// `devops self download-installer`, wherever it is opened: the Download job of the Offline installer view, with the system picked that
// whoever opened it named.
export const open = (_context: AppContext, { preset }: { preset: Preset }) => openJob("download", preset);
