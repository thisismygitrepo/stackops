import { h } from "../../../../scripts/dom";
import { explainButton } from "../../explainer/open";
import { qrImage } from "../../qr";
import { button, copyText, field, textBox } from "../../widgets";
import { card, cardHead } from "./kit";
import { pickOne } from "./share/access";

const ACCOUNT_KEY = "stackops-webui-send-github-account";
// The whole request is a dense code, so it is drawn large enough for a phone to read off a screen.
const QR_PIXELS = 320;
const LOCKS = [["key", "My GitHub key", "It is encrypted to the public GPG key on your GitHub account, so the QR code cannot open it. Your agent needs the private key."], ["password", "A made-up password", "The QR code holds the password, so whoever sees it can take the file and open it."]];

// How a file is handed to an agent (devops network send --propose): what it is locked with, and whose key when it is a key.
// `installed()` gives the programs this machine has.
export function createProposal({ installed, onChange }: {installed: () => Record<string, boolean>; onChange: () => void}) {
  let lock = "key";
  const account = textBox(localStorage.getItem(ACCOUNT_KEY) ?? "", { placeholder: "octocat, or the address of one of its repos", "aria-label": "GitHub account", spellcheck: "false", oninput: () => onChange() });
  const accountField = field("GitHub account", account, "Its public GPG key is fetched from GitHub. Nothing is imported here.");
  const lockPick = pickOne(LOCKS, { value: lock, onPick: (picked) => { lock = picked; accountField.hidden = lock !== "key"; onChange(); } });
  return {
    element: h("div", { class: "network-stack" }, lockPick.element, accountField, h("div", {}, explainButton("send-propose", { label: "How this works", small: true }))),
    problem() {
      if (!installed().gpg) return "Sending to your agent needs GnuPG, which is not installed on this machine.";
      return lock === "key" && account.value.trim() === "" ? "Type the GitHub account that has your GPG key." : "";
    },
    toArguments: () => ["--propose", ...(lock === "key" ? ["--github-key", account.value.trim()] : [])],
    remember: () => lock === "key" && localStorage.setItem(ACCOUNT_KEY, account.value.trim()),
    adopt(githubKey: string) {
      account.value = githubKey;
    },
  };
}

// What to show the agent once the command waits: the request as a QR code to photograph, and as text for when the agent can be reached from here.
export function requestCard(story: string) {
  return card(
    {},
    cardHead("Send this to your agent"),
    h(
      "div",
      { class: "share-link" },
      h("span", { class: "share-qr" }, qrImage(story, { pixels: QR_PIXELS, label: "QR code with the request for your agent" })),
      h("div", { class: "share-link-text" }, h("span", { class: "overline", text: "Photograph it, or copy the text" }), h("p", { class: "share-story", text: story }), button({ label: "Copy the request", glyph: "copy", small: true, onclick: () => copyText(story) }), h("span", { class: "dim", text: "It is the whole request, so your agent needs no other words. It works once, while this page waits." })),
    ),
  );
}
