import type * as Wire from "../../../../api/contracts";

export type Ticks = ReturnType<typeof createTicks>;
export type DeleteFiles = ReturnType<typeof withIds>;
type Login = DeleteFiles[number]["logins"][number];
type Secret = Login["secrets"][number];
type TickState = "all" | "some" | "none";

// What is ticked, kept as the ticked value names of each secret. Everything above a value is worked out from that: a secret is ticked when
// every value in it is, a login when every secret in it is. So ticking the last value of a secret is the same as ticking the secret, which is
// what the server then removes. A secret that holds no value is ticked with an empty set.
export function createTicks(previous?: { ticked: Map<string, Set<string>>; meant: Set<string> }) {
  const ticked = new Map(previous?.ticked);
  // The logins and secrets the person ticked as a whole. One that ends up wholly ticked without being here got there through its parts,
  // which is worth pointing out: ticking the last secret of a login removes the login with it, and the last value of a secret the secret.
  const meant = new Set(previous?.meant);

  const stateOfSecret = (secret: Secret): TickState => {
    const keys = ticked.get(secret.id);
    return !keys ? "none" : keys.size === secret.values.length ? "all" : "some";
  };
  const stateOf = (states: TickState[]): TickState =>
    states.every(found => found === "all") ? "all" : states.some(found => found !== "none") ? "some" : "none";
  const stateOfLogin = (login: Login) => stateOf(login.secrets.map(stateOfSecret));

  function put(secret: Secret, keys: false | Set<string>) {
    if (keys) ticked.set(secret.id, keys);
    else ticked.delete(secret.id);
  }

  return {
    ticked,
    meant,
    stateOfSecret,
    stateOfLogin,
    stateOfLogins: (logins: Login[]) => (logins.length === 0 ? "none" : stateOf(logins.map(stateOfLogin))),
    hasValue: (secret: Secret, key: string) => ticked.get(secret.id)?.has(key) ?? false,
    carried: (login: Login) => !meant.has(login.id) && stateOfLogin(login) === "all",
    carriedSecret: (secret: Secret) => secret.values.length > 1 && !meant.has(secret.id) && stateOfSecret(secret) === "all",
    setLogin(login: Login, on: boolean) {
      for (const part of [login, ...login.secrets]) {
        if (on) meant.add(part.id);
        else meant.delete(part.id);
      }
      for (const secret of login.secrets) put(secret, on && new Set(secret.values));
    },
    setSecret(secret: Secret, on: boolean) {
      meant.delete(secret.login);
      if (on) meant.add(secret.id);
      else meant.delete(secret.id);
      put(secret, on && new Set(secret.values));
    },
    setValue(secret: Secret, key: string, on: boolean) {
      meant.delete(secret.login);
      meant.delete(secret.id);
      const keys = new Set(ticked.get(secret.id));
      if (on) keys.add(key);
      else keys.delete(key);
      put(secret, keys.size > 0 && keys);
    },
    any: () => ticked.size > 0,
    clear() {
      ticked.clear();
      meant.clear();
    },
    // Ticks only mean something for the file they were made in, as it was read: what is ticked in a file that has changed is let go.
    // Returns whether anything was.
    keep(files: DeleteFiles) {
      const there = new Set(files.flatMap(file => file.logins.flatMap(login => login.secrets.map(secret => secret.id))));
      const gone = [...ticked.keys()].filter(id => !there.has(id));
      for (const id of gone) ticked.delete(id);
      return gone.length > 0;
    },
    // What the server is sent: per file with something ticked in it, each ticked secret by its place and the value names ticked in it.
    request: (files: DeleteFiles) =>
      files
        .map(file => ({
          source: file.name,
          version: file.version,
          picks: file.logins.flatMap(login =>
            login.secrets
              .filter(secret => ticked.has(secret.id))
              .map(secret => ({ login: login.index, secret: secret.index, keys: [...ticked.get(secret.id)!] })),
          ),
        }))
        .filter(file => file.picks.length > 0),
  };
}

// The tree as the server sent it, with each login and secret given a name of its own across files. A file's version is part of that name, so
// a tick never carries over to a file that was read again and found changed.
export function withIds(files: Wire.VaultTreeFile[]) {
  return files.map(file => ({
    ...file,
    logins: file.logins.map(login => {
      const id = `${file.name}\n${file.version}\n${login.index}`;
      return { ...login, id, source: file.name, secrets: login.secrets.map(secret => ({ ...secret, id: `${id}\n${secret.index}`, login: id })) };
    }),
  }));
}
