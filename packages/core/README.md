# @orthokit/core

A Hunspell-compatible spellchecker for the browser. It runs
[Spellbook](https://github.com/helix-editor/spellbook) (Rust) as WebAssembly in a Web
Worker, so checking does not block the page.
[Try the demo](https://diegonvs.github.io/spellkit/).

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

Dictionaries are separate packages: `@orthokit/dict-pt-br` and `@orthokit/dict-pt-pt`. You
can also pass the URLs of your own Hunspell `.aff` and `.dic` files. For Tiptap editors, use
`@orthokit/tiptap`.

The [repository README](https://github.com/diegonvs/spellkit#readme) covers Vite, webpack,
Next.js, en-US, and the tested versions.

## License

MIT. The `.wasm` file includes Spellbook, which is under the MPL-2.0, and other Rust code
under permissive licenses. See `NOTICE`.
