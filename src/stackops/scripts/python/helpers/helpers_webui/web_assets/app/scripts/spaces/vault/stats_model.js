import { request, state } from "/assets/scripts/state.js";
import { bucketsFor, standingOf } from "./stats_words.js";
import { EVERYWHERE } from "./words.js";

const RANKS = { due: 0, soon: 1, fine: 2, partial: 3, none: 4 };
const count = (items, test) => items.filter(test).length;

// What the server counted (vault_stats_routes.py), for the folder the page works in.
export const readHolds = () => request("GET", `/api/vault/stats/holds?${new URLSearchParams({ base: state.settings.workingDirectory })}`);

// The server's answer as flat rows: one per login and one per secret, each knowing its file and its login's place there, which is how the
// Vault page names a login. A secret's `left` is the days until it is due, negative once it is overdue.
export function shape(answer) {
  const logins = [];
  const secrets = [];
  for (const file of answer.files) {
    for (const login of file.logins) {
      const place = { source: file.name, key: `${file.name}\n${login.index}`, login: login.name, account: login.account };
      logins.push({ ...place, tags: login.tags, notes: login.notes, secrets: login.secrets.length, values: login.secrets.reduce((total, secret) => total + secret.values.length, 0) });
      for (const secret of login.secrets) {
        const standing = standingOf(secret.rotation);
        secrets.push({ ...place, secret: secret.name, loginTags: login.tags, tags: secret.tags, scopes: secret.scopes, described: secret.described, values: secret.values, rotation: secret.rotation, standing, left: RANKS[standing] < 3 ? secret.rotation.every - secret.rotation.age : 0 });
      }
    }
  }
  return { today: answer.today, soonDays: answer.due_soon_days, files: answer.files.map(({ logins: _held, ...file }) => file), logins, secrets };
}

// Most pressing first: overdue by how long, then by how soon the next one is due, then the ones that keep no schedule.
export const byUrgency = (left, right) => RANKS[left.standing] - RANKS[right.standing] || left.left - right.left || left.login.localeCompare(right.login) || left.secret.localeCompare(right.secret);

// The part of the vault a choice of file leaves, with every figure the page shows about it.
export function within(model, scope) {
  const inScope = (row) => scope === EVERYWHERE || row.source === scope;
  const logins = model.logins.filter(inScope);
  const secrets = model.secrets.filter(inScope).sort(byUrgency);
  const values = secrets.flatMap((row) => row.values.map((value) => ({ ...value, row })));
  const names = Map.groupBy(values, (value) => value.name);
  const buckets = bucketsFor(model.soonDays).map((bucket) => ({
    ...bucket, rows: secrets.filter((row) => RANKS[row.standing] < 3 && (bucket.late ? -row.left >= bucket.from && -row.left <= bucket.to : row.left >= bucket.from && row.left <= bucket.to)),
  }));
  return {
    logins, secrets, buckets,
    totals: { logins: logins.length, secrets: secrets.length, values: values.length, names: names.size },
    standings: Object.fromEntries(Object.keys(RANKS).map((id) => [id, count(secrets, (row) => row.standing === id)])),
    labels: { loginTags: labelCounts(logins, (row) => row.tags), secretTags: labelCounts(secrets, (row) => row.tags), scopes: labelCounts(secrets, (row) => row.scopes) },
    // A name more than one secret gives a value to. It only stops a load when the values differ, which `variants` counts.
    repeated: [...names].filter(([, given]) => given.length > 1).map(([name, given]) => ({ name, given, variants: new Set(given.map((value) => value.variant)).size }))
      .sort((left, right) => right.variants - left.variants || right.given.length - left.given.length || left.name.localeCompare(right.name)),
    largest: [...logins].sort((left, right) => right.values - left.values || right.secrets - left.secrets || left.login.localeCompare(right.login)),
    odd: {
      unloadable: values.filter((value) => !value.loadable),
      blank: values.filter((value) => value.blank),
      hollow: secrets.filter((row) => row.values.length === 0),
      // Logins of one file that nothing but their place tells apart, each with the names of its secrets to know it by.
      twins: [...Map.groupBy(logins, (row) => `${row.source}\n${row.login}\n${row.account}`).values()].filter((same) => same.length > 1)
        .map((same) => same.map((row) => ({ ...row, holds: secrets.filter((held) => held.key === row.key).map((held) => held.secret).join(", ") }))),
    },
    // The logins and secrets that go without each optional note.
    lacking: {
      ...Object.fromEntries(["description", "account", "username", "email", "url"].map((note) => [note, logins.filter((row) => !row.notes.includes(note))])),
      described: secrets.filter((row) => !row.described), tagged: secrets.filter((row) => row.tags.length === 0), scoped: secrets.filter((row) => row.scopes.length === 0),
    },
  };
}

// How often each label is carried, most carried first, with the rows that carry it.
function labelCounts(rows, labelsOf) {
  const carriers = new Map();
  for (const row of rows) for (const label of new Set(labelsOf(row))) carriers.set(label, [...(carriers.get(label) ?? []), row]);
  return [...carriers].map(([label, held]) => ({ label, rows: held })).sort((left, right) => right.rows.length - left.rows.length || left.label.localeCompare(right.label));
}
