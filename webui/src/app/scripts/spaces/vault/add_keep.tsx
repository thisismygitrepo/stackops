import type * as Wire from "../../../../api/contracts";
import { icon, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { plural } from "../../words";
import { kindOf, placeLabel } from "./words";

const GLYPHS: Record<string, string> = { user: "home", workspace: "folder" };
// What keeping a secret in each kind of file means for where it can be used. Who else gets a project's file is Git's to say, below.
const BLURBS: Record<string, string> = { user: "On hand in every project.", workspace: "On hand in this project only." };
// What Git makes of a project's vault file, which decides who ends up holding what is put in it.
const GIT_WORDS: Partial<Record<Wire.VaultAddGit, [string, string]>> = {
  ignored: ["good", "Git leaves this file out, so it stays on this machine."],
  tracked: ["warn", "This file is part of the project in Git. Whoever gets the project gets what is in it."],
  included: ["warn", "Git does not leave this file out. A commit of everything takes it along, secrets included."],
};

// Where the secret is kept: a card for each vault file of this folder, saying what keeping it there means, where the file is, what it holds
// and, for a project's file, whether Git takes it along. A file that cannot be read is shown and cannot be chosen. With one file to choose
// from there is nothing to choose, so it is a card that only says where the secret goes.
export function Places({ onPick, sources, chosen }: { onPick(name: string): void; sources: Wire.VaultAddPlace[]; chosen: string }) {
  function card(source: Wire.VaultAddPlace, alone: boolean) {
    const kind = kindOf(source.name);
    // A file inside the folder the page works in is shown from there, which is how a project's file is thought of.
    const folder = `${state.settings.workingDirectory}/`;
    const shown = source.path.startsWith(folder) ? `./${source.path.slice(folder.length)}` : tildify(source.path, state.boot.home);
    const holds = source.problem
      ? `${source.problem} Nothing can be added to it until that is put right.`
      : source.exists
        ? `Holds ${plural(source.logins.length, "login")}.`
        : "Not created yet. Saving creates it, for you alone to read.";
    const git = !source.problem && GIT_WORDS[source.git];
    const parts = (
      <>
        <span className="vault-add-place-head">
          {icon(GLYPHS[kind], 16)}
          <strong>{placeLabel(source.name)}</strong>
          {!alone && <i className="vault-add-radio" />}
        </span>
        <span className="vault-add-place-blurb">{BLURBS[kind]}</span>
        <code className="vault-add-place-path" title={source.path}>
          {shown}
        </code>
        <span className={`vault-add-place-fact ${source.problem ? "bad" : source.exists ? "" : "fresh"}`}>{holds}</span>
        {git && <span className={`vault-add-place-fact ${git[0]}`}>{git[1]}</span>}
      </>
    );
    if (alone)
      return (
        <div key={source.name} className="vault-add-place chosen">
          {parts}
        </div>
      );
    return (
      <button
        key={source.name}
        className="vault-add-place"
        type="button"
        role="radio"
        aria-checked={source.name === chosen}
        disabled={Boolean(source.problem)}
        onClick={() => onPick(source.name)}
      >
        {parts}
      </button>
    );
  }

  return (
    <div className="vault-add-places" role="radiogroup" aria-label="Where the secret is kept">
      {sources.map(source => card(source, sources.length === 1 && !source.problem))}
      {sources.length === 1 && <p className="vault-add-place-note">This folder is not part of a project, so there is no project vault to choose.</p>}
      {sources.some(source => source.problem) && (
        <a className="link vault-add-place-note" href="#/vault/file">
          See what is wrong with that file
        </a>
      )}
    </div>
  );
}
