import { createSpellchecker } from "@orthokit/core";
import { Spellcheck } from "@orthokit/tiptap";
import { Editor, Extension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { SetupOptions } from "../globals.d.ts";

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
						renderHTML: (attributes) =>
							attributes.lang ? { lang: attributes.lang } : {},
					},
				},
			},
		];
	},
});

window.setup = async ({
	content = "",
	lang = "pt-BR",
	dictionaries = ["pt-BR", "pt-PT"],
	latencyMs = 0,
	suggestLatencyMs = 0,
	second = false,
	contextMenu = true,
	debounceMs,
}: SetupOptions = {}) => {
	const real = createSpellchecker({
		dictionaries: dictionaries.map((code) => ({
			lang: code,
			aff: `/dicts/${code}/index.aff`,
			dic: `/dicts/${code}/index.dic`,
		})),
	});
	const sleep = (ms: number) =>
		new Promise((resolve) => setTimeout(resolve, ms));
	window.answers = 0;
	window.checkedTexts = [];
	window.suggestedWords = [];
	const spellchecker = {
		...real,
		suggest: async (...args: Parameters<typeof real.suggest>) => {
			window.suggestedWords.push(args[0]);
			if (suggestLatencyMs > 0) await sleep(suggestLatencyMs);
			return real.suggest(...args);
		},
		checkText: async (...args: Parameters<typeof real.checkText>) => {
			window.checkedTexts.push(args[0]);
			const found = await real.checkText(...args);
			if (latencyMs > 0) await sleep(latencyMs);
			window.answers++;
			return found;
		},
	};
	await real.ready;
	window.spellchecker = spellchecker;
	const createEditor = (element: HTMLElement) =>
		new Editor({
			element,
			extensions: [
				StarterKit,
				Lang,
				Spellcheck.configure({ spellchecker, lang, contextMenu, debounceMs }),
			],
			content,
		});
	window.editor = createEditor(
		document.querySelector("#editor") as HTMLElement,
	);
	if (second) {
		createEditor(document.body.appendChild(document.createElement("div")));
	}
};
