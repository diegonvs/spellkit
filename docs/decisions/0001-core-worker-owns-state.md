# 0001: @orthokit/core, the worker owns all state

Status: accepted. Designed on 2026-12-19 before implementation and shipped in PR #3 (Phase 2). The sections up to "Deviations" are the design as written before any code; "Deviations" records what changed during implementation and why.

## Shapes considered

- **A (chosen).** The worker owns all state. One `Engine` (pure TS over the wasm `Speller`s) holds the dictionaries, the personal list and the ignore set, tokenizes and checks. `createSpellchecker` returns a thin client that sends `{id, method, args}` to a transport. Two transports: a module Worker (default) and inline (the same Engine on the calling thread, for tests, Node and the CPU-throttle proxy). The RPC method table is derived from the `Engine` type, so there is one list of operations.
- **B (rejected).** The page tokenizes and owns state; the worker is a check/suggest service. Rejected: tokenizing a long document on the main thread is the work the plan moves off it, and state would have two owners (page and worker) for the personal dictionary.

## Types

```ts
// One dictionary as the caller gives it. URL or string path → fetched in the worker; ArrayBuffer → transferred; string with newlines is not guessed: use { text } for inline content.
type Source = string | URL | ArrayBuffer | { text: string };
interface DictionarySource {
	lang: string;
	aff: Source;
	dic: Source;
}

// Data, not functions, so it crosses postMessage. Defaults: all but 'acronyms'.
type SkipRule =
	| "urls"
	| "emails"
	| "numbers"
	| "camelCase"
	| "snakeCase"
	| "inlineCode"
	| "acronyms";

interface Misspelling {
	word: string;
	start: number;
	end: number;
	lang: string;
} // UTF-16 offsets into the original text

interface Engine {
	// runs inside the worker, or inline
	check(word: string, lang?: string): boolean;
	suggest(word: string, lang?: string, limit?: number): string[];
	checkText(text: string, lang?: string, skip?: SkipRule[]): Misspelling[];
	addWord(word: string): void; // added to every loaded dictionary and to the personal list
	ignore(word: string): void; // session only
	exportPersonal(): string[];
}

interface Spellchecker {
	// public API, PLAN.md "Public API"
	ready: Promise<void>;
	check(word: string, lang?: string): Promise<boolean>;
	suggest(
		word: string,
		opts?: { lang?: string; limit?: number },
	): Promise<string[]>;
	checkText(
		text: string,
		opts?: { lang?: string; skip?: SkipRule[] },
	): Promise<Misspelling[]>;
	addWord(word: string): Promise<void>;
	ignore(word: string): Promise<void>;
	exportPersonal(): Promise<string[]>;
	dispose(): void;
}

function createSpellchecker(opts: {
	dictionaries: DictionarySource[];
	personal?: string[];
	worker?: boolean;
}): Spellchecker; // sync; calls before ready wait for it
```

## Modules (packages/core/src)

- `tokenize.ts`: `tokenize(text) → {start, end, word}[]`. Intl.Segmenter word-like segments; joins word-like segments separated by exactly one `-`; apostrophes (U+0027, U+2019) stay inside words as ICU already does; `word` is the slice normalized to NFC; offsets point into the original text.
- `skip.ts`: a table `SkipRule → matcher`. Span rules (urls, emails, inlineCode) mark ranges of the text; token rules (numbers, camelCase, snakeCase, acronyms) test one token. A token inside a span or matching a token rule is not checked.
- `load.ts`: `Source → string`. Fetch or take the bytes, read `SET` from the .aff bytes decoded as latin1, decode both files with `TextDecoder(SET)` (UTF-8 when absent). Fetches the wasm and all dictionaries in parallel.
- `engine.ts`: `createEngine(wasm, dictionaries, personal) → Engine`. Multi-language rule: with `lang`, only that dictionary; without, a word is correct when any dictionary accepts it, and suggestions and `Misspelling.lang` use the first dictionary. Ignore set and personal list are checked before the dictionaries.
- `rpc.ts`: client and server over a `postMessage`-shaped port. Request `{id, method, args}`, response `{id, ok: true, value} | {id, ok: false, error}`. The server awaits init before handling any call.
- `worker.ts`: the server bound to `self`.
- `index.ts`: `createSpellchecker`, types.

## Decisions

- Precomputing suggestions while idle (PLAN.md technical decisions) is left for the plugin phase; Phase 2 exposes `suggest` only.
- Perf gates (paragraph < 16 ms and suggest p95 < 100 ms at 4× CPU) run as a local browser bench recorded in bench/README.md, not as CI assertions, because shared CI runners are slower than the reference machine and would flake. CI runs the functional e2e (three engines, real worker, URL loading, no long task).
- pt-PT joins `scripts/dicts.json` so multi-language behavior is tested with two real dictionaries.

## Deviations

Reviewed after Phase 2a (2026-12-19):

- Accepted: types live in `src/types.ts` (index.ts re-exports), to avoid an import cycle.
- Accepted: the `numbers` rule skips any token containing a digit (`10h30`, `mp3`, `3º`).
- Accepted: unknown `lang` throws; zero dictionaries throws; `suggest` limit defaults to 5; words are NFC-normalized in every Engine method; ignore and personal match exactly, before the dictionaries.
- Accepted: `typecheck` runs inside `mise run test` (it needs the built pkg types).
- Accepted: `camelCase` is any lowercase letter followed by an uppercase one (`iPhone`, `McDonald`).
- Rejected: `file:` support in `loadBytes` through a dynamic `node:fs/promises` import. It puts Node-only code in the browser bundle and relies on bundler comments. Phase 2b removes it; Node tests pass ArrayBuffers.
- Data correction (not a design change): pt-BR VERO accepts `facto`, `registo` and `contacto`, so variant tests use words only one dictionary accepts (`casa-de-banho` in pt-PT, `contato` in pt-BR). PLAN.md's golden-set line was corrected.

Reviewed after Phase 2b (2026-12-19), all accepted:

- `wasm?: string | URL | ArrayBuffer` option on `createSpellchecker` (PLAN.md's risk table asks for an explicit .wasm URL); defaults to the file next to the built index.js.
- The client turns URL objects into hrefs and resolves relative strings against the page before they cross into the worker; ArrayBuffers are transferred only in worker mode.
- `boot.ts` fetches the wasm and dictionaries in parallel, then `WebAssembly.compile` + `initSync` (sync compile is limited on Chrome's main thread, and the inline mode runs there).
- Inline mode uses an in-thread port pair instead of a MessageChannel, which would keep Node alive; rpc tests still use a real MessageChannel.
- `ready` carries a no-op catch so a failed init is not an unhandled rejection; it still rejects for callers.
- package.json exports point at dist and also export the .wasm file; dist has a shared `rpc-<hash>.js` chunk.
- Extra Chromium-only e2e control: the same 10k check inline at 4× CPU produces a long task and the worker does not.
- Browser bench: 10 timed suggest passes (190 samples) so p95 is not the max; the worker row reports only total ready time (a page cannot read a worker's performance entries).
- Review change: tsdown pinned to 0.23.10 and the `minimumReleaseAgeExclude` entries removed (they bypassed pnpm's release-age check for two packages published hours earlier).
