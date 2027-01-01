import type { Spellchecker } from "@orthokit/core";
import { Extension } from "@tiptap/core";
import { findMisspelling } from "./misspelling.ts";
import { createSpellcheckPlugin } from "./plugin.ts";
import { spellcheckKey } from "./state.ts";
import { createSuggestions, type Suggestions } from "./suggestions.ts";
import type { SpellcheckOptions, SpellcheckStorage } from "./types.ts";

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		spellcheck: {
			/** Sets the default language and rechecks the whole document. */
			setSpellcheckLanguage: (lang: string) => ReturnType;
			/** A normal transaction, so it is one step of the undo history. */
			replaceMisspelling: (
				from: number,
				to: number,
				text: string,
			) => ReturnType;
			/** Adds the word to the dictionaries, then rechecks the blocks that contain it. */
			addToDictionary: (word: string) => ReturnType;
			/** Ignores the word for this session, then rechecks the blocks that contain it. */
			ignoreWord: (word: string) => ReturnType;
		};
	}
	interface Storage {
		spellcheck: SpellcheckStorage;
	}
}

interface InternalStorage extends SpellcheckStorage {
	suggestions: Suggestions;
}

export const Spellcheck = Extension.create<SpellcheckOptions, InternalStorage>({
	name: "spellcheck",

	addOptions() {
		return {
			spellchecker: undefined as unknown as Spellchecker,
			lang: undefined,
			debounceMs: 200,
			contextMenu: true,
			className: "orthokit-misspelling",
		};
	},

	addStorage() {
		if (!this.options.spellchecker) {
			throw new Error("Spellcheck needs the `spellchecker` option");
		}
		return {
			misspellingAt: () => null,
			suggestions: createSuggestions(this.options.spellchecker),
		};
	},

	addCommands() {
		const { spellchecker } = this.options;
		const { editor } = this;
		const { suggestions } = this.storage;
		const learn = (word: string, change: Promise<void>) =>
			change
				.then(() => {
					suggestions.clear();
					if (editor.isDestroyed) return;
					editor.view.dispatch(
						editor.state.tr
							.setMeta(spellcheckKey, { type: "word", word })
							.setMeta("addToHistory", false),
					);
				})
				.catch(() => {});

		return {
			setSpellcheckLanguage:
				(lang) =>
				({ tr, dispatch }) => {
					dispatch?.(
						tr
							.setMeta(spellcheckKey, { type: "language", lang })
							.setMeta("addToHistory", false),
					);
					return true;
				},
			replaceMisspelling:
				(from, to, text) =>
				({ tr, dispatch }) => {
					dispatch?.(
						tr.insertText(text, from, to).setMeta("closeHistory", true),
					);
					return true;
				},
			addToDictionary:
				(word) =>
				({ dispatch }) => {
					if (dispatch) void learn(word, spellchecker.addWord(word));
					return true;
				},
			ignoreWord:
				(word) =>
				({ dispatch }) => {
					if (dispatch) void learn(word, spellchecker.ignore(word));
					return true;
				},
		};
	},

	addProseMirrorPlugins() {
		const { storage, editor, options } = this;
		storage.misspellingAt = (pos) =>
			findMisspelling(editor.state, pos, storage.suggestions);
		return [
			createSpellcheckPlugin({
				spellchecker: options.spellchecker,
				suggestions: storage.suggestions,
				lang: options.lang,
				debounceMs: options.debounceMs ?? 200,
				className: options.className ?? "orthokit-misspelling",
				menu:
					options.contextMenu === false
						? false
						: {
								replace: (from, to, text) =>
									editor.commands.replaceMisspelling(from, to, text),
								addToDictionary: (word) =>
									editor.commands.addToDictionary(word),
								ignoreWord: (word) => editor.commands.ignoreWord(word),
							},
			}),
		];
	},

	onDestroy() {
		this.storage.suggestions.destroy();
	},
});
