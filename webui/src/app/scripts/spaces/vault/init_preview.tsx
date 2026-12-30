import { icon, tildify } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { state } from "../../../../scripts/state";
import { button, callout, copyChip, pathChip, pill } from "../../widgets";
import { plural } from "../../words";
import { addLabel, lastName, parentOf } from "./init_words";
import { mark } from "./tools_kit";

export const IGNORE_FILE = ".gitignore";
const SCHEMA_TAGS = { missing: ["New", "accent"], stale: ["Brought up to date", "accent"], current: ["Already there", ""] };
const shown = (path: string) => tildify(path, state.boot.home);

// The folder the file goes in, drawn as it will stand on the disk: what is made, what each file is for, and who can read it. What needs
// no decision is said under it in a line: the folders made on the way, and a rule that already keeps the file out of Git.
function tree(place: Wire.VaultInitPlace) {
  const made = place.folders.length;
  const git = place.git;
  const notes = [
    made === 2 && ["folder", `The folder above it, ${lastName(place.folders[0])}, is made too.`],
    made > 2 && ["folder", `The ${made - 1} folders above it are made too, starting with ${shown(place.folders[0])}.`],
    git.state === "ignored" && [
      "check",
      `Git leaves the vault file alone: a rule in ${git.rule_file} (${git.rule}) keeps it out of what ${lastName(git.root)} commits.`,
    ],
  ].filter(note => note !== false);
  const file = (glyph: string, path: string, text: string, [tag, tone]: string[]) => (
    <li>
      <span className="vault-init-file-glyph">{icon(glyph, 15)}</span>
      <div>
        {copyChip(path, lastName(path))}
        <p>{text}</p>
      </div>
      {pill(tag, tone)}
    </li>
  );
  return (
    <div className="vault-init-tree">
      <header>
        {icon("folder", 16)}
        {pathChip(parentOf(place.path))}
        {made > 0 ? pill("New folder", "accent") : pill("Already there")}
      </header>
      <ul>
        {file("lock", place.path, "The vault file. Only you can read it: no other account on this machine can open it.", ["New", "accent"])}
        {file(
          "report",
          place.schema_path,
          "Says what a vault file may hold, so a text editor can check yours as you type. It holds no secret.",
          SCHEMA_TAGS[place.schema],
        )}
      </ul>
      {notes.length > 0 && (
        <footer>
          {notes.map(([glyph, text], index) => (
            <p key={index}>
              {icon(glyph, 13)}
              <span>{text}</span>
            </p>
          ))}
        </footer>
      )}
    </div>
  );
}

function loginCard(login: Wire.VaultInitStarterLogin) {
  return (
    <article key={login.name} className="vault-init-login">
      <strong>{login.name}</strong>
      {login.description && <p>{login.description}</p>}
      {login.secrets.map((secret, index) => (
        <div key={index} className="vault-init-secret">
          <span>{secret.name}</span>
          {secret.values.map((name, index) => (
            <code key={index}>{name}</code>
          ))}
        </div>
      ))}
    </article>
  );
}

// What creating a file at a free place writes, shown before anything is written: the files, how Git stands to the new one, and the logins
// it starts with. `keepsOut()` says whether the file is to be put on Git's ignore list, which only a place Git would commit asks about.
export function Preview({
  place,
  view,
  keep,
  setKeep,
  onStartOwn,
}: {
  place: Wire.VaultInitPlace;
  view: Wire.VaultInitView;
  keep: boolean;
  setKeep(next: boolean): void;
  onStartOwn(place: Wire.VaultInitPlace): void;
}) {
  function gitBlock(place: Wire.VaultInitPlace) {
    const git = place.git;
    const project = lastName(git.root);
    const block = (tone: string, title: string, text: string, extra?: React.ReactNode) => (
      <div className={`vault-init-git ${tone}`}>
        {mark(tone)}
        <div>
          <strong>{title}</strong>
          <p>{text}</p>
          {extra}
        </div>
      </div>
    );
    if (git.state === "tracked") {
      return block(
        "bad",
        "Git already keeps a file at this place",
        `A file was committed here before, so the folder ${project} carries it in its history, and the new file would show up as a change to commit. Take the file out of Git before creating it.`,
      );
    }
    if (git.state !== "open") return null;
    const toggle = (
      <button className="vault-init-keep" type="button" role="switch" aria-checked={keep} onClick={() => setKeep(!keep)}>
        <i className="switch" />
        <span>
          <strong>Keep it out of Git</strong>
          <span>
            {"Adds the line "}
            <code>{git.line}</code>
            {` to ${IGNORE_FILE} in ${project}.`}
          </span>
        </span>
      </button>
    );
    return keep
      ? block(
          "note",
          "Git would commit this file, so it is kept out",
          `The folder ${project} is kept in Git, and nothing there tells Git to leave a vault file alone. The line below does.`,
          toggle,
        )
      : block(
          "warn",
          "Git would commit this file",
          `The folder ${project} is kept in Git. The next commit that takes every new file carries your secrets to everyone who has the project.`,
          toggle,
        );
  }

  const count = view.starter.length;
  return (
    <div className="vault-init-preview">
      {tree(place)}
      {place.id === "user" &&
        !view.dotfiles &&
        callout({
          tone: "",
          title: "Your dotfiles folder is not on this machine yet",
          href: "#/dotfiles",
          text: "Your vault lives in it. If you already keep a vault on another machine, bring your dotfiles over instead of starting a new one here.",
        })}
      {gitBlock(place)}
      <div className="vault-init-starter">
        <strong>{`It starts with ${plural(count, "example login")}`}</strong>
        <p>
          Every new vault file begins with them, to show what a login looks like. Their values are placeholders, not real secrets: change them into
          your own on the Vault page, or remove them.
        </p>
        <div className="vault-init-logins">{view.starter.map(loginCard)}</div>
        <div className="vault-init-own">
          <p>{`Rather begin with your own? “${addLabel()}” creates the file with what you add alone, and no examples.`}</p>
          {button({ label: addLabel(), glyph: "arrow", small: true, onclick: () => onStartOwn(place!) })}
        </div>
      </div>
    </div>
  );
}
