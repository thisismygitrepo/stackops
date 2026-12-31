import { Icon } from "../../../../scripts/dom";
import { Button } from "../../controls";
import type { ScanStarter } from "./scan_start";
import { VIRUSTOTAL_KEY_ADDRESS } from "./words";

// What the scanner says when no key was ever added, as opposed to one that is there but cannot be used.
const NO_KEY = /^No VirusTotal API keys/;

// A machine that has never scanned and has no key yet: what a scan is, and the three steps from here to the first one. The one button on it
// is the step that is done here; the scan button comes to the page's head once the key is in.
export function Setup({ starter, apps, problem }: { starter: ScanStarter; apps: number; problem: string }) {
  if (!NO_KEY.test(problem))
    return (
      <div className="posture warn">
        <div className="posture-text">
          <h3>The VirusTotal key in your vault cannot be used</h3>
          <p>A scan needs a login named virusTotal with an account name and one key. Open it in the vault and fill in what is missing.</p>
          <p className="dim">{problem}</p>
        </div>
        <div className="posture-actions">
          <a className="btn primary" href="#/vault">
            <Icon name="lock" />
            <span>Open the vault</span>
          </a>
        </div>
      </div>
    );
  return (
    <div className="posture setup">
      <div className="posture-text">
        <h3>Set up scanning</h3>
        <p>
          A scan asks about 70 antivirus engines on VirusTotal whether {apps === 1 ? "the app" : `each of the ${apps} apps`} installed here is
          safe. It needs a VirusTotal key, which is free.
        </p>
      </div>
      <ol className="setup-steps">
        <li>
          <b>1</b>
          <div>
            <strong>Get a key</strong>
            <span>Sign in at virustotal.com, or make an account, and copy the API key from your profile.</span>
          </div>
          <a className="btn small" href={VIRUSTOTAL_KEY_ADDRESS} target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={14} />
            <span>Open virustotal.com</span>
          </a>
        </li>
        <li>
          <b>2</b>
          <div>
            <strong>Add it here</strong>
            <span>Paste the key as the value of API_KEY. It is kept in your vault, on this machine.</span>
          </div>
          <Button primary glyph="lock" onClick={starter.addKey}>
            Add a VirusTotal key
          </Button>
        </li>
        <li>
          <b>3</b>
          <div>
            <strong>Scan your apps</strong>
            <span>The first scan takes a while: lookups are spaced out to stay within what a free account allows.</span>
          </div>
        </li>
      </ol>
    </div>
  );
}
