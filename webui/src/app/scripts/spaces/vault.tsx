import "../../styles/vault.css";
import "../../styles/vault_tools.css";
import { pageLoaders } from "../features";
import { Parts, type PageProps } from "../Panel";
import { VaultOverview } from "./vault/logins";

const loaders = pageLoaders("vault");

export function Vault(props: PageProps) {
  return (
    <Parts {...props} loaders={loaders}>
      <VaultOverview context={props.context} />
    </Parts>
  );
}
