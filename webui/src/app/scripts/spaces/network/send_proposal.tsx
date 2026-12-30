import { useState, useEffect } from "react";
import { explainButton } from "../../explainer/open";
import { qrImage } from "../../qr";
import { button, copyText, field, textBox } from "../../widgets";
import { cardHead } from "./kit";
import { pickOne } from "./share/access";

const ACCOUNT_KEY = "stackops-webui-send-github-account";
// The whole request is a dense code, so it is drawn large enough for a phone to read off a screen.
const QR_PIXELS = 320;
const LOCKS = [
  [
    "key",
    "My GitHub key",
    "It is encrypted to the public GPG key on your GitHub account, so the QR code cannot open it. Your agent needs the private key.",
  ],
  ["password", "A made-up password", "The QR code holds the password, so whoever sees it can take the file and open it."],
];

export function useProposal(installed: Record<string, boolean>, githubKey: string) {
  const [lock, setLock] = useState("key");
  const [account, setAccount] = useState(() => githubKey || localStorage.getItem(ACCOUNT_KEY) || "");
  useEffect(() => {
    if (githubKey) setAccount(githubKey);
  }, [githubKey]);
  const controls = (
    <div className="network-stack">
      {pickOne(LOCKS, { value: lock, onPick: setLock })}
      {lock === "key" &&
        field(
          "GitHub account",
          textBox(account, { placeholder: "octocat, or the address of one of its repos", onChange: e => setAccount(e.target.value) }),
          "Its public GPG key is fetched from GitHub. Nothing is imported here.",
        )}
      <div>{explainButton("send-propose", { label: "How this works", small: true })}</div>
    </div>
  );
  return {
    controls,
    problem() {
      if (!installed.gpg) return "Sending to your agent needs GnuPG, which is not installed on this machine.";
      return lock === "key" && account.trim() === "" ? "Type the GitHub account that has your GPG key." : "";
    },
    toArguments: () => ["--propose", ...(lock === "key" ? ["--github-key", account.trim()] : [])],
    remember: () => lock === "key" && localStorage.setItem(ACCOUNT_KEY, account.trim()),
  };
}

export function requestCard(story: string) {
  return (
    <section className="network-card">
      {cardHead("Send this to your agent")}
      <div className="share-link">
        <span className="share-qr">{qrImage(story, { pixels: QR_PIXELS, label: "QR code with the request for your agent" })}</span>
        <div className="share-link-text">
          <span className="overline">Photograph it, or copy the text</span>
          <p className="share-story">{story}</p>
          {button({ label: "Copy the request", glyph: "copy", small: true, onclick: () => copyText(story) })}
          <span className="dim">It is the whole request, so your agent needs no other words. It works once, while this page waits.</span>
        </div>
      </div>
    </section>
  );
}
