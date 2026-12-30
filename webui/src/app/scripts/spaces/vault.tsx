import "../../styles/vault.css";
import "../../styles/vault_tools.css";
import { useLayoutEffect, useMemo } from "react";
import { DomNode } from "../../../scripts/DomNode";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { Button } from "../controls";
import { pageLoaders } from "../features";
import { Parts, type PageProps } from "../Panel";
import { createLogins } from "./vault/logins";
import { createToolSections } from "./vault/overview_tools";

const loaders = pageLoaders("vault");

function createVault({ activity, tools }: AppContext) {
  const sections = createToolSections({ tools });
  const logins = createLogins({ activity, tools, onRead: sections.paintFiles });
  return { sections, logins, ask: agentButton(activity, PLACES.vault) };
}

const vaults = new WeakMap<AppContext, ReturnType<typeof createVault>>();

function VaultOverview({ context, rest }: PageProps) {
  const { logins, sections, ask } = useMemo(() => {
    const vault = vaults.get(context) ?? createVault(context);
    vaults.set(context, vault);
    return vault;
  }, [context]);
  useLayoutEffect(() => {
    logins.show();
    void sections.readBitwarden();
  }, [logins, sections, rest]);

  return <div>
    <header className="view-head">
      <div className="view-title"><h1>Vault</h1><p>The logins, keys and tokens StackOps keeps for you, ready to load into a terminal or a program.</p></div>
      <div className="view-actions">
        <DomNode node={ask} />
        <Button primary glyph="plus" onClick={logins.add}>Add a login</Button>
      </div>
    </header>
    <DomNode node={logins.element} />
    {sections.elements.map((element, index) => <DomNode key={index} node={element} />)}
  </div>;
}

export function Vault(props: PageProps) {
  return <Parts {...props} loaders={loaders}><VaultOverview {...props} /></Parts>;
}
