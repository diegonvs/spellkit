export const LANGUAGE_CODES = ["pt-BR", "pt-PT", "en-US"] as const;
export type LanguageCode = (typeof LANGUAGE_CODES)[number];
export type Tab = "textarea" | "tiptap";

export interface AppState {
	lang: LanguageCode;
	tab: Tab;
	/** One line per paragraph, shared by both tabs. */
	text: string;
}

/** An untouched sample follows the language; anything else is the user's and stays. */
export function switchLanguage(
	state: AppState,
	lang: LanguageCode,
	languages: Record<LanguageCode, { sample: string }>,
): AppState {
	const untouched = state.text === languages[state.lang].sample;
	return {
		...state,
		lang,
		text: untouched ? languages[lang].sample : state.text,
	};
}
