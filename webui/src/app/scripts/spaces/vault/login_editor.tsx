import { useEffect, useRef, useState } from "react";
import { HttpError, api, state } from "../../../../scripts/state";
import type { ListedLogin } from "./logins_read";
import type * as Wire from "../../../../api/contracts";
import { tildify, toast } from "../../../../scripts/dom";
import { Button, Segments } from "../../controls";
import { markStale } from "../../data";
import { confirmAction, showDialog } from "../../overlays";
import { glyphTile, iconButton } from "../../widgets";
import { type Kept, Details, InputField, detailsOf, metadata } from "./pair_rows";
import { type FormProblem, type SecretDraft, Folded, SecretForm, detailProblem, readSecret, secretProblem, secretState } from "./secret_form";
import { useLifetime } from "../../use_read";
import { PLACE_BLURBS, kindOf, listOf, placeLabel } from "./words";

interface AddOptions {
  preset?: Omit<Wire.Login, "secrets"> & { secrets: SecretDraft[] };
  place?: string;
  title?: string;
  reveal?: Wire.VaultReveal;
  ask: React.ReactNode;
  onSaved?(login: { source: string; index: number }): void;
}
type EditOptions = AddOptions & { sources: Wire.VaultSourceView[]; login?: Omit<ListedLogin, "bundles">; reveal: Wire.VaultReveal };
type Guard = { dirty: boolean; saving: boolean; dismiss(): void };

export function openLoginEditor(options: EditOptions) {
  const { login, sources } = options;
  const places = sources.filter(source => !source.problem);
  const initial =
    places.find(source => source.name === (login?.source ?? options.place)) ?? places.find(source => source.name === "user") ?? places[0];
  if (!initial) return toast("No vault file here can be read, so nothing can be added. Open the file from the Vault page and repair it first.");
  const title = options.title ?? (login ? `Edit ${login.name}` : "Add a login");
  const guard: Guard = { dirty: false, saving: false, dismiss() {} };
  void showDialog(
    {
      label: title,
      size: "vault-editor",
      holdsWork: () => guard.dirty || guard.saving,
      canDismiss: () => {
        guard.dismiss();
        return false;
      },
    },
    close => {
      guard.dismiss = async () => {
        if (guard.saving) return;
        if (
          !guard.dirty ||
          (await confirmAction({
            title: "Leave without saving?",
            body: "What you typed for this login has not been saved.",
            confirm: "Discard",
            tone: "danger",
          }))
        )
          close();
      };
      return <Editor {...options} sources={places} initial={initial} title={title} close={close} guard={guard} />;
    },
  );
}

function Editor({
  login,
  preset,
  sources,
  reveal,
  title,
  ask,
  onSaved,
  initial,
  close,
  guard,
}: EditOptions & {
  initial: Wire.VaultSourceView;
  close(): void;
  guard: Guard;
}) {
  const start = login ?? preset;
  const [target, setTarget] = useState(initial);
  const [fields, setFields] = useState(() => ({
    name: start?.name ?? "",
    accountName: start?.accountName ?? "",
    username: start?.username ?? "",
    email: start?.email ?? "",
    url: start?.url ?? "",
    tags: (start?.tags ?? []).join(", "),
    description: start?.description ?? "",
  }));
  const [details, setDetails] = useState(() => detailsOf(start?.metadata));
  const [secrets, setSecrets] = useState(() =>
    start?.secrets.length ? start.secrets.map((secret, index) => secretState(secret, login ? index : null)) : [secretState(null, null)],
  );
  const [problem, setProblem] = useState<FormProblem>(null);
  const [saving, setSaving] = useState(false);
  const focus = useRef<number>(null);
  const clear = useRef<Promise<Wire.Login> | null>(null);
  const signal = useLifetime();
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (guard.dirty || guard.saving) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [guard]);
  useEffect(() => {
    if (problem?.[1]) document.getElementById(problem[1])?.focus();
  }, [problem]);
  const dirty = () => {
    guard.dirty = true;
    setProblem(null);
  };
  function bind(name: keyof typeof fields) {
    return {
      value: fields[name],
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
        dirty();
        setFields({ ...fields, [name]: event.target.value });
      },
    };
  }

  async function fetchKept([position, key]: Kept) {
    if (!login) throw new Error("This login has not been saved.");
    clear.current ??= api.vaultLogin(state.settings.workingDirectory, login, signal()).then(answer => answer.login);
    try {
      return (await clear.current).secrets[position].keyValues[key];
    } catch (error) {
      clear.current = null;
      throw error;
    }
  }

  async function store() {
    if (guard.saving) return;
    if (!fields.name.trim()) return setProblem(["Give the login a name.", "vault-login-name"]);
    const found = detailProblem(details) ?? secrets.map(secretProblem).find(Boolean);
    if (found) return setProblem(found);
    const { name, tags, ...optional } = fields;
    const built = {
      name: name.trim(),
      ...Object.fromEntries(
        Object.entries(optional)
          .filter(([, value]) => value.trim())
          .map(([key, value]) => [key, value.trim()]),
      ),
      ...(listOf(tags).length > 0 && { tags: listOf(tags) }),
      ...metadata(details),
      secrets: secrets.map(readSecret),
    };
    guard.saving = true;
    setSaving(true);
    try {
      const saved = await api.saveVaultLogin({
        base: state.settings.workingDirectory,
        source: target.name,
        index: login?.index ?? null,
        version: login?.version ?? null,
        login: built,
      });
      guard.dirty = false;
      close();
      toast(login ? `Saved ${built.name}.` : `Added ${built.name} to the vault.`, "info");
      onSaved?.({ source: target.name, index: saved.index });
      markStale();
    } catch (error) {
      setProblem([error instanceof Error ? error.message : String(error), ""]);
      if (error instanceof HttpError && error.status === 409) markStale();
    } finally {
      guard.saving = false;
      setSaving(false);
    }
  }

  return (
    <>
      <header className="file-head">
        {glyphTile("key", 252, 46)}
        <div className="file-title">
          <span className="overline">{login ? placeLabel(login.source) : "New login"}</span>
          <h2>{title}</h2>
        </div>
        {iconButton("close", "Close", guard.dismiss)}
      </header>
      <div className="vault-form-scroll" inert={saving}>
        {!login && sources.length > 1 && (
          <div className="field">
            <span className="field-label">
              <span>Keep it in</span>
            </span>
            <Segments
              options={sources.map(source => [source.name, placeLabel(source.name)])}
              chosen={target.name}
              onPick={value => {
                dirty();
                setTarget(sources.find(source => source.name === value)!);
              }}
            />
            <span className="field-hint">
              {PLACE_BLURBS[kindOf(target.name)]} {target.exists ? "Kept in" : "This creates"} {tildify(target.path, state.boot.home)}.
            </span>
          </div>
        )}
        <div className="vault-form-grid">
          <InputField label="Login name" id="vault-login-name" autoFocus placeholder="Such as github or aws-production" {...bind("name")} />
          <InputField label="Account" placeholder="Tells two logins for one service apart" {...bind("accountName")} />
        </div>
        <div className="vault-form-grid">
          <InputField label="Username" {...bind("username")} />
          <InputField label="Email" {...bind("email")} />
        </div>
        <div className="vault-form-grid">
          <InputField label="Web address" placeholder="https://" {...bind("url")} />
          <InputField label="Tags" placeholder="Separated by commas" {...bind("tags")} />
        </div>
        <InputField label="What it is for" {...bind("description")} />
        <Folded label="Other details" count={details.length} reveal={problem?.[1]}>
          <div className="field">
            <Details
              rows={details}
              change={items => {
                dirty();
                setDetails(items);
              }}
            />
          </div>
        </Folded>
        <div className="section-head vault-form-head">
          <h2>Secrets</h2>
          {reveal !== "full" && <span className="dim">What you type is covered. The eye on a row shows it.</span>}
        </div>
        <div className="vault-secret-forms">
          {secrets.map(secret => (
            <SecretForm
              key={secret.id}
              secret={secret}
              covered={reveal !== "full"}
              fetchKept={fetchKept}
              problem={problem}
              autoFocus={focus.current === secret.id}
              change={(update, showing) => {
                if (!showing) dirty();
                setSecrets(previous => previous.map(item => (item.id === secret.id ? update(item) : item)));
              }}
              remove={
                secrets.length === 1
                  ? undefined
                  : () => {
                      dirty();
                      setSecrets(secrets.filter(item => item !== secret));
                    }
              }
            />
          ))}
        </div>
        <Button
          small
          glyph="plus"
          onClick={() => {
            const secret = secretState(null, null);
            focus.current = secret.id;
            dirty();
            setSecrets([...secrets, secret]);
          }}
        >
          Add another secret
        </Button>
      </div>
      <footer className="vault-form-foot">
        {ask}
        <span className="tool-problem" role="alert">
          {problem?.[0]}
        </span>
        <Button onClick={guard.dismiss} disabled={saving}>
          Cancel
        </Button>
        <Button primary glyph="check" disabled={saving} onClick={store}>
          {login ? "Save changes" : "Add to the vault"}
        </Button>
      </footer>
    </>
  );
}

export async function addLogin(options: AddOptions) {
  const { sources } = await api.vault(state.settings.workingDirectory, "hidden");
  openLoginEditor({ ...options, sources, reveal: options.reveal ?? "hidden" });
}
