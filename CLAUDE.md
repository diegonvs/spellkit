# orthokit: guide for Claude Code

## What this is

A Hunspell-compatible spellchecker for the browser:
Spellbook (Rust) → WebAssembly → TypeScript API in a Web Worker → editor plugins.
The full plan is in PLAN.md.

## Commands

- Install tools: `mise install` (versions in mise.toml and rust-toolchain.toml)
- Install npm dependencies: `mise run install`
- Lint: `mise run lint` (cargo fmt --check, clippy -D warnings, Biome)
- Format: `mise run fmt`
- Download the pinned dictionaries into `.cache/dicts` (hash-checked, no-op when valid): `mise run fetch-dicts`
- Build the wasm into `crates/orthokit-wasm/pkg`: `mise run build:wasm`
- Test (installs, fetches dictionaries, builds the wasm, runs `cargo test`, the Node smoke test, then typecheck and Vitest for `packages/core`): `mise run test`
- Build the wasm, then `packages/core/dist` with tsdown (the worker is its own entry, the .wasm is copied in), and check the `new Worker(new URL(...))` and `new URL(..., import.meta.url)` patterns: `mise run build`
- Playwright e2e of the built package in Chromium, Firefox and WebKit (builds first; `mise run e2e -- --project=webkit` runs one): `mise run e2e`. Install the browsers once with `pnpm --filter @orthokit/core exec playwright install chromium webkit firefox` (add `--with-deps` on Linux). Firefox does not launch on the maintainer's Mac, so only CI runs it.
- Fail when the gzipped .wasm is over budget: `mise run check-size`
- Measure size, build time, memory and latency, one JSON line: `mise run bench` (numbers in bench/README.md)
- Measure `@orthokit/core` in Chromium at 1x and 4x CPU, one JSON line, local only: `mise run -o interleave bench:browser 2>/dev/null` (numbers and method in bench/README.md)

Vitest for one package, after `mise run build:wasm` and `mise run fetch-dicts`: `pnpm --filter @orthokit/core run test`. The browser tests are `mise run e2e`.

## Rules

- Work on one phase of PLAN.md at a time. Do not start the next one until the current phase's "Done when" criterion passes.
- Write the test before the implementation and show it failing.
- Never edit .aff or .dic files in packages/dict-*.
- Do not copy Spellbook code into the repository. Use the crates.io crate at a pinned version.
- Calls into the wasm go through the worker. On the main thread, only in fallback mode.
- Tool versions live in mise.toml and rust-toolchain.toml. Never install tools globally.
- Budget: the gzipped .wasm must stay under 300 KB (value revisited after Phase 1).
- Ask for confirmation before adding any new dependency.
- Before saying you are done: run lint, Rust tests and TS tests, and show the output.

## Style

- Strict TypeScript, ESM only, no `any` in public APIs.
- Rust: no clippy warnings, `#![forbid(unsafe_code)]` in the wrapper.
- Small commits following Conventional Commits.
