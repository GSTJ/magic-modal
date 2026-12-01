const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");

function dependencyFrom(manifest, ...dependencies) {
  return dependencies.reduce(
    (resolveFrom, dependency) => createRequire(resolveFrom.resolve(dependency)),
    createRequire(require.resolve(manifest)),
  );
}

function assertPatched(version, minimum) {
  const [major, minor, patch] = version.split(".").map(Number);
  const [minMajor, minMinor, minPatch] = minimum.split(".").map(Number);
  assert.ok(
    major > minMajor ||
      (major === minMajor && (minor > minMinor || (minor === minMinor && patch >= minPatch))),
    `Expected ${version} to be at least ${minimum}`,
  );
}

const spawnConsumers = [
  {
    name: "shx",
    minimum: "6.0.7",
    manifest: "../packages/modal/package.json",
    dependencies: ["shx/package.json", "shelljs", "execa"],
  },
  {
    name: "shadcn registry",
    minimum: "7.1.0",
    manifest: "../package.json",
    dependencies: ["shadcn", "@shadcn/registry", "execa"],
  },
];

for (const { name, minimum, manifest, dependencies } of spawnConsumers) {
  test(`${name} resolves a patched cross-spawn and preserves ordinary arguments`, () => {
    const fromExeca = dependencyFrom(manifest, ...dependencies);
    assertPatched(fromExeca("cross-spawn/package.json").version, minimum);
    const spawn = fromExeca("cross-spawn");
    const args = ["two words", "plain.txt"];
    const result = spawn.sync(
      process.execPath,
      ["-e", "process.stdout.write(JSON.stringify(process.argv.slice(1)))", "--", ...args],
      { encoding: "utf8", timeout: 5000 },
    );
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), args);
  });
}

for (const consumer of ["@expo/config", "@expo/fingerprint"]) {
  test(`${consumer} resolves a patched glob and honors brace ignores`, (t) => {
    const fromExpo = dependencyFrom(
      "../examples/kitchen-sink/package.json",
      "expo/package.json",
      `${consumer}/package.json`,
    );
    assertPatched(fromExpo("glob/package.json").version, "14.0.6");
    const { globSync } = fromExpo("glob");
    const cwd = mkdtempSync(join(tmpdir(), "modal-tooling-glob-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));

    for (const file of ["main.js", "main.test.js", "main.spec.js"]) {
      writeFileSync(join(cwd, file), "");
    }

    const options = { cwd, ignore: "*.{test,spec}.js" };
    assert.deepEqual(globSync("*.js", options), ["main.js"]);
    assert.deepEqual(globSync("*.js", { ...options, braceExpandMax: 1 }).sort(), [
      "main.js",
      "main.spec.js",
    ]);
  });
}
