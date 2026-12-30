import { useMemo } from "react";
import type { AddWho } from "./add_login";
import type * as Wire from "../../../../api/contracts";
import { Details, InputField, metadata, Box, detailsOf, type Detail } from "./pair_rows";
import { detailProblem, Folded, type FormProblem } from "./secret_form";
import { listOf } from "./words";
const KNOWN_LIMIT = 8;
const LOGIN_FIELDS = ["accountName", "username", "email", "url", "description"] as const;

// The labels the vault already uses most, to press instead of typing them again.
function mostUsed(labels: string[]) {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts]
    .sort((one, other) => other[1] - one[1] || one[0].localeCompare(other[0]))
    .slice(0, KNOWN_LIMIT)
    .map(([label]) => label);
}

// A box for labels separated by commas, with the known ones under it as chips that put themselves in or take themselves out.

export type SecretInfo = { name?: string; about: string; owner: string; tags: string; scopes: string; extras: Detail[] };

export function accountOf(login: Wire.VaultListedLogin | null) {
  return {
    accountName: login?.accountName ?? "",
    username: login?.username ?? "",
    email: login?.email ?? "",
    url: login?.url ?? "",
    description: login?.description ?? "",
    tags: (login?.tags ?? []).join(", "),
    extras: detailsOf(login?.metadata),
  };
}
export type Account = ReturnType<typeof accountOf>;

export function readDetails({ how, match, name }: AddWho, info: SecretInfo, account: Account, suggested: string) {
  const called = (info.name ?? suggested).trim();
  const problem: FormProblem = !called
    ? ["Give the secret a name.", "add-secret"]
    : how === "join" && match.secrets.some(secret => secret.name === called)
      ? [`${name} already has a secret called ${called}. Give this one another name.`, "add-secret"]
      : (detailProblem(info.extras) ?? (how === "join" ? null : detailProblem(account.extras)));
  const secret = {
    name: called,
    tags: listOf(info.tags),
    scopes: listOf(info.scopes),
    ...metadata(info.extras),
    ...(info.about.trim() && { description: info.about.trim() }),
  };
  const tags = listOf(account.tags);
  const login =
    how === "join"
      ? {}
      : {
          ...Object.fromEntries(LOGIN_FIELDS.map(key => [key, account[key].trim()] as const).filter(([, value]) => value)),
          ...(tags.length && { tags }),
          ...metadata(account.extras),
        };
  return { secret, owner: info.owner.trim(), login, problem };
}

function Labels({ value, label, known, update }: { value: string; label: "Tags" | "Scopes"; known: string[]; update(value: string): void }) {
  const have = listOf(value);
  return (
    <div className="field">
      <span className="field-label">
        <span>{label}</span>
      </span>
      <Box
        value={value}
        aria-label={label}
        placeholder={label === "Tags" ? "Separated by commas" : "Such as production, read-only"}
        onChange={event => update(event.target.value)}
      />
      {!!known.length && (
        <div className="vault-add-labels">
          {known.map(name => (
            <button
              key={name}
              className="chip-button"
              type="button"
              aria-pressed={have.includes(name)}
              onClick={() => update((have.includes(name) ? have.filter(other => other !== name) : [...have, name]).join(", "))}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function MoreDetails({
  info,
  account,
  setAccount,
  setInfo,
  who,
  sources,
  suggested,
  reveal,
}: {
  info: SecretInfo;
  account: Account;
  setAccount(value: Account): void;
  setInfo(value: SecretInfo): void;
  who: AddWho;
  sources: Wire.VaultAddPlace[];
  suggested: string;
  reveal?: string;
}) {
  const common = useMemo(() => {
    const logins = sources.flatMap(source => source.logins);
    const secrets = logins.flatMap(login => login.secrets);
    return {
      tags: mostUsed(secrets.flatMap(secret => secret.tags)),
      scopes: mostUsed(secrets.flatMap(secret => secret.scopes)),
      loginTags: mostUsed(logins.flatMap(login => login.tags ?? [])),
    };
  }, [sources]);
  const loginField = (label: string, key: (typeof LOGIN_FIELDS)[number], placeholder?: string) => (
    <InputField
      label={label}
      value={account[key]}
      placeholder={placeholder}
      onChange={event => setAccount({ ...account, [key]: event.target.value })}
    />
  );
  const extra = (rows: Detail[], change: (value: Detail[]) => void) => (
    <div className="field">
      <span className="field-label">
        <span>Other details</span>
      </span>
      <Details rows={rows} change={change} />
    </div>
  );
  return (
    <Folded className="vault-add-more" label="More details" reveal={reveal} count={0}>
      <div className="vault-add-part">
        <h3>This secret</h3>
        <div className="vault-form-grid">
          <InputField
            label="Its name"
            id="add-secret"
            value={info.name ?? suggested}
            hint="What the secret is called inside its login."
            placeholder="Such as api-key or credentials"
            onChange={event => setInfo({ ...info, name: event.target.value })}
          />
          <InputField label="What it is for" value={info.about} onChange={event => setInfo({ ...info, about: event.target.value })} />
        </div>
        <div className="vault-form-grid">
          <Labels label="Tags" known={common.tags} value={info.tags} update={tags => setInfo({ ...info, tags })} />
          <Labels label="Scopes" known={common.scopes} value={info.scopes} update={scopes => setInfo({ ...info, scopes })} />
        </div>
        <div className="vault-form-grid">
          <InputField
            label="Who replaces it"
            value={info.owner}
            placeholder="A person or a team"
            onChange={e => setInfo({ ...info, owner: e.target.value })}
          />
          {extra(info.extras, extras => setInfo({ ...info, extras }))}
        </div>
      </div>
      {who.how === "join" ? (
        <p className="vault-add-kept">{who.name} keeps its own account, tags and other details. They are changed on the Vault page.</p>
      ) : (
        <div className="vault-add-part">
          <h3>The login</h3>
          <div className="vault-form-grid">
            {loginField("Account", "accountName", "Tells two logins for one service apart")}
            {loginField("Username", "username")}
          </div>
          <div className="vault-form-grid">
            {loginField("Email", "email")}
            {loginField("Web address", "url", "https://")}
          </div>
          <div className="vault-form-grid">
            <Labels label="Tags" known={common.loginTags} value={account.tags} update={tags => setAccount({ ...account, tags })} />
            {loginField("What it is for", "description")}
          </div>
          {extra(account.extras, extras => setAccount({ ...account, extras }))}
        </div>
      )}
    </Folded>
  );
}
