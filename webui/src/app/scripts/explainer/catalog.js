// Every explainer the app can show, by name: its drawing (app/explainers) and the module with its words (words/). A page shows one with
// `explainButton(name)` from open.js.
export const EXPLAINERS = {
  stackops: {
    drawing: "/assets/app/explainers/stackops.svg",
    words: () => import("./words/stackops"),
    stage: () => import("./architecture"),
    hint: "Explore the StackOps map and see how the tools connect",
  },
  "receive-propose": { drawing: "/assets/app/explainers/receive_propose.svg", words: () => import("./words/receive_propose") },
  "send-propose": { drawing: "/assets/app/explainers/send_propose.svg", words: () => import("./words/send_propose") },
  "repos-guard": { drawing: "/assets/app/explainers/repos_guard.svg", words: () => import("./words/repos_guard") },
  "other-machines": { drawing: "/assets/app/explainers/other_machines.svg", words: () => import("./words/other_machines") },
  "vault-load": { drawing: "/assets/app/explainers/vault_load.svg", words: () => import("./words/vault_load") },
  "data-backup": { drawing: "/assets/app/explainers/data_backup.svg", words: () => import("./words/data_backup") },
  "dotfiles": { drawing: "/assets/app/explainers/dotfiles.svg", words: () => import("./words/dotfiles") },
};
