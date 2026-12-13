# Contributing

Thanks for your interest in vault-maintenance.

- **Setup:** See the [README](README.md) (Install and run, Develop). Run `npm install && npm run test` to confirm tests pass.
- **Code:** Lint with `npm run lint`, format with `npm run format`. Keep the existing structure: pipeline in `run-pipeline.ts`, providers in `ai-providers/`, etc. See [AGENTS.md](AGENTS.md) for the rules and gates, and the README for the code layout.
- **PRs:** Open a pull request. CI runs the format check, the build, the gates in `AGENTS.md`, and the tests. Please keep the test suite green and add tests for new behavior when relevant.
