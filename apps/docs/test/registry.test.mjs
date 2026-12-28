import assert from "node:assert/strict";
import test from "node:test";

import modal from "../../../packages/modal/package.json" with { type: "json" };
import registry from "../../../registry.json" with { type: "json" };

test("the registry installs the same major as the package it typechecks against", () => {
  const dialog = registry.items.find((item) => item.name === "magic-modal");
  const [major] = modal.version.split(".");
  assert.deepEqual(dialog.dependencies, [`${modal.name}@^${major}.0.0`]);
});
