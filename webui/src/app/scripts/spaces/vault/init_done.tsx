import type { AppContext } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { button, copyChip, glyphTile, sectionHead } from "../../widgets";
import { plural } from "../../words";
import { IGNORE_FILE } from "./init_preview";
import { ADD_PATH, CHECK_PATH, CUSTOM, addLabel, fileTitle, handOver, lastName, shortPath } from "./init_words";
import { mark, showInList } from "./tools_kit";

const line = (tone: string, title: string, text: string) => (
  <li>
    {mark(tone)}
    <div>
      <strong>{title}</strong>
      {text && <p>{text}</p>}
    </div>
  </li>
);

// How Git stands to the new file, as the server found it after writing.
function gitLine({ git, ignored }: Wire.VaultInitCreated) {
  const project = lastName(git.root);
  if (git.state === "ignored") {
    return line(
      "good",
      "Git leaves it alone",
      ignored
        ? `The line ${ignored} was added to ${IGNORE_FILE} in ${project}. That change to ${IGNORE_FILE} is yours to commit.`
        : `A rule in ${git.rule_file} keeps it out of what ${project} commits.`,
    );
  }
  if (git.state === "open")
    return line(
      "warn",
      "Git would commit it",
      `Nothing tells Git to leave the file alone. Add the line ${git.line} to ${IGNORE_FILE} in ${project} before your next commit.`,
    );
  if (git.state === "tracked")
    return line("bad", "Git keeps this file in the project's history", `Take it out of Git before you put a real secret in it.`);
  return null;
}

// The end of the job, in place of the form: what now stands on the disk, read back from it and not assumed, and what a person does next with
// a new vault file, each one click away. The full check is offered only when something read back wrong. `head` and `ask` are the sheet's
// own head and its Ask an agent button; `again` starts the sheet over, where another place is still free.
export function Done({
  head,
  ask,
  close,
  created,
  view,
  tools,
  again,
}: {
  head: React.ReactNode;
  ask: React.ReactNode;
  close(): void;
  created: Wire.VaultInitCreated;
  view: Wire.VaultInitView;
  tools: AppContext["tools"];
  again: false | (() => void);
}) {
  const place = created.place;
  const hand = handOver(place);
  const names = view.starter.map(login => login.name).join(", ");
  const sound = Boolean(place.holds) && created.private && place.schema === "current";
  const leave = (action: () => void) => () => {
    close();
    action();
  };
  const next = (glyph: string, hue: number, title: string, text: string, onclick: () => void) => (
    <button className="vault-init-next" type="button" onClick={onclick}>
      {glyphTile(glyph, hue, 38)}
      <span>
        <strong>{title}</strong>
        <span>{text}</span>
      </span>
      {icon("arrow", 15)}
    </button>
  );

  return (
    <>
      <div className="sheet-body">
        {head}
        <div className="vault-init-done">
          {mark(place.holds ? "good" : "bad", 26)}
          <h2>{`${fileTitle(place.id)} is ready`}</h2>
          {copyChip(place.path, shortPath(place.path, view.project))}
          <ul className="vault-init-receipt">
            {place.holds
              ? line(
                  "good",
                  `It holds the ${plural(place.holds.logins, "example login")}`,
                  `${names}. Their values are placeholders: change them into your own, or remove them.`,
                )
              : line("bad", "It does not read back as a vault file", "Something changed it as it was written. Check the file to see what is wrong.")}
            {created.private
              ? line("good", "Only you can read it", "No other account on this machine can open the file.")
              : line("warn", "Other accounts on this machine can read it", "Check the file to make it private.")}
            {place.schema === "current"
              ? line("good", "Its schema file is beside it", `${lastName(place.schema_path)} lets a text editor check the vault file as you type.`)
              : line("note", "Its schema file is not in place", "The vault works without it. Check the file to add it.")}
            {gitLine(created)}
          </ul>
          <section className="vault-init-step">
            {sectionHead("What next")}
            <div className="vault-init-nexts">
              {next(
                "plus",
                252,
                addLabel(),
                "Put the first one of your own into the new file.",
                leave(() => tools.open(ADD_PATH, { preset: hand.add })),
              )}
              {place.id !== CUSTOM &&
                next(
                  "key",
                  200,
                  "See it in the Vault",
                  "The example logins are in the list, ready to change or remove.",
                  leave(() => showInList({})),
                )}
              {!sound &&
                next(
                  "check",
                  150,
                  "Check the file",
                  "See what is wrong with what was written, and put it right.",
                  leave(() => tools.open(CHECK_PATH, { preset: hand.check })),
                )}
            </div>
            {place.id === CUSTOM && (
              <p className="vault-init-note">
                The Vault page does not list this file. A tool uses it when you give it the file, under the option for a file of your own.
              </p>
            )}
          </section>
        </div>
      </div>
      <div className="sheet-foot">
        {ask}
        <span className="spacer" />
        {again && button({ label: "Create another", glyph: "plus", onclick: again })}
        {button({ label: "Done", tone: "primary", autoFocus: true, onclick: close })}
      </div>
    </>
  );
}
