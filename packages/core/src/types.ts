/**
 * One dictionary file as the caller gives it. A URL or a string path is fetched;
 * an ArrayBuffer is used as is; a string with newlines is not guessed to be content,
 * use `{ text }` for inline content.
 */
export type Source = string | URL | ArrayBuffer | { text: string };

export interface DictionarySource {
	lang: string;
	aff: Source;
	dic: Source;
}

/** Data, not functions, so it crosses `postMessage`. */
export type SkipRule =
	| "urls"
	| "emails"
	| "numbers"
	| "camelCase"
	| "snakeCase"
	| "inlineCode"
	| "acronyms";

/** `start` and `end` are UTF-16 offsets into the original text. */
export interface Misspelling {
	word: string;
	start: number;
	end: number;
	lang: string;
}

/** Runs inside the worker, or inline. */
export interface Engine {
	check(word: string, lang?: string): boolean;
	suggest(word: string, lang?: string, limit?: number): string[];
	checkText(text: string, lang?: string, skip?: SkipRule[]): Misspelling[];
	/** Added to every loaded dictionary and to the personal list. */
	addWord(word: string): void;
	/** Session only. */
	ignore(word: string): void;
	exportPersonal(): string[];
}

export interface SpellcheckerOptions {
	dictionaries: DictionarySource[];
	personal?: string[];
	/** Run the engine in a module Worker (default). `false` runs it on the calling thread. */
	worker?: boolean;
	/** The `.wasm` file. Defaults to the one shipped next to the package's entry point. */
	wasm?: string | URL | ArrayBuffer;
}

/** Public API. Calls made before `ready` settles wait for it. */
export interface Spellchecker {
	ready: Promise<void>;
	check(word: string, lang?: string): Promise<boolean>;
	suggest(
		word: string,
		opts?: { lang?: string; limit?: number },
	): Promise<string[]>;
	checkText(
		text: string,
		opts?: { lang?: string; skip?: SkipRule[] },
	): Promise<Misspelling[]>;
	addWord(word: string): Promise<void>;
	ignore(word: string): Promise<void>;
	exportPersonal(): Promise<string[]>;
	/** Terminates the worker and rejects pending and later calls. */
	dispose(): void;
}
