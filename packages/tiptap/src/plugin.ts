import type { Spellchecker } from "@orthokit/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { learnedWords } from "./learned.ts";
import { createMenu, type Menu } from "./menu.ts";
import { findMisspelling } from "./misspelling.ts";
import { createScheduler, dispatchMeta } from "./scheduler.ts";
import {
	applyState,
	getSpellState,
	initState,
	spellcheckKey,
} from "./state.ts";
import type { Suggestions } from "./suggestions.ts";
import { LEAF } from "./text.ts";

export interface PluginConfig {
	spellchecker: Spellchecker;
	suggestions: Suggestions;
	lang: string | undefined;
	debounceMs: number;
	className: string;
	/** What the built-in menu does, or false for no menu. */
	menu:
		| {
				replace(from: number, to: number, text: string): void;
				addToDictionary(word: string): void;
				ignoreWord(word: string): void;
		  }
		| false;
}

/** The position a contextmenu event asks about, and where on screen to open the menu. */
function menuTarget(view: EditorView, event: MouseEvent, pressed: boolean) {
	// Shift+F10 and the Menu key report button 0, as Ctrl+click on macOS and a long press do,
	// but only those two start with a pointerdown.
	if (event.button === 0 && !pressed) {
		const pos = view.state.selection.head;
		const { left, bottom } = view.coordsAtPos(pos);
		return { pos, x: left, y: bottom };
	}
	const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
	return at && { pos: at.pos, x: event.clientX, y: event.clientY };
}

/** The document range on screen, from the editor's box clipped to the viewport. */
function visibleRange(view: EditorView): [number, number] | null {
	const box = view.dom.getBoundingClientRect();
	const top = Math.max(box.top, 0);
	const bottom = Math.min(
		box.bottom,
		view.dom.ownerDocument.documentElement.clientHeight,
	);
	if (bottom <= top) return [0, 0];
	const first = view.posAtCoords({ left: box.left + 1, top: top + 1 });
	const last = view.posAtCoords({ left: box.right - 1, top: bottom - 1 });
	return first && last ? [first.pos, last.pos] : null;
}

export function createSpellcheckPlugin(config: PluginConfig) {
	const { spellchecker, suggestions, lang, debounceMs, className, menu } =
		config;
	let openMenu: Menu | undefined;
	let menuRequest = 0;
	/** The last input was a pointer press, not a key. */
	let pressed = false;
	/** Also drops a menu that still waits for its suggestions. */
	const closeMenu = () => {
		menuRequest++;
		openMenu?.close();
	};
	return new Plugin({
		key: spellcheckKey,
		state: {
			init: (_config, state) => initState(state.doc, lang, className),
			apply: (tr, value) => applyState(value, tr),
		},
		props: {
			attributes: { spellcheck: "false" },
			decorations: (state) => getSpellState(state)?.decorations,
			handleDOMEvents: {
				pointerdown() {
					pressed = true;
				},
				keydown() {
					pressed = false;
				},
				contextmenu(view, event) {
					if (!menu || !view.editable) return false;
					const target = menuTarget(view, event, pressed);
					const found =
						target && findMisspelling(view.state, target.pos, suggestions);
					if (!found) return false;
					event.preventDefault();
					const { from, to, word } = found;
					dispatchMeta(view, { type: "target", range: { from, to } });
					const request = ++menuRequest;
					const open = (list: string[]) => {
						if (request !== menuRequest) return;
						openMenu ??= createMenu(view, {
							...menu,
							replace(word, text) {
								const range = getSpellState(view.state)?.target;
								if (!range) return;
								const { from, to } = range;
								const now = view.state.doc.textBetween(
									from,
									to,
									undefined,
									LEAF,
								);
								if (now === word) menu.replace(from, to, text);
							},
						});
						openMenu.open({
							word,
							suggestions: list,
							x: target.x,
							y: target.y,
						});
					};
					found.suggestions().then(open, () => open([]));
					return true;
				},
			},
		},
		view(view) {
			const scheduler = createScheduler({
				host: view,
				spellchecker,
				debounceMs,
				visibleRange: () => visibleRange(view),
				prefetch: (words) => suggestions.precompute(words),
			});
			scheduler.update(view.state);
			const unsubscribe = learnedWords.subscribe(spellchecker, (word) => {
				suggestions.clear();
				dispatchMeta(view, { type: "word", word });
			});
			return {
				update(_view, prev) {
					scheduler.update(prev);
					if (!view.editable) closeMenu();
				},
				destroy() {
					scheduler.destroy();
					unsubscribe();
					closeMenu();
				},
			};
		},
	});
}
