import type { Misspelling, Spellchecker } from "@orthokit/core";
import { vi } from "vitest";

export interface Call {
	text: string;
	lang: string | undefined;
}

export interface Deferred {
	call: Call;
	resolve(): void;
	reject(error: Error): void;
}

/**
 * A Spellchecker that flags the words of `wrong`, per language when `perLang` has an entry.
 * With `manual`, answers wait until the test resolves each call.
 */
export function fakeSpellchecker({
	wrong = [],
	perLang = {},
	manual = false,
	unknownLangs = [],
}: {
	wrong?: string[];
	perLang?: Record<string, string[]>;
	manual?: boolean;
	unknownLangs?: string[];
} = {}) {
	const calls: Call[] = [];
	const pending: Deferred[] = [];

	const answer = (text: string, lang: string | undefined): Misspelling[] => {
		const flagged = lang === undefined ? wrong : (perLang[lang] ?? wrong);
		return [...text.matchAll(/\p{L}[\p{L}-]*/gu)]
			.filter(([word]) => flagged.includes(word))
			.map(({ 0: word, index = 0 }) => ({
				word,
				start: index,
				end: index + word.length,
				lang: lang ?? "pt-BR",
			}));
	};

	const spellchecker = {
		ready: Promise.resolve(),
		check: vi.fn(async () => true),
		suggest: vi.fn(async (word: string) => [`${word}-1`, `${word}-2`]),
		checkText: vi.fn((text: string, opts?: { lang?: string }) => {
			const call = { text, lang: opts?.lang };
			calls.push(call);
			if (call.lang !== undefined && unknownLangs.includes(call.lang)) {
				return Promise.reject(
					new Error(`No dictionary loaded for "${call.lang}"`),
				);
			}
			if (!manual) return Promise.resolve(answer(text, call.lang));
			return new Promise<Misspelling[]>((resolve, reject) => {
				pending.push({
					call,
					resolve: () => resolve(answer(text, call.lang)),
					reject,
				});
			});
		}),
		addWord: vi.fn(async () => {}),
		ignore: vi.fn(async () => {}),
		exportPersonal: vi.fn(async () => []),
		dispose: vi.fn(),
	} satisfies Spellchecker;
	return { spellchecker, calls, pending };
}
