import { useEffect, useRef, useState } from "react";
import { tildify } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import {
  type wantedPlace,
  CUSTOM,
  NEW_FILE,
  addLabel,
  canCreate,
  fileTitle,
  kindOf,
  lastName,
  lowerFirst,
  placeBlurb,
  placeTitle,
  takenWords,
} from "./init_words";
import { state } from "../../../../scripts/state";
import { PathField } from "../../path_picker/field";
import { button, glyphTile, pill } from "../../widgets";
import { plural } from "../../words";
import { mark } from "./tools_kit";

const TILES: Record<string, [string, number]> = { user: ["key", 252], workspace: ["folder", 200], member: ["branch", 165], custom: ["pencil", 28] };
const MEMBERS_SHOWN = 4;

const shown = (path: string) => tildify(path, state.boot.home);
// A sentence from the server names folders in full. The home folder in it is written the short way, as everywhere else in the app.
const homely = (text: string) => text.replaceAll(state.boot.home, "~");

// Where the new file goes, as one list of every place a vault file can be for this folder. A place with nothing at it is a choice to make;
// a place that already has a file is not, and says what the file holds and what can be done with it instead. The last choice is a file of
// the person's own choosing, whose row opens into the box for its path and what stands at that path now.
// `read()` gives the place that is chosen as the server describes it, or null while there is none to create at.
export function PlaceList({
  view,
  chosen,
  path,
  setPath,
  pick,
  found,
  trouble,
  onAdd,
  onCheck,
  wanted,
}: {
  view: Wire.VaultInitView;
  chosen: string;
  path: string;
  pick(id: string): void;
  setPath(path: string): void;
  found?: Wire.VaultInitPlace | null;
  trouble: string;
  wanted: ReturnType<typeof wantedPlace>;
  onAdd(place: Wire.VaultInitPlace): void;
  onCheck(place: Wire.VaultInitPlace): void;
}) {
  const [everyMember, setEveryMember] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const inside = view.places.filter(place => kindOf(place.id) === "member");
  const members = [...inside.filter(place => !canCreate(place)), ...inside.filter(canCreate)];
  const folded = everyMember ? [] : members.slice(MEMBERS_SHOWN).filter(place => place.id !== chosen);
  const grouped = members.length > 1;
  useEffect(() => {
    host.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true });
    host.current?.querySelector(".vault-init-spot")?.scrollIntoView({ block: "nearest" });
  }, []);
  const projectName = () => lastName(view.project);
  // A file inside the project is shown from the project's folder on: the whole path is long, and is spelled out once the place is chosen.
  const where = (place: Wire.VaultInitPlace) => (
    <code title={place.path}>
      {view.project && place.path.startsWith(`${view.project}/`)
        ? `${projectName()}/${place.path.slice(view.project.length + 1)}`
        : shown(place.path)}
    </code>
  );
  const words = (id: string, more: React.ReactNode | React.ReactNode[], tag?: React.ReactNode) => (
    <span className="vault-init-place-text">
      <strong>
        <span>{placeTitle(id)}</span>
        {tag}
      </strong>
      {!(grouped && kindOf(id) === "member") && <span>{placeBlurb(id, projectName())}</span>}
      {more}
    </span>
  );
  const tile = (id: string) => glyphTile(...TILES[kindOf(id)], 38);

  function choice(id: string, more?: React.ReactNode, tail?: React.ReactNode) {
    return (
      <button key={id} className="vault-init-place" type="button" role="radio" aria-checked={chosen === id} data-place={id} onClick={() => pick(id)}>
        <i className="vault-init-radio" />
        {tile(id)}
        {words(id, more)}
        {tail}
      </button>
    );
  }

  function taken(place: Wire.VaultInitPlace) {
    const holds = place.state === "vault";
    return (
      <div
        key={place.id}
        className={`vault-init-place taken ${holds ? "" : "bad"}${wanted?.id === place.id ? " vault-init-spot" : ""}`}
        data-place={place.id}
      >
        {mark(holds ? "good" : "bad")}
        {tile(place.id)}
        {words(
          place.id,
          <>
            <span className="vault-init-held">{homely(takenWords(place, view.starter.length))}</span>
            {where(place)}
          </>,
          pill(holds ? "Already there" : place.state === "unreadable" ? "Cannot be read" : "Cannot be created", holds ? "" : "bad"),
        )}
        <span className="vault-init-place-actions">
          {holds && button({ label: addLabel(), glyph: "plus", small: true, onclick: () => onAdd(place) })}
          {place.state !== "folder" &&
            place.state !== "blocked" &&
            button({ label: "Check it", glyph: "check", small: true, onclick: () => onCheck(place) })}
        </span>
      </div>
    );
  }

  function paintStanding() {
    const line = (tone: string, text: string) => (
      <>
        {mark(tone)}
        <p>{text}</p>
      </>
    );
    if (trouble) return line(path.trim() === "" ? "note" : "bad", trouble);
    if (!found) return line("busy", "Looking at that place");
    const listed = found.id === CUSTOM ? "" : ` That is where ${lowerFirst(fileTitle(found.id))} belongs, so the Vault page will list it.`;
    if (found.state === "free") return line("good", `Nothing is at ${shown(found.path)} yet, so a new file can go there.${listed}`);
    if (found.state === "vault")
      return line(
        "note",
        `A vault file is already at ${shown(found.path)}. ${takenWords(found, view.starter.length)} Creating never replaces a file.`,
      );
    return line(
      "bad",
      found.state === "unreadable"
        ? `A file is already at ${shown(found.path)}, and it does not read as a vault file. Creating never replaces a file.`
        : homely(takenWords(found, view.starter.length)),
    );
  }

  const row = (place: Wire.VaultInitPlace) => (canCreate(place) ? choice(place.id, where(place), pill("Free", "good")) : taken(place));
  return (
    <div
      className="vault-init-places"
      role="radiogroup"
      ref={host}
      aria-label="Where the vault file goes"
      onKeyDown={event => {
        if (!(event.target instanceof HTMLElement) || !["ArrowDown", "ArrowUp"].includes(event.key) || event.target.getAttribute("role") !== "radio")
          return;
        const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
        const next = radios[(radios.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : radios.length - 1)) % radios.length];
        event.preventDefault();
        pick(next.dataset.place!);
        next.focus();
      }}
    >
      {view.places.filter(place => kindOf(place.id) !== "member").map(row)}
      {grouped && (
        <p className="vault-init-group">
          Projects inside {projectName()}. Each can keep a vault file of its own, read while you work in {projectName()}.
        </p>
      )}
      {members.filter(place => !folded.includes(place)).map(row)}
      {folded.length > 0 && (
        <button className="vault-init-more" type="button" onClick={() => setEveryMember(true)}>
          Show the other {plural(folded.length, "project")} inside {projectName()}
        </button>
      )}
      {choice(CUSTOM)}
      {chosen === CUSTOM && (
        <div className="vault-init-custom">
          <PathField
            label="Where the vault file goes"
            kind="file"
            fresh
            purpose="vault-init"
            start="~/"
            placeholder={`A file name, such as ${NEW_FILE}`}
            value={path}
            onInput={setPath}
            onPick={setPath}
          />
          <div className="vault-init-standing" role="status">
            {paintStanding()}
          </div>
        </div>
      )}
    </div>
  );
}
