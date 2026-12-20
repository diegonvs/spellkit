import type { Misspelling } from "@orthokit/core";
import { EditorState, Plugin } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import {
	applyState,
	initState,
	type Job,
	type Meta,
	type SpellState,
	spellcheckKey,
} from "../src/state.ts";
import { blockText } from "../src/text.ts";
import { br, doc, p } from "./support.ts";

const plugin = (lang?: string) =>
	new Plugin<SpellState>({
		key: spellcheckKey,
		state: {
			init: (_config, state) => initState(state.doc, lang, "bad"),
			apply: (tr, value) => applyState(value, tr),
		},
	});

const create = (d: ReturnType<typeof doc>, lang?: string) =>
	EditorState.create({ doc: d, plugins: [plugin(lang)] });

const meta = (state: EditorState, m: Meta) => {
	const tr = state.tr.setMeta(spellcheckKey, m);
	return state.apply(tr);
};

const spell = (state: EditorState) => {
	const value = spellcheckKey.getState(state);
	if (!value) throw new Error("plugin state missing");
	return value;
};

const underlined = (state: EditorState) =>
	spell(state)
		.decorations.find()
		.map((d) => state.doc.textBetween(d.from, d.to))
		.sort();

const bad = (word: string, text: string, lang = "pt-BR"): Misspelling => {
	const start = text.indexOf(word);
	return { word, start, end: start + word.length, lang };
};

let nextId = 0;
const job = (state: EditorState, pos: number, lang?: string): Job => {
	const node = state.doc.nodeAt(pos);
	if (!node) throw new Error(`no block at ${pos}`);
	return { id: ++nextId, pos, text: blockText(node), lang };
};

const answer = (
	state: EditorState,
	j: Job,
	misspellings: Misspelling[] | null,
) => meta(state, { type: "result", id: j.id, misspellings });

const typeAt = (state: EditorState, pos: number, text: string) =>
	state.apply(state.tr.insertText(text, pos));

describe("plugin state", () => {
	it("starts with every textblock dirty and nothing underlined", () => {
		const state = create(doc(p("a"), p("b")));
		expect(spell(state).dirty).toEqual([0, 3]);
		expect(underlined(state)).toEqual([]);
	});

	it("underlines the words of an answer and clears the block's dirty flag", () => {
		const text = "um ortogafia aqui";
		let state = create(doc(p("ok"), p(text)));
		const j = job(state, 4);
		state = meta(state, { type: "sent", jobs: [j] });
		state = answer(state, j, [bad("ortogafia", text)]);
		expect(underlined(state)).toEqual(["ortogafia"]);
		expect(spell(state).dirty).toEqual([0]);
		expect(spell(state).sent).toEqual([]);
	});

	it("puts the underline on the right characters after a hard break and an emoji", () => {
		const text = `😀 a${"\uFFFC"}concerteza fim`;
		let state = create(doc(p("😀 a", br(), "concerteza fim")));
		const j = job(state, 0);
		expect(j.text).toBe(text);
		state = meta(state, { type: "sent", jobs: [j] });
		state = answer(state, j, [bad("concerteza", text)]);
		expect(underlined(state)).toEqual(["concerteza"]);
	});

	it("keeps each underline on its word while typing before the first error, before any answer", () => {
		const text = "excessão e concerteza e ortogafia";
		let state = create(doc(p(text)));
		const j = job(state, 0);
		state = meta(state, { type: "sent", jobs: [j] });
		state = answer(state, j, [
			bad("excessão", text),
			bad("concerteza", text),
			bad("ortogafia", text),
		]);
		for (const ch of "novo texto ") {
			state = typeAt(state, 1, ch);
			expect(underlined(state)).toEqual([
				"concerteza",
				"excessão",
				"ortogafia",
			]);
		}
		expect(spell(state).dirty).toEqual([0]);
	});

	it("keeps the underlines of other blocks when a block is split, and marks both halves", () => {
		const a = "erroo";
		const b = "outroo certo";
		let state = create(doc(p(a), p(b)));
		const [ja, jb] = [job(state, 0), job(state, 7)];
		state = meta(state, { type: "sent", jobs: [ja, jb] });
		state = answer(state, ja, []);
		state = answer(state, jb, [bad("outroo", b)]);
		state = state.apply(state.tr.split(4));
		expect(underlined(state)).toEqual(["outroo"]);
		expect(spell(state).dirty).toEqual([0, 5]);
	});

	it("rejects an answer for text that changed after it was sent, and the block stays dirty", () => {
		const text = "um ortogafia";
		let state = create(doc(p(text)));
		const j = job(state, 0);
		state = meta(state, { type: "sent", jobs: [j] });
		state = typeAt(state, 3, "x");
		state = answer(state, j, [bad("ortogafia", text)]);
		expect(underlined(state)).toEqual([]);
		expect(spell(state).dirty).toEqual([0]);
		expect(spell(state).sent).toEqual([]);
	});

	it("accepts an answer whose block moved, and rejects one whose block is gone", () => {
		const text = "um ortogafia";
		let state = create(doc(p("a"), p(text), p("b")));
		const moved = job(state, 3);
		const gone = job(state, 3 + text.length + 2);
		state = meta(state, { type: "sent", jobs: [moved, gone] });
		state = state.apply(state.tr.insert(0, p("novo")));
		state = state.apply(state.tr.delete(23, 26));
		state = answer(state, moved, [bad("ortogafia", text)]);
		state = answer(state, gone, [
			{ word: "b", start: 0, end: 1, lang: "pt-BR" },
		]);
		expect(underlined(state)).toEqual(["ortogafia"]);
	});

	it("replaces the old underlines of a block with the new answer", () => {
		let text = "erroo um";
		let state = create(doc(p(text)));
		let j = job(state, 0);
		state = meta(state, { type: "sent", jobs: [j] });
		state = answer(state, j, [bad("erroo", text)]);
		state = state.apply(state.tr.insertText("certo", 1, 6));
		text = "certo um";
		j = job(state, 0);
		state = meta(state, { type: "sent", jobs: [j] });
		state = answer(state, j, []);
		expect(underlined(state)).toEqual([]);
		expect(spell(state).dirty).toEqual([]);
	});

	it("does not trust an answer checked with another language than the block now has", () => {
		const text = "casa-de-banho";
		let state = create(doc(p(text)), "pt-BR");
		const j = job(state, 0, "pt-BR");
		state = meta(state, { type: "sent", jobs: [j] });
		state = state.apply(
			state.tr.setNodeMarkup(0, undefined, { lang: "pt-PT" }),
		);
		state = answer(state, j, [bad(text, text)]);
		expect(underlined(state)).toEqual([]);
		expect(spell(state).dirty).toEqual([0]);
	});

	it("marks every block dirty when the language changes", () => {
		let state = create(doc(p("a"), p("b")), "pt-BR");
		for (const j of [job(state, 0, "pt-BR"), job(state, 3, "pt-BR")]) {
			state = meta(state, { type: "sent", jobs: [j] });
			state = answer(state, j, []);
		}
		expect(spell(state).dirty).toEqual([]);
		state = meta(state, { type: "language", lang: "pt-PT" });
		expect(spell(state).lang).toBe("pt-PT");
		expect(spell(state).dirty).toEqual([0, 3]);
	});

	it("drops the underlines of a word and marks the blocks that contain it", () => {
		const t1 = "um erroo aqui";
		const t2 = "nada";
		const t3 = "Erroo de novo";
		let state = create(doc(p(t1), p(t2), p(t3)));
		const jobs = [job(state, 0), job(state, 15), job(state, 21)];
		state = meta(state, { type: "sent", jobs });
		state = answer(state, jobs[0] as Job, [bad("erroo", t1)]);
		state = answer(state, jobs[1] as Job, []);
		state = answer(state, jobs[2] as Job, [bad("Erroo", t3)]);
		expect(spell(state).dirty).toEqual([]);
		state = meta(state, { type: "word", word: "erroo" });
		expect(underlined(state)).toEqual([]);
		expect(spell(state).dirty).toEqual([0, 21]);
	});

	it("treats an answer of null as checked, with no underline", () => {
		let state = create(doc(p("en text")), "en");
		const j = job(state, 0, "en");
		state = meta(state, { type: "sent", jobs: [j] });
		state = answer(state, j, null);
		expect(underlined(state)).toEqual([]);
		expect(spell(state).dirty).toEqual([]);
	});

	it("ignores a result for a job it never saw", () => {
		const state = create(doc(p("a")));
		const next = answer(
			state,
			{ id: -1, pos: 0, text: "a", lang: undefined },
			[],
		);
		expect(spell(next).dirty).toEqual([0]);
	});
});
