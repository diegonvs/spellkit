import type { Spellchecker } from "@orthokit/core";
import type { LanguageCode } from "./state.ts";

export interface ViewContext {
	/** The empty box the editor goes in. */
	field: HTMLElement;
	/** Below the status line. */
	below: HTMLElement;
	spellchecker: Spellchecker;
	lang: LanguageCode;
	text: string;
	onText(text: string): void;
	/** What the status line says once the dictionary is loaded. */
	report(message: string): void;
}

/** Returns the function that removes the view. */
export type Mount = (context: ViewContext) => () => void;
