import { openPart } from "../update.js";

// `devops self clone`, wherever it is opened: the "Get the StackOps source" sheet of Update StackOps, which takes the folder, the branch
// and the rest from whoever opened it.
export const open = (_context, { preset }) => openPart("source", preset ?? {});
