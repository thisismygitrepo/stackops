import type { AppContext, Preset } from "../../../context";
import { openJob } from "./words";

// `devops self build-installer`, wherever it is opened: the Build job of the Offline installer view, with the switches and the folder set
// the way whoever opened it asked.
export const open = (_context: AppContext, { preset }: { preset: Preset }) => openJob("build", preset);
