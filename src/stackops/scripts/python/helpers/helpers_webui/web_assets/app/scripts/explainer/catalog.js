// Every explainer the app can show, by name: its drawing (app/explainers) and the module with its words (words/). A page shows one with
// `explainButton(name)` from open.js.
export const EXPLAINERS = {
  "receive-propose": { drawing: "/assets/app/explainers/receive_propose.svg", words: () => import("./words/receive_propose.js") },
  "repos-guard": { drawing: "/assets/app/explainers/repos_guard.svg", words: () => import("./words/repos_guard.js") },
  "send": { drawing: "/assets/app/explainers/send.svg", words: () => import("./words/send.js") },
  "ssh-keys": { drawing: "/assets/app/explainers/ssh_keys.svg", words: () => import("./words/ssh_keys.js") },
  "port-forward": { drawing: "/assets/app/explainers/port_forward.svg", words: () => import("./words/port_forward.js") },
  "cloudflare-tunnel": { drawing: "/assets/app/explainers/cloudflare_tunnel.svg", words: () => import("./words/cloudflare_tunnel.js") },
  "other-machines": { drawing: "/assets/app/explainers/other_machines.svg", words: () => import("./words/other_machines.js") },
  "vault-load": { drawing: "/assets/app/explainers/vault_load.svg", words: () => import("./words/vault_load.js") },
  "data-backup": { drawing: "/assets/app/explainers/data_backup.svg", words: () => import("./words/data_backup.js") },
  "dotfiles": { drawing: "/assets/app/explainers/dotfiles.svg", words: () => import("./words/dotfiles.js") },
};
