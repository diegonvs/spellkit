# orthokit

A Hunspell-compatible spellchecker for web editors: Spellbook (Rust) compiled to
WebAssembly, a TypeScript API in a Web Worker, and editor plugins. See
[PLAN.md](PLAN.md) for the roadmap. Phases 0 (tooling), 1 (wasm core) and 2 (`@orthokit/core`) are in place.

## Setup

```sh
mise install
mise run lint
mise run test
```

`mise run test` downloads the pt-BR dictionary into `.cache/dicts`, builds the
wasm into `crates/orthokit-wasm/pkg`, then runs the Rust tests, a Node smoke
test, and the typecheck and Vitest tests of `packages/core`. `mise run bench`
and `mise run bench:browser` record timing in [bench/README.md](bench/README.md).

## Using `@orthokit/core`

Not published yet. `mise run build` writes `packages/core/dist`.

```ts
import { createSpellchecker } from "@orthokit/core";

const spellchecker = createSpellchecker({
	dictionaries: [
		{
			lang: "pt-BR",
			aff: "/dicts/pt-BR/index.aff",
			dic: "/dicts/pt-BR/index.dic",
		},
	],
	// wasm: "/orthokit_wasm_bg.wasm",  // explicit .wasm URL; defaults to the file next to index.js
});
await spellchecker.ready;
await spellchecker.checkText("A ortogafia correta"); // [{ word: "ortogafia", start: 2, end: 11, lang: "pt-BR" }]
await spellchecker.suggest("ortogafia"); // ["ortografia", ...]
spellchecker.dispose();
```

`createSpellchecker` returns at once, and calls made before `ready` wait for it. A
dictionary file is a URL, a string path, an `ArrayBuffer` or `{ text }`. The engine runs in a
module Worker; `worker: false` runs it on the calling thread. The browser tests
(`mise run e2e`) need the browsers: `pnpm --filter @orthokit/core exec playwright install`.

## License

MIT, see [LICENSE](LICENSE) and [NOTICE](NOTICE).
