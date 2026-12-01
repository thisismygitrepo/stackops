import { openJob } from "./words.js";

// `devops self build-installer`, wherever it is opened: the Build job of the Offline installer view, with the switches and the folder set
// the way whoever opened it asked.
export const open = (_context, { preset }) => openJob("build", preset);
