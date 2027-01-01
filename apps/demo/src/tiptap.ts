import type { Spellchecker } from "@orthokit/core";
import { Spellcheck } from "@orthokit/tiptap";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { toDocument } from "./text.ts";
import type { Mount } from "./view.ts";

const HINT = "Right-click an underlined word for suggestions.";

/** One line per textblock, whatever list or quote it sits in. */
function toText(editor: Editor): string {
	const lines: string[] = [];
	editor.state.doc.descendants((node) => {
		if (!node.isTextblock) return true;
		lines.push(node.textBetween(0, node.content.size, undefined, "\n"));
		return false;
	});
	return lines.join("\n");
}

/** Reports the time from the first block sent to the last one answered. */
function timed(
	spellchecker: Spellchecker,
	report: (message: string) => void,
): Spellchecker {
	let pending = 0;
	let start = 0;
	let characters = 0;
	return {
		...spellchecker,
		async checkText(text, opts) {
			await spellchecker.ready;
			if (pending++ === 0) {
				start = performance.now();
				characters = 0;
			}
			characters += text.length;
			try {
				return await spellchecker.checkText(text, opts);
			} finally {
				if (--pending === 0) {
					const ms = performance.now() - start;
					report(
						`Checked ${characters} characters in ${ms.toFixed(1)} ms. ${HINT}`,
					);
				}
			}
		},
	};
}

export const mountTiptap: Mount = ({
	field,
	spellchecker,
	lang,
	text,
	onText,
	report,
}) => {
	report(HINT);
	const editor = new Editor({
		element: field,
		extensions: [
			StarterKit,
			Spellcheck.configure({
				spellchecker: timed(spellchecker, report),
				lang,
			}),
		],
		content: toDocument(text),
		editorProps: {
			attributes: {
				lang,
				role: "textbox",
				"aria-multiline": "true",
				"aria-label": "Rich text to check",
			},
		},
		onUpdate: ({ editor }) => onText(toText(editor)),
	});

	return () => {
		editor.destroy();
		field.replaceChildren();
	};
};
