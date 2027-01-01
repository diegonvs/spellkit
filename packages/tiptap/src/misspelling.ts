import type { EditorState } from "@tiptap/pm/state";
import { getSpellState } from "./state.ts";
import type { Suggestions } from "./suggestions.ts";
import { LEAF } from "./text.ts";
import type { MisspellingAt } from "./types.ts";

export function findMisspelling(
	state: EditorState,
	pos: number,
	suggestions: Pick<Suggestions, "get">,
): MisspellingAt | null {
	const found = getSpellState(state)
		?.decorations.find(pos, pos)
		.find((deco) => deco.from <= pos && pos <= deco.to);
	if (!found) return null;
	const { from, to } = found;
	const lang: string = found.spec.lang;
	const word = state.doc.textBetween(from, to, undefined, LEAF);
	return {
		from,
		to,
		word,
		lang,
		suggestions: () => suggestions.get(word, lang),
	};
}
