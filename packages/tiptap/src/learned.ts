import type { Spellchecker } from "@orthokit/core";

type Listener = (word: string) => void;

const listeners = new WeakMap<Spellchecker, Set<Listener>>();

/** Words added or ignored in one editor, told to every editor that shares the spellchecker. */
export const learnedWords = {
	subscribe(spellchecker: Spellchecker, listener: Listener): () => void {
		const set = listeners.get(spellchecker) ?? new Set();
		listeners.set(spellchecker, set.add(listener));
		return () => set.delete(listener);
	},
	publish(spellchecker: Spellchecker, word: string) {
		for (const listener of listeners.get(spellchecker) ?? []) listener(word);
	},
};
