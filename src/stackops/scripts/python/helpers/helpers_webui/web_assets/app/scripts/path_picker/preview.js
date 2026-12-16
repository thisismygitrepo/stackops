import { h, icon } from "/assets/scripts/dom.js";
import { openDialog } from "../overlays.js";
import { olderServer } from "../server_restart.js";
import { copyText, iconButton, notice, segmented, skeleton } from "../widgets.js";
import { formatBytes, plural, relativeTime } from "../words.js";
import { fileAddress, joinPath, listFolder, previewFile } from "./api.js";
import { colourCode, languageOf } from "./preview_code.js";

// Walking a list with the arrow keys marks one row after another: a row is read once the walk has paused on it for this long.
const PAUSE_MILLISECONDS = 140;
const KIND_WORDS = { text: "Text", markdown: "Markdown", table: "Table", drawing: "Picture", picture: "Picture", pdf: "PDF", sound: "Sound", video: "Video", other: "File" };
// The kinds that can be looked at two ways, with what the first way is called. The second is the file's own text.
const FACES = { markdown: "Laid out", table: "Table", drawing: "Picture" };
// How many of a folder's names its preview lists.
const FOLDER_ROWS = 300;
const quiet = (glyph, text) => h("div", { class: "pick-preview-quiet" }, icon(glyph, 26), h("p", { text }));
const folderOf = (path) => path.replace(/[\\/][^\\/]*$/, "") || "/";

function tableOf(found) {
  // The words of a cell sit in a box of their own, which is what keeps a long cell from widening its whole column.
  const row = (tag, cells) => h("tr", {}, cells.map((cell) => h(tag, {}, h("div", { text: cell }))));
  const cut = [found.more_rows && plural(found.rows.length, "row"), found.more_columns && plural(found.columns.length, "column")].filter(Boolean);
  return [
    cut.length > 0 && h("p", { class: "pick-preview-note", text: `These are the first ${cut.join(" and ")}. The file holds more.` }),
    h("div", { class: "pick-preview-table" }, h("table", {}, h("thead", {}, row("th", found.columns)), h("tbody", {}, found.rows.map((cells) => row("td", cells))))),
  ];
}

// A file's text, in the colours of its language where preview_code.js has them.
async function textOf(found) {
  if (found.text === "") return [quiet("report", "This file is empty.")];
  return [
    found.shown_bytes < found.size && h("p", { class: "pick-preview-note", text: `This is the first ${formatBytes(found.shown_bytes)} of ${formatBytes(found.size)}.` }),
    await colourCode(h("pre", { class: "pick-preview-text" }), found.text, languageOf(found.name)),
  ];
}

// What one marked row of the explorer holds, shown beside the list: a file's text, a Markdown file laid out, a table, a picture, a PDF, a
// sound or a video, and for a folder the names directly in it, each of which leads there. `show(target)` takes
// `{ path, name, kind, size, modified, hidden }` as the list has it (`hidden` says whether hidden names are listed), or nothing.
// `onOpen(path)` goes to another place in the explorer, `onExpand(target)` shows the same thing large, `onClose` closes that.
export function createPreview({ onOpen, onExpand, onClose }) {
  const name = h("strong");
  const facts = h("span");
  const glyph = h("span", { class: "pick-preview-glyph" });
  const tools = h("div", { class: "pick-preview-tools" });
  const head = h("header", { class: "pick-preview-head" }, glyph, h("div", { class: "pick-preview-title" }, name, facts), tools);
  const body = h("div", { class: "pick-preview-body" });
  const element = h("aside", { class: "pick-preview", "aria-label": "Preview" }, head, body);
  let shown = null;
  let source = false;
  let timer = 0;
  let reading = null;

  const fill = (...content) => {
    body.replaceChildren(...content.flat().filter(Boolean));
    body.scrollTop = 0;
  };
  const say = (target, kind, extra) => {
    const parts = [kind, target.size !== null && formatBytes(target.size), extra, target.modified !== null && `changed ${relativeTime(target.modified)}`];
    facts.textContent = parts.filter(Boolean).join(" · ");
  };
  function paintTools(target, faces) {
    tools.replaceChildren(
      ...(faces ? [faces.element] : []),
      iconButton("copy", "Copy the path", () => copyText(target.path)),
      ...(onExpand && target.kind === "file" ? [iconButton("expand", "Show it large (Space)", () => onExpand(target))] : []),
      ...(onClose ? [iconButton("close", "Close", onClose)] : []),
    );
  }

  async function fileFace(target, found) {
    const address = fileAddress(target.path);
    say(target, KIND_WORDS[found.kind]);
    if (found.kind === "picture") {
      const picture = h("img", { class: "pick-preview-picture", src: address, alt: target.name });
      picture.addEventListener("load", () => shown === target && say(target, KIND_WORDS.picture, `${picture.naturalWidth} × ${picture.naturalHeight}`), { once: true });
      picture.addEventListener("error", () => picture.replaceWith(quiet("alert", "This picture could not be shown.")), { once: true });
      return [picture];
    }
    // The page list a browser's PDF viewer opens with is left out: the pane is narrow.
    if (found.kind === "pdf") return [h("iframe", { class: "pick-preview-page", src: `${address}#navpanes=0`, title: target.name })];
    if (found.kind === "sound") return [h("div", { class: "pick-preview-sound" }, icon("play", 30), h("audio", { controls: true, preload: "metadata", src: address }))];
    if (found.kind === "video") return [h("video", { class: "pick-preview-picture", controls: true, preload: "metadata", src: address })];
    if (found.kind === "other") return [quiet("report", "There is no preview for this kind of file. It is not text, a picture, a PDF, sound or video.")];
    if (!FACES[found.kind]) return textOf(found);
    // A kind with two faces: the switch draws the other one from what was read, without asking again.
    const laid = found.kind === "markdown" ? [(await import("./preview_markdown.js")).layMarkdown(found.text, folderOf(target.path), onOpen)] : found.kind === "table" ? tableOf(found) : [h("img", { class: "pick-preview-picture", src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(found.text)}`, alt: target.name })];
    const faces = segmented([[false, FACES[found.kind]], [true, "Source"]], async (wanted) => {
      source = wanted;
      faces.set(source);
      const content = source ? await textOf(found) : laid;
      if (shown === target) fill(content);
    });
    faces.set(source);
    if (shown === target) paintTools(target, faces);
    return source ? textOf(found) : laid;
  }

  // One level only, as the list itself reads a folder: nothing under it is walked or counted.
  function folderFace(target, listing) {
    if (listing.problem) return [notice({ glyph: "lock", title: "This folder is closed", body: listing.problem })];
    const entries = listing.entries.filter((entry) => target.hidden || !entry.hidden);
    say(target, "Folder", `${listing.truncated ? "more than " : ""}${plural(entries.length, "item")}`);
    if (entries.length === 0) return [quiet("folder", listing.entries.length > 0 ? "This folder holds hidden files only." : "This folder is empty.")];
    return [
      h(
        "div",
        { class: "pick-preview-list" },
        entries.slice(0, FOLDER_ROWS).map((entry) =>
          h("button", { class: entry.hidden ? "faint" : null, type: "button", title: entry.name, onclick: () => onOpen(joinPath(listing.path, entry.name)) }, icon(entry.kind === "folder" ? "folder" : "report", 15), h("span", { text: entry.name }), h("em", { text: entry.size === null ? "" : formatBytes(entry.size) })),
        ),
      ),
      entries.length > FOLDER_ROWS && h("p", { class: "pick-preview-note", text: `These are the first ${FOLDER_ROWS} of ${plural(entries.length, "item")}.` }),
    ];
  }

  async function read(target) {
    const mine = (reading = new AbortController());
    let content;
    try {
      if (target.kind === "folder") content = folderFace(target, await listFolder(target.path));
      else if (target.kind === "file") content = await fileFace(target, await previewFile(target.path, mine.signal));
      else content = [quiet("report", "This is neither a file nor a folder, so there is nothing to show of it.")];
    } catch (error) {
      if (mine.signal.aborted) return;
      // A server started before the preview was added has no such route, and says so without words of its own.
      const reason = error.status === 404 && !error.payload?.error ? olderServer() : error.message;
      content = [notice({ glyph: error.status === 403 ? "lock" : "alert", title: "This cannot be shown", body: reason })];
    }
    if (reading === mine && shown === target) fill(content);
  }

  function show(target) {
    clearTimeout(timer);
    reading?.abort();
    reading = null;
    shown = target;
    head.hidden = target === null;
    if (target === null) return fill(quiet("eye", "Click a file or a folder to see what is in it."));
    glyph.replaceChildren(icon(target.kind === "folder" ? "folder" : "report", 18));
    name.textContent = name.title = target.name;
    say(target, target.kind === "folder" ? "Folder" : "File");
    paintTools(target, null);
    fill(skeleton(4, "row"));
    timer = setTimeout(() => read(target), PAUSE_MILLISECONDS);
  }

  show(null);
  return { element, show };
}

// The same preview with room to read in, over the page. A link inside it to another file closes it and opens that file in the explorer.
export function openLargePreview(target, onOpen) {
  const dialog = openDialog({ label: `Preview of ${target.name}`, size: "pick-large" });
  const preview = createPreview({ onOpen: onOpen && ((path) => (dialog.close(), onOpen(path))), onExpand: null, onClose: () => dialog.close() });
  dialog.body.append(preview.element);
  preview.show(target);
}
