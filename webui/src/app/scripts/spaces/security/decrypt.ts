import type { AppContext, Preset } from "../../context";
import { openLocker } from "./locker";

// "Decrypt a file" opens the sheet it shares with "Encrypt a file or folder", on its own half.
export const open = (context: AppContext, given: { preset: Preset }) => openLocker(context, "decrypt", given);
