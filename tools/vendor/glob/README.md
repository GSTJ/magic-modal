Private CommonJS adapter for consumers of glob 7, which has no release that fixes GHSA-c6wh-w8c3-cv3g. Uses the patched glob 14 walker behind the glob 7 entrypoint: the callable `glob(pattern, options, cb)`, `glob.sync` and `glob.hasMagic`.

It keeps the glob 7 behaviour those consumers rely on: sorted results, `nonull`, and braces counting as magic. It has no `__esModule` flag, so Babel's `default` interop (Jest) still gets the callable. Consumers are Jest, React Native codegen, commitizen, rimraf 2/3 and test-exclude. Native and dependency cache keys include the vendored sources.
