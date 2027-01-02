# @orthokit/tiptap

A Tiptap 3 extension that underlines misspellings and offers corrections in a right-click
menu. It uses [`@orthokit/core`](https://www.npmjs.com/package/@orthokit/core).
[Try the demo](https://diegonvs.github.io/spellkit/).

```sh
npm install @orthokit/tiptap @orthokit/core @orthokit/dict-pt-br @tiptap/core @tiptap/pm @tiptap/starter-kit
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

```css
.orthokit-misspelling {
	text-decoration: underline wavy red;
}
```

The [Tiptap section of the repository README](https://github.com/diegonvs/spellkit#tiptap-plugin)
lists the options, the commands, per-node languages, and use without the menu.

## License

MIT
