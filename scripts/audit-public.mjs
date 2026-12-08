import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { pathToFileURL } from "node:url";
import { initSync, parse } from "es-module-lexer";
import { coreFiles, packageRoot } from "./sync-core.mjs";

export const publicFiles = [
  ".github/workflows/ci.yml", ".gitignore", "LICENSE", "SECURITY.md",
  "README.md", "README.zh-CN.md", "package.json", "package-lock.json", "package-identity.json",
  "tsconfig.json", "server.json", "smithery.yaml", "mcpb/manifest.json",
  "glama.json", "assets/logo-400.png",
  "skills/ruru-bazi/SKILL.md",
  "scripts/apply-identity.mjs", "scripts/audit-public.mjs", "scripts/build-mcpb.mjs",
  "scripts/clean-build.mjs", "scripts/sync-core.mjs",
  "src/cli.ts", "src/identity.ts", "src/output-schemas.ts", "src/solar-time.ts", "src/tools.ts",
  "checks/app-parity.mjs", "checks/identity-boundary.mjs", "checks/stdio.mjs",
  "src/core/SHA256.json",
  ...coreFiles.map((file) => "src/core/" + file),
];
export const compiledFiles = publicFiles.filter((file) => file.startsWith("src/") && file.endsWith(".ts"))
  .map((file) => file.replace(/^src\//, "dist/").replace(/\.ts$/, ".js"));
const allowed = new Set(publicFiles);
const logoFile = "assets/logo-400.png";
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const maxLogoBytes = 256 * 1024;
initSync();
// Bracketed literals keep the policy expressions themselves scannable.
const forbidden = [
  /(?:node:|better-)sqli[t]e|\bsqli[t]e3?\b|\b(?:SELECT\s+.+\s+FROM|CREATE\s+TABLE|INSERT\s+INTO)\b/i,
  /(?:\/app\/#admin|\/api\/(?:auth|login)|\/(?:conversation|profiles|authentication|deploy)\/)/i,
  /(?:system[_ -]?promp[t]|promptVersio[n]|personaInstructio[n]|analysisSessio[n]|userProfil[e]|\b(?:auth|login|admin)(?:\.js|\.ts|\.mjs))\b/i,
  /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:[A-Z0-9]+_)*(?:API_KEY|ACCESS_TOKEN|CLIENT_SECRET|PASSWORD)\s*[:=]|\b(?:sk-(?:proj-)?|gh[pousr]_)[\w-]{16,})/,
  /(?:process\.env|\.env\.(?:example|local|production)|\/\.\.\/src\/server|\/Users\/|\/data\/lumi)/,
  /你[是].{0,24}(?:心理|咨询|命理).{0,12}(?:顾问|咨询师|导师)|系统提示[词]|解读模[板]|用户档[案]|会话数据[库]/,
];

export function inventory(root, { allowBuildOutputs = false } = {}) {
  const names = [];
  function visit(relative) {
    for (const entry of readdirSync(join(root, relative), { withFileTypes: true })) {
      const path = posix.join(relative, entry.name);
      if (entry.isSymbolicLink()) throw new Error("Symlink in public source: " + path);
      if (allowBuildOutputs && !relative && entry.isDirectory() && ["node_modules", "dist", ".git"].includes(entry.name)) continue;
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) names.push(path);
      else throw new Error("Non-regular entry in public source: " + path);
    }
  }
  visit("");
  return names;
}

function auditImports(file, content, dependencies) {
  const [imports] = parse(content, file);
  if (/\b(?:require|createRequire|eval)\s*\(/.test(content)) throw new Error("Indirect import in " + file);
  for (const entry of imports) {
    if (entry.t === 3) continue; // import.meta
    const specifier = entry.n;
    if (!specifier) throw new Error("Indirect import in " + file);
    if (specifier.startsWith(".")) {
      const target = posix.normalize(posix.join(dirname(file), specifier)).replace(/\.js$/, ".ts");
      if (!allowed.has(target) || !target.startsWith("src/")) throw new Error("Import outside public source: " + file + " -> " + specifier);
    } else if (!specifier.startsWith("node:") &&
      !dependencies.includes(specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/"))) {
      throw new Error("Undeclared runtime import: " + file + " -> " + specifier);
    }
  }
}

export function auditPublic(root = packageRoot, options = { allowBuildOutputs: true }) {
  const found = new Set(inventory(root, options));
  for (const path of found) if (!allowed.has(path)) throw new Error("Unexpected public file: " + path);
  for (const path of allowed) if (!found.has(path)) throw new Error("Missing public file: " + path);

  const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const dependencies = Object.keys(packageJson.dependencies);
  for (const file of found) {
    const fullPath = join(root, file);
    const stat = lstatSync(fullPath);
    if (!stat.isFile()) throw new Error("Invalid public file: " + file);
    if (file === logoFile) {
      if (stat.size > maxLogoBytes) throw new Error("PNG exceeds size limit: " + file);
      if (!readFileSync(fullPath).subarray(0, pngSignature.length).equals(pngSignature)) {
        throw new Error("Invalid PNG signature: " + file);
      }
      continue;
    }
    const content = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(fullPath));
    if (content.includes("\0")) throw new Error("Binary content in " + file);

    if (forbidden.some((pattern) => pattern.test(content))) throw new Error("Private-content marker in " + file);

    if (file.startsWith("src/") && file.endsWith(".ts")) auditImports(file, content, dependencies);
  }
  console.log(`Public boundary: ${found.size} allowlisted files verified (${found.size - 1} UTF-8, 1 PNG)`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) auditPublic();
