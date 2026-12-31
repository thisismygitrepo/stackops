import type { WindowState } from "./model";
import { button, glyphTile, notice, skeleton } from "../../../widgets";
import { orRestart } from "../../../server_restart";
import { problemDetails } from "../autostart/problem";

const UNSUPPORTED = {
  wayland: {
    title: "This desktop runs Wayland",
    body: "On Linux this works with an X11 desktop only. Wayland does not let one program list or move the windows of another. Many systems offer an X11 session, often called Xorg, on the sign-in screen.",
  },
  no_display: {
    title: "No desktop to list windows on",
    body: "This StackOps runs without a graphical desktop, as on a server or in a container, so it has no windows to list. On Linux this works when StackOps is started from a terminal on an X11 desktop.",
  },
  unsupported_system: {
    title: "Not available on this system",
    body: "Listing and moving windows works on macOS, on Windows, and on Linux with an X11 desktop.",
  },
};

// macOS keeps this permission per app and gives no way to ask for it from here, so the page says where it is and which app to switch on.
// `launcher` is the app this StackOps was started from when the server could tell, or empty. The page goes on checking while this is shown.
function permissionPanel({ launcher, onOpenSettings, onCheck }: { launcher: string; onOpenSettings(): void; onCheck(): void }) {
  const which = launcher
    ? [
        "Switch on ",
        <b key="launcher">{launcher}</b>,
        ", the app this StackOps seems to have been started from. If it is not in the list, add it with the plus button.",
      ]
    : ["Switch on the app you started StackOps from, which is usually your terminal. If it is not in the list, add it with the plus button."];
  return (
    <section className="windows-permission">
      {glyphTile("lock", 252, 52)}
      <div className="windows-permission-text">
        <h2>macOS has not allowed this yet</h2>
        <p>
          Seeing and moving other apps' windows needs the Accessibility permission. macOS gives it to the app StackOps was started from, not to
          StackOps itself.
        </p>
        <ol className="windows-steps">
          <li>{"Open System Settings, then Privacy & Security, then Accessibility."}</li>
          <li>{which}</li>
          <li>Come back here. The windows show up on their own. If they do not, quit StackOps and start it again.</li>
        </ol>
        <div className="windows-permission-actions">
          {button({ label: "Open Accessibility settings", glyph: "external", tone: "primary", onclick: onOpenSettings })}
          {button({ label: "Check again", glyph: "refresh", onclick: onCheck })}
        </div>
      </div>
    </section>
  );
}

// What the page shows in place of the list while there is none: the first load, a machine that cannot list its windows, or a failure.
// `missing` is a server from before this page existed, which only a restart cures.
export function stateView(state: WindowState, { onOpenSettings, onCheck }: { onOpenSettings(): void; onCheck(): void }) {
  if (state.kind === "loading" || state.kind === "ready")
    return (
      <div className="windows-loading">
        {skeleton(1, "card")}
        {skeleton(5, "row")}
      </div>
    );
  if (state.kind === "unavailable") {
    if (state.reason === "permission") return permissionPanel({ launcher: state.launcher, onOpenSettings, onCheck });
    return notice({ glyph: "monitor", ...UNSUPPORTED[state.reason] });
  }
  if (state.missing) {
    return notice({
      glyph: "refresh",
      title: "Restart StackOps to use this page",
      body: state.message,
      action: orRestart(),
    });
  }
  return notice({
    glyph: "alert",
    tone: "bad",
    title: "The windows could not be listed",
    body: "The system did not say which windows are open. Nothing was changed.",
    action: problemDetails(state.message, button({ label: "Try again", glyph: "refresh", small: true, onclick: onCheck })),
  });
}
