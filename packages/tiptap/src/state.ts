import type { Misspelling } from "@orthokit/core";
import {
	type EditorState,
	PluginKey,
	type Transaction,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { allBlocks, nextDirty } from "./dirty.ts";
import { blockLanguage, blockText, toDocPos } from "./text.ts";

/** A textblock's text as it was sent to `checkText`. */
export interface Job {
	id: number;
	/** Start of the block; moved through every later transaction. */
	pos: number;
	text: string;
	lang: string | undefined;
}

export interface SpellState {
	lang: string | undefined;
	className: string;
	decorations: DecorationSet;
	/** Start positions of the textblocks whose last check is out of date. */
	dirty: readonly number[];
	/** Checks the worker has not answered yet. */
	sent: readonly Job[];
	/** The word the menu is for; moved through every later transaction. */
	target: Range | null;
}

interface Range {
	from: number;
	to: number;
}

export type Meta =
	| { type: "sent"; jobs: Job[] }
	/** `misspellings: null` means the block could not be checked, and is left without underlines. */
	| { type: "result"; id: number; misspellings: Misspelling[] | null }
	| { type: "target"; range: Range }
	| { type: "language"; lang: string | undefined }
	/** The word was added to the dictionary or ignored. */
	| { type: "word"; word: string };

export const spellcheckKey = new PluginKey<SpellState>("orthokit-spellcheck");

export const getSpellState = (state: EditorState) =>
	spellcheckKey.getState(state);

export function initState(
	doc: EditorState["doc"],
	lang: string | undefined,
	className: string,
): SpellState {
	return {
		lang,
		className,
		decorations: DecorationSet.empty,
		dirty: allBlocks(doc),
		sent: [],
		target: null,
	};
}

function mapRange({ from, to }: Range, tr: Transaction): Range | null {
	const range = { from: tr.mapping.map(from, 1), to: tr.mapping.map(to, -1) };
	return range.from < range.to ? range : null;
}

const sameWord = (a: string, b: string) =>
	a.normalize("NFC").toLowerCase() === b.normalize("NFC").toLowerCase();

function applyMeta(state: SpellState, tr: Transaction, meta: Meta): SpellState {
	const { doc } = tr;
	switch (meta.type) {
		case "sent":
			return { ...state, sent: [...state.sent, ...meta.jobs] };
		case "target":
			return { ...state, target: meta.range };
		case "language":
			return { ...state, lang: meta.lang, dirty: allBlocks(doc) };
		case "word": {
			const stale = state.decorations.find(undefined, undefined, (spec) =>
				sameWord(spec.word, meta.word),
			);
			const needle = meta.word.normalize("NFC").toLowerCase();
			const dirty = new Set(state.dirty);
			doc.descendants((node, pos) => {
				if (!node.isTextblock) return true;
				if (blockText(node).normalize("NFC").toLowerCase().includes(needle)) {
					dirty.add(pos);
				}
				return false;
			});
			return {
				...state,
				decorations: state.decorations.remove(stale),
				dirty: [...dirty].sort((a, b) => a - b),
			};
		}
		case "result": {
			const job = state.sent.find(({ id }) => id === meta.id);
			if (!job) return state;
			const sent = state.sent.filter((other) => other !== job);
			const block = doc.nodeAt(job.pos);
			const current =
				block?.isTextblock &&
				blockText(block) === job.text &&
				blockLanguage(doc, job.pos, state.lang) === job.lang;
			if (!block || !current) return { ...state, sent };

			const from = toDocPos(job.pos, 0);
			let decorations = state.decorations.remove(
				state.decorations.find(from, from + block.content.size),
			);
			const fresh = (meta.misspellings ?? [])
				.filter(
					(m) => 0 <= m.start && m.start < m.end && m.end <= job.text.length,
				)
				.map((m) =>
					Decoration.inline(
						toDocPos(job.pos, m.start),
						toDocPos(job.pos, m.end),
						{ class: state.className },
						{ word: m.word, lang: m.lang },
					),
				);
			decorations = decorations.add(doc, fresh);
			return {
				...state,
				sent,
				decorations,
				dirty: state.dirty.filter((pos) => pos !== job.pos),
			};
		}
	}
}

export function applyState(state: SpellState, tr: Transaction): SpellState {
	let next = state;
	if (tr.docChanged) {
		next = {
			...state,
			decorations: state.decorations.map(tr.mapping, tr.doc),
			dirty: nextDirty(state.dirty, tr),
			sent: state.sent.map((job) => ({
				...job,
				pos: tr.mapping.map(job.pos, 1),
			})),
			target: state.target && mapRange(state.target, tr),
		};
	}
	const meta: Meta | undefined = tr.getMeta(spellcheckKey);
	return meta ? applyMeta(next, tr, meta) : next;
}
