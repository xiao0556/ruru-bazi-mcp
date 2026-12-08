import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import AdmZip from "adm-zip";
import { auditPublic, compiledFiles } from "./audit-public.mjs";
import { packageRoot } from "./sync-core.mjs";

const manifest = JSON.parse(readFileSync(join(packageRoot, "mcpb/manifest.json"), "utf8"));
const output = join(packageRoot, "dist", manifest.name + ".mcpb");
const staging = mkdtempSync(join(tmpdir(), "bazi-mcpb-"));
const runtime = join(staging, "runtime");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

try {
  auditPublic();
  mkdirSync(runtime);
  for (const file of ["package.json", "package-lock.json", "LICENSE"]) {
    copyFileSync(join(packageRoot, file), join(runtime, file));
  }
  copyFileSync(join(packageRoot, "mcpb/manifest.json"), join(runtime, "manifest.json"));
  const install = spawnSync(npm, ["ci", "--offline", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd: runtime, stdio: "inherit",
  });
  if (install.status !== 0) throw new Error("Unable to install locked desktop runtime offline", { cause: install.error });
  rmSync(join(runtime, "node_modules/.bin"), { recursive: true, force: true });
  rmSync(join(runtime, "node_modules/.package-lock.json"), { force: true });
  rmSync(join(runtime, "package-lock.json"));
  for (const file of compiledFiles) {
    const target = join(runtime, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(packageRoot, file), target);
  }
  chmodSync(join(runtime, manifest.server.entry_point), 0o755);
  const zip = new AdmZip();
  zip.addLocalFolder(runtime);
  zip.writeZip(output);

  const archive = new AdmZip(output);
  const names = archive.getEntries().map((entry) => entry.entryName);
  assert.equal(names.length, new Set(names).size);
  for (const name of names) {
    assert.match(name, /^(manifest\.json|LICENSE|package\.json|dist\/.*|node_modules\/.*)$/);
    assert(!name.split("/").includes(".."));
  }
  assert.deepEqual(JSON.parse(archive.readAsText("manifest.json")), manifest);
  assert(archive.getEntry(manifest.server.entry_point));
  assert(archive.test(), "ZIP CRC check failed");
  const unpacked = join(staging, "unpacked");
  archive.extractAllTo(unpacked);
  const initialize = {
    jsonrpc: "2.0", id: 1, method: "initialize",
    params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "bundle-check", version: "1" } },
  };
  const command = spawnSync(process.execPath, [resolve(unpacked, manifest.server.entry_point)], {
    cwd: unpacked, input: JSON.stringify(initialize) + "\n", encoding: "utf8", timeout: 10_000,
  });
  assert.equal(command.status, 0, command.stderr || String(command.error ?? ""));
  assert.equal(JSON.parse(command.stdout).result.serverInfo.name, manifest.name);
  console.log(`Desktop archive verified: ${names.length} entries and extracted stdio initialize`);
} catch (error) {
  rmSync(output, { force: true });
  throw error;
} finally {
  rmSync(staging, { recursive: true, force: true });
}
