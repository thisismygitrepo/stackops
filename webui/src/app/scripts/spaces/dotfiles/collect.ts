import type { AppContext, Preset } from "../../context";
import { DOTFILES_HASH } from "./words";

// Collecting is done on the Dotfiles page, under Found here, where what would be collected is listed group by group. Opening the command
// from search or from another view leads there.
export function open(_context: AppContext, _given: { preset: Preset }) {
  location.hash = `${DOTFILES_HASH}/found`;
}
