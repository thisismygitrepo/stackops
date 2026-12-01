import { openPart } from "./words.js";

// `devops self docs`, wherever it is opened: the card on the Docs and readme view that says whether the documentation can run here, starts
// its server and stops it. The two switches of the command arrive set the way whoever opened it asked.
export const open = (_context, { preset }) => openPart("docs", preset);
