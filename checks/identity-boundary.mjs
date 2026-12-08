import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { identityFiles } from "../scripts/apply-identity.mjs";
import { auditPublic, publicFiles } from "../scripts/audit-public.mjs";
import { packageRoot } from "../scripts/sync-core.mjs";

const node = (dir, args) => spawnSync(process.execPath, args, { cwd: dir, encoding: "utf8" });
function copyFixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "bazi-public-test-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  for (const file of publicFiles) {
    const path = join(dir, file);
    mkdirSync(dirname(path), { recursive: true });
    copyFileSync(join(packageRoot, file), path);
  }
  return dir;
}

test("live or portable core SHA256 and active naming checks", () => {
  for (const script of ["apply-identity", "sync-core"]) {
    const result = node(packageRoot, [`scripts/${script}.mjs`, "--check"]);
    assert.equal(result.status, 0, result.stderr);
  }
  auditPublic();
});

test("both identity presets round-trip exactly with no inactive repository metadata", (t) => {
  const dir = copyFixture(t);
  const definitionPath = join(dir, "package-identity.json");
  const { active, presets } = JSON.parse(readFileSync(definitionPath, "utf8"));
  const original = new Map(identityFiles.map((file) => [file, readFileSync(join(dir, file), "utf8")]));
  const other = Object.keys(presets).find((name) => name !== active);
  for (const preset of [other, active]) {
    const switchResult = node(dir, ["scripts/apply-identity.mjs", "--preset", preset]);
    assert.equal(switchResult.status, 0, switchResult.stderr);
    const check = node(dir, ["scripts/apply-identity.mjs", "--check"]);
    assert.equal(check.status, 0, check.stderr);
    const live = JSON.parse(readFileSync(definitionPath, "utf8"));
    assert.equal(live.active, preset);
    const npm = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const registry = JSON.parse(readFileSync(join(dir, "server.json"), "utf8"));
    const lock = JSON.parse(readFileSync(join(dir, "package-lock.json"), "utf8"));
    const manifest = JSON.parse(readFileSync(join(dir, "mcpb/manifest.json"), "utf8"));
    const glama = JSON.parse(readFileSync(join(dir, "glama.json"), "utf8"));
    assert.equal(npm.name, presets[preset].npmName);
    assert.equal(registry.name, presets[preset].registryName);
    assert.equal(npm.mcpName, registry.name);
    assert.equal(registry.packages[0].identifier, npm.name);
    assert.equal(registry.websiteUrl, npm.homepage);
    for (const version of [lock.version, lock.packages[""].version, registry.version, registry.packages[0].version, manifest.version]) {
      assert.equal(version, npm.version);
    }
    assert.deepEqual(glama.maintainers, [presets[preset].githubOwner]);
    const glamaUrl = "https://glama.ai/mcp/servers/" + presets[preset].repository;
    assert(readFileSync(join(dir, "README.md"), "utf8").includes(`(${glamaUrl}/badges/score.svg)](${glamaUrl})`));
    const inactive = preset === active ? other : active;
    for (const file of identityFiles) {
      const content = readFileSync(join(dir, file), "utf8");
      assert(!content.includes(presets[inactive].repository), file);
    }
  }
  for (const [file, expected] of original) assert.equal(readFileSync(join(dir, file), "utf8"), expected, file);
  writeFileSync(join(dir, "README.md"), readFileSync(join(dir, "README.md"), "utf8").replace("npx", "node"));
  assert.notEqual(node(dir, ["scripts/apply-identity.mjs", "--check"]).status, 0);
});

test("boundary guard rejects unlisted files, symlinks, imports and secret markers", (t) => {
  const dir = copyFixture(t);
  assert.doesNotThrow(() => auditPublic(dir, {}));
  const foreign = join(dir, "unlisted.txt");
  writeFileSync(foreign, "synthetic");
  assert.throws(() => auditPublic(dir, {}), /Unexpected public file/);
  rmSync(foreign);
  symlinkSync(join(dir, "README.md"), foreign);
  assert.throws(() => auditPublic(dir, {}), /Symlink/);
  rmSync(foreign);
  const runtime = join(dir, "src/tools.ts");
  writeFileSync(runtime, 'import sample from "../../confined-outside.js";\n');
  assert.throws(() => auditPublic(dir, {}), /Import outside public source/);
  writeFileSync(runtime, "// " + ["CLIENT", "SECRET"].join("_") + " = synthetic\n");
  assert.throws(() => auditPublic(dir, {}), /Private-content marker/);
});

test("only the allowlisted PNG can bypass UTF-8 checks", (t) => {
  const dir = copyFixture(t);
  const logo = join(dir, "assets/logo-400.png");
  const original = readFileSync(logo);
  writeFileSync(logo, "not a PNG");
  assert.throws(() => auditPublic(dir, {}), /Invalid PNG signature/);
  const oversized = Buffer.alloc(256 * 1024 + 1);
  original.copy(oversized);
  writeFileSync(logo, oversized);
  assert.throws(() => auditPublic(dir, {}), /PNG exceeds size limit/);
  writeFileSync(logo, original);
  writeFileSync(join(dir, "README.md"), original);
  assert.throws(() => auditPublic(dir, {}), /utf-8/i);
});

test("portable core check rejects content tampering", (t) => {
  const dir = copyFixture(t);
  const path = join(dir, "src/core/shared/luck-calendar-years.ts");
  writeFileSync(path, readFileSync(path, "utf8") + "\n// changed\n");
  const result = node(dir, ["scripts/sync-core.mjs", "--check"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Core SHA256 drift/);
});
