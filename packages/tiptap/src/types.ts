import type { Spellchecker } from "@orthokit/core";

export interface SpellcheckOptions {
	/** From `@orthokit/core`, created by the app, which also disposes it. */
	spellchecker: Spellchecker;
	/** Default language; the `lang` attribute of a node or an ancestor overrides it. */
	lang?: string;
	/** Quiet time after an edit before the changed blocks are checked. Default 200. */
	debounceMs?: number;
	/** The built-in right-click menu. Default true; `false` for a headless app. */
	contextMenu?: boolean;
	/** Class of the underlined words. Default "orthokit-misspelling". */
	className?: string;
}

export interface MisspellingAt {
	/** Document positions of the word. */
	from: number;
	to: number;
	word: string;
	lang: string;
	suggestions(): Promise<string[]>;
}

/** `editor.storage.spellcheck` */
export interface SpellcheckStorage {
	/** The underlined word that contains the document position, if any. */
	misspellingAt(pos: number): MisspellingAt | null;
}
