import { cloneElement } from "react";
import type { AppContext } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { button } from "../../widgets";
import { formatBytes, relativeTime } from "../../words";
import { ABOUT, CUSTOM, INIT_PATH, PATH, VALIDATE_PATH, kindOf, shown } from "./path_words";
import { BusyButton, mark } from "./tools_kit";

export type PathFacts = Pick<AppContext, "activity" | "tools"> & {
  place: Wire.VaultPathPlace;
  view: Wire.VaultPathView;
  actions: { protect(place: Wire.VaultPathPlace): Promise<void>; ignore(place: Wire.VaultPathPlace): Promise<void> };
};

// What another vault tool is handed to open on one place: its source where the command has a name for it, else the file's path.
export const targetOf = (place: Wire.VaultPathPlace, sourceKey = "source") =>
  place.name === CUSTOM || place.name.includes(":") ? { custom_path: place.path } : { [sourceKey]: kindOf(place.name) };

// One thing known about a place: what it is about, how it stands, what that means, and the one thing to do about it.
// A line that needs no action reads in one go, what it found and then why; one in a warning tone keeps its explanation on lines of its own.
function fact(tone: string, about: string, title: string, detail: string, action?: React.ReactNode) {
  return (
    <li key={about} className={`vault-path-fact ${tone}${tone === "warn" || tone === "bad" ? "" : " flat"}`}>
      {mark(tone)}
      <span className="vault-path-fact-about">{about}</span>
      <div className="vault-path-fact-text">
        <strong>{title}</strong>
        <p>{detail}</p>
      </div>
      {action}
    </li>
  );
}

// The way out of something this page cannot put right itself: the app's "Ask an agent" with the request written out, and here with its
// words on it, since it is the one thing to do on its line. The agent is not told which file: a vault file's place names none (agent_places.ts).
function askFor(activity: AppContext["activity"], request: string) {
  const ask = agentButton(activity, { ...PLACES.vault, title: "Where the vault is kept", commands: [PATH], about: ABOUT, request }, { small: true });
  return ask;
}

function fileFact({ place, view, activity, tools }: PathFacts) {
  const { file } = place;
  const measure = `${formatBytes(file.bytes)}, last changed ${relativeTime(file.modified)}.`;
  switch (file.standing) {
    case "missing":
      return fact(
        "idle",
        "The file",
        "Nothing is here yet",
        "Creating it writes a starter vault file that only you can read, with its schema file beside it.",
        button({
          label: "Create it",
          glyph: "plus",
          tone: "primary",
          small: true,
          onclick: () => tools.open(INIT_PATH, { preset: targetOf(place) }),
        }),
      );
    case "broken_link":
      return fact(
        "bad",
        "The file",
        "A link on the way leads nowhere",
        `${shown(file.link)} is a link to ${shown(file.real)}, and nothing is there. Tools find no vault file here, and none can be created until the link is repaired or removed.`,
        askFor(activity, "A link on the way to my vault file leads nowhere. Help me find out where it should point, and repair it."),
      );
    case "folder":
      return fact(
        "bad",
        "The file",
        "A folder is in the way",
        "A folder stands where the vault file belongs. Move it away, and a vault file can be created here.",
      );
    case "other":
      return fact(
        "bad",
        "The file",
        "Something that is not a file is in the way",
        "Whatever stands here cannot be read as a file. Move it away, and a vault file can be created here.",
      );
  }
  if (file.reading === "closed") {
    const why = file.access?.yours
      ? "Its permissions keep every account out, yours included."
      : `It belongs to ${file.access?.owner ?? "another account"}, and its permissions keep ${view.account} out.`;
    return fact("bad", "The file", "It is there, but cannot be opened", `${why} ${measure}`);
  }
  if (file.reading === "not_vault") {
    const wrong = () => button({ label: "See what is wrong", small: true, onclick: () => tools.open(VALIDATE_PATH, { preset: targetOf(place) }) });
    if (place.name === CUSTOM)
      return fact(
        "bad",
        "The file",
        "It is there, but is not a vault file",
        `Either it is some other kind of file, or a vault file that needs repair. ${measure}`,
        wrong(),
      );
    return fact("bad", "The file", "It is there, but does not read as a vault file", `Tools cannot use it until it is repaired. ${measure}`, wrong());
  }
  return fact("good", "The file", "It is there, and reads as a vault file", measure);
}

function accessFact({ place, view, actions }: PathFacts) {
  const { access } = place.file;
  if (!access) return null;
  const fix = () => <BusyButton label="Make it private" glyph="lock" small action={() => actions.protect(place)} />;
  const group = `the group “${access.group}”`;
  const others = access.reach === "everyone" ? "Every account on this machine" : `Every account in ${group}`;
  const row = (() => {
    if (!access.yours) {
      const reach = access.reach === "owner" ? "Its permissions let nobody else open it." : `${others} can read it.`;
      return fact(
        "warn",
        "Who can read it",
        `It belongs to ${access.owner}, not to you`,
        `The web UI runs as ${view.account}, which cannot change its permissions. ${reach}`,
      );
    }
    if (place.file.reading === "closed")
      return fact(
        "warn",
        "Who can read it",
        "Nobody, not even you",
        "Its permissions let no account read it. Making it private gives it back to you, and to you alone.",
        fix(),
      );
    if (access.readers === "owner") return fact("good", "Who can read it", "Only you", "No other account on this machine can open it.");
    if (access.reach === "owner") {
      return fact(
        "note",
        "Who can read it",
        "Only you, as long as it stays here",
        `Its own permissions are open to ${access.readers === "everyone" ? "every account on this machine" : group}. Only the folder ${shown(access.shield)} above it keeps them out, so the file would be readable if it were moved or copied.`,
        fix(),
      );
    }
    return fact(
      "warn",
      "Who can read it",
      `${others} can read it${access.open_to_change ? ", and change it" : ""}`,
      `Its permissions let more than its owner open it.${access.shield ? ` The folder ${shown(access.shield)} above it keeps everyone else out.` : ""}`,
      fix(),
    );
  })();
  return cloneElement(row, { title: `Permissions ${access.mode}, owner ${access.owner}, group ${access.group}` });
}

function gitFact({ place, activity, actions }: PathFacts) {
  const { git } = place;
  const there = place.file.standing === "file";
  const inside = `the git project ${shown(git.root)}`;
  const pushed = git.remotes.length > 0 ? ` (${git.remotes.join(", ")})` : "";
  // A plain button: it asks first, and a button that is switched off while its question is open cannot take the focus back when that closes.
  const fix = () => button({ label: "Keep it out of git", glyph: "shield", small: true, onclick: () => actions.ignore(place) });
  switch (git.state) {
    case "outside":
      return there && fact("good", "Git", "Not in a git project", "No commit can pick it up from here.");
    case "ignored":
      return fact(
        "good",
        "Git",
        there ? "Git leaves it out" : "Git will leave a file created here out",
        `It is inside ${inside}. ${git.rule ? `The rule “${git.rule}” in ${shown(git.rule_file)} keeps it out of every commit.` : "A rule keeps it out of every commit."}`,
      );
    case "exposed":
      return there
        ? fact(
            "warn",
            "Git",
            "Git would take it with the next commit",
            `It is inside ${inside}, and nothing tells git to leave it out. Once committed, the secrets go wherever the project is pushed${pushed}, and stay in its history.`,
            fix(),
          )
        : fact(
            "note",
            "Git",
            "Git would take a file created here",
            `This place is inside ${inside}, and nothing tells git to leave it out. Do that before creating the file.`,
            fix(),
          );
    case "tracked":
      return fact(
        "bad",
        "Git",
        there ? "Git already keeps this file" : "Git still keeps a vault file that was here",
        `It is part of ${inside}, so whoever gets the project${pushed} gets the secrets. Taking the file out of the project does not take it out of the history: replace the secrets it held as well.`,
        askFor(
          activity,
          "Git already keeps the vault file of this project. Take it out of the repository without deleting the file, make git leave it out from now on, and tell me what to do about the secrets that were committed.",
        ),
      );
    default:
      return fact("note", "Git", "Git could not say", `It is inside ${inside}, which did not answer whether it leaves this file out.`);
  }
}

function copiesFact({ place }: PathFacts) {
  const { copies } = place;
  const listed =
    copies.backup &&
    `The entry “${copies.backup.entry}” of your backup list covers it too: a backup run copies it to your cloud storage, ${copies.backup.encrypted ? "encrypted first" : "as it is, since that entry does not encrypt"}.`;
  if (copies.synced_by) {
    return fact(
      "note",
      "Copies elsewhere",
      `${copies.synced_by} keeps a copy`,
      `It is inside ${shown(copies.synced_folder)}, a folder ${copies.synced_by} keeps in step with other places: a copy of the file goes wherever ${copies.synced_by} takes that folder.${listed ? ` ${listed}` : ""}`,
    );
  }
  if (copies.backup && listed)
    return fact(copies.backup.encrypted ? "good" : "note", "Copies elsewhere", "On your backup list", listed.replace(" too", ""));
  const list =
    copies.backup_list === "unreadable"
      ? "Your backup list could not be read, so whether it covers this file is not known."
      : "It is not on your backup list either: if this disk is lost, so is the file.";
  return fact(
    "note",
    "Copies elsewhere",
    "None that can be seen from here",
    `It is not in a folder a sync program keeps. ${list}`,
    button({
      label: "Backups",
      glyph: "arrow",
      small: true,
      title: "Go to the Data page, where the backup list is kept",
      onclick: () => (location.hash = "#/data"),
    }),
  );
}

function schemaFact({ place, tools }: PathFacts) {
  const { schema } = place;
  const name = schema.path.split(/[\\/]/).pop();
  if (schema.state === "current")
    return fact("good", "Schema file", "Beside it, and up to date", `A text editor reads ${name} to check the vault file as you type.`);
  return fact(
    "note",
    "Schema file",
    schema.state === "missing" ? "Missing" : "From another version of StackOps",
    `The vault works without it. A text editor reads ${name} to check the vault file as you type.`,
    button({
      label: "Check the vault file",
      glyph: "arrow",
      small: true,
      title: "Opens the check of this vault file, which can put the schema file in place",
      onclick: () => tools.open(VALIDATE_PATH, { preset: targetOf(place) }),
    }),
  );
}

// Everything known about one place, as the lines of its card. A place with no file says only what creating one there would mean, and a
// file of the person's own choosing that is no vault file says only that: how some other file is kept is not this page's business.
export function factRows(given: PathFacts) {
  const { file } = given.place;
  const there = file.standing === "file" && (given.place.name !== CUSTOM || file.reading === "vault");
  return [
    fileFact(given),
    there && file.access && accessFact(given),
    (there || file.standing === "missing") && gitFact(given),
    there && copiesFact(given),
    there && schemaFact(given),
  ].filter(Boolean);
}
