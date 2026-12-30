// What Add a secret starts from: the common kinds of secret, and the services whose programs look for a value under a fixed name.
// A kind gives the rows their names and the secret its name; `names(stem)` is handed the login's name written as a variable (MY_SERVICE).
export const KINDS = [
  { id: "api-key", glyph: "key", label: "API key or token", hint: "One value a service gave you", secret: "api-key", names: (stem: string) => [stem ? `${stem}_API_KEY` : "API_KEY"] },
  { id: "password", glyph: "lock", label: "Username and password", hint: "What you sign in with", secret: "credentials", names: () => ["USERNAME", "PASSWORD"] },
  { id: "key-pair", glyph: "layers", label: "Access key pair", hint: "An ID and its secret key", secret: "access-key", names: (stem: string) => (stem ? [`${stem}_ACCESS_KEY_ID`, `${stem}_SECRET_ACCESS_KEY`] : ["ACCESS_KEY_ID", "SECRET_ACCESS_KEY"]) },
  { id: "url", glyph: "plug", label: "Connection string", hint: "An address with the password in it", secret: "connection", names: () => ["DATABASE_URL"] },
  { id: "ssh", glyph: "terminal", label: "SSH key", hint: "A private key and its passphrase", secret: "ssh-key", names: () => ["SSH_PRIVATE_KEY", "SSH_PASSPHRASE"] },
  { id: "other", glyph: "pencil", label: "Something else", hint: "Name the values yourself", secret: "default", names: () => [""] },
];
export const kindOfId = (id: string) => KINDS.find((kind) => kind.id === id);
// What a block of pasted lines is called as a secret, unless the person names it.
export const PASTED_SECRET = "environment";

// A service by the name its login usually gets. `names` are what its own programs read, which is why they are not made from the login's name.
// `own` marks a login StackOps itself reads, with what it does with it; those are looked for in the person's own vault file, and by that
// exact name. `account` says each login of that name needs an account to be told apart by.
const SERVICES = [
  { name: "openai", label: "OpenAI", kind: "api-key", names: ["OPENAI_API_KEY"] },
  { name: "anthropic", label: "Anthropic", kind: "api-key", names: ["ANTHROPIC_API_KEY"] },
  { name: "gemini", label: "Google Gemini", kind: "api-key", names: ["GEMINI_API_KEY"] },
  { name: "openrouter", label: "OpenRouter", kind: "api-key", names: ["OPENROUTER_API_KEY"] },
  { name: "groq", label: "Groq", kind: "api-key", names: ["GROQ_API_KEY"] },
  { name: "mistral", label: "Mistral", kind: "api-key", names: ["MISTRAL_API_KEY"] },
  { name: "huggingface", label: "Hugging Face", kind: "api-key", names: ["HF_TOKEN"] },
  { name: "github", label: "GitHub", kind: "api-key", names: ["GITHUB_TOKEN"] },
  { name: "gitlab", label: "GitLab", kind: "api-key", names: ["GITLAB_TOKEN"] },
  { name: "aws", label: "Amazon Web Services", kind: "key-pair", names: ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"] },
  { name: "azure", label: "Microsoft Azure", kind: "key-pair", names: ["AZURE_CLIENT_ID", "AZURE_CLIENT_SECRET", "AZURE_TENANT_ID"] },
  { name: "cloudflare", label: "Cloudflare", kind: "api-key", names: ["CLOUDFLARE_API_TOKEN"] },
  { name: "digitalocean", label: "DigitalOcean", kind: "api-key", names: ["DIGITALOCEAN_ACCESS_TOKEN"] },
  { name: "npm", label: "npm", kind: "api-key", names: ["NPM_TOKEN"] },
  { name: "pypi", label: "PyPI", kind: "api-key", names: ["UV_PUBLISH_TOKEN"] },
  { name: "stripe", label: "Stripe", kind: "api-key", names: ["STRIPE_API_KEY"] },
  { name: "slack", label: "Slack", kind: "api-key", names: ["SLACK_BOT_TOKEN"] },
  { name: "telegram", label: "Telegram", kind: "api-key", names: ["TELEGRAM_BOT_TOKEN"] },
  { name: "sentry", label: "Sentry", kind: "api-key", names: ["SENTRY_AUTH_TOKEN"] },
  { name: "postgres", label: "PostgreSQL", kind: "url", names: ["DATABASE_URL"] },
  { name: "redis", label: "Redis", kind: "url", names: ["REDIS_URL"] },
  { name: "quickPassword", label: "Quick password", kind: "password", secret: "credentials", names: ["PASSWORD"], own: "StackOps uses this as the password when you share a folder or a terminal." },
  { name: "virusTotal", label: "VirusTotal", kind: "api-key", secret: "api-key", names: ["API_KEY"], account: true, own: "Security scans send files to VirusTotal with this key." },
  { name: "bitwarden", label: "Bitwarden", kind: "key-pair", secret: "api-login", names: ["BW_CLIENTID", "BW_CLIENTSECRET", "BW_PASSWORD"], own: "Vault › Bitwarden signs in and unlocks with these." },
];

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
// The service a login's name stands for, however it is capitalised or hyphenated, or null. A name that goes on after the service's, the way
// aws-production does, is still that service's: its programs look for the same names whichever account the key is from. That does not hold
// for the logins StackOps reads itself, which it finds by their exact name.
export function serviceFor(name: string) {
  const whole = SERVICES.find((service) => plain(service.name) === plain(name) || plain(service.label) === plain(name));
  const first = plain(name.trim().split(/[^A-Za-z0-9]+/)[0]);
  return whole ?? SERVICES.find((service) => !service.own && plain(service.name) === first) ?? null;
}
export const servicesLike = (term: string) => SERVICES.filter((service) => plain(service.name).includes(plain(term)) || plain(service.label).includes(plain(term)));

// A login's name written the way a variable is: capitals, digits and underscores, not starting with a digit.
export function stemOf(name: string) {
  const stem = name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return /^\d/.test(stem) ? `_${stem}` : stem;
}

// The names a secret's rows start with and what the secret is called: the service's own where the login is one that is known, the kind's otherwise.
export function shapeFor(kindId: string, loginName: string) {
  const service = serviceFor(loginName);
  const kind = kindOfId(kindId)!;
  if (service && service.kind === kindId) return { names: service.names, secret: service.secret ?? kind.secret };
  return { names: kind.names(stemOf(loginName)), secret: kind.secret };
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
// What the vault's commands accept as the name of a value: one a terminal can hold a variable under.
export const loadable = (name: string) => NAME.test(name);
