import type { Spellchecker } from "@orthokit/core";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { getSpellState, type Job, type Meta, spellcheckKey } from "./state.ts";
import { type Block, blockLanguage, blockText } from "./text.ts";

/** What the scheduler needs of an EditorView. */
export interface Host {
	readonly state: EditorState;
	dispatch(tr: Transaction): void;
}

export interface PrefetchWord {
	word: string;
	lang: string;
}

export interface SchedulerOptions {
	host: Host;
	spellchecker: Pick<Spellchecker, "checkText">;
	debounceMs: number;
	/** Document range that is on screen, or null when it cannot be told. */
	visibleRange(): readonly [from: number, to: number] | null;
	/** Underlined words of the visible blocks, after every run. */
	prefetch(words: PrefetchWord[]): void;
}

export interface Scheduler {
	/** Call after every state update of the view. */
	update(prev: EditorState): void;
	destroy(): void;
}

const MAX_PREFETCH = 30;

export const dispatchMeta = (host: Host, meta: Meta) =>
	host.dispatch(
		host.state.tr.setMeta(spellcheckKey, meta).setMeta("addToHistory", false),
	);

export function createScheduler({
	host,
	spellchecker,
	debounceMs,
	visibleRange,
	prefetch,
}: SchedulerOptions): Scheduler {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let running = false;
	let destroyed = false;
	let nextId = 0;

	const dirtyBlocks = (): Block[] => {
		const { doc } = host.state;
		const blocks: Block[] = [];
		for (const pos of getSpellState(host.state)?.dirty ?? []) {
			const node = doc.nodeAt(pos);
			if (node?.isTextblock) blocks.push({ pos, node });
		}
		return blocks;
	};

	const schedule = () => {
		clearTimeout(timer);
		timer = setTimeout(() => void run(), debounceMs);
	};

	async function run() {
		timer = undefined;
		if (destroyed || running) return;
		running = true;
		let sent = false;
		try {
			const range = visibleRange();
			const isVisible = ({ pos, node }: Block) =>
				range === null || (pos < range[1] && pos + node.nodeSize > range[0]);
			const blocks = dirtyBlocks();
			const ordered = [
				...blocks.filter(isVisible),
				...blocks.filter((block) => !isVisible(block)),
			];
			const lang = getSpellState(host.state)?.lang;
			const jobs: Job[] = ordered.map(({ pos, node }) => ({
				id: nextId++,
				pos,
				text: blockText(node),
				lang: blockLanguage(host.state.doc, pos, lang),
			}));
			if (jobs.length === 0) return;
			sent = true;
			dispatchMeta(host, { type: "sent", jobs });
			await Promise.all(
				jobs.map(async ({ id, text, lang }) => {
					const misspellings = await spellchecker
						.checkText(text, lang === undefined ? {} : { lang })
						.catch((error: unknown) => {
							if (!destroyed) {
								console.error("[orthokit] checkText failed", error);
							}
							return null;
						});
					if (!destroyed)
						dispatchMeta(host, { type: "result", id, misspellings });
				}),
			);
			if (destroyed) return;
			const shown = getSpellState(host.state)?.decorations.find(
				range?.[0],
				range?.[1],
			);
			prefetch(
				(shown ?? [])
					.slice(0, MAX_PREFETCH)
					.map(({ spec }) => ({ word: spec.word, lang: spec.lang })),
			);
		} finally {
			running = false;
			if (
				sent &&
				!destroyed &&
				(getSpellState(host.state)?.dirty.length ?? 0) > 0
			) {
				schedule();
			}
		}
	}

	return {
		update(prev) {
			if (destroyed || (getSpellState(host.state)?.dirty.length ?? 0) === 0) {
				return;
			}
			if (host.state.doc !== prev.doc) schedule();
			else if (timer === undefined && !running) schedule();
		},
		destroy() {
			destroyed = true;
			clearTimeout(timer);
		},
	};
}
