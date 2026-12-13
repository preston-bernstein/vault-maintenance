// Dependency contract (core-logic pack). Core is pure logic in src/core. Edges do I/O: src/adapters (files, logging,
// AI providers, config) plus the two entry modules that wire them (src/run-pipeline.ts, src/cli.ts).
// Run it: `npx depcruise --config .dependency-cruiser.cjs src`. Each rule name is the pack rule id.
const CORE = "^src/core/";
const EDGE = "^src/(adapters/|cli\\.ts$|run-pipeline\\.ts$)";

// The core imports no package. It may use Node's path module, which touches no disk.
const CORE_ALLOWED_BUILTINS = "^(node:)?path$";

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "cl-core-no-io",
      comment: "The core imports no I/O, framework or SDK module.",
      severity: "error",
      from: { path: CORE },
      to: {
        dependencyTypesNot: ["local", "localmodule", "aliased", "aliased-subpath-import", "aliased-workspace"],
        pathNot: [CORE_ALLOWED_BUILTINS],
      },
    },
    {
      name: "cl-deps-inward",
      comment: "Dependencies point inward: edge to core, never back.",
      severity: "error",
      from: { path: CORE },
      to: { path: EDGE },
    },
    {
      name: "cl-no-cycles",
      comment: "No import cycles.",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^|/)(dist|build|coverage)/|\\.(test|spec)\\.[cm]?[jt]sx?$" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
  },
};
