import { EditorState, Plugin } from "@tiptap/pm/state";
import { describe, expect, it, vi } from "vitest";
import { findMisspelling } from "../src/misspelling.ts";
import {
	applyState,
	initState,
	type SpellState,
	spellcheckKey,
} from "../src/state.ts";
import { doc, p } from "./support.ts";

function underlined(text: string) {
	let state = EditorState.create({
		doc: doc(p(text)),
		plugins: [
			new Plugin<SpellState>({
				key: spellcheckKey,
				state: {
					init: (_c, s) => initState(s.doc, "pt-BR", "bad"),
					apply: (tr, value) => applyState(value, tr),
				},
			}),
		],
	});
	const start = text.indexOf("erroo");
	const sent = { id: 1, pos: 0, text, lang: "pt-BR" };
	state = state.apply(
		state.tr.setMeta(spellcheckKey, { type: "sent", jobs: [sent] }),
	);
	return state.apply(
		state.tr.setMeta(spellcheckKey, {
			type: "result",
			id: 1,
			misspellings: [{ word: "erroo", start, end: start + 5, lang: "pt-BR" }],
		}),
	);
}

describe("findMisspelling", () => {
	const suggestions = { get: vi.fn(async (word: string) => [`${word}!`]) };
	const state = underlined("um erroo aqui");

	it("finds the word at any position inside it, edges included", async () => {
		for (const pos of [4, 6, 9]) {
			const found = findMisspelling(state, pos, suggestions);
			expect(found).toMatchObject({
				from: 4,
				to: 9,
				word: "erroo",
				lang: "pt-BR",
			});
		}
		expect(await findMisspelling(state, 5, suggestions)?.suggestions()).toEqual(
			["erroo!"],
		);
		expect(suggestions.get).toHaveBeenCalledWith("erroo", "pt-BR");
	});

	it("is null elsewhere", () => {
		expect(findMisspelling(state, 2, suggestions)).toBeNull();
		expect(findMisspelling(state, 12, suggestions)).toBeNull();
	});

	it("reports the text under the underline now, after an edit inside the word", () => {
		const edited = state.apply(state.tr.insertText("x", 6));
		expect(findMisspelling(edited, 6, suggestions)?.word).toBe("erxroo");
	});
});
