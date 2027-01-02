# orthokit: guide for Claude Code

## What this is

A Hunspell-compatible spellchecker for the browser:
Spellbook (Rust) → WebAssembly → TypeScript API in a Web Worker → editor plugins.
The full plan is in PLAN.md.

## Commands

- Install tools: `mise install` (versions in mise.toml and rust-toolchain.toml)
- Install npm dependencies: `mise run install`
- Lint: `mise run lint` (cargo fmt --check, clippy -D warnings, Biome). Type checking runs in `mise run test`, after the wasm build, because `bench/bench.ts` and core import the wasm package's generated types.
- Format: `mise run fmt`
- Download the pinned dictionaries and their license files into `.cache/dicts` (hash-checked, no-op when valid): `mise run fetch-dicts`
- Regenerate the committed files of `packages/dict-*` (package.json, index.js, index.d.ts, LICENSE, README.md) from `scripts/dicts.json`: `mise run dict-packages`. Copy the hash-verified .aff and .dic into them (not committed): `mise run build:dicts`; `mise run build` does it too.
- Build the wasm into `crates/orthokit-wasm/pkg`: `mise run build:wasm`
- Test (installs, fetches dictionaries, builds the wasm, runs `cargo test`, the Node smoke test, then `scripts/dict-packages.test.ts`, then typecheck and Vitest for `packages/core` and `packages/tiptap`, then typecheck and `node --test` for `apps/demo`): `mise run test`
- Build the wasm, then `packages/core/dist` with tsdown (the worker is its own entry, the .wasm is copied in), check the `new Worker(new URL(...))` and `new URL(..., import.meta.url)` patterns, then `packages/tiptap/dist`: `mise run build`
- Dev server of the demo site in `apps/demo` (builds the packages first): `mise run demo`
- Build the demo site into `apps/demo/dist`: `mise run build:demo`. `.github/workflows/pages.yml` deploys it to GitHub Pages on every push to main.
- Record `docs/demo.gif` again after the demo changes (needs ffmpeg): `mise run build:demo && mise exec -- node scripts/demo-gif.ts`
- Playwright e2e of the built packages and the demo site in Chromium, Firefox and WebKit: `packages/core`, then `packages/tiptap`, then `apps/demo` (builds first; arguments go to every run, so `mise run e2e -- --project=webkit` runs one browser): `mise run e2e`. Install the browsers once with `pnpm --filter @orthokit/core exec playwright install chromium webkit firefox` (add `--with-deps` on Linux). Firefox does not launch on the maintainer's Mac, so only CI runs it.
- Pack core and dict-pt-br, install the tarballs into fresh Vite 8, webpack 5 and Next.js 16 apps in a temp dir, and check a word in Chromium (dev and production; webpack production only): `mise run e2e:bundlers`. Needs `pnpm exec playwright install chromium`. The bundler versions are pinned in `scripts/e2e-bundlers.ts`.
- Pack the four published packages and check their files and package.json: `mise run check:packages`
- Record a user-visible change for the next release: `pnpm changeset`. Releases run in `.github/workflows/release.yml`, and a maintainer approves them on npm (see CONTRIBUTING.md). Never publish from a local machine.
- Fail when the gzipped .wasm is over budget: `mise run check-size`
- Measure size, build time, memory and latency, one JSON line: `mise run bench` (numbers in bench/README.md)
- Measure `@orthokit/core` in Chromium at 1x and 4x CPU, one JSON line, local only: `mise run -o interleave bench:browser 2>/dev/null` (numbers and method in bench/README.md)

Vitest for one package, after `mise run build:wasm` and `mise run fetch-dicts`: `pnpm --filter @orthokit/core run test`. `@orthokit/tiptap` needs neither (`pnpm --filter @orthokit/tiptap run test`). The browser tests are `mise run e2e`; for the tiptap page alone, after `mise run build`: `pnpm --filter @orthokit/tiptap run e2e -g TEXT` (bundles `e2e/page/app.ts` into `e2e/dist`, then runs Playwright).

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
