import { h, icon, tildify } from "/assets/scripts/dom.js";
import { api, machinePath, setSetting, state } from "/assets/scripts/state.js";
import { createThemeButton } from "/assets/scripts/theme_button.js";
import { SPACES, VIEW_KEY } from "./catalog.js";
import { markStale } from "./data.js";
import { createMachineChip } from "./other_machines.js";
import { openPopover } from "./overlays.js";
import { noteRecentPath } from "./path_picker/api.js";
import { createPathField } from "./path_picker/field.js";
import { createRestartChip } from "./server_restart.js";
import { button, glyphTile } from "./widgets.js";

const FOLDER_PURPOSE = "working-folder";

export function createShell({ openSearch, activity }) {
  const { boot } = state;
  const marker = h("i", { class: "rail-marker" });
  const items = new Map(SPACES.filter((space) => !space.advanced).map((space) => [space.id, h("a", { class: "rail-item", href: space.hash, title: space.title }, icon(space.glyph, 21), h("span", { text: space.label }))]));
  const advancedSpaces = SPACES.filter((space) => space.advanced);
  let shownSpace = null;
  // Advanced stays under the list of pages, in view however short the window is. Its menu opens beside it and holds the pages kept off the
  // rail and the switch to the developer view.
  const advancedButton = h("button", { class: "rail-item rail-advanced", type: "button", title: `Advanced: ${advancedSpaces.map((space) => space.title).join(", ")} and the developer view`, "aria-haspopup": "dialog" }, icon("sliders", 20), h("span", { text: "Advanced" }));
  advancedButton.addEventListener("click", () => {
    const row = (properties, glyph, hue, title, blurb) => h(properties.href ? "a" : "button", { class: "rail-menu-row", ...properties }, glyphTile(glyph, hue, 36), h("span", { class: "rail-menu-text" }, h("strong", { text: title }), h("span", { text: blurb })));
    const popover = openPopover(
      advancedButton,
      h(
        "div",
        { class: "rail-menu" },
        h("h3", { text: "Advanced" }),
        // The page already on show does not change the address, so the row closes the menu itself.
        advancedSpaces.map((space) => row({ href: space.hash, "aria-current": String(space.id === shownSpace), onclick: () => popover.close() }, space.glyph, 245, space.title, space.blurb)),
        row(
          {
            type: "button",
            onclick: () => {
              localStorage.setItem(VIEW_KEY, "dev");
              location.href = machinePath("/dev");
            },
          },
          "code",
          200,
          "Developer view",
          "Every command, flag, and terminal",
        ),
      ),
      { align: "beside" },
    );
  });
  const rail = h(
    "nav",
    { class: "rail", "aria-label": "Pages" },
    h("div", { class: "rail-items" }, marker, [...items.values()]),
    advancedButton,
  );

  const folderLabel = h("span");
  const folderButton = h("button", { class: "folder-chip", type: "button", title: "The folder tasks run in. Click to change." }, icon("folder", 15), folderLabel);
  const showFolder = () => (folderLabel.textContent = `‎${tildify(state.settings.workingDirectory, boot.home)}`);
  folderButton.addEventListener("click", () => {
    let chosen = state.settings.workingDirectory;
    // The server reads the text the way the suggestions do and answers with the folder's full path, which is what gets stored. Text that names no folder is refused: the reason shows as a message and the popover stays open.
    const apply = async () => {
      const { path } = await api.directory(chosen.trim(), state.settings.workingDirectory);
      if (path !== state.settings.workingDirectory) {
        setSetting("workingDirectory", path);
        showFolder();
        markStale();
      }
      noteRecentPath(FOLDER_PURPOSE, path);
      popover.close();
    };
    // A folder from the list is a step on the way, so it waits for the button. One picked whole, from the explorer, a shortcut or a drop, is used
    // at once: the explorer closes this popover as it opens, so there is no button left to press.
    const box = createPathField({
      value: chosen, label: "Working folder", kind: "folder", purpose: FOLDER_PURPOSE, placeholder: "Type a folder", emptyText: "No folders to suggest", places: true, remembers: false,
      onInput: (text) => (chosen = text),
      onPick: (path, how) => ((chosen = path), how.by === "list" ? undefined : apply()),
    });
    box.input.addEventListener("keydown", (event) => event.key === "Enter" && !event.defaultPrevented && apply());
    const popover = openPopover(
      folderButton,
      // The button sits beside the title, clear of the suggestion list that drops under the box.
      h("div", { class: "tune-panel folder-panel" }, h("div", { class: "tune-head" }, h("h3", { text: "Working folder" }), button({ label: "Use this folder", tone: "primary", small: true, onclick: apply })), h("p", { class: "dim", text: "Tasks run here, and pages show what belongs to this folder." }), box.element),
    );
    box.input.focus();
    box.input.select();
  });
  showFolder();

  const searchButton = h(
    "button",
    { class: "search-pill", type: "button", onclick: () => openSearch() },
    icon("search", 16),
    h("span", { text: "Search apps, tools, and pages" }),
    h("kbd", { text: navigator.platform.startsWith("Mac") ? "⌘K" : "Ctrl K" }),
  );
  // The restart notice leads the row, and is there only while the server is older than its code (server_restart.js).
  // The machine comes before the folder: the folder is one of that machine's.
  // The light and dark button closes the row at the right edge, where its place does not move with the folder's name.
  const topbar = h("header", { class: "topbar" }, searchButton, h("span", { class: "spacer" }), createRestartChip(), createMachineChip(activity), folderButton, activity.indicator, createThemeButton("theme-toggle", 17));

  function setActive(spaceId) {
    shownSpace = spaceId;
    for (const [id, item] of items) item.setAttribute("aria-current", String(id === spaceId));
    // The marker moves only inside the list, so Advanced is lit by itself while one of its pages is on show.
    advancedButton.setAttribute("aria-current", String(advancedSpaces.some((space) => space.id === spaceId)));
    const current = items.get(spaceId);
    marker.style.opacity = current ? "1" : "0";
    if (!current) return;
    marker.style.transform = `translateY(${current.offsetTop}px)`;
    // On a short window the list of pages scrolls, so the page being shown is brought into view.
    current.scrollIntoView({ block: "nearest" });
  }

  return { rail, topbar, setActive };
}
