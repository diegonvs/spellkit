import type { EditorView } from "@tiptap/pm/view";

export interface MenuActions {
	/** Replaces the word the menu was opened for. */
	replace(word: string, text: string): void;
	addToDictionary(word: string): void;
	ignoreWord(word: string): void;
}

export interface Menu {
	open(target: {
		word: string;
		suggestions: string[];
		/** Viewport coordinates. */
		x: number;
		y: number;
	}): void;
	close(): void;
}

const el = (doc: Document, className: string, text?: string) => {
	const node = doc.createElement("div");
	node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
};

/**
 * Plain DOM, positioned inside the viewport and nothing else; style the `orthokit-menu*` classes.
 * The first item has focus on open. Arrows, Home and End move, Enter and Space choose,
 * Escape and Tab close.
 */
export function createMenu(view: EditorView, actions: MenuActions): Menu {
	const doc = view.dom.ownerDocument;
	let root: HTMLElement | undefined;
	let stop = () => {};

	const close = (refocus = false) => {
		stop();
		stop = () => {};
		root?.remove();
		root = undefined;
		if (refocus) view.focus();
	};

	return {
		close: () => close(),
		open({ word, suggestions, x, y }) {
			close();
			const menu = el(doc, "orthokit-menu");
			menu.setAttribute("role", "menu");
			menu.style.position = "absolute";

			const items: HTMLElement[] = [];
			const addItem = (label: string, choose: () => void) => {
				const item = el(doc, "orthokit-menu-item", label);
				item.setAttribute("role", "menuitem");
				item.tabIndex = -1;
				item.addEventListener("click", () => {
					close(true);
					choose();
				});
				item.addEventListener("mousemove", () => activate(item));
				items.push(item);
				menu.append(item);
			};

			for (const suggestion of suggestions) {
				addItem(suggestion, () => actions.replace(word, suggestion));
			}
			if (suggestions.length === 0) {
				menu.append(el(doc, "orthokit-menu-empty", "No suggestions"));
			}
			menu.append(el(doc, "orthokit-menu-separator"));
			addItem("Add to dictionary", () => actions.addToDictionary(word));
			addItem("Ignore", () => actions.ignoreWord(word));

			let current = items[0];
			const activate = (item: HTMLElement | undefined) => {
				current?.classList.remove("orthokit-menu-item-active");
				current = item;
				item?.classList.add("orthokit-menu-item-active");
				item?.focus();
			};
			const move = (step: number) => {
				const at = current ? items.indexOf(current) : 0;
				activate(items[(at + step + items.length) % items.length]);
			};

			menu.addEventListener("mousedown", (event) => event.preventDefault());
			menu.addEventListener("keydown", (event) => {
				const handled = {
					ArrowDown: () => move(1),
					ArrowUp: () => move(-1),
					Home: () => activate(items[0]),
					End: () => activate(items.at(-1)),
					Enter: () => current?.click(),
					" ": () => current?.click(),
					Escape: () => close(true),
					Tab: () => close(true),
				}[event.key];
				if (!handled) return;
				event.preventDefault();
				handled();
			});
			const outside = (event: Event) => {
				if (!menu.contains(event.target as Node)) close();
			};
			doc.addEventListener("mousedown", outside, true);
			stop = () => doc.removeEventListener("mousedown", outside, true);

			doc.body.append(menu);
			root = menu;
			const { clientWidth, clientHeight } = doc.documentElement;
			const inside = (at: number, size: number, limit: number) =>
				Math.max(0, Math.min(at, limit - size));
			const { scrollX = 0, scrollY = 0 } = doc.defaultView ?? {};
			menu.style.left = `${scrollX + inside(x, menu.offsetWidth, clientWidth)}px`;
			menu.style.top = `${scrollY + inside(y, menu.offsetHeight, clientHeight)}px`;
			activate(items[0]);
		},
	};
}
