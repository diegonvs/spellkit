# Project plan: Hunspell-compatible spellchecker in WebAssembly for web editors

## Overview

The project brings [Spellbook](https://github.com/helix-editor/spellbook), a Rust spellchecker that reads Hunspell dictionaries, to the browser through WebAssembly. It ships as a small TypeScript API, with ready-made plugins for CodeMirror 6 and Tiptap and with pt-BR and pt-PT dictionaries packaged.

- **Name:** `orthokit`. The npm org `orthokit` exists, so packages publish as `@orthokit/*`. The unscoped `spellkit` on npm is an unrelated library.
- **Audience:** people building web editors (rich text, code, Markdown, canvas) who need spellchecking they can control from JavaScript.
- **Problem:** the browser’s built-in spellchecker is not reachable from JS. There is no way to get the list of errors, the suggestions or a programmatic personal dictionary. Results differ between browsers, and it does not work on canvas.
- **Edge:** full Hunspell morphology, compounds included, which Portuguese needs. Everything runs in a Web Worker, with several languages at once and a personal dictionary.
- **Prior art:** nspell (pure JS) and Hunspell compiled to wasm with Emscripten, such as hunspell-asm. The README should say why Spellbook, with the Phase 1 numbers: `.wasm` size, memory, and one MPL-2.0 dependency instead of Hunspell’s MPL/GPL/LGPL tri-license.

**Goals for v0.1**

1. `check` and `suggest` for pt-BR, pt-PT and en-US.
1. All checking off the main thread.
1. A Tiptap plugin. The CodeMirror 6 plugin (Phase 4) ships after v0.1.
1. A public demo on GitHub Pages and packages on npm.

**Out of scope for v0.1**

- Grammar checking.
- Phonetic suggestions: Spellbook [does not implement them](https://docs.rs/crate/spellbook/latest).
- Languages written without spaces between words (Chinese, Japanese, Thai).
- Node as a primary target: it works, but it will not be optimized in this version.
- Pre-1990-Agreement pt-PT spelling: the Natura dictionary flags all 18 tested words (`acção`, `óptimo`, `direcção` and others). Its `.dic` records each old form as `PREAO90=`, so a pre-Agreement variant could be generated later.

## Architecture

The project has three layers: plugins on the page, the TypeScript API, and a Web Worker that holds the wasm and the dictionaries. The page never calls the wasm directly.

_Diagram: architecture · main thread, Web Worker and dictionaries_

Plugins and apps use only the `@orthokit/core` API, which sends the text to the worker. The worker tokenizes it and checks each word. There, the Rust wrapper queries Spellbook with the dictionaries loaded via fetch.

## Monorepo layout

The repository is a monorepo with two workspaces: a Cargo workspace for the Rust side and a pnpm workspace for the npm packages. Spellbook comes in as a crates.io dependency at a pinned version. Its code is never copied into the repository, which keeps the MPL license boundary clear.

```text
orthokit/
├── Cargo.toml                # Rust workspace
├── rust-toolchain.toml       # pinned Rust version
├── mise.toml                 # tool versions and tasks (mise run …)
├── biome.json                # TS lint and format
├── renovate.json             # dependency updates
├── package.json              # pnpm workspace root
├── pnpm-workspace.yaml
├── CLAUDE.md                 # rules for Claude Code (own section below)
├── PLAN.md                   # this plan, exported as Markdown
├── LICENSE                   # MIT
├── NOTICE                    # third-party attributions
├── crates/
│   └── orthokit-wasm/        # Rust wrapper + wasm-bindgen over spellbook
│       ├── Cargo.toml
│       ├── src/lib.rs
│       └── tests/
├── packages/
│   ├── core/                 # @orthokit/core: TS API, worker, RPC, tokenizer
│   │   ├── src/
│   │   │   ├── index.ts      # createSpellchecker()
│   │   │   ├── worker.ts     # loads the wasm and the dictionaries
│   │   │   ├── rpc.ts        # postMessage protocol with an id per call
│   │   │   ├── tokenize.ts   # Intl.Segmenter + hyphen and apostrophe rules
│   │   │   ├── skip.ts       # URLs, emails, numbers, camelCase
│   │   │   └── wasm/         # wasm-bindgen output (generated, not in git)
│   │   └── test/
│   ├── dict-pt-br/           # @orthokit/dict-pt-br: unmodified VERO .aff/.dic
│   ├── dict-pt-pt/           # @orthokit/dict-pt-pt: unmodified Natura .aff/.dic
│   ├── codemirror/           # @orthokit/codemirror
│   └── tiptap/               # @orthokit/tiptap (ProseMirror plugin underneath)
├── apps/
│   └── demo/                 # Vite site published on GitHub Pages
├── bench/                    # comparison against nspell
└── scripts/
    └── fetch-dicts.ts        # downloads pinned dictionary versions and checks the hash
```

If something in Spellbook itself needs fixing, fork it, point to the fork with `[patch.crates-io]` and open a PR upstream. The fix should not live inside this repository.

## Tooling

Decided on 2026-12-19, before Phase 0.

| Need                    | Choice                                                                                                                                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tool versions and tasks | mise: `mise.toml` pins Node 26, pnpm 12 and wasm-pack 0.15.2 and reads `rust-toolchain.toml`. `mise run build`, `test`, `lint` and `bench` work the same locally and in CI (`jdx/mise-action`). |
| wasm build              | wasm-pack 0.15.2, `--target web`, with wasm-opt flags in the crate’s `Cargo.toml` metadata                                                                                                      |
| TS packages             | tsdown, ESM only (tsup’s README says it is no longer maintained)                                                                                                                                |
| Lint and format         | Biome for TS; `cargo fmt` and `clippy` for Rust                                                                                                                                                 |
| Tests                   | Vitest, Playwright, `cargo test`, `wasm-pack test`                                                                                                                                              |
| Node                    | Develop on 26; `engines` allows 22 and up; CI runs 22 and 26                                                                                                                                    |
| Releases                | Changesets, npm publish with `--provenance` from CI                                                                                                                                             |
| Dependency updates      | Renovate (npm, Cargo, GitHub Actions, `mise.toml`)                                                                                                                                              |
| Workflow                | One branch and one PR per phase against `main`; the maintainer merges                                                                                                                           |

Bazel was considered and rejected. The graph is one crate and about five packages, and Bazel’s hermetic toolchains would replace wasm-pack.

## Public API

The API has two layers: a thin Rust wrapper over Spellbook, exported with wasm-bindgen, and the TypeScript API that users call. Every TS method is async, because the work happens in the worker.

**Rust layer (`crates/orthokit-wasm`)**

The wrapper mirrors the [`spellbook::Dictionary`](https://docs.rs/spellbook/latest/spellbook/struct.Dictionary.html)[ API](https://docs.rs/spellbook/latest/spellbook/struct.Dictionary.html). It has `new(aff, dic)`, which returns a `Result`; `check(word) -> bool`; `suggest(word, &mut Vec<String>)`, which clears and fills the vector; and `add(input)`, which parses its input as a `.dic` line.

```rust
#[wasm_bindgen]
pub struct Speller { dict: spellbook::Dictionary }

#[wasm_bindgen]
impl Speller {
    #[wasm_bindgen(constructor)]
    pub fn new(aff: &str, dic: &str) -> Result<Speller, JsError>;
    pub fn check(&self, word: &str) -> bool;
    pub fn suggest(&self, word: &str, limit: usize) -> Vec<String>;
    /// Escapes '/' before calling Dictionary::add, which reads .dic syntax
    pub fn add_word(&mut self, word: &str) -> Result<(), JsError>;
}
```

**TypeScript layer (`@orthokit/core`)**

```ts
import { createSpellchecker } from "@orthokit/core";
import ptBR from "@orthokit/dict-pt-br"; // { lang: 'pt-BR', aff: URL, dic: URL }

const speller = await createSpellchecker({
	dictionaries: [ptBR],
	worker: true, // default
	personal: ["Kubernetes", "Tiptap"],
});

await speller.check("ortografia"); // true
await speller.suggest("ortogafia"); // ['ortografia', ...]
await speller.checkText("Um texto com erors"); // [{ word: 'erors', start: 13, end: 18, lang: 'pt-BR' }]
await speller.addWord("lisboeta");
speller.dispose();
```

```ts
export interface Misspelling {
	word: string;
	start: number;
	end: number;
	lang: string;
}

export interface Spellchecker {
	ready: Promise<void>; // resolves when every dictionary is built
	check(word: string, lang?: string): Promise<boolean>;
	suggest(
		word: string,
		opts?: { lang?: string; limit?: number },
	): Promise<string[]>;
	checkText(
		text: string,
		opts?: { lang?: string; skip?: SkipRule[] },
	): Promise<Misspelling[]>;
	addWord(word: string): Promise<void>; // added to every loaded dictionary
	ignore(word: string): Promise<void>; // session only, not added to the dictionary
	exportPersonal(): Promise<string[]>; // persistence is up to the app
	dispose(): void;
}
```

`checkText` offsets are UTF-16 indices, the same as `String.prototype.slice`. That saves the editor plugins from converting positions.

With several dictionaries loaded and no `lang`, a word counts as correct when any loaded dictionary accepts it, and `suggest` uses the first dictionary in `dictionaries`.

Calls made before `ready` resolves wait for it, so plugins draw no underlines until the dictionaries are built (about 140 ms for pt-BR in the PoC, plus the 1.38 MB gzipped download).

## Technical decisions

The wasm does only what Spellbook does well: check and suggest. Tokenization, skip rules and editor integration live in TypeScript, where they are easier to test and tune.

| Topic                   | Choice                                                                                                                                                    | Why                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bindings                | `wasm-pack` 0.15.2, `--target web`; `wasm-opt = ['-O3']` in `[package.metadata.wasm-pack.profile.release]`                                                | Both are still maintained after the rustwasm org was retired: wasm-bindgen [moved to its own organization](https://blog.rust-lang.org/inside-rust/2025/07/21/sunsetting-the-rustwasm-github-org) and [wasm-pack now lives at github.com/wasm-bindgen/wasm-pack](https://github.com/wasm-bindgen/wasm-pack).                                              |
| Bindgen version         | `wasm-bindgen = "=0.2.130"` in Cargo.toml; wasm-pack downloads the CLI it needs                                                                           | Mismatched versions break the build. Renovate bumps the crate; check the wasm-pack build after each bump.                                                                                                                                                                                                                                                |
| Execution               | Web Worker by default, RPC over `postMessage` with an id per call                                                                                         | Loading and querying dictionaries must never block typing. A main-thread fallback exists for tests.                                                                                                                                                                                                                                                      |
| Tokenization            | In TS inside the worker, with `Intl.Segmenter` (`granularity: 'word'`, `isWordLike`)                                                                      | Spellbook’s `check` [does not tokenize running text](https://docs.rs/spellbook/latest/spellbook/struct.Dictionary.html).                                                                                                                                                                                                                                 |
| Hyphens and apostrophes | Join the segments into one token (`guarda-chuva`, `dá-lo`, `d'água`) and send it whole; Spellbook’s check already applies the dictionary’s BREAK patterns | In Portuguese, hyphens and clitics are part of the word. Intl.Segmenter splits at hyphens, and Spellbook’s docs say check respects BREAK patterns (light-weight-like is correct in en_US).                                                                                                                                                               |
| Normalization           | `String.prototype.normalize('NFC')` on each token, before checking. Offsets always point into the original text                                           | Combining accents (NFD) pasted from elsewhere would be false errors. Normalizing the whole text first would shift the offsets, because NFC changes the string’s length.                                                                                                                                                                                  |
| Default skips           | Ignore URLs, emails, numbers, `camelCase`, `snake_case` and inline code; all-caps acronyms optional                                                       | Less noise in technical writing.                                                                                                                                                                                                                                                                                                                         |
| Dictionary encoding     | Read the `SET` directive in the `.aff` and decode with `TextDecoder`                                                                                      | Some dictionaries ship as ISO-8859-1. The files stay unmodified.                                                                                                                                                                                                                                                                                         |
| JS ↔ wasm calls         | One `check` call per word, inside the worker                                                                                                              | Spellbook checks a word in about 50 ns to a few µs ([docs.rs](https://docs.rs/spellbook/latest/spellbook/struct.Dictionary.html)), and each word is copied into wasm either way. Add `check_batch` only if a benchmark shows the crossing matters. The PoC measured 33 to 36 ns of extra cost per word for per-word calls, well under 1 ms per viewport. |
| Checking in editors     | Only changed ranges, 200 ms debounce, viewport first                                                                                                      | Long documents stay fluid.                                                                                                                                                                                                                                                                                                                               |
| Suggestions             | Computed in the worker while it is idle, for misspellings in the viewport, and cached per word                                                            | PoC (Chromium, pt-BR): p95 24 ms for real typos, but up to 206 ms for long garbled words. Precomputing makes the menu open instantly.                                                                                                                                                                                                                    |
| Memory                  | One shared worker per page, dictionaries loaded on demand                                                                                                 | Each dictionary takes megabytes. `SharedWorker` is left for v0.2.                                                                                                                                                                                                                                                                                        |
| Dictionary delivery     | Brotli and `Cache-Control: immutable` for .aff, .dic and .wasm; fetch the .wasm in parallel with the dictionaries                                         | PoC (Chromium, pt-BR, speed build): first visit 1.2 s at 10 Mbps and 5.5 s at 2 Mbps, almost all of it the 1.07 MB brotli .dic; 70 ms from the HTTP cache. Brotli is about 19% smaller than gzip here, and fetching the .wasm after the dictionaries cost 0.5 s at 2 Mbps.                                                                               |
| Binary size             | `opt-level = 3`, `lto = true`, `codegen-units = 1`, `panic = "abort"`, `wasm-opt -O3`                                                                     | Measured in the PoC (pt-BR, Node, Apple M5): 114 KB gzipped against 75 KB for `opt-level = "z"`, but the dictionary loads 2.7× faster (35 vs 94 ms) and `suggest` runs 2× faster. Still under the 300 KB gzipped budget.                                                                                                                                 |
| Personal dictionary     | In memory, exportable with `exportPersonal()`                                                                                                             | Each app decides where to store it (localStorage, IndexedDB, a server). Removing a word is out of scope for v0.1: Spellbook cannot undo add(), so removal means rebuilding the Dictionary, which takes tens to hundreds of ms per docs.rs.                                                                                                               |
| Built-in spellchecker   | Plugins set `spellcheck="false"` on the editable element                                                                                                  | Avoids double underlines.                                                                                                                                                                                                                                                                                                                                |

## Roadmap by phase

There are seven phases up to v0.1 (Phase 4 ships after it), each with an acceptance criterion that must pass before the next one starts. Phases 1 and 2 carry the most technical risk: their measurements may change decisions in the table above.

### Phase 0: Foundation

- [x] Monorepo with Cargo and pnpm workspaces, `rust-toolchain.toml`, mise.toml (tool versions and tasks), strict TypeScript and ESM
- [x] Lint and formatting: `cargo fmt`, `clippy` and Biome
- [x] `LICENSE` (MIT), `NOTICE`, `CLAUDE.md` and `PLAN.md`
- [x] Minimal CI running lint on both sides

**Done when:** `mise run lint` passes locally and in CI.

### Phase 1: wasm core

The PoC in `poc/` already has the wrapper, the build and three `run.sh` benchmarks that measure size, load time, memory and latency. Phase 1 promotes it into `crates/orthokit-wasm` and `bench/` instead of rewriting it.

- [x] `orthokit-wasm` crate with `Speller` (`new`, `check`, `suggest`, `add_word`)
- [x] Build each `Dictionary` with `new_with_hasher` and a fixed seed: the default foldhash `RandomState` reorders equal-score suggestions on every load
- [ ] Filter `suggest` results in the wrapper: drop a suggestion when any space-separated part is empty or fails `check`, and let the quality set decide where multi-word suggestions rank (com certeza and de repente are correct). Spellbook 0.4.2 never checks the part after the last space, so VERO’s `REP a a_` rules yield `o rtogafia`. Report it upstream with that repro and a fix that checks the last part, as Hunspell’s replchars does (suggestmgr.cxx). The fix also re-enables the ngram fallback that the junk splits suppress: top 3 rises from 86.7% to 88.3%, but native suggest p95 rises from 17 to 115 ms.
- [x] `mise run build:wasm`: wasm-pack 0.15.2, with the wasm-opt flags in the crate's Cargo.toml metadata
- [x] Rust tests with a pt-BR golden set (correct words, misspelled words and expected suggestions)
- [x] Suggestion quality set: about 100 common pt-BR misspellings with the expected correction, scored as top-1 and top-3 hit rate on every build
- [x] Smoke test in Node loading the generated `.wasm`
- [x] Measure and record: `.wasm` size (raw and gzipped), time to build the pt-BR dictionary, memory used

**Done when:** `check('ortografia') === true`, `check('ortogafia') === false` and the suggestions for `ortogafia` include `ortografia`, all through wasm. At least 80% of the quality set has the expected correction in the top 3 after filtering (PoC quality set of 120 typos: 86.7% filtered, 85.0% on the held-out half; Hunspell on the same files: 89.2%). Measurements go in `bench/README.md`.

### Phase 2: `@orthokit/core`

- [x] `createSpellchecker()` with worker and RPC, plus a main-thread fallback
- [x] Tokenizer and skip rules, with table-driven tests (hyphens, clitics, apostrophes, URLs, emoji, NFC/NFD)
- [x] `checkText` with UTF-16 offsets
- [x] Dictionary loading from a URL, `ArrayBuffer` or string, honoring the `.aff`’s `SET`
- [x] Browser tests with Playwright in Chromium, Firefox and WebKit

**Done when:** tests pass in all three engines and checking 10,000 words causes no long task on the main thread (measured in Playwright). The same run with Chromium CPU throttling at 4× keeps a paragraph check under 16 ms and suggest p95 under 100 ms. The PoC meets this only with the speed build (suggest p95 52 ms at 4×, 114 ms with the size build). Firefox did not launch on the PoC machine, so its first numbers come from CI.

### Phase 3: Dictionary packages

- [x] `scripts/fetch-dicts.ts` downloads pinned versions and verifies SHA-256
- [x] `@orthokit/dict-pt-br` and `@orthokit/dict-pt-pt`, each with its original `LICENSE` and a provenance `README`
- [x] en-US is not packaged: the README shows how to load the files of wooorm’s `dictionary-en`
- [x] Default export `{ lang, aff, dic }` with URLs that work in Vite and webpack 5

**Done when:** an empty Vite app installs core + dict-pt-br and checks a word with no extra configuration.

### Phase 4: CodeMirror 6 plugin (after v0.1)

- [ ] Extension with a `ViewPlugin` and underline decorations, checking only visible and changed ranges
- [ ] Right-click suggestions menu, plus “Add to dictionary” and “Ignore” actions
- [ ] Option to check only comments and strings in code mode, using the syntax tree

**Done when:** the demo edits a 50,000-word document without typing lag.

### Phase 5: Tiptap plugin

- [x] Tiptap extension over a ProseMirror plugin with a `DecorationSet`, remapped on every transaction
- [x] `setSpellcheckLanguage`, `addToDictionary` and `ignoreWord` commands
- [x] Per-node language, read from the `lang` attribute

**Done when:** suggestions applied from the menu go into the undo history and decorations do not “jump” when typing mid-paragraph.

### Phase 6: Demo and docs

- [x] Site in `apps/demo` with two tabs (plain textarea, Tiptap) and a pt-BR, pt-PT and en-US switcher
- [x] README with a GIF, a compatibility table and a per-bundler guide (Vite, webpack, Next.js)

**Done when:** the demo is live on GitHub Pages and the README takes someone from zero to a checked word in under 5 minutes.

### Phase 7: Release 0.1

- [ ] Changesets, npm publishing with provenance from CI
- [ ] `CONTRIBUTING.md`, issue templates and the first issues labeled “good first issue”
- [ ] Announcement (see Launch)

**Done when:** `npm install @orthokit/core @orthokit/dict-pt-br` works in a fresh project.

**After v0.1:** the CodeMirror 6 plugin (Phase 4), `SharedWorker`, adapters for Lexical, Slate and Monaco, automatic per-paragraph language detection and optional IndexedDB persistence.

## Testing and quality

Hunspell conformance is Spellbook’s job: it already passes [almost all of the Hunspell test corpus used by Nuspell](https://docs.rs/crate/spellbook/latest). This project’s tests cover what it owns: the wasm bridge, Portuguese tokenization, the worker and the plugins.

| Layer       | Tool                                   | What to test                                                                                                                                                                                         |
| ----------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rust        | `cargo test`                           | pt-BR and pt-PT golden set: correct words, misspellings, hyphenated compounds and expected suggestions. An invalid `.aff` surfaces as a readable `JsError`.                                          |
| wasm        | `wasm-bindgen-test`                    | `check` and `suggest` inside a real wasm runtime.                                                                                                                                                    |
| TypeScript  | Vitest                                 | Tokenizer and skip rules as table-driven tests; RPC against a mocked worker; UTF-16 offsets with emoji and accents.                                                                                  |
| Browser     | Playwright (Chromium, Firefox, WebKit) | Real worker, dictionaries loaded by URL, no long tasks.                                                                                                                                              |
| Plugins     | Playwright + snapshots                 | Decoration positions after typing, pasting and undoing; the suggestions menu.                                                                                                                        |
| Performance | `bench/` (Node and browser)            | Dictionary load time, words per second for `check`, p50/p95 latency for `suggest`, against nspell on en-US. In pt-BR, record that nspell 2.1.5 does not finish loading VERO (over 120 s in the PoC). |

Portuguese cases that must be in the golden set from Phase 1:

- Hyphenated words and clitics: `guarda-chuva`, `dar-lhe`, `fazia-se`, `dá-lo`
- Differences between variants, with words only one dictionary accepts: `casa-de-banho` (pt-PT only) and `contato` (pt-BR only). pt-BR VERO also accepts `facto`, `registo` and `contacto`, so those pairs do not tell the variants apart.
- 1990 Orthographic Agreement: `dict-pt-pt` uses Natura’s post-Agreement dictionary, so `ação` is correct and the pre-Agreement `acção` is flagged
- Sentence-initial capitals and proper nouns: `Lisboa`, `São Paulo`
- NFD text pasted from PDFs
- Suggestions: `ortogafia` gives `ortografia`, and no suggestion has a part that fails `check`

Performance numbers are for tracking regressions, not for marketing. Record the machine and browser with every measurement.

## CI/CD and publishing

Everything runs in GitHub Actions. No package is ever published from a local machine.

1. **lint:** `cargo fmt --check`, `cargo clippy -D warnings`, Biome
1. **test-rust:** `cargo test` and `wasm-pack test --node`
1. **build-wasm:** builds the `.wasm` and uploads it as a job artifact; fails if the gzipped size goes over budget
1. **test-ts:** Vitest across all packages, using the artifact from step 3
1. **e2e:** Playwright in all three engines against the demo
1. **release** (on `main` only): Changesets opens the version PR; merging it publishes to npm with `--provenance`
1. **pages:** builds the demo and deploys it to GitHub Pages

Details that save headaches:

- Pin tool versions in `mise.toml` and Rust in `rust-toolchain.toml`; CI installs them with `jdx/mise-action`.
- Cache `~/.cargo`, `target/` and the pnpm store.
- Turn on Renovate for Rust, npm, GitHub Actions and mise.toml, with Spellbook on manual review while it is in alpha.

## Licenses and NOTICE

The project’s own code is MIT. Spellbook (MPL-2.0) and the dictionaries keep their own licenses, and each dictionary lives in a separate package. This is not legal advice.

| Component                                                                         | License                                                                                                                             | What to do                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rust wrapper, TS API, plugins, demo                                               | MIT                                                                                                                                 | Nothing beyond the copyright notice.                                                                                                                                                                                        |
| [Spellbook](https://github.com/helix-editor/spellbook), compiled into the `.wasm` | MPL-2.0                                                                                                                             | Keep the notice in `NOTICE` and state the version and a link to its source. Changes to its files stay MPL-2.0 (send them upstream as PRs).                                                                                  |
| wasm-bindgen (generated glue code)                                                | MIT or Apache-2.0                                                                                                                   | Nothing beyond the notice.                                                                                                                                                                                                  |
| `dict-pt-br` (VERO, LibreOffice community)                                        | [LGPL-3 and MPL](https://cdn.jsdelivr.net/npm/dictionary-pt@4.0.0/license)                                                          | Ship the files unmodified, with the original `LICENSE`. Check in the downloaded version’s license file whether the MPL is 1.1 or 2.0.                                                                                       |
| `dict-pt-pt` (Natura, University of Minho)                                        | [GPL-2+, LGPL-2.1+ or MPL-1.1](https://metadata.ftp-master.debian.org/changelogs/main/i/ispell.pt/stable_copyright), at your choice | Ship the upstream `LICENSE` unmodified and declare `SEE LICENSE IN LICENSE`. The file lists the three licenses “by this order” without saying they are alternatives, so the package does not pick one (decided 2026-12-20). |
| `dict-en-us`                                                                      | Whatever the chosen dictionary uses                                                                                                 | Not packaged: the README points to wooorm’s `dictionary-en`, which keeps its own license.                                                                                                                                   |

`NOTICE` template for the repository root and the `@orthokit/core` package:

```text
orthokit
Copyright (c) 2026 <your name>
Licensed under the MIT License (see LICENSE).

This package includes, compiled into orthokit_wasm_bg.wasm:

  spellbook <version>
  Copyright (c) the Spellbook authors
  Mozilla Public License 2.0
  Source code: https://github.com/helix-editor/spellbook/tree/<tag>

Dictionaries are distributed in separate packages
(@orthokit/dict-*), each under its own license.
```

If Portuguese needs extra technical terms, use an extra word list in the core package, loaded through `addWord`. The original `.aff` and `.dic` files are never edited.

## Risks and mitigation

The biggest risk is load time and memory for the pt-BR dictionary inside the wasm. Phase 1 exists to measure this before any UI work.

| Risk                                                                                            | Effect                                                  | Mitigation                                                                                                                   |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Slow dictionary load or high memory                                                             | Delay before the first check, heavy tabs                | Measure in Phase 1; load on demand; one worker per page; long HTTP caching for `.aff`/`.dic`.                                |
| Spellbook is [in alpha](https://github.com/helix-editor/spellbook), with an API that may change | Breakage on upgrade                                     | Pinned version, thin wrapper, golden test set run on every upgrade.                                                          |
| Wrong tokenization for Portuguese (hyphens, clitics, apostrophes)                               | False errors that make users turn the checker off       | Dedicated cases in the golden set; join hyphenated segments into one token and let the dictionary’s BREAK patterns split it. |
| No phonetic suggestions                                                                         | Worse suggestions for sound-based mistakes (`excessão`) | Document the limitation; consider a custom suggestion layer after v0.1.                                                      |
| Spellbook suggests splits whose last part is not a word (`o rtogafia`)                          | Nonsense at the top of the suggestions menu             | Filter in the wrapper from Phase 1; golden-set case; upstream issue with the repro.                                          |
| `.aff` files in ISO-8859-1                                                                      | Garbled accents                                         | Decode according to the `SET` directive.                                                                                     |
| Bundlers handle wasm differently                                                                | Install errors, bad first impression                    | Explicit option for the `.wasm` URL; guides for Vite, webpack and Next.js; example apps in CI.                               |
| Subtle bugs in AI-generated code                                                                | Hard-to-find regressions                                | Tests before code, small PRs, human review of every PR, tests in all three engines.                                          |
| Single-maintainer project                                                                       | Abandonment                                             | `CONTRIBUTING.md`, beginner-friendly issues, inviting people who use it in production.                                       |

## Working with Claude Code

Export this plan as Markdown into `PLAN.md`, create the `CLAUDE.md` below at the repository root, and ask for one phase at a time. For each phase, ask for a short plan first, review it, and only then let Claude Code implement.

**Starter `CLAUDE.md`**

```markdown
# orthokit: guide for Claude Code

## What this is

A Hunspell-compatible spellchecker for the browser:
Spellbook (Rust) → WebAssembly → TypeScript API in a Web Worker → editor plugins.
The full plan is in PLAN.md.

## Commands

- Install tools: `mise install` (versions in mise.toml and rust-toolchain.toml)
- Build: `mise run build` (wasm via wasm-pack, then the TS packages via tsdown)
- Tests: `mise run test` (cargo test, wasm-pack test, Vitest)
- E2E: `mise run e2e`
- Demo: `mise run demo`
- Lint: `mise run lint` (cargo fmt --check, clippy -D warnings, Biome)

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
```

**Prompts by phase**

1. **Phase 0:** “Read PLAN.md and CLAUDE.md. Propose the Phase 0 structure with the version of each tool, and wait for my approval before creating files.”
1. **Phase 1:** “Implement Phase 1. Start from poc/: move the wrapper into crates/orthokit-wasm and the run.sh benchmarks into bench/. Then add the suggestion filter and the quality set, tests first. At the end, record size, load time and memory in bench/README.md.”
1. **Phase 2:** “Implement the tokenizer first, with only table-driven tests for the Portuguese cases in PLAN.md. Then the worker and the RPC, and finally `createSpellchecker`.”
1. **Phase 3:** “Write fetch-dicts.ts with pinned URLs and SHA-256 hashes. Create the dict-* packages with each dictionary’s original LICENSE, without changing any file.”
1. **Phases 4 and 5:** “Implement the [CodeMirror | Tiptap] plugin using only the public API of @orthokit/core. Write the Playwright test for typing, pasting and undoing first.”
1. **Phase 6:** “Build the demo in apps/demo with the two tabs and the language switcher, and write the README following the Phase 6 section.”

After each phase, open a PR, read the diff yourself and tick the roadmap boxes in this document.

## Launch

Launch only once the demo and the README are ready. The first visit decides whether people come back.

1. Before the announcement: tell the Spellbook maintainers what you are building, in an issue or discussion on their repository, and ask for a link in their README if it makes sense.
1. Editor communities: the CodeMirror forum and discussions, the Tiptap and ProseMirror GitHub Discussions, with the demo and a GIF.
1. Portuguese-speaking communities: TabNews, dev.to in Portuguese, and developer groups in Portugal and Brazil. A pt-PT spellchecker is an angle almost nobody serves.
1. Aggregators: Show HN and r/rust (the “Rust in the browser” angle), r/javascript (the “spellchecker for editors” angle).
1. Lists: PRs to “awesome” lists for WebAssembly, Tiptap and CodeMirror.
1. After launch: answer issues within 48 hours for the first few weeks and publish a short post with the benchmark numbers.

## Sources

- [Spellbook on GitHub (helix-editor)](https://github.com/helix-editor/spellbook)
- [Spellbook on docs.rs: ](https://docs.rs/spellbook/latest/spellbook/struct.Dictionary.html)[`Dictionary`](https://docs.rs/spellbook/latest/spellbook/struct.Dictionary.html)[ API](https://docs.rs/spellbook/latest/spellbook/struct.Dictionary.html)
- [Spellbook on docs.rs: README, status and comparisons](https://docs.rs/crate/spellbook/latest)
- [Rust Blog: Sunsetting the rustwasm GitHub org (July 2025)](https://blog.rust-lang.org/inside-rust/2025/07/21/sunsetting-the-rustwasm-github-org)
- [wasm-pack, new repository](https://github.com/wasm-bindgen/wasm-pack)
- [pt-BR dictionary license (dictionary-pt package)](https://cdn.jsdelivr.net/npm/dictionary-pt@4.0.0/license)
- [Debian: copyright for the pt-PT dictionary (Natura)](https://metadata.ftp-master.debian.org/changelogs/main/i/ispell.pt/stable_copyright)
