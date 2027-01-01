import type { Spellchecker } from "@orthokit/core";

/**
 * The checker as one view sees it. After `release`, or when the dictionary failed to load,
 * its promises never settle: nothing reaches a view that is gone, and neither the view nor
 * the Tiptap extension logs a rejection the page already explains.
 */
export function silence(checker: Spellchecker) {
	let released = false;
	const only = <T>(promise: Promise<T>) =>
		new Promise<T>((resolve, reject) => {
			promise.then(
				(value) => {
					if (!released) resolve(value);
				},
				(error: unknown) => {
					checker.ready.then(
						() => {
							if (!released) reject(error);
						},
						() => {},
					);
				},
			);
		});
	const afterReady = <T>(call: () => Promise<T>) =>
		only(
			checker.ready.then(() => (released ? new Promise<T>(() => {}) : call())),
		);

	const spellchecker: Spellchecker = {
		ready: only(checker.ready),
		check: (word, lang) => afterReady(() => checker.check(word, lang)),
		suggest: (word, opts) => afterReady(() => checker.suggest(word, opts)),
		checkText: (text, opts) => afterReady(() => checker.checkText(text, opts)),
		addWord: (word) => only(checker.addWord(word)),
		ignore: (word) => only(checker.ignore(word)),
		exportPersonal: () => only(checker.exportPersonal()),
		dispose: () => checker.dispose(),
	};
	return {
		spellchecker,
		release() {
			released = true;
		},
	};
}
