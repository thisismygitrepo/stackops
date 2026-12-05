// The static pass of `devops self check-webui`, run by node with --experimental-vm-modules: `node static_check.mjs <web_assets folder>`.
// Nothing is run: every module is parsed and linked against stand-ins of the modules it imports, which is how the engine itself says that a
// name is not exported. Prints one JSON object: { modules, stylesheets, findings: [{ file, line, kind, message }], vendor: [{ file, name }] }.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(process.argv[2]);
const ASSETS = "/assets/";
const VENDOR = "/vendor/";
const NO_EXPORT = /^The requested module '(.+)' does not provide an export named '(.+)'$/;
const DISCOVERY_ROUNDS = 4;

const findings = [];
const vendor = [];
const relative = (file) => path.relative(root, file).split(path.sep).join("/");
const lineOf = (source, index) => source.slice(0, index).split("\n").length;
const report = (file, line, kind, message) => findings.push({ file: relative(file), line, kind, message });

function walk(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(folder, entry.name)) : [path.join(folder, entry.name)]));
}

// Where a specifier or an address in a string leads: a file under the assets folder, a vendor file the server fetches, or nothing a browser can load.
function resolve(file, specifier) {
  if (specifier.startsWith(ASSETS)) return { file: path.join(root, specifier.slice(ASSETS.length)) };
  if (specifier.startsWith(VENDOR)) return { vendor: specifier.slice(VENDOR.length) };
  if (specifier.startsWith("./") || specifier.startsWith("../")) return { file: path.resolve(path.dirname(file), specifier) };
  return {};
}

const everyFile = walk(root);
const scripts = everyFile.filter((file) => /\.m?js$/.test(file)).sort();
const stylesheets = everyFile.filter((file) => file.endsWith(".css")).sort();
const sources = new Map(scripts.map((file) => [file, fs.readFileSync(file, "utf8")]));

// A module that does not parse. The engine's message has no line here, so node's own syntax check is asked for it.
const parsed = new Map();
for (const [file, source] of sources) {
  try {
    const module = new vm.SourceTextModule(source, { identifier: file });
    parsed.set(file, module.moduleRequests ? module.moduleRequests.map((request) => request.specifier) : module.dependencySpecifiers);
  } catch (error) {
    const said = spawnSync(process.execPath, ["--input-type=module", "--check"], { input: source, encoding: "utf8" }).stderr;
    report(file, Number(/^\[stdin\]:(\d+)/m.exec(said)?.[1] ?? 0), "syntax", error.message);
  }
}

// What each module imports with a plain `import`: a file that is missing, an address no browser can load, or a vendor file.
const targets = new Map();
for (const [file, specifiers] of parsed) {
  const found = new Map();
  for (const specifier of specifiers) {
    const target = resolve(file, specifier);
    const line = lineOf(sources.get(file), sources.get(file).indexOf(specifier));
    if (target.vendor) vendor.push({ file: relative(file), line, name: target.vendor });
    else if (!target.file) report(file, line, "missing-file", `imports "${specifier}", which a browser cannot load: it is neither a path nor under ${ASSETS}`);
    else if (!sources.has(target.file)) report(file, line, "missing-file", `imports "${specifier}", and there is no such file`);
    else found.set(specifier, target.file);
  }
  targets.set(file, found);
}

// Links one module against stand-ins that export what each imported module is known to export. A name the engine misses is noted and added
// to the stand-in, so the next try finds the next one. Resolves to the module's own export names, or nothing when it cannot be linked.
async function link(file, known, missing) {
  const names = new Map();
  for (const specifier of parsed.get(file)) names.set(specifier, [...(known.get(targets.get(file).get(specifier)) ?? [])]);
  for (;;) {
    const module = new vm.SourceTextModule(sources.get(file), { identifier: file });
    try {
      await module.link((specifier) => new vm.SyntheticModule(names.get(specifier), () => {}, { identifier: specifier }));
      return Reflect.ownKeys(module.namespace).filter((name) => typeof name === "string").sort();
    } catch (error) {
      const found = NO_EXPORT.exec(error.message);
      if (!found || !names.has(found[1]) || names.get(found[1]).includes(found[2])) {
        missing.push({ file, specifier: "", name: "", message: error.message });
        return undefined;
      }
      names.get(found[1]).push(found[2]);
      const target = targets.get(file).get(found[1]);
      if (target && known.get(target)) missing.push({ file, specifier: found[1], name: found[2], message: "" });
    }
  }
}

// What a module exports can depend on what another one does (`export * from`), so the modules are read in rounds until nothing changes. The
// last round knows every module's exports, and what it misses is what is reported.
let known = new Map();
let missing = [];
for (let round = 0; round < DISCOVERY_ROUNDS; round += 1) {
  const next = new Map();
  missing = [];
  for (const file of parsed.keys()) next.set(file, await link(file, known, missing));
  const settled = [...next].every(([file, names]) => JSON.stringify(names) === JSON.stringify(known.get(file)));
  known = next;
  if (settled) break;
}
for (const { file, specifier, name, message } of missing) {
  const source = sources.get(file);
  const at = specifier ? source.search(new RegExp(`import[^;]*\\b${name.replace(/[$]/g, "\\$&")}\\b[^;]*from\\s*["']${specifier.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}["']`)) : -1;
  if (specifier) report(file, at < 0 ? 0 : lineOf(source, at), "missing-export", `imports ${name} from "${specifier}", which does not export it`);
  else report(file, 0, "missing-export", message);
}

// Files named in the text and fetched while the page runs: a module behind `import("...")`, and any address under /assets/ or /vendor/
// written out in full (a stylesheet a view brings with it, the script the page starts from). An address built from parts is left to the browser pass.
for (const [file, source] of sources) {
  const seen = new Set();
  const note = (specifier, index) => {
    const target = resolve(file, specifier);
    if (seen.has(specifier) || (parsed.get(file) ?? []).includes(specifier)) return;
    seen.add(specifier);
    if (target.vendor) vendor.push({ file: relative(file), line: lineOf(source, index), name: target.vendor });
    else if (target.file && !fs.existsSync(target.file)) report(file, lineOf(source, index), "missing-file", `asks for "${specifier}", and there is no such file`);
  };
  for (const match of source.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) note(match[1], match.index);
  for (const match of source.matchAll(/["'`]((?:\/assets\/|\/vendor\/)[A-Za-z0-9_./-]+\.[A-Za-z0-9]+)["'`]/g)) note(match[1], match.index);
}

// A stylesheet that names another file: one it imports, or a picture that is not written into it.
for (const file of stylesheets) {
  const source = fs.readFileSync(file, "utf8");
  for (const match of source.matchAll(/@import\s+(?:url\()?\s*["']?([^"');\s]+)|url\(\s*["']?(?!data:)([^"')\s]+)/g)) {
    const named = match[1] ?? match[2];
    const target = named.startsWith(ASSETS) ? path.join(root, named.slice(ASSETS.length)) : named.startsWith("/") || named.includes(":") ? undefined : path.resolve(path.dirname(file), named);
    if (target && !fs.existsSync(target)) report(file, lineOf(source, match.index), "missing-file", `asks for "${named}", and there is no such file`);
  }
}

process.stdout.write(JSON.stringify({ modules: scripts.length, stylesheets: stylesheets.length, findings, vendor }));
