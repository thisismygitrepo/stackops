import { useState, type ReactNode } from "react";
import { showDialog } from "../../../overlays";
import { button, field } from "../../../widgets";

type Credentials = { name: string; password: string };

function Join({ name, ask, close }: { name: string; ask: ReactNode; close: (given?: Credentials) => void }) {
  const [network, setNetwork] = useState(name);
  const [password, setPassword] = useState("");
  const disabled = !network.trim() || !password;
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        if (!disabled) close({ name: network.trim(), password });
      }}
    >
      <h2>{name ? "Join " + name : "Join another network"}</h2>
      <p>The password is used for this one connection. To keep it for next time, save the network in the Vault.</p>
      {field(
        "Network",
        <input
          className="text-input"
          autoFocus={!name}
          value={network}
          placeholder="The network's name"
          onChange={e => setNetwork(e.target.value)}
        />,
      )}
      {field(
        "Password",
        <input
          className="text-input"
          autoFocus={!!name}
          type="password"
          autoComplete="off"
          value={password}
          placeholder="Its password"
          onChange={e => setPassword(e.target.value)}
        />,
      )}
      <div className="dialog-actions">
        {ask}
        {button({ label: "Cancel", onclick: () => close() })}
        <button type="submit" className="btn primary" disabled={disabled}>
          Join
        </button>
      </div>
    </form>
  );
}

export function askForNetwork({ name, ask }: { name: string; ask: ReactNode }) {
  return showDialog<Credentials>({ label: "Join a network", size: "small" }, close => <Join name={name} ask={ask} close={close} />);
}
