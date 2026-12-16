// The words of the Backups explainer (devops data sync, one entry of the backup list out to the cloud and back). The drawing is app/explainers/data_backup.svg.
// Sources: helpers_devops/cli_backup_retrieve.py, helpers_cloud/backup_config.py, cloud_copy.py, cloud_copy_artifacts.py, cloud_path_resolver.py, utils/cloud/rclone.py, rclone_wrapper.py, target_conflict.py, utils/io.py and SECURITY.md.
const STAGED = "This happens in the working folder, so nothing at the path has changed yet.";
const NEEDS = "A new machine needs StackOps, the backup list with this entry";
const ONE_FILE = "Without Zipped, an encrypted entry has to be a single file.";
const CLOUD_CANNOT_READ = "The cloud holds one file it cannot read. It does see the name, the size and the path, here `myhome/generic_os/notes.zip.gpg`.";

export const WORDS = {
  title: "How one entry is backed up and retrieved",
  headline: "One line, out and back",
  lead: [
    "An entry of the backup list names a path on this machine. It also says where the copy is kept in your cloud storage, and whether the copy is zipped and encrypted. Back up runs the entry along the line to the cloud. Retrieve runs the same line the other way, on this machine or a new one.",
    "Steps 1 to 4 are Back up and steps 5 to 8 are Retrieve. rclone carries the copy. GPG encrypts it only when the entry is marked Encrypted, and an entry you add is not encrypted unless you ask for it.",
  ],
  variants: { label: "The entry is marked", options: [["key", "Encrypted · key"], ["password", "Encrypted · password"], ["none", "Not encrypted"]] },
  steps: [
    {
      name: "Read the entry", where: "in the backup list", tone: "plain", places: ["list"],
      text: "StackOps reads the backup list. Groups marked Built in come with StackOps. Groups marked Yours are in your own file, `~/dotfiles/stackops/mapper/data.yaml`, and a group of yours replaces a built-in group of the same name. Only entries listed for this system are used.",
      command: "devops data sync up --which default.notes",
      sees: "The list holds paths and settings. It holds no key and no password.",
    },
    {
      name: "Zip", where: "in a temporary folder", tone: "plain", places: ["folder", "press"],
      text: "StackOps writes your file or folder into one zip in a temporary folder, and deletes that folder when the upload ends. Your file or folder stays in place. An entry that is not marked Zipped skips this station.",
      sees: "Zipping packs the files and hides nothing. Until the upload ends, the temporary folder holds that readable zip.",
    },
    {
      name: "Encrypt", where: "in the temporary folder", tone: "lock", places: ["lock"],
      text: {
        key: "GPG encrypts the zip for this machine's own GPG key, and nothing is typed. The result is one file with `.gpg` added to its name.",
        password: "GPG encrypts the zip with AES-256 under a password. The run asks for the password once, and StackOps does not store it.",
        none: "The entry is marked Not encrypted, so the line runs past this station. The zip goes on as it is.",
      },
      sees: {
        key: `Only a machine that holds the matching private key can open the file. ${ONE_FILE}`,
        password: `Anyone who has the file and the password can open it. ${ONE_FILE}`,
        none: "From here on, whoever holds the file can read it.",
      },
    },
    {
      name: "Upload", where: "from this machine to your cloud", tone: "wire", places: ["lift", "shelf"],
      text: "rclone copies the one file to the cloud the entry names, or else to the cloud chosen for your backups. With Automatic the place is the cloud root, `myhome` unless you set another, then `generic_os`, then the path under your home folder. A later backup replaces the copy that is there. For an entry listed for all three systems StackOps asks rclone never to change such a copy, and rclone 1.76 or later then stops with an error.",
      sees: {
        key: CLOUD_CANNOT_READ,
        password: CLOUD_CANNOT_READ,
        none: "The cloud holds the zip as it is, here `myhome/generic_os/notes.zip`. Unless your rclone remote encrypts on its own, the provider can read every file in it.",
      },
    },
    {
      name: "Download", where: "from your cloud to this or a new machine", tone: "wire", places: ["shelf", "lift"],
      text: "Retrieve reads the same entry and works out the same place in the cloud. rclone brings the file down into a working folder beside the path. An entry with a share link can also be fetched from that link with By link, which needs no sign-in to cloud storage.",
      command: "devops data sync down --which default.notes",
      sees: {
        key: `${NEEDS}, rclone set up for the same cloud, and the same private key in GPG.`,
        password: `${NEEDS}, rclone set up for the same cloud, and the password.`,
        none: `${NEEDS} and rclone set up for the same cloud. It needs no key and no password.`,
      },
    },
    {
      name: "Decrypt", where: "in the working folder", tone: "lock", places: ["lock"],
      text: {
        key: `GPG decrypts the file with the private key on this machine. ${STAGED}`,
        password: `GPG decrypts the file with the password the run asked for. ${STAGED}`,
        none: "The file is not encrypted, so the line runs past this station.",
      },
      sees: {
        key: "On a machine without the private key the run stops here and changes nothing.",
        password: "A wrong password stops the run here and changes nothing.",
        none: "Whoever can fetch the file can read it.",
      },
    },
    {
      name: "Unzip", where: "in the working folder", tone: "plain", places: ["press"],
      text: "StackOps unpacks the zip in the working folder. Nothing at the path has changed yet. An entry that is not marked Zipped skips this station.",
      sees: "The working folder now holds the readable files. StackOps deletes it once the result is in place.",
    },
    {
      name: "Put in place", where: "at the path the entry names", tone: "plain", places: ["folder"],
      text: "StackOps moves the result to the path and deletes the working folder. If something is already there, the systems the entry lists decide. For an entry listed for all three systems the run adds what is missing, and it stops without changing anything when a file there differs from the copy. An entry listed for one or two systems replaces the file or folder whole.",
      sees: "Replaced whole means that files which exist only at the path are deleted with it.",
    },
  ],
  ledger: {
    title: "Who holds what", when: "after a backup and a retrieve",
    columns: [{ name: "The copy", tone: "wire" }, { name: { key: "Private key", password: "Password", none: "Key or password" }, tone: "lock" }, { name: "Readable files", tone: "plain" }],
    rows: [
      ["This machine", false, { key: true, password: false, none: false }, true],
      ["Your cloud storage", true, false, { key: false, password: false, none: true }],
      ["A new machine", false, { key: true, password: false, none: false }, true],
    ],
    notes: [
      {
        key: "Only a machine with this private key can open the copy. A new machine has to get the key some other way first.",
        password: "No machine keeps the password. You give it for each run, and anyone who has the copy and the password can open it.",
        none: "StackOps uploads this entry as it is. Unless your rclone remote encrypts on its own, your cloud provider can read it, and so can anyone who gets into that account.",
      },
    ],
  },
};
