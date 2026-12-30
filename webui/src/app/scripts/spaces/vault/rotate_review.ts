import { type DomChild, h, icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import type { ValueActions } from "./rotate_values";
import { type RotationChange, whoCard } from "./rotate_form";
import { button, callout, copyText, keyValue, pathChip } from "../../widgets";
import { plural } from "../../words";
import { daysBetween, inDays, listWords, nameOf, niceDate, whereOf } from "./rotate_words";
import { mark } from "./tools_kit";
import { copyPending, telling } from "./words";

const was = (text: string) => h("span", { class: "dim", text: ` · ${text}` });

// What saving would do, said before it is done: each value and whether it changes, what the record becomes, the file that is written, and the
// one thing that cannot be taken back. `change` is what the form read; `trial` says nothing will be written.
export function reviewView({ secret, change, path, today, trial, readPresent, onCopied }: Pick<ValueActions, "readPresent" | "onCopied"> & {
  secret: Wire.VaultRotateSecret; change: RotationChange; path: string; today: string; trial: boolean;
}) {
  const names = change.replaced.map(({ key }) => key);
  const copies = names.map((key) => {
    const control = button({
      label: `Copy the old ${key}`, glyph: "copy", small: true, title: "Puts the value it holds now on the clipboard, without showing it",
      onclick: telling(async () => {
        if (!(await copyPending(() => readPresent(key).then((value) => value.text)))) return;
        onCopied(key);
        control.classList.add("copied");
        control.replaceChildren(icon("check", 14), h("span", { text: `Copied the old ${key}` }));
      }),
    });
    return control;
  });
  return h(
    "div",
    { class: "vault-rotate-review" },
    whoCard(secret),
    h(
      "section",
      { class: "vault-rotate-changes" },
      h("h3", { text: trial ? "What saving would do" : "What saving does" }),
      h(
        "ul",
        {},
        change.replaced.map(({ key, size }) => h("li", { class: "new" }, icon("refresh", 15), h("code", { text: key }), h("span", { text: "is replaced by what you entered" }), h("span", { class: "dim", text: size }))),
        change.kept.map((key) => h("li", {}, icon("lock", 15), h("code", { text: key }), h("span", { text: "stays as it is" }))),
      ),
      keyValue([
        ["Replaced on", h("span", {}, niceDate(change.date), was(secret.last ? `was ${niceDate(secret.last)}` : "no date was recorded before"))],
        ["Replace it every", h("span", {}, change.every ? plural(change.every, "day") : "No interval", change.everyChanged && was(secret.every ? `was ${plural(secret.every, "day")}` : "none was set before"))],
        ["Due again", change.due ? `${niceDate(change.due)}, ${inDays(daysBetween(today, change.due))}` : "Never listed as due"],
        ["Written to", h("span", { class: "vault-rotate-file" }, pathChip(path))],
      ]),
    ),
    trial
      ? callout({ tone: "", title: "This is a trial: nothing is written", text: "The new values are checked against the secret, and the vault file stays as it is." })
      : callout({
          tone: "warn", title: `The old ${names.length === 1 ? "value is" : "values are"} gone once this is saved`,
          text: `Nothing keeps a copy of what ${listWords(names)} ${names.length === 1 ? "holds" : "hold"} now, and the vault has no history to bring it back from. If you may still need it, copy it first and put it somewhere safe.`,
          extra: h("div", { class: "vault-rotate-copies" }, copies),
        }),
  );
}

const todo = (number: number, title: string, text: string, action: DomChild) => h("li", {}, h("b", { text: String(number) }), h("div", {}, h("strong", { text: title }), h("p", { text }), action));

// After the save: what was replaced and when it is due again, then what is still the person's to do. `copied` are the old values that were
// put on the clipboard in this view. A trial that wrote nothing says so instead.
export function doneView({ secret, result, today, copied, onLoad }: { secret: Wire.VaultRotateSecret; result: Wire.VaultRotated; today: string; copied: string[]; onLoad(): void }) {
  const one = result.replaced.length === 1;
  const same = result.same.length > 0 && h("p", { class: "dim", text: `${listWords(result.same)} already held what you entered, so ${result.same.length === 1 ? "it was" : "they were"} left as ${result.same.length === 1 ? "it was" : "they were"}.` });
  if (result.status === "validated") {
    return h(
      "div",
      { class: "vault-rotate-done" },
      mark("note", 26),
      h("h2", { text: "The trial passed" }),
      h("p", { text: `Nothing was written. Saving would replace ${listWords(result.replaced)} in ${nameOf(secret)} and record ${niceDate(result.last)} as the day.` }),
      same,
    );
  }
  const web = /^https?:\/\//i.test(secret.url);
  const clear = button({
    label: "Clear the clipboard", glyph: "trash", small: true,
    onclick: async () => {
      if (!(await copyText(""))) return;
      clear.disabled = true;
      clear.replaceChildren(icon("check", 14), h("span", { text: "Cleared" }));
    },
  });
  const steps = [
    ["Revoke the old one at the provider", `Replacing it here does not switch it off there. Until you revoke it, the old ${one ? "value still works" : "values still work"} wherever ${secret.login} is managed.`,
      web && h("a", { class: "btn small", href: secret.url, target: "_blank", rel: "noreferrer", title: "Opens in a new tab" }, icon("external", 14), h("span", { text: `Open ${secret.url.replace(/^https?:\/\//i, "").split("/")[0]}` }))],
    ["Load it again where it is used", "A terminal or program that loaded this secret earlier still holds the old value until it loads the secret again.", button({ label: "Load it into a terminal", glyph: "terminal", small: true, onclick: onLoad })],
    copied.length > 0 && ["Empty the clipboard when you are done with it", `You copied the old ${listWords(copied)} before saving. It stays on the clipboard until something else is copied.`, clear],
  ] satisfies ([string, string, DomChild] | false)[];
  return h(
    "div",
    { class: "vault-rotate-done" },
    mark("good", 26),
    h("h2", { text: `Replaced ${one ? result.replaced[0] : plural(result.replaced.length, "value")}` }),
    h("p", { text: `${one ? "" : `${listWords(result.replaced)}, `}in ${nameOf(secret)}, in ${whereOf(secret)}.` }),
    h(
      "p",
      { class: "vault-rotate-recorded" },
      h("span", {}, icon("clock", 14), `Recorded as replaced on ${niceDate(result.last)}`),
      h("span", {}, icon("refresh", 14), result.due ? `Due again on ${niceDate(result.due)}, ${inDays(daysBetween(today, result.due))}` : "No interval is set, so it is not listed as due again"),
    ),
    same,
    h("section", { class: "vault-rotate-next" }, h("h3", { text: "What is left to do" }), h("ol", {}, steps.filter((item) => item !== false).map(([title, text, action], position) => todo(position + 1, title, text, action)))),
  );
}
