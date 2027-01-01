# orthokit: resume note (2027-01-01)

This copy lives on the `handoff` branch so a session on another computer can read it (`git fetch origin handoff`, then `git show origin/handoff:handoff/resume.md`). The original checkpoint is in the first computer's `.git/pstack/resume`, which a fresh clone does not have. Delete the `handoff` branch once Phase 6 starts.

## Setting up another computer

1. Clone `diegonvs/spellkit` (the maintainer may have renamed it to `orthokit`; GitHub redirects).
2. Install mise (https://mise.run, the official installer; it writes only `~/.local/bin/mise`) and activate it in the shell, or call it by full path.
3. In the clone: `mise trust`, `mise install` (Node 26.15.1, pnpm 12.30.1, wasm-pack 0.15.2, Rust 1.100.1 from rust-toolchain.toml with the wasm32 target), then `mise run test`, which also downloads and hash-checks the dictionaries into `.cache/dicts`.
4. For browser tests: `pnpm --filter @orthokit/core exec playwright install chromium webkit firefox` (add `--with-deps` on Linux). Firefox did not launch on the first computer; it may work on this one.
5. The `poc/` folder (PoC harnesses, results, bundler prototype) and the shell quirks in "Gotchas" belong to the first computer. The converter for step 1 of "Next steps" is on this branch: [doc-xml-to-md.py](doc-xml-to-md.py).

## Intent

Build orthokit, a Hunspell-compatible spellchecker for web editors: Spellbook (Rust) compiled to wasm, a TypeScript API in a Web Worker, editor plugins and dictionary packages. The plan's source of truth is the Claude Doc "Project plan: Hunspell-compatible spellchecker in WebAssembly for web editors" at https://claude.ai/artifact/734wKpH9YM4VrRA22L4PjR (doc id `734wKpH9YM4VrRA22L4PjR`, prose body node `7036edf1-b45a`). PLAN.md in the repo is an export of it and may lag.

How the maintainer works (Diego, replies in Portuguese):
- One branch and one PR per phase against `main`; the maintainer reviews and merges. Never merge, never post comments or issues on GitHub on his behalf.
- CLAUDE.md (repo and global): ask before adding any dependency; tests first; no red commits; Conventional Commits ending with the two trailer lines used in every commit so far (`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and the `Claude-Session:` line).
- Runs in pstack poteto-mode: design before code (architect sketch, prototype when a run can settle a fork), delegate implementation to a `pstack:poteto-agent` subagent on sonnet in its own worktree, then review the diff, rerun every check yourself, and read the CI logs before reporting.
- Plan doc edits: the maintainer's decisions go in as plain edits; your own proposals go in as suggestions.

## Progress (all merged into main)

| PR | What |
| --- | --- |
| #1 | Phase 0: mise, Cargo and pnpm workspaces, Biome, CI lint |
| #2 | Phase 1: `crates/orthokit-wasm` (Checker with fixed-seed hasher and the suggestion filter), wasm-pack build, quality set (top-3 86.7%), bench/ |
| #3 | Phase 2: `@orthokit/core` (tokenizer, skip rules, SET-aware loading, Engine, RPC to a module Worker, createSpellchecker), Playwright e2e in 3 engines, browser bench |
| #4 | Phase 3: generated `@orthokit/dict-pt-br` and `dict-pt-pt`, bundler e2e (Vite 8 dev/build, webpack 5) |
| #5 | Type check of scripts/ and bench/ in `mise run test`; pt-PT declares `SEE LICENSE IN LICENSE` |
| #6 | Phase 5: `@orthokit/tiptap` (ProseMirror plugin state, stale-answer rejection, commands, context menu) |
| #7 | docs/decisions/0001 and 0002, docs/upstream/spellbook-rep-suggestions.md |

Phase 4 (CodeMirror) is deliberately after v0.1. In the plan doc, the boxes of Phases 0, 1, 2, 3 and 5 are ticked, except the Phase 1 item "Filter suggest results... Report it upstream": the filter shipped, the upstream issue is drafted but not posted.

## Current state

- `main` at a723915, clean, no other worktrees or branches, no agents running.
- Local-only (gitignored, this machine only): `poc/` with the PoC harnesses, results and the bundler prototype; `.cache/dicts` (re-fetched by `mise run fetch-dicts`).

## Next steps

1. Refresh PLAN.md from the doc (Phase 5 boxes are ticked in the doc, not in the repo file). Read the doc body in full (the tool saves the large result as a JSON file), convert it with the local script [doc-xml-to-md.py](doc-xml-to-md.py) (on the first computer also at `poc/tools/`) (`python3 -I doc-xml-to-md.py <saved-result.json> > PLAN.md`), run `mise run fmt`, commit PLAN.md alone inside the Phase 6 PR. The Docs export tool only returns base64, so do not try to retype it.
2. Phase 6 (demo and docs), per the plan: `apps/demo` Vite site on GitHub Pages with two tabs (plain textarea, Tiptap) and a pt-BR / pt-PT / en-US switcher (en-US from wooorm's `dictionary-en` files served by URL, as the README explains); README with a GIF, a compatibility table and a per-bundler guide (Vite, webpack, Next.js). Done when the demo is live on GitHub Pages and the README takes someone from zero to a checked word in under 5 minutes. Sketch the demo first. Turning on GitHub Pages is a repository setting: ask the maintainer.
3. Phase 7 (release 0.1): Changesets, npm publishing with provenance from CI, drop `"private": true`, CONTRIBUTING.md, issue templates. Publishing is irreversible: stop and ask before any publish.

## Open follow-ups (not blocking Phase 6)

- Tiptap plugin: paste, IME and Shift+F10 untested; menu not clamped to the viewport; English menu labels; no `onError` option (failed checks go to `console.error`).
- `packages/tiptap/e2e/server.ts` and `tsdown.e2e.config.ts` are excluded from type checking (written before @types/node existed); they can be included now.
- bench/README.md cites `poc/results/*.json` for PoC comparison numbers; those files exist only on this machine.
- Maintainer actions whose status is unknown: rename the GitHub repo to `diegonvs/orthokit`, install the Renovate app, post the Spellbook issue from docs/upstream.

## Gotchas

- mise is at `~/.local/bin/mise` and is not on PATH in the agent shell. In worktrees, set `MISE_TRUSTED_CONFIG_PATHS=<worktree>` instead of `mise trust`.
- This shell wraps `cat`, `grep`, `head` and `curl`; use `/bin/cat`, `/usr/bin/grep`, `/usr/bin/head`, `/usr/bin/curl`.
- pnpm 12 enforces a minimum release age. Never add `minimumReleaseAgeExclude`; pick the newest version it accepts (tsdown is pinned to 0.23.10 for this reason).
- After a rebase that touches pnpm-lock.yaml, `pnpm install --frozen-lockfile` can fail even without a text conflict; `pnpm install --fix-lockfile` repairs it.
- Firefox does not launch on this Mac; run Playwright locally with `--project=chromium --project=webkit` and rely on CI for Firefox.
- Vite 5 to 7 dev servers need `optimizeDeps.exclude` for the packages (documented in README); Vite 8 and webpack 5 need nothing.
- Worktree convention: `~/code/spellkit-<name>` on a branch from `origin/main`; remove it after merge.
- Useful commands: `mise run lint`, `mise run test`, `mise run build`, `mise run e2e -- --project=chromium --project=webkit`, `mise run e2e:bundlers`, `mise run bench`, `mise run bench:browser`.

## Key files

PLAN.md, CLAUDE.md, mise.toml, .github/workflows/ci.yml, scripts/dicts.json, crates/orthokit-wasm/src/lib.rs, packages/core/src/, packages/tiptap/src/, docs/decisions/, docs/upstream/spellbook-rep-suggestions.md, bench/README.md.
