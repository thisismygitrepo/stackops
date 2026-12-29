// Every explainer the app can show, by name: its drawing (app/explainers) and the module with its words (words/). A page shows one with
// `explainButton(name)` from open.js.
export const EXPLAINERS = {
  stackops: {
    drawing: "/assets/app/explainers/stackops.svg",
    words: () => import("./words/stackops.js"),
    stage: () => import("./architecture.js"),
    hint: "Explore the StackOps map and see how the tools connect",
  },
  "receive-propose": { drawing: "/assets/app/explainers/receive_propose.svg", words: () => import("./words/receive_propose.js") },
  "send-propose": { drawing: "/assets/app/explainers/send_propose.svg", words: () => import("./words/send_propose.js") },
  "repos-guard": { drawing: "/assets/app/explainers/repos_guard.svg", words: () => import("./words/repos_guard.js") },
  "other-machines": { drawing: "/assets/app/explainers/other_machines.svg", words: () => import("./words/other_machines.js") },
  "vault-load": { drawing: "/assets/app/explainers/vault_load.svg", words: () => import("./words/vault_load.js") },
  "data-backup": { drawing: "/assets/app/explainers/data_backup.svg", words: () => import("./words/data_backup.js") },
  "dotfiles": { drawing: "/assets/app/explainers/dotfiles.svg", words: () => import("./words/dotfiles.js") },
};
