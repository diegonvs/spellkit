import type { Spellchecker } from "@orthokit/core";

/** Runs `callback` when the page is idle; returns a function that cancels it. */
export type Idle = (callback: () => void) => () => void;

export interface Suggestions {
	get(word: string, lang: string): Promise<string[]>;
	/** Looks the words up one per idle callback, so the menu finds them cached. */
	precompute(words: readonly { word: string; lang: string }[]): void;
	clear(): void;
	destroy(): void;
}

// Safari has no requestIdleCallback.
export const browserIdle: Idle = (callback) => {
	if (typeof requestIdleCallback === "function") {
		const id = requestIdleCallback(callback, { timeout: 1000 });
		return () => cancelIdleCallback(id);
	}
	const id = setTimeout(callback, 50);
	return () => clearTimeout(id);
};

const keyOf = (word: string, lang: string) => `${lang}\u0000${word}`;

export function createSuggestions(
	spellchecker: Pick<Spellchecker, "suggest">,
	idle: Idle = browserIdle,
): Suggestions {
	const cache = new Map<string, Promise<string[]>>();
	let queue: { word: string; lang: string }[] = [];
	let cancel: (() => void) | undefined;

	const get = (word: string, lang: string) => {
		const key = keyOf(word, lang);
		let found = cache.get(key);
		if (!found) {
			found = spellchecker.suggest(word, { lang });
			found.catch(() => {
				if (cache.get(key) === found) cache.delete(key);
			});
			cache.set(key, found);
		}
		return found;
	};

	const step = () => {
		cancel = undefined;
		const next = queue.shift();
		if (!next) return;
		const { word, lang } = next;
		const done = () => {
			if (queue.length > 0 && !cancel) cancel = idle(step);
		};
		get(word, lang).then(done, done);
	};

	const clear = () => {
		cache.clear();
		queue = [];
		cancel?.();
		cancel = undefined;
	};

	return {
		get,
		precompute(words) {
			for (const { word, lang } of words) {
				const key = keyOf(word, lang);
				const queued = queue.some((q) => keyOf(q.word, q.lang) === key);
				if (!cache.has(key) && !queued) queue.push({ word, lang });
			}
			if (!cancel && queue.length > 0) cancel = idle(step);
		},
		clear,
		destroy: clear,
	};
}
