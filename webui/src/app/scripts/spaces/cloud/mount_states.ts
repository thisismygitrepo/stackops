import type { Activity } from "../../activity";
import type { AppContext } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { h } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { button, copyChip, notice, pathChip } from "../../widgets";
import { PATH, PLACE, cloudIcon } from "./mount_words";
import { olderServer, orRestart } from "../../server_restart";
import { HttpError } from "../../../../scripts/state";

const ADD_REQUEST = "Walk me through adding a cloud account to rclone: ";
const READ_REQUEST = "rclone's settings file cannot be read. Find out what is wrong with it without printing what it holds: ";

// How to add a cloud account, for a machine that has none: rclone asks for it in a terminal, which the app cannot do in its place.
export function noAccounts(found: Wire.MountState, { activity, reload }: {activity: Activity; reload: () => void}) {
  return h(
    "section",
    { class: "cloud-mount-empty" },
    h("span", { class: "cloud-mount-empty-glyph" }, cloudIcon(30)),
    h("h2", { text: "No cloud account is set up yet" }),
    h("p", { text: `${found.needs.rclone.found ? "" : "Install rclone first: the box above has the way. "}A cloud account is added once, in a terminal. rclone asks which service it is (Google Drive, OneDrive, Dropbox, S3 and many more) and signs you in.` }),
    h(
      "ol",
      {},
      h("li", {}, h("b", { text: "1" }), h("span", {}, "Open a terminal and run ", copyChip("rclone config"))),
      h("li", {}, h("b", { text: "2" }), h("span", { text: "Choose “n” for a new one, give it a short name, pick the service and follow the sign-in." })),
      h("li", {}, h("b", { text: "3" }), h("span", { text: "Come back and press Refresh. The account shows up here, ready to mount." })),
    ),
    h("div", { class: "cloud-mount-actions" }, agentButton(activity, { ...PLACE, request: ADD_REQUEST }), button({ label: "Refresh", glyph: "refresh", tone: "primary", onclick: reload })),
    h("p", { class: "cloud-mount-hint" }, "The accounts are kept in ", pathChip(found.config_path)),
  );
}

// The settings file is there and cannot be understood. What it holds is not for the page, so the file is named and nothing of it is shown.
export function unreadableAccounts(found: Wire.MountState, { activity, retry }: {activity: Activity; retry: () => void}) {
  return notice({
    glyph: "alert", tone: "bad", title: "The cloud accounts could not be read", body: `rclone's settings file is there, but it could not be understood. ${found.config_detail}`,
    action: h("div", { class: "dialog-actions" }, pathChip(found.config_path), agentButton(activity, { ...PLACE, request: READ_REQUEST }, { small: true }), button({ label: "Try again", glyph: "refresh", small: true, onclick: retry })),
  });
}

// The page could not read anything. A route that is not there at all means the page files are newer than the server that is running: it
// only learns new routes when it starts.
export function loadProblem(problem: Error, { tools, retry }: {tools: AppContext["tools"]; retry: () => void}) {
  const stale = problem instanceof HttpError && problem.status === 404 && !problem.payload;
  return notice({
    glyph: "alert", tone: "bad", title: stale ? "Restart the web UI to see this" : "The cloud accounts could not be read",
    body: stale ? `${olderServer()} Until then the command's own form works.` : problem.message,
    action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: retry }), stale && button({ label: "Open the form", small: true, onclick: () => tools.open(PATH, { plain: true }) })),
  });
}
