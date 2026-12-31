import { useState, type ReactNode } from "react";
import { toast } from "../../../../scripts/dom";
import { api, state } from "../../../../scripts/state";
import { Button } from "../../controls";
import { markStale } from "../../data";
import { showDialog } from "../../overlays";
import { iconButton } from "../../widgets";

// The login a scan looks for, in the shape the vault takes one: named virusTotal, with an account name, and one secret that holds the key
// as API_KEY. The scanner reads the person's own vault file only, so that is where it goes.
const VAULT_FILE = "user";
const loginWith = (key: string) => ({
  name: "virusTotal",
  accountName: "main",
  url: "https://www.virustotal.com",
  secrets: [{ name: "api-key", tags: [], scopes: [], values: [{ key: "API_KEY", value: key }] }],
});

// One box for the one thing a person has to bring. The rest of the login is the same for everybody, so it is not asked for.
function KeyForm({ ask, close }: { ask: ReactNode; close(): void }) {
  const [key, setKey] = useState("");
  const [shown, setShown] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const typed = key.trim();
  async function save() {
    if (!typed || saving) return;
    setSaving(true);
    setProblem("");
    try {
      await api.saveVaultLogin({ base: state.settings.workingDirectory, source: VAULT_FILE, index: null, version: null, login: loginWith(typed) });
      markStale();
      toast("The VirusTotal key is in your vault.", "info");
      close();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
      setSaving(false);
    }
  }
  return (
    <>
      <h2>Add a VirusTotal key</h2>
      <p>Paste the API key from your VirusTotal profile. It is kept in your vault, on this machine, as the login “virusTotal”.</p>
      <div className="sec-secret">
        <input
          className="text-input"
          type={shown ? "text" : "password"}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="off"
          autoFocus
          aria-label="VirusTotal API key"
          placeholder="API key"
          value={key}
          disabled={saving}
          onChange={event => {
            setKey(event.target.value);
            setProblem("");
          }}
          onKeyDown={event => {
            if (event.key === "Enter") void save();
          }}
        />
        {iconButton(shown ? "eyeOff" : "eye", shown ? "Hide the key" : "Show the key", () => setShown(!shown))}
      </div>
      {problem && (
        <p className="tool-problem" role="alert">
          {problem}
        </p>
      )}
      <div className="dialog-actions">
        {ask}
        <Button onClick={close} disabled={saving}>
          Cancel
        </Button>
        <Button primary glyph="check" disabled={!typed || saving} onClick={save}>
          Save the key
        </Button>
      </div>
    </>
  );
}

export const askForKey = (ask: ReactNode) =>
  showDialog({ label: "Add a VirusTotal key", size: "small" }, close => <KeyForm ask={ask} close={() => close()} />);
