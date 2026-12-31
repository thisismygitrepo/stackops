import type * as Wire from "../../../../api/contracts";
import { button, copyChip, notice, pathChip } from "../../widgets";
import { cloudIcon } from "./mount_words";
import { details, plainReason } from "./family";

// What "Ask an agent" in the page's head is asked to do while there is no account, or while the accounts cannot be read.
export const ADD_REQUEST = "Walk me through adding a cloud account to rclone: ";
export const READ_REQUEST = "rclone's settings file cannot be read. Find out what is wrong with it without printing what it holds: ";

// How to add a cloud account, for a machine that has none: rclone asks for it in a terminal, which the app cannot do in its place.
export function noAccounts(found: Wire.MountState, reload: () => void) {
  return (
    <section className="cloud-mount-empty">
      <span className="cloud-mount-empty-glyph">{cloudIcon(30)}</span>
      <h2>No cloud account is set up yet</h2>
      <p>A cloud account is added once, in a terminal. rclone asks which service it is (Google Drive, OneDrive, Dropbox, S3 and many more) and signs you in.</p>
      <ol>
        <li>
          <b>1</b>
          <span>Open a terminal and run {copyChip("rclone config")}</span>
        </li>
        <li>
          <b>2</b>
          <span>Choose “n” for a new one, give it a short name, pick the service and follow the sign-in.</span>
        </li>
        <li>
          <b>3</b>
          <span>Come back here. The account shows up, ready to mount.</span>
        </li>
      </ol>
      <div className="cloud-mount-actions">{button({ label: "Check again", glyph: "refresh", tone: "primary", onclick: reload })}</div>
      <p className="cloud-mount-hint">The accounts are kept in {pathChip(found.config_path)}</p>
    </section>
  );
}

// The settings file is there and cannot be understood. What it holds is not for the page, so the file is named and nothing of it is shown.
export function unreadableAccounts(found: Wire.MountState, retry: () => void) {
  const reason = plainReason(found.config_detail);
  return notice({
    glyph: "alert",
    tone: "bad",
    title: "The cloud accounts could not be read",
    body: reason.detail ? reason.words : `rclone's settings file is there, but it could not be understood. ${reason.words}`,
    action: (
      <div className="cloud-way-out">
        {details(reason.detail)}
        <div className="cloud-way-out-actions">
          {pathChip(found.config_path)}
          {button({ label: "Try again", glyph: "refresh", small: true, onclick: retry })}
        </div>
      </div>
    ),
  });
}
