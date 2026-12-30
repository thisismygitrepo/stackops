import type { AppContext, Preset } from "../../../context";
import { openPart } from "./words";

// `devops self readme`, wherever it is opened: the readme laid out on the Docs and readme view, in place of a form with nothing to fill in.
export const open = (_context: AppContext, { preset }: { preset: Preset }) => openPart("readme", preset);
