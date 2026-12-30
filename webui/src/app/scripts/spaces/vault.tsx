import "../../styles/vault.css";
import "../../styles/vault_tools.css";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { DomNode } from "../../../scripts/DomNode";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import { Button } from "../controls";
import { pageLoaders } from "../features";
import { Parts, type PageProps } from "../Panel";
import { createLogins } from "./vault/logins";
import { fileStates, ToolSections, type CardStates } from "./vault/overview_tools";

const loaders = pageLoaders("vault");

function VaultOverview({ context: { activity, tools } }: PageProps) {
  const [files, setFiles] = useState<CardStates>({});
  const host = useRef<HTMLDivElement>(null);
  const logins = useRef<ReturnType<typeof createLogins> | null>(null);
  const ask = useMemo(() => agentButton(activity, PLACES.vault), [activity]);

  useLayoutEffect(() => {
    const panel = createLogins({ activity, tools, onRead: sources => setFiles(fileStates(sources)) });
    logins.current = panel;
    host.current!.append(panel.element);
    panel.show();
    return () => {
      logins.current = null;
      panel.dispose();
    };
  }, [activity, tools]);

  return <div>
    <header className="view-head">
      <div className="view-title"><h1>Vault</h1><p>The logins, keys and tokens StackOps keeps for you, ready to load into a terminal or a program.</p></div>
      <div className="view-actions">
        <DomNode node={ask} />
        <Button primary glyph="plus" onClick={() => logins.current?.add()}>Add a login</Button>
      </div>
    </header>
    <div ref={host} style={{ display: "contents" }} />
    <ToolSections tools={tools} files={files} />
  </div>;
}

export function Vault(props: PageProps) {
  return <Parts {...props} loaders={loaders}><VaultOverview {...props} /></Parts>;
}
