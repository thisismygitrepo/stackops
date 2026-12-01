import { open as openFilePage } from "./file_page.js";

export const open = (context, given) => openFilePage(context, { ...given, path: "devops vault stats", focus: "holds" });
