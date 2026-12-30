import type { AppContext, Preset } from "../../../context";
import { openPart } from "../update";

// `devops self clone`, wherever it is opened: the "Get the StackOps source" sheet of Update StackOps, which takes the folder, the branch
// and the rest from whoever opened it.
export const open = (_context: AppContext, { preset }: { preset: Preset }) => openPart("source", preset ?? {});
