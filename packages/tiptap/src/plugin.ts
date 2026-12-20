import type { Spellchecker } from "@orthokit/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { createMenu, type Menu, type MenuActions } from "./menu.ts";
import { findMisspelling } from "./misspelling.ts";
import { createScheduler } from "./scheduler.ts";
import {
	applyState,
	getSpellState,
	initState,
	spellcheckKey,
} from "./state.ts";
import type { Suggestions } from "./suggestions.ts";

export interface PluginConfig {
	spellchecker: Spellchecker;
	suggestions: Suggestions;
	lang: string | undefined;
	debounceMs: number;
	className: string;
	/** What the built-in menu does, or false for no menu. */
	menu: MenuActions | false;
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
	const left = box.left + box.width / 2;
	const first = view.posAtCoords({ left, top: top + 1 });
	const last = view.posAtCoords({ left, top: bottom - 1 });
	return first && last ? [first.pos, last.pos] : null;
}

export function createSpellcheckPlugin(config: PluginConfig) {
	const { spellchecker, suggestions, lang, debounceMs, className, menu } =
		config;
	let openMenu: Menu | undefined;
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
				contextmenu(view, event) {
					if (!menu) return false;
					const at = view.posAtCoords({
						left: event.clientX,
						top: event.clientY,
					});
					const found = at && findMisspelling(view.state, at.pos, suggestions);
					if (!found) return false;
					event.preventDefault();
					const open = (list: string[]) => {
						openMenu ??= createMenu(view, menu);
						openMenu.open({
							misspelling: found,
							suggestions: list,
							x: event.pageX,
							y: event.pageY,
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
			return {
				update: (_view, prev) => scheduler.update(prev),
				destroy() {
					scheduler.destroy();
					openMenu?.close();
				},
			};
		},
	});
}
