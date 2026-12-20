# orthokit

A Hunspell-compatible spellchecker for web editors: Spellbook (Rust) compiled to
WebAssembly, a TypeScript API in a Web Worker, and editor plugins. See
[PLAN.md](PLAN.md) for the roadmap. Phases 0 (tooling), 1 (wasm core), 2 (`@orthokit/core`) and 3 (dictionary packages) are in place.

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

## Install and use

Not published yet (Phase 7). Once it is:

```sh
npm install @orthokit/core @orthokit/dict-pt-br
```

```ts
import { createSpellchecker } from "@orthokit/core";
import ptBR from "@orthokit/dict-pt-br";

const spellchecker = createSpellchecker({ dictionaries: [ptBR] });
await spellchecker.ready;
await spellchecker.check("ortografia"); // true
await spellchecker.checkText("A ortogafia correta"); // [{ word: "ortogafia", start: 2, end: 11, lang: "pt-BR" }]
await spellchecker.suggest("ortogafia"); // ["ortografia", ...]
spellchecker.dispose();
```

`mise run build` writes `packages/core/dist` and fills `packages/dict-*` with their
dictionaries. `mise run e2e:bundlers` packs both, installs the tarballs into fresh Vite
and webpack apps and checks a word in Chromium.

`createSpellchecker` returns at once, and calls made before `ready` wait for it. The
engine runs in a module Worker; `worker: false` runs it on the calling thread. The browser
tests (`mise run e2e`) need the browsers:
`pnpm --filter @orthokit/core exec playwright install`.

### Dictionary packages

| Package                | Language | Upstream                     | `license` field          |
| ---------------------- | -------- | ---------------------------- | ------------------------ |
| `@orthokit/dict-pt-br` | pt-BR    | `dictionary-pt` 4.0.0 (VERO) | `SEE LICENSE IN LICENSE` |
| `@orthokit/dict-pt-pt` | pt-PT    | `dictionary-pt-pt` 2.0.0     | `SEE LICENSE IN LICENSE` |

Each package carries the upstream `.aff`, `.dic` and license file byte for byte, and a
README with the tarball URL and SHA-256 hashes. The default export is
`{ lang, aff, dic }`, where `aff` and `dic` are `URL`s of the files beside `index.js`.
`scripts/dicts.json` is the single source for versions and hashes, and
`mise run dict-packages` regenerates the committed files from it.

### Bundlers

- Vite 8 and later (dev server and build) and webpack 5 (production) need no
  configuration. `mise run e2e:bundlers` checks Vite 8.4.4 and webpack 5.114.1.
- On Vite 5 to 7 the dev server needs the packages left out of dependency pre-bundling
  (builds work without it; measured in a throwaway harness, not in CI):

  ```js
  // vite.config.js
  export default {
  	optimizeDeps: {
  		exclude: ["@orthokit/core", "@orthokit/dict-pt-br"],
  	},
  };
  ```

- With any other setup, serve the `.wasm` and the dictionary files yourself and pass their
  URLs. A dictionary file is a URL, a string path, an `ArrayBuffer` or `{ text }`:

  ```ts
  createSpellchecker({
  	wasm: "/orthokit_wasm_bg.wasm", // defaults to the file next to index.js
  	dictionaries: [
  		{ lang: "pt-BR", aff: "/dicts/pt-BR/index.aff", dic: "/dicts/pt-BR/index.dic" },
  	],
  });
  ```

### en-US

There is no `@orthokit/dict-en-us`. Use the files of wooorm's
[`dictionary-en`](https://www.npmjs.com/package/dictionary-en) 4.0.0 (license
`(MIT AND BSD)`). Its package exposes only `index.js`, which reads the files with
`node:fs`, so it does not run in a browser and `dictionary-en/index.aff` is not an
importable subpath. Copy `index.aff`, `index.dic` and the `license` file from
`node_modules/dictionary-en/` to a folder your app serves, then pass their URLs:

```sh
mkdir -p public/dicts/en-US
cp node_modules/dictionary-en/{index.aff,index.dic,license} public/dicts/en-US/
```

```ts
createSpellchecker({
	dictionaries: [
		{
			lang: "en-US",
			aff: "/dicts/en-US/index.aff",
			dic: "/dicts/en-US/index.dic",
		},
	],
});
```

## License

MIT, see [LICENSE](LICENSE) and [NOTICE](NOTICE).
