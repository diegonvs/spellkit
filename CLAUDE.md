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

Later phases add build and test tasks.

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
