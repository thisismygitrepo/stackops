// The words of the Dotfiles explainer (devops config dotfiles collect, register, sync, export, import). The drawing is app/explainers/dotfiles.svg.
// Sources: profile/linking/operations.py, profile/create_links.py, helpers_devops/cli_config_dotfile_collect.py, cli_config_dotfile_mapper.py, cli_config_dotfile_transfer.py, utils/io.py, utils/schemas/mapper/dotfiles.yaml.
export const WORDS = {
  title: "How a settings file is kept and moved to a new machine",
  headline: "One folder and one list",
  lead: [
    "StackOps keeps a settings file in your dotfiles folder, `~/dotfiles`, and leaves a link or a copy where its program looks for it. Your list, a file in that same folder, records both places for every file.",
    "To set up a new machine you move that one folder, packed into an archive that a password locks. This follows `~/.gitconfig`, a file on your own list. The settings on the Built in tab come with StackOps and are kept under `~/.config/stackops`, outside the folder.",
  ],
  variants: { label: "How it is kept", options: [["link", "Link"], ["copy", "Copy"]] },
  steps: [
    {
      name: "Keep it", where: "on this machine", tone: "plain", places: ["usual", "folder"],
      text: {
        link: "Collect moves `~/.gitconfig` into your dotfiles folder, to `~/dotfiles/creds/git/.gitconfig`, and leaves a link to it where it was. Git still finds its file at the same path. Your list gets an entry with both paths. Add one file does this for any other file when you choose Link.",
        copy: "Add one file, left on Copy, moves `~/.gitconfig` into your dotfiles folder and puts a copy of it back where it was. Git still finds a file at the same path. Your list gets an entry with both paths, marked as copied. The kept copy goes under `~/dotfiles/stackops/mapper/files` unless you name another place.",
      },
      command: { link: "devops config dotfiles collect --which git", copy: "devops config dotfiles register ~/.gitconfig --method copy" },
      sees: {
        link: "Nothing leaves this machine. Collect takes a whole group, so `~/.git-credentials` moves in too when it is there.",
        copy: "Nothing leaves this machine. The kept copy lies in the folder as a readable file.",
      },
    },
    {
      name: "Edit", where: "where Git looks", tone: "plain", places: ["usual"],
      text: {
        link: "Git reads and writes `~/.gitconfig` as before. That path is a link now, so every edit lands in the kept file at once. It is one file under two names, and there is nothing to save.",
        copy: "Git reads and writes `~/.gitconfig` as before. That file and the kept copy are two separate files, so an edit changes only the one here. The page then shows the entry as Copy differs.",
      },
      sees: {
        link: "Delete the link and only that name is gone. The kept file stays, and Apply to this machine makes the link again.",
        copy: "Delete the file here and the kept copy stays. Apply to this machine copies it back, without the edits you had not saved.",
      },
    },
    {
      name: "Save and apply", where: "between the two places", tone: "plain", places: ["usual", "folder"],
      text: {
        link: "Save from this machine and Apply to this machine both leave `~/.gitconfig` as a link to the kept file. While it already is one they change nothing, because there is nothing to copy. If a plain file has taken the link's place and differs, the sync leaves that entry alone until you choose under On conflict which one to keep.",
        copy: "Save from this machine copies the file here over the kept copy. Apply to this machine copies the kept copy over the file here. When the two differ, a sync leaves that entry alone until you choose under On conflict which one to keep.",
      },
      command: {
        link: "devops config dotfiles sync down --source user --which git",
        copy: "devops config dotfiles sync up --source user --which default --on-conflict overwrite-self-managed",
      },
      sees: "A backup choice renames the file that loses, adding `.orig_` and ten random characters. An overwrite choice deletes it.",
    },
    {
      name: "Pack and lock", where: "on this machine", tone: "lock", places: ["folder", "archive"],
      text: {
        link: "Move to a new machine zips the whole dotfiles folder, your list included. GnuPG then encrypts the zip with a password you choose, using AES-256, and the readable zip is deleted. The links are not in the archive. They lie outside the folder.",
        copy: "Move to a new machine zips the whole dotfiles folder, your list included. GnuPG then encrypts the zip with a password you choose, using AES-256, and the readable zip is deleted. The archive holds the kept copies, so save first if the file here is newer.",
      },
      command: "devops config dotfiles export",
      sees: "Only the password opens `~/dotfiles.zip.gpg`, and StackOps stores it nowhere. A file kept outside the dotfiles folder stays behind.",
    },
    {
      name: "Take it over", where: "from this machine to the new one", tone: "wire", places: ["archive", "way", "newfolder"],
      text: "You can keep the archive as a file and carry it yourself, offer it on this network for the new machine to fetch on port 8888, or send it over SSH into the new machine's home folder. Bring settings from another machine has one more way, straight over SSH, which copies the folder itself with no archive and no password.",
      sees: "While it is on offer, anyone who can reach this machine on that port can fetch the archive, over plain http and with no sign-in. What they get is the locked file.",
    },
    {
      name: "Bring in", where: "on the new machine", tone: "lock", places: ["newfolder"],
      text: "Bring settings from another machine first looks inside. It opens the archive with the password in a scratch folder and lists what would change. When you go on, the archive is decrypted, unzipped and checked, and then it takes the place of that machine's whole dotfiles folder.",
      command: "devops config dotfiles import --url ~/dotfiles.zip.gpg",
      sees: "There is no merging. Files that were only in the old folder there are deleted, with no backup. The archive file itself stays.",
    },
    {
      name: "Apply", where: "on the new machine", tone: "plain", places: ["newfolder", "newusual"],
      text: {
        link: "The files are in the new machine's dotfiles folder but not in use yet. Apply to this machine goes through the list. For `~/.gitconfig` it makes a link there that points at the kept file there. Entries for another operating system are skipped.",
        copy: "The files are in the new machine's dotfiles folder but not in use yet. Apply to this machine goes through the list. `~/.gitconfig` is marked as copied, so it gets a copy of the kept file at its usual place there. Entries for another operating system are skipped.",
      },
      command: "devops config dotfiles sync down --source user --method symlink --which all",
      sees: "If a different file already sits at a usual place, that entry is left alone until you choose under On conflict which one to keep.",
    },
  ],
  ledger: {
    title: "Who holds what", when: "once the move is done",
    columns: [{ name: "Locked archive", tone: "wire" }, { name: "Password", tone: "lock" }, { name: "Readable settings", tone: "plain" }],
    rows: [
      ["This machine", true, false, true],
      ["On the way", true, false, false],
      ["The new machine", true, false, true],
    ],
    notes: [
      {
        link: "On each machine the kept file is the only one. The link holds no content, so delete the kept file and the settings are gone from that machine.",
        copy: "On each machine the settings exist twice, at the usual place and in the folder. Only the kept copy travels.",
      },
      "StackOps stores the password on neither machine. Both keep the archive file until you delete it.",
    ],
  },
};
