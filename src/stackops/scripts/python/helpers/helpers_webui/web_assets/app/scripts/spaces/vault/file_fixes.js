import { tildify, toast } from "/assets/scripts/dom.js";
import { api, state } from "/assets/scripts/state.js";
import { agentButton } from "../../agent_ask.js";
import { LOGIN_PLACE, filePlace } from "../../agent_places.js";
import { markStale } from "../../data.js";
import { editButton } from "../../space_kit.js";
import { button } from "../../widgets.js";
import { repairFile } from "./file_api.js";
import { INIT_PATH, ROTATE_PATH, RULE_QUESTIONS, STATS_PATH, presetOf } from "./file_words.js";
import { openLoginEditor } from "./login_editor.js";
import { busyButton, showInList } from "./tools_kit.js";
import { kindOf } from "./words.js";

// What each repair the server makes is called on its button, and what is said once it is done: [label, what it does, done].
const REPAIRS = {
  protect: ["Make it private", "Sets the file's permissions so that only you can read and change it", () => "Only you can read the file now."],
  schema: ["Set it up", "Puts the current schema file beside the vault file, and names it in the vault file where no line does", () => "The schema file is in place."],
  ignore: ["Tell git to leave it out", "Adds the file to the ignore list at the top of its repository", (path) => `Added the vault file to ${tildify(path, state.boot.home)}.`],
};
const editTarget = (file) => ({ title: "the vault file", kind: "secrets", path: file.path });

// Everything the check's page can do about what it found. A repair is made on the server and the page is read again by everything that
// shows the vault; the rest opens the place where the thing is put right: the login in its form, the file in a text editor, the view that
// replaces a secret, the view that creates a file.
export function createFixes({ activity, tools }) {
  // A file this account cannot open is given back to its owner by the same repair that closes a file off from everyone else.
  const repairButton = (file, finding) => {
    const [label, title, done] = REPAIRS[finding.fix];
    return busyButton({ label: finding.rule === "opens" ? "Give yourself access" : label, title, small: true, tone: finding.level === "note" ? "plain" : "primary" }, async () => {
      try {
        const answer = await repairFile(file, finding.fix);
        toast(done(answer.path), "info");
      } catch (error) {
        toast(error.message);
      }
      markStale();
    });
  };

  // The login in the form the Vault page changes it in. The form names a login by its place in the file, so the file is read again first:
  // a login that moved since the check is not opened under another one's name.
  async function editLogin(file, place) {
    try {
      const { sources } = await api.vault(state.settings.workingDirectory, "hidden");
      const source = sources.find((candidate) => candidate.name === file.name);
      const login = source?.logins.find((candidate) => candidate.index === place.login);
      if (!login || login.name !== place.login_name) {
        toast("The file changed after it was checked, so it is being checked again.", "info");
        return markStale();
      }
      openLoginEditor({ login: { ...login, source: source.name, path: source.path, version: source.version }, sources, reveal: "hidden", ask: agentButton(activity, LOGIN_PLACE, { small: true }) });
    } catch (error) {
      toast(error.message);
    }
  }

  return {
    repairButton,
    editButton: (file, place) => busyButton({ label: "Edit", glyph: "pencil", small: true, title: `Opens ${place.login_name || "this login"} in its form. No value is shown unless you ask for it there.` }, () => editLogin(file, place)),
    // The view that replaces a secret must find exactly one, so the account goes along as a search word where it can be one.
    replaceButton: (file, place) => button({
      label: "Replace", glyph: "refresh", small: true, title: "Opens the view that takes the new values and records today's date",
      onclick: () => tools.open(ROTATE_PATH, { preset: { login_name: place.login_name, secret_name: place.secret_name, secrets_source: kindOf(file.name), ...(place.account && !/\s/.test(place.account) && { terms: place.account }) } }),
    }),
    openButton: (file, label = "Open the file") => editButton(activity, editTarget(file), { label, small: true }),
    // An agent is never handed what a vault file holds: it gets the Vault's own words, and a question that fits what was found.
    askButton: (file, rule = "") => agentButton(activity, { ...filePlace(editTarget(file)), ...(RULE_QUESTIONS[rule] && { ideas: [RULE_QUESTIONS[rule]] }) }, { small: true }),
    loginsButton: () => button({ label: "Go to the logins", small: true, onclick: () => showInList({}) }),
    createButton: (file) => button({ label: "Create this vault file", glyph: "plus", tone: "primary", title: "Opens the view that creates a vault file, at this place", onclick: () => tools.open(INIT_PATH, { preset: presetOf(file, "source") }) }),
    holdsButton: (file) => button({ label: "See what the vault holds", glyph: "chart", small: true, title: "Logins, secrets and values counted, how they are labelled, and what is due", onclick: () => tools.open(STATS_PATH, { preset: presetOf(file, "secrets_source") }) }),
  };
}
