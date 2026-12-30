import type { AppContext, Preset } from "../../../context";
import { openPart } from "../update";

// `devops self install`, wherever it is opened: the card on Update StackOps that says where StackOps comes from and switches between the
// released package and a source folder, in place of a form with one switch.
export const open = (_context: AppContext, { preset }: { preset: Preset }) => openPart("install", preset ?? {});
