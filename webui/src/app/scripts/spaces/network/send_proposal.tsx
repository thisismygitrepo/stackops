import { useState, useEffect } from "react";
import { field, textBox } from "../../widgets";
import { pickOne } from "./share/access";

const ACCOUNT_KEY = "stackops-webui-send-github-account";
const LOCKS = [
  ["key", "My GitHub key", "The receiver needs the private GPG key matching your GitHub account."],
  ["password", "Generated password", "The QR code holds the password, so whoever sees it can take the file and open it."],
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
          "Its public GPG key is fetched from GitHub.",
        )}
    </div>
  );
  return {
    controls,
    problem() {
      if (!installed.gpg) return "Creating a QR code needs GnuPG, which is not installed on this machine.";
      return lock === "key" && account.trim() === "" ? "Type the GitHub account that has your GPG key." : "";
    },
    toArguments: () => ["--propose", ...(lock === "key" ? ["--github-key", account.trim()] : [])],
    remember: () => lock === "key" && localStorage.setItem(ACCOUNT_KEY, account.trim()),
  };
}
