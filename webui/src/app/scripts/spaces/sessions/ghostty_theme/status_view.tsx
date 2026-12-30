import type * as W from "../../../../../api/contracts";
import { HttpError, state } from "../../../../../scripts/state";
import { tildify } from "../../../../../scripts/dom";
import { GetIt } from "../theme";
import { button, keyValue, notice, pill } from "../../../widgets";
import { APP_NAME, DOWNLOAD_ADDRESS, isUnset, themeWords } from "./words";
import { olderServer, orRestart } from "../../../server_restart";

export function statusView(status: W.GhosttyStatus) {
  if (status.state === "ready") {
    const theme =
      status.theme &&
      (isUnset(status.theme) ? (
        <span className="dim">None set. Ghostty is using its built-in colours.</span>
      ) : (
        <strong>{themeWords(status.theme)}</strong>
      ));
    return keyValue([
      ["Ghostty", pill("Installed", "good")],
      ["Theme in use", theme],
    ]);
  }
  if (status.state === "unreachable") {
    return notice({
      glyph: "plug",
      title: "StackOps cannot run Ghostty from here",
      body: `Ghostty is installed at ${tildify(status.app, state.boot.home)}, but its command only works inside Ghostty's own windows. Start StackOps from a Ghostty window, then open this again.`,
    });
  }
  if (state.boot.platform === "Windows") {
    return notice({
      glyph: "terminal",
      title: "Ghostty is not on this machine",
      body: "Ghostty is a terminal app for macOS and Linux. It does not run on Windows, so there is nothing to set up here.",
    });
  }
  return notice({
    glyph: "terminal",
    title: "Ghostty is not on this machine",
    body: "Ghostty is a terminal app. Once it is installed, you can open its theme picker from here or set a theme by name.",
    action: <GetIt prefix="ghostty-theme-install" app={APP_NAME} label="Install Ghostty" externalLabel="Get Ghostty" address={DOWNLOAD_ADDRESS} />,
  });
}

// A server that was running before this sheet existed has no answer for it, which is the one failure with a known way out.
export function statusFailure(error: Error, retry: () => void) {
  if (error instanceof HttpError && error.status === 404) {
    return notice({ glyph: "refresh", title: "StackOps needs a restart for this", body: olderServer(), action: orRestart() });
  }
  return notice({
    glyph: "alert",
    tone: "bad",
    title: "Could not check for Ghostty",
    body: error.message,
    action: button({ label: "Try again", glyph: "refresh", small: true, onclick: retry }),
  });
}
