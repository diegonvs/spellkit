import type { Misspelling } from "@orthokit/core";
import { remapMisspellings } from "./text.ts";
import type { Mount } from "./view.ts";

/** Suggestions are slow to compute, so only the first words of a long text get them. */
const LISTED = 20;

const element = <K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className = "",
	text = "",
) => {
	const node = document.createElement(tag);
	node.className = className;
	node.textContent = text;
	return node;
};

/** A transparent textarea over a copy of its text that carries the wavy underlines. */
export const mountTextarea: Mount = ({
	field,
	below,
	spellchecker,
	lang,
	text,
	onText,
	report,
}) => {
	const backdrop = element("div", "backdrop");
	backdrop.setAttribute("aria-hidden", "true");
	backdrop.lang = lang;
	const ink = element("div");
	backdrop.append(ink);

	const area = element("textarea");
	area.lang = lang;
	area.spellcheck = false;
	area.setAttribute("aria-label", "Text to check");
	area.value = text;
	field.append(backdrop, area);

	const list = element("ul", "misspellings");
	const more = element("p", "more");
	below.append(list, more);

	let marks: Misspelling[] = [];
	/** The text `marks` are offsets into. */
	let marked = area.value;
	let latest = 0;
	const suggestions = new Map<string, string[]>();

	/** The copy has the textarea's text width (without a scrollbar) and scroll position. */
	const align = () => {
		const scrollbar = area.offsetWidth - area.clientWidth;
		backdrop.style.width = `${area.getBoundingClientRect().width - scrollbar}px`;
		backdrop.style.height = `${area.clientHeight}px`;
		ink.style.transform = `translateY(${-area.scrollTop}px)`;
	};

	const replace = (mark: Misspelling, word: string) => {
		// `word` is NFC, and the text may not be.
		const now = area.value.slice(mark.start, mark.end).normalize("NFC");
		if (now !== mark.word) return;
		area.focus();
		area.setSelectionRange(mark.start, mark.end);
		// Deprecated, and still the only way to edit a textarea that native undo can revert.
		document.execCommand("insertText", false, word);
	};

	const addButtons = (item: HTMLElement, mark: Misspelling) => {
		const found = suggestions.get(mark.word);
		if (!found) return;
		for (const word of found) {
			const button = element("button", "", word);
			button.type = "button";
			button.addEventListener("click", () => replace(mark, word));
			item.append(button);
		}
		if (found.length === 0) item.append(element("span", "", "No suggestions"));
	};

	const render = () => {
		const parts: (string | HTMLElement)[] = [];
		let at = 0;
		for (const { start, end } of marks) {
			parts.push(marked.slice(at, start));
			parts.push(element("mark", "", marked.slice(start, end)));
			at = end;
		}
		// The zero-width space gives a trailing newline its line.
		parts.push(`${marked.slice(at)}\u200b`);
		ink.replaceChildren(...parts);
		align();

		const items = marks.slice(0, LISTED).map((mark) => {
			const item = element("li");
			item.append(element("b", "", mark.word));
			addButtons(item, mark);
			return item;
		});
		list.replaceChildren(...items);
		const hidden = marks.length - items.length;
		more.textContent = hidden > 0 ? `And ${hidden} more.` : "";
	};

	const suggest = async (check: number) => {
		for (const [index, mark] of marks.slice(0, LISTED).entries()) {
			if (!suggestions.has(mark.word)) {
				const found = await spellchecker.suggest(mark.word, { limit: 3 });
				suggestions.set(mark.word, found);
				if (check !== latest) return;
			}
			const item = list.children[index];
			if (item instanceof HTMLElement && item.childElementCount === 1) {
				addButtons(item, mark);
			}
		}
	};

	const check = async () => {
		const mine = ++latest;
		await spellchecker.ready;
		if (mine !== latest) return;
		const sent = area.value;
		const start = performance.now();
		const found = await spellchecker.checkText(sent);
		if (mine !== latest) return;
		const ms = performance.now() - start;
		marks = found;
		marked = sent;
		render();
		report(
			`${found.length} misspelling${found.length === 1 ? "" : "s"} in ${sent.length} characters, checked in ${ms.toFixed(1)} ms`,
		);
		await suggest(mine);
	};

	const run = () => {
		check().catch((error: unknown) => {
			report(`The check failed: ${String(error)}`);
		});
	};

	area.addEventListener("input", () => {
		marks = remapMisspellings(marked, area.value, marks);
		marked = area.value;
		onText(area.value);
		render();
		run();
	});
	area.addEventListener("scroll", align);
	const resized = new ResizeObserver(align);
	resized.observe(area);

	render();
	run();

	return () => {
		latest++;
		resized.disconnect();
		field.replaceChildren();
		below.replaceChildren();
	};
};
