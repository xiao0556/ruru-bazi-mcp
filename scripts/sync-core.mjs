import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const packageRoot = fileURLToPath(new URL("../", import.meta.url));
export const coreFiles = [
  "server/core/errors.ts",
  "server/modules/charting/calculation-core.ts",
  "server/modules/charting/equation-of-time.ts",
  "server/modules/charting/relations.ts",
  "shared/calculation.ts",
  "shared/chart-types.ts",
  "shared/luck-calendar-years.ts",
];
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function syncCore({ check, upstream }) {
  const destination = join(packageRoot, "src/core");
  const manifest = join(destination, "SHA256.json");
  if (!check && !upstream) throw new Error("Sync requires the source checkout; use --check in the standalone repository.");
  const expected = upstream
    ? Object.fromEntries(coreFiles.map((file) => [file, hash(readFileSync(join(upstream, file)))]))
    : JSON.parse(readFileSync(manifest, "utf8"));
  const serialized = JSON.stringify(expected, null, 2) + "\n";

  if (check && (JSON.stringify(Object.keys(expected)) !== JSON.stringify(coreFiles) ||
      readFileSync(manifest, "utf8") !== serialized)) {
    throw new Error("Core SHA256 manifest drift");
  }

  for (const file of coreFiles) {
    const target = join(destination, file);
    if (check) {
      if (hash(readFileSync(target)) !== expected[file]) throw new Error("Core SHA256 drift: " + file);
    } else {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, readFileSync(join(upstream, file)));
    }
  }

  if (!check) writeFileSync(manifest, serialized);
  const source = upstream ? "source checkout" : "standalone SHA256 manifest";
  console.log(`Core: ${coreFiles.length} files ${check ? "verified against" : "copied from"} ${source}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--check")) {
    throw new Error("Usage: node scripts/sync-core.mjs [--check]");
  }
  const checkout = fileURLToPath(new URL("../../../", import.meta.url));
  const upstream = existsSync(join(checkout, "packages/bazi-mcp/scripts/sync-core.mjs")) &&
    join(checkout, "packages/bazi-mcp") === join(packageRoot, ".")
    ? join(checkout, "src")
    : undefined;
  syncCore({ check: args[0] === "--check", upstream });
}
