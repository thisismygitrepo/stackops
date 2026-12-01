import { openJob } from "./words.js";

// `devops self download-installer`, wherever it is opened: the Download job of the Offline installer view, with the system picked that
// whoever opened it named.
export const open = (_context, { preset }) => openJob("download", preset);
