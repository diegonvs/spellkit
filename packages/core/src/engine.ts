import type { LoadedDictionary } from "./load.ts";
import { applySkipRules, DEFAULT_SKIP_RULES } from "./skip.ts";
import { tokenize } from "./tokenize.ts";
import type { Engine } from "./types.ts";

/** The part of the wasm-pack module the engine uses, so it can be faked and needs no built types. */
export interface WasmSpeller {
	check(word: string): boolean;
	suggest(word: string, limit: number): string[];
	add_word(word: string): void;
}

export interface WasmModule {
	Speller: new (aff: string, dic: string) => WasmSpeller;
}

const DEFAULT_SUGGESTION_LIMIT = 5;

export function createEngine(
	wasm: WasmModule,
	dictionaries: LoadedDictionary[],
	personal: string[] = [],
): Engine {
	const spellers = dictionaries.map(({ lang, aff, dic }) => ({
		lang,
		speller: new wasm.Speller(aff, dic),
	}));
	const [first] = spellers;
	if (!first) throw new Error("At least one dictionary is required");

	const personalWords = new Set<string>();
	const ignored = new Set<string>();

	const select = (lang?: string) => {
		if (lang === undefined) return spellers;
		const found = spellers.find((s) => s.lang === lang);
		if (!found) throw new Error(`No dictionary loaded for "${lang}"`);
		return [found];
	};

	const isCorrect = (word: string, lang?: string) =>
		ignored.has(word) ||
		personalWords.has(word) ||
		select(lang).some((s) => s.speller.check(word));

	const engine: Engine = {
		check: (word, lang) => isCorrect(word.normalize("NFC"), lang),

		suggest(word, lang, limit = DEFAULT_SUGGESTION_LIMIT) {
			const [target] = select(lang);
			return target?.speller.suggest(word.normalize("NFC"), limit) ?? [];
		},

		checkText(text, lang, skip = DEFAULT_SKIP_RULES) {
			const reported = lang ?? first.lang;
			select(lang);
			return applySkipRules(text, tokenize(text), skip)
				.filter(({ word }) => !isCorrect(word, lang))
				.map(({ word, start, end }) => ({ word, start, end, lang: reported }));
		},

		addWord(word) {
			const normalized = word.normalize("NFC");
			if (normalized === "" || personalWords.has(normalized)) return;
			personalWords.add(normalized);
			for (const { speller } of spellers) speller.add_word(normalized);
		},

		ignore: (word) => void ignored.add(word.normalize("NFC")),

		exportPersonal: () => [...personalWords],
	};

	for (const word of personal) engine.addWord(word);
	return engine;
}
