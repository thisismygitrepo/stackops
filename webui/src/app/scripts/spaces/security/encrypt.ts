import type { AppContext, Preset } from "../../context";
import { openLocker } from "./locker";

// "Encrypt a file or folder" opens the sheet it shares with "Decrypt a file", on its own half.
export const open = (context: AppContext, given: { preset: Preset }) => openLocker(context, "encrypt", given);
