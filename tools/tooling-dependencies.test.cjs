const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const { promisify } = require("node:util");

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
    minimum: "6.0.10",
    manifest: "../packages/modal/package.json",
    dependencies: ["shx/package.json", "shelljs", "execa"],
  },
  {
    name: "shadcn registry",
    minimum: "7.1.2",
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

const legacyGlobConsumers = [
  { name: "react-native", dependencies: ["react-native/package.json"] },
  {
    name: "test-exclude",
    dependencies: [
      "jest/package.json",
      "@jest/core/package.json",
      "@jest/reporters/package.json",
      "babel-plugin-istanbul/package.json",
      "test-exclude/package.json",
    ],
  },
];

for (const { name, dependencies } of legacyGlobConsumers) {
  test(`${name} resolves the glob 7 adapter over a patched glob`, async (t) => {
    const fromConsumer = dependencyFrom("../examples/kitchen-sink/package.json", ...dependencies);
    assert.equal(fromConsumer("glob/package.json").name, "@magic-modal/glob-compat");
    const fromAdapter = createRequire(fromConsumer.resolve("glob"));
    assertPatched(fromAdapter("glob/package.json").version, "14.0.6");

    const glob = fromConsumer("glob");
    const cwd = mkdtempSync(join(tmpdir(), "modal-tooling-{a,b}-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    for (const file of ["b.js", "a.js", "skip.log"]) {
      writeFileSync(join(cwd, file), "");
    }

    // GHSA-c6wh-w8c3-cv3g: an absolute ignore must survive braces in cwd.
    const options = { cwd, root: cwd, ignore: "/skip.log" };
    assert.deepEqual(glob.sync("*", options), ["a.js", "b.js"]);
    assert.deepEqual(await promisify(glob)("*", options), ["a.js", "b.js"]);
    assert.deepEqual(glob.sync("*.css", { cwd, nonull: true }), ["*.css"]);
    assert.equal(glob.hasMagic("*.{js,ts}"), true);
    assert.equal(glob.hasMagic("a{b,c}"), true);
    assert.equal(glob.hasMagic("plain.js"), false);
    // Babel's default interop, as used by Jest, must still reach the callable.
    assert.equal(glob.__esModule, undefined);
  });
}
