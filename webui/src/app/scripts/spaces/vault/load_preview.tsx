import { CopyButton, useConcealed } from "./login_values";
import { Eye } from "./pair_rows";
import { type LoadSecret, type LoadRow, type LoadStart, type Clash, loginLabel, rivalsOf, secretLabel } from "./load_words";
import { avatar, button, notice, pill } from "../../widgets";
import { plural } from "../../words";
import { mark } from "./tools_kit";

type Read = (secret: LoadSecret, name: string, signal: AbortSignal) => Promise<string>;
type Keep = (clash: Clash, kept: LoadSecret) => void;

// What is said under a name that is not simply new to what is started, and the tone of its mark. `what` is "terminal" or "program".
function standing(variable: LoadRow, what: string) {
  const others = variable.givers
    .slice(1)
    .map(giver => secretLabel(giver.secret))
    .join(", ");
  if (variable.clash) return { tone: "bad", text: `Also given by ${others}, with another value. Settle it above.` };
  if (variable.terminal === "other")
    return { tone: "warn", text: `A ${what} started here already has ${variable.name}. In this one the vault's value takes its place.` };
  if (variable.repeat) return { tone: "note", text: `Also given by ${others}, with the same value.` };
  if (variable.terminal === "same") return { tone: "note", text: `A ${what} started here already has this very value.` };
  return null;
}

// One name the terminal would get, and how it stands. The value is not in the page: Show fetches it into this row until it is hidden
// again, and Copy puts it on the clipboard without showing it.
function VariableRow({ variable, what, read }: { variable: LoadRow; what: string; read: Read }) {
  const giver = variable.givers[0];
  const state = standing(variable, what);
  const fetch = (signal: AbortSignal) => read(giver.secret, variable.name, signal);
  const { shown, waiting, toggle } = useConcealed(fetch);
  return (
    <li className={`vault-load-var ${state?.tone ?? ""}`}>
      {state ? mark(state.tone, 13) : <i className="vault-load-dot" />}
      <div className="vault-load-var-text">
        <span className="vault-load-var-name">
          <code>{variable.name}</code>
          {variable.json && pill("JSON")}
        </span>
        {state && <p className="vault-load-var-note">{state.text}</p>}
        {shown !== undefined && <code className={`vault-load-value${shown ? "" : " blank"}`}>{shown || "Empty"}</code>}
      </div>
      {!variable.clash && (
        <span className="vault-load-var-actions">
          <Eye open={shown !== undefined} toggle={toggle} disabled={waiting} label={`the value of ${variable.name}`} />
          <CopyButton name={variable.name} read={fetch} />
        </span>
      )}
    </li>
  );
}

// The names one secret brings, under the secret. A name several ticked secrets give stands under the first of them.
function giverBlock(secret: LoadSecret, variables: LoadRow[], what: string, read: Read) {
  return (
    <section key={secret.key + secret.version} className="vault-load-giver">
      <header title={secretLabel(secret)}>
        {avatar(secret.login, 24)}
        <strong>{loginLabel(secret)}</strong>
        <span>{secret.name}</span>
        <span className="spacer" />
        <span className="dim">{plural(variables.length, "variable")}</span>
      </header>
      <ul className="vault-load-vars">
        {variables.map(variable => (
          <VariableRow key={variable.name + variable.clash} variable={variable} what={what} read={read} />
        ))}
      </ul>
    </section>
  );
}

// The names that ticked secrets give different values. The command loads a single value per name and refuses such a selection, so for each
// clash one side has to go: a button per secret keeps that one and unticks the ones that disagree with it.
function clashBlock(clashes: Clash[], what: string, onKeep: Keep) {
  const names = clashes.reduce((total, clash) => total + clash.names.length, 0);
  return (
    <div className="vault-load-clashes" role="alert">
      <header>
        {mark("bad", 14)}
        <div>
          <strong>{`${plural(names, "name")} would get two different values`}</strong>
          <p>{`A ${what} holds one value under a name, and the command will not choose between them. Keep one side:`}</p>
        </div>
      </header>
      {clashes.map((clash, index) => (
        <div key={index} className="vault-load-clash">
          <code>{clash.names.join(", ")}</code>
          <div className="vault-load-clash-keep">
            {clash.secrets.map(secret =>
              button({
                key: secret.key,
                label: secretLabel(secret),
                small: true,
                title: `Keeps ${secretLabel(secret)} ticked and unticks ${rivalsOf(clash, secret).map(secretLabel).join(", ")}`,
                onclick: () => onKeep(clash, secret),
              }),
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// What the terminal, or the program, would get from the ticked secrets, before anything starts: every name, the secret it comes from, the
// names two ticked secrets fight over, and the ones it has already. `read(secret, name)` gives a promise of one value as text.
export function Preview({
  variables,
  clashes,
  start,
  read,
  onKeep,
}: {
  variables: LoadRow[];
  clashes: Clash[];
  start: LoadStart;
  read: Read;
  onKeep: Keep;
}) {
  const what = start === "shell" ? "terminal" : "program";
  const replaced = variables.filter(variable => !variable.clash && variable.terminal === "other").length;
  const givers = Map.groupBy(variables, variable => variable.givers[0].secret);
  return (
    <section className="vault-load-preview">
      <div className="section-head" role="status">
        <h2>What the {what} gets</h2>
        <span className="count">{variables.length > 0 && plural(variables.length, "variable")}</span>
        <span className="spacer" />
        <span className="vault-load-flags">
          {clashes.length > 0 && pill(clashes.length === 1 ? "1 clash" : `${clashes.length} clashes`, "bad")}
          {replaced > 0 && pill(`${replaced} already set`, "warn")}
        </span>
      </div>
      <div className="vault-load-preview-body">
        {variables.length === 0 &&
          notice({
            glyph: "terminal",
            title: "Nothing ticked yet",
            body: "Tick a secret and the variables it would set are listed here, before anything starts. No value is shown unless you ask for it.",
          })}
        {clashes.length > 0 && clashBlock(clashes, what, onKeep)}
        {[...givers].map(([secret, brought]) => giverBlock(secret, brought, what, read))}
      </div>
    </section>
  );
}
