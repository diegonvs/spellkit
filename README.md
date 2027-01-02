# orthokit

A Hunspell-compatible spellchecker for web editors: Spellbook (Rust) compiled to
WebAssembly, a TypeScript API in a Web Worker, and editor plugins. See
[PLAN.md](PLAN.md) for the roadmap.

![Typing in the Tiptap demo: a misspelling gets an underline, the right-click menu corrects it, and pt-PT flags a word that pt-BR accepts](docs/demo.gif)

**[Try the demo](https://diegonvs.github.io/spellkit/)**: a textarea and a Tiptap editor, in
pt-BR, pt-PT and en-US. To run it on your machine, install [mise](https://mise.jdx.dev), then
run `mise install` and `mise run demo`. The source is in [apps/demo](apps/demo), and
[textarea.ts](apps/demo/src/textarea.ts) shows how to underline words in a plain textarea
with `checkText`.

## Setup

```sh
mise install
mise run lint
mise run test
```

`mise run test` downloads the dictionaries into `.cache/dicts`, builds the
wasm into `crates/orthokit-wasm/pkg`, then runs the Rust tests, a Node smoke
test, and the typecheck and Vitest tests of `packages/core` and `packages/tiptap`. `mise run bench`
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
dictionaries. `mise run e2e:bundlers` packs both, installs the tarballs into fresh Vite,
webpack and Next.js apps and checks a word in Chromium.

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

### Compatibility

`mise run e2e` and `mise run e2e:bundlers` run these versions in CI.

| Tool     | Tested version                                                   | Configuration |
| -------- | ---------------------------------------------------------------- | ------------- |
| Browsers | Chromium, Firefox and WebKit from Playwright 1.66.1              | none          |
| Vite     | 8.4.4, dev server and build                                      | none          |
| webpack  | 5.114.1, production build                                        | none          |
| Next.js  | 16.5.2 (Turbopack), App Router, dev server and production server | none          |
| Tiptap   | 3.35.3                                                           | none          |

The browser needs module workers, WebAssembly and `Intl.Segmenter`.

### Vite

Vite 8 needs no configuration. On Vite 5 to 7, the dev server needs the packages left out of
dependency pre-bundling. Builds work without this setting. Vite 5 to 7 were checked once by
hand, and CI does not test them.

```js
// vite.config.js
export default {
	optimizeDeps: {
		exclude: ["@orthokit/core", "@orthokit/dict-pt-br"],
	},
};
```

### webpack

webpack 5 needs no configuration. It emits the worker, the `.wasm` and the dictionary files
as assets.

### Next.js

Create the spellchecker in an effect of a client component, because it starts a Web Worker.
In development, React Strict Mode runs each effect twice. The cleanup disposes the first
spellchecker, and its pending calls reject, so ignore errors after the cleanup:

```tsx
"use client";

import { createSpellchecker } from "@orthokit/core";
import ptBR from "@orthokit/dict-pt-br";
import { useEffect, useState } from "react";

export default function Page() {
	const [correct, setCorrect] = useState<boolean>();

	useEffect(() => {
		let active = true;
		const spellchecker = createSpellchecker({ dictionaries: [ptBR] });
		spellchecker.check("ortografia").then(
			(result) => active && setCorrect(result),
			(error) => active && console.error(error),
		);
		return () => {
			active = false;
			spellchecker.dispose();
		};
	}, []);

	return <p>{correct === undefined ? "Loading" : String(correct)}</p>;
}
```

### Other setups

Serve the `.wasm` and the dictionary files yourself and pass their URLs. A dictionary file is
a URL, a string path, an `ArrayBuffer` or `{ text }`:

```ts
createSpellchecker({
	wasm: "/orthokit_wasm_bg.wasm", // defaults to the file next to index.js
	dictionaries: [
		{
			lang: "pt-BR",
			aff: "/dicts/pt-BR/index.aff",
			dic: "/dicts/pt-BR/index.dic",
		},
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

## Tiptap plugin

`@orthokit/tiptap` underlines misspellings in a Tiptap 3 editor. It is a Tiptap extension
over one ProseMirror plugin, and it never owns the spellchecker, so one spellchecker can
serve several editors. Not published yet; once it is:

```sh
npm install @orthokit/tiptap @orthokit/core @orthokit/dict-pt-br @tiptap/core @tiptap/pm
```

```ts
import { createSpellchecker } from "@orthokit/core";
import ptBR from "@orthokit/dict-pt-br";
import { Spellcheck } from "@orthokit/tiptap";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";

const spellchecker = createSpellchecker({ dictionaries: [ptBR] });
const editor = new Editor({
	element: document.querySelector("#editor"),
	extensions: [
		StarterKit,
		Spellcheck.configure({ spellchecker, lang: "pt-BR" }),
	],
});
// editor.destroy(); spellchecker.dispose();
```

Style the underline with the class of the decoration:

```css
.orthokit-misspelling {
	text-decoration: underline wavy red;
}
```

Edits are rechecked per textblock, 200 ms after the last keystroke, those on screen first.
Underlines are ProseMirror decorations mapped through every transaction, so they stay on
their word while you type. An answer for text that has changed since it was sent is
dropped. The extension sets `spellcheck="false"` on the editable element to turn off the
browser's own checker.

Code is not checked: the extension skips every node and mark whose schema has `code: true`,
such as Tiptap's code block and inline code. Editors that share a spellchecker also share
added and ignored words, so a word added in one editor loses its underline in all of them.

### Options

| Option         | Default                | Meaning                                                                               |
| -------------- | ---------------------- | ------------------------------------------------------------------------------------- |
| `spellchecker` | required               | A `Spellchecker` from `@orthokit/core`. The app disposes it.                          |
| `lang`         | none                   | Default language. A node's `lang` attribute, or its nearest ancestor's, overrides it. |
| `debounceMs`   | `200`                  | Quiet time after an edit before the changed blocks are checked.                       |
| `contextMenu`  | `true`                 | The built-in right-click menu. `false` for your own UI.                               |
| `className`    | `orthokit-misspelling` | Class of the underlined words.                                                        |

With no `lang`, a word is accepted when any loaded dictionary accepts it. A language with
no loaded dictionary is not checked: its text gets no underlines.

### Per-node language

The extension reads the `lang` attribute of a textblock or an ancestor. Tiptap's nodes have
no such attribute, so add one with a global attribute:

```ts
import { Extension } from "@tiptap/core";

const Lang = Extension.create({
	name: "lang",
	addGlobalAttributes() {
		return [
			{
				types: ["paragraph", "heading", "blockquote"],
				attributes: {
					lang: {
						default: null,
						parseHTML: (element) => element.getAttribute("lang"),
						renderHTML: (attrs) => (attrs.lang ? { lang: attrs.lang } : {}),
					},
				},
			},
		];
	},
});
```

Then `<p lang="pt-PT">contato</p>` is checked against the pt-PT dictionary, which must be in
`createSpellchecker({ dictionaries })`.

### Commands

| Command                              | Effect                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------- |
| `setSpellcheckLanguage(lang)`        | Sets the default language and rechecks the whole document.                 |
| `replaceMisspelling(from, to, text)` | Replaces the range in one transaction, so a single undo restores the word. |
| `addToDictionary(word)`              | `spellchecker.addWord`, then rechecks the blocks that contain the word.    |
| `ignoreWord(word)`                   | `spellchecker.ignore` (this session), then rechecks the same blocks.       |

```ts
editor.commands.setSpellcheckLanguage("pt-PT");
```

### Context menu

Right-click on an underlined word, or Shift+F10 with the caret in it, opens a menu of the
suggestions, "Add to dictionary" and "Ignore". It is plain DOM with the classes
`orthokit-menu`, `orthokit-menu-item`, `orthokit-menu-item-active`, `orthokit-menu-empty`
and `orthokit-menu-separator`, and inline styles for position only, which keep it inside the
viewport. A read-only editor shows the underlines and keeps the browser's own menu. The
first item has focus when it opens; Up, Down, Home and End move, Enter or Space chooses,
Escape or Tab closes. Choosing a suggestion is one undo step. Suggestions of the underlined
words on screen are looked up while the page is idle, so the menu usually opens without
waiting for the worker. The labels are English.

### Headless use

With `contextMenu: false` the extension draws only the underlines. Ask the editor what is
under a position and build your own UI:

```ts
const editor = new Editor({
	extensions: [
		StarterKit,
		Spellcheck.configure({ spellchecker, contextMenu: false }),
	],
});

editor.view.dom.addEventListener("contextmenu", (event) => {
	const at = editor.view.posAtCoords({
		left: event.clientX,
		top: event.clientY,
	});
	const found = at && editor.storage.spellcheck.misspellingAt(at.pos);
	if (!found) return;
	event.preventDefault();
	found.suggestions().then((list) => {
		// show list near the pointer, then:
		editor.commands.replaceMisspelling(
			found.from,
			found.to,
			list[0] ?? found.word,
		);
	});
});
```

`misspellingAt(pos)` returns `{ from, to, word, lang, suggestions() }` or `null`.
`suggestions()` is cached per word and language, and the cache is cleared by
`addToDictionary` and `ignoreWord`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE) and [NOTICE](NOTICE).
