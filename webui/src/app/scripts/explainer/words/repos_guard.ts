
import type { Explanation } from "../catalog";

// The words of the Encrypted copies explainer (devops repos guard). The drawing is app/explainers/repos_guard.svg.
// Sources: helpers_repos/cloud_repo_sync.py, guard_transport.py, cloud_repo_sync_archive.py, cloud_repo_sync_integration.py, cloud_repo_sync_git.py.
export const WORDS: Explanation = {
  title: "How a repository is synced with its encrypted copy",
  headline: "Git without a Git host",
  lead: [
    "The cloud holds one file, a zip of the repository locked with GPG. A sync brings that file down, opens it on this machine, lets Git merge the two histories here, then locks the result and puts it back.",
    "No server ever sees a readable line. This is the way of \"Bring both up to date\". The two other ways skip the merge, and one side replaces the other.",
  ],
  variants: { label: "The copy is locked with", options: [["key", "This machine's GPG key"], ["password", "A password"]] },
  steps: [
    {
      name: "Download", where: "from your cloud to this machine", tone: "wire", places: ["cloud"],
      text: "rclone brings the one locked file down into a working folder under `~/.config/stackops`. If the cloud has no copy yet the run stops there and changes nothing, unless you allowed it to create one.",
      command: { key: "devops repos guard ~/code/private-repo", password: "devops repos guard ~/code/private-repo --password-file ~/.secret" },
      sees: "The cloud hands over a file it cannot read.",
    },
    {
      name: "Unlock", where: "in the working folder", tone: "lock", places: [],
      text: {
        key: "GPG opens the file with this machine's private key, and it is unzipped. That gives a whole repository as the cloud last had it. This page calls it the cloud copy.",
        password: "GPG opens the file with the password, and it is unzipped. That gives a whole repository as the cloud last had it. This page calls it the cloud copy.",
      },
      sees: "The opened cloud copy is readable on this machine only, and it is deleted when the sync ends.",
    },
    {
      name: "Commit", where: "in your repository", tone: "plain", places: [],
      text: "Work that is not committed yet is committed now, new files included, under the note you gave or the word sync. The merge that follows deals in commits.",
      sees: "Nothing has left this machine yet.",
    },
    {
      name: "Merge", where: "in a side worktree", tone: "plain", places: [],
      text: "Git merges the cloud copy's commits into yours in a separate worktree, so your folder is not touched while the merge is open. Where both sides changed the same lines you decide: fix them, keep one side's lines, let one side win outright, or stop.",
      sees: "No Git host takes part. The other side of this merge is a folder on your own disk.",
    },
    {
      name: "Fast-forward", where: "in your repository", tone: "plain", places: [],
      text: "Once the merge is clean, your repository moves to the merged commit in one step. If the folder changed in the meantime the run stops and leaves it as it is.",
      sees: "Your folder now holds both histories.",
    },
    {
      name: "Pack and lock", where: "beside your repository", tone: "lock", places: [],
      text: {
        key: "The tracked files, the new files Git does not ignore and the whole `.git` folder go into one zip. GPG locks the zip for this machine's own key.",
        password: "The tracked files, the new files Git does not ignore and the whole `.git` folder go into one zip. GPG locks the zip with the password, using AES-256.",
      },
      sees: "Files Git ignores stay out of the copy unless you ask for them.",
    },
    {
      name: "Upload", where: "from this machine to your cloud", tone: "wire", places: ["cloud"],
      text: "rclone replaces the file in the cloud with the new one. The zip, the opened cloud copy and the side worktree are deleted.",
      sees: "The cloud sees one file, its size and when it changed. Its name is the folder's path under your home, ending in `.zip.gpg`.",
    },
    {
      name: "Your other machine", where: "the same sync, whenever it runs", tone: "store", places: ["cloud", "other"],
      text: "Another machine of yours runs the same sync and gets your commits. Where the folder does not exist yet, the cloud copy becomes the repository.",
      sees: { key: "That machine has to hold the same private key.", password: "That machine has to be given the same password." },
    },
  ],
  ledger: {
    title: "Who holds what", when: "once a sync is done",
    columns: [{ name: "Locked file", tone: "wire" }, { name: { key: "Private key", password: "Password" }, tone: "lock" }, { name: "Readable repository", tone: "plain" }],
    rows: [
      ["This machine", false, { key: true, password: false }, true],
      ["Your cloud storage", true, false, false],
      ["A Git host", false, false, false],
      ["Your other machine", false, { key: true, password: false }, true],
    ],
    notes: [
      {
        key: "Only a machine with this private key can open the copy. Without the key nothing opens the cloud file any more, so keep the key backed up.",
        password: "No machine keeps the password. You give it for each run, and anyone who has the file and the password can open the copy.",
      },
    ],
  },
};
