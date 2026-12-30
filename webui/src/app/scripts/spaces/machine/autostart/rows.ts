import type { StartupItem, StartupView, StartupHandlers, StartupGroup } from "./model";
import { h, icon } from "../../../../../scripts/dom";
import { glyphTile, highlight } from "../../../widgets";
import { ADMIN_SWITCH, KINDS, lockText, lockTitle, stateWords, whenText } from "./words";

const ROW_STEP = 40;
const TIP_GAP = 8;

// One card for every control in the list that has something to say, shown over the one the pointer or the keyboard is on. Over a padlock
// it says why that entry cannot be changed from here, over a switch that is the administrator's that a password is asked for, each in a
// few words and then in full. The browser's own tooltip said the same after a wait of a second or more, which read as nothing.
const tip = h("div", { class: "autostart-tip", role: "tooltip", id: "autostart-tip", hidden: true });
let tipAnchor: HTMLElement | null = null;

const pressedElsewhere = (event: Event) => {
  if (tipAnchor !== null && !(event.target instanceof Node && tipAnchor.contains(event.target))) hideTip();
};

// Also called when the list is drawn again, since the control the card stood over is gone then.
function hideTip() {
  if (tipAnchor === null) return;
  tipAnchor.removeAttribute("aria-describedby");
  tipAnchor = null;
  tip.hidden = true;
  window.removeEventListener("scroll", hideTip, true);
  document.removeEventListener("pointerdown", pressedElsewhere, true);
}

// Over the control with their right edges in line, or under it when there is no room above, and always inside the window. It goes when
// the page scrolls or something else is pressed, so it never stays behind over the wrong row.
function showTip(anchor: EventTarget | null, { glyph, title, text }: { glyph: string; title: string; text: string }) {
  if (!(anchor instanceof HTMLElement)) return;
  if (tipAnchor === anchor) return;
  hideTip();
  if (!tip.isConnected) document.body.append(tip);
  tip.replaceChildren(h("strong", {}, icon(glyph, 13), h("span", { text: title })), h("span", { text }));
  tip.hidden = false;
  tipAnchor = anchor;
  anchor.setAttribute("aria-describedby", tip.id);
  const box = anchor.getBoundingClientRect();
  const width = tip.offsetWidth;
  const height = tip.offsetHeight;
  const above = box.top >= height + TIP_GAP + 12;
  tip.style.left = `${Math.max(12, Math.min(box.right - width, window.innerWidth - width - 12))}px`;
  tip.style.top = `${above ? box.top - height - TIP_GAP : Math.max(12, Math.min(box.bottom + TIP_GAP, window.innerHeight - height - 12))}px`;
  window.addEventListener("scroll", hideTip, { capture: true, passive: true });
  document.addEventListener("pointerdown", pressedElsewhere, true);
}

// What can be done to an entry straight from its row: a switch for what starts for the person's own account or, with a key beside it,
// for what an administrator's password switches, a way off the list for a login item, and for everything else a padlock that says why
// not when it is pointed at, reached with the keyboard or pressed.
function control(entry: StartupItem, { platform, busy, handlers }: { platform: string; busy: boolean; handlers: StartupHandlers }) {
  if (busy) return h("span", { class: "autostart-busy" }, h("i", { class: "ring" }));
  if (entry.actions.includes("turn_off") || entry.actions.includes("turn_on")) {
    const flip = () => {
      hideTip();
      handlers.toggle(entry, platform);
    };
    if (!entry.admin) return h("button", { class: "autostart-switch", type: "button", role: "switch", "aria-checked": String(entry.enabled), "aria-label": `${entry.title} starts on its own`, title: entry.enabled ? "Turn it off" : "Turn it back on", onclick: flip }, h("i", { class: "switch" }));
    const say = (event: Event) => showTip(event.currentTarget, { glyph: "key", ...ADMIN_SWITCH });
    return h(
      "button",
      { class: "autostart-switch admin", type: "button", role: "switch", "aria-checked": String(entry.enabled), "aria-label": `${entry.title} starts on its own. Changing it asks for an administrator password`, onpointerenter: say, onpointerleave: hideTip, onfocus: say, onblur: hideTip, onclick: flip },
      icon("key", 12),
      h("i", { class: "switch" }),
    );
  }
  if (entry.actions.includes("remove")) return h("button", { class: "icon-btn danger", type: "button", title: "Stop opening it when you sign in", "aria-label": `Stop opening ${entry.title} when you sign in`, onclick: () => handlers.remove(entry) }, icon("close", 15));
  const show = (event: Event) => showTip(event.currentTarget, { glyph: "lock", title: lockTitle(entry, platform), text: lockText(entry, platform) });
  return h(
    "button",
    { class: "autostart-lock", type: "button", "aria-label": `Why ${entry.title} cannot be changed from here`, onpointerenter: show, onpointerleave: hideTip, onfocus: show, onblur: hideTip, onclick: show, onkeydown: (event) => event instanceof KeyboardEvent && event.key === "Escape" && hideTip() },
    icon("lock", 14),
  );
}

function entryRow(entry: StartupItem, context: { term: string; platform: string; busy: Set<string>; handlers: StartupHandlers }) {
  const kind = KINDS[entry.category];
  const state = stateWords(entry);
  return h(
    "li",
    { class: `autostart-row${entry.enabled ? "" : " off"}` },
    h(
      "button",
      { class: "autostart-row-main", type: "button", title: "Show everything about it", onclick: () => context.handlers.open(entry) },
      glyphTile(kind.glyph, kind.hue, 36),
      h(
        "span",
        { class: "autostart-row-text" },
        h("span", { class: "autostart-row-title" }, h("strong", {}, highlight(entry.title, context.term)), entry.kind === "login_item" ? h("em", { text: "Login item" }) : entry.owner && entry.owner !== entry.title && h("em", {}, highlight(entry.owner, context.term))),
        h("span", { class: "autostart-row-line" }, h("span", {}, (entry.kind === "listed" || entry.kind === "systemd") && entry.description ? highlight(entry.description, context.term) : whenText(entry)), entry.name !== entry.title && h("code", {}, highlight(entry.name, context.term))),
      ),
    ),
    state && h("span", { class: "autostart-state", "data-tone": state.tone, title: state.text }, h("i"), h("span", { text: state.short })),
    control(entry, { platform: context.platform, busy: context.busy.has(entry.id), handlers: context.handlers }),
  );
}

// The list in its sections. A long section shows its first rows and a button for the rest, so the standard parts of the system, which run
// to hundreds, do not cost anything until they are asked for.
export function createList({ view, handlers }: { view: StartupView; handlers: StartupHandlers }) {
  const element = h("div", { class: "autostart-list" });

  function render(groups: StartupGroup[], { platform, entering }: { platform: string; entering: boolean }) {
    hideTip();
    const term = view.term.trim();
    element.replaceChildren(
      ...groups.map((group, index) => {
        const limit = view.shown.get(group.id) ?? ROW_STEP;
        const rest = group.entries.length - limit;
        return h(
          "section",
          { class: `autostart-group${entering ? " rise" : ""}`, style: `--i:${Math.min(index, 8)}` },
          group.title && h("h3", { title: group.hint }, group.glyph && icon(group.glyph, 14), h("span", { text: group.title }), h("b", { text: group.entries.length.toLocaleString() })),
          h("ol", { class: "autostart-rows" }, group.entries.slice(0, limit).map((entry) => entryRow(entry, { term, platform, busy: view.busy, handlers }))),
          rest > 0 &&
            h("button", { class: "autostart-more", type: "button", text: `Show ${Math.min(rest, ROW_STEP * 5).toLocaleString()} more of ${group.entries.length.toLocaleString()}`, onclick: () => handlers.more(group.id, limit + ROW_STEP * 5) }),
        );
      }),
    );
  }

  return { element, render };
}
