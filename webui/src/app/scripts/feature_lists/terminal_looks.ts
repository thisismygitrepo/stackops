import type { Feature } from "../context";

// The purpose-built views of the terminal looks under Sessions that came from the Toolbox: tmux style, the PowerShell prompt and Windows Terminal colours, in the shape features.ts describes. `load` paths are relative to this folder.
const TMUX_STYLE = "devops config terminal tmux-style";
const tmuxPage = () => import("../spaces/sessions/tmux_style");
// The five commands that change tmux's look are controls on the tmux style page, so opening one of them lands on its card there.
const tmuxJob = (command: string): Feature => ({
  path: `${TMUX_STYLE} ${command}`,
  async load() {
    const page = await tmuxPage();
    return { open: (_context, given) => page.openJob(command, given) };
  },
});

export const TERMINAL_LOOKS_FEATURES: Feature[] = [
  { path: `${TMUX_STYLE} status`, space: "sessions", part: "tmux-style", load: tmuxPage },
  ...["install-oh-my-tmux", "apply-stackops-local", "preset", "set-option", "reload"].map(tmuxJob),
  { path: "devops config terminal pwsh-theme", load: () => import("../spaces/sessions/pwsh_theme") },
  { path: "devops config terminal windows-terminal-theme", load: () => import("../spaces/sessions/windows_terminal_theme") },
];
