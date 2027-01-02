import { EditorState, Plugin, type Transaction } from "@tiptap/pm/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createScheduler, type Scheduler } from "../src/scheduler.ts";
import {
	applyState,
	initState,
	type SpellState,
	spellcheckKey,
} from "../src/state.ts";
import { fakeSpellchecker } from "./fake.ts";
import { doc, p, pLang } from "./support.ts";

const DEBOUNCE = 200;

function harness(
	d: ReturnType<typeof doc>,
	options: Parameters<typeof fakeSpellchecker>[0] & {
		lang?: string;
		visible?: [number, number] | null;
	} = {},
) {
	const fake = fakeSpellchecker(options);
	let state = EditorState.create({
		doc: d,
		plugins: [
			new Plugin<SpellState>({
				key: spellcheckKey,
				state: {
					init: (_c, s) => initState(s.doc, options.lang, "bad"),
					apply: (tr, value) => applyState(value, tr),
				},
			}),
		],
	});
	const prefetched: { word: string; lang: string }[][] = [];
	let scheduler: Scheduler;
	const host = {
		get state() {
			return state;
		},
		dispatch(tr: Transaction) {
			const prev = state;
			state = state.apply(tr);
			scheduler.update(prev);
		},
	};
	scheduler = createScheduler({
		host,
		spellchecker: fake.spellchecker,
		debounceMs: DEBOUNCE,
		visibleRange: () => options.visible ?? null,
		prefetch: (words) => void prefetched.push(words),
	});
	scheduler.update(state);
	const spell = () => spellcheckKey.getState(state) as SpellState;
	const underlined = () =>
		spell()
			.decorations.find()
			.map((deco) => state.doc.textBetween(deco.from, deco.to));
	const type = (pos: number, text: string) =>
		host.dispatch(state.tr.insertText(text, pos));
	return { ...fake, host, scheduler, spell, underlined, type, prefetched };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("scheduler", () => {
	it("waits for the debounce, then checks every block and underlines the answers", async () => {
		const h = harness(doc(p("um erroo"), p("tudo certo")), {
			wrong: ["erroo"],
		});
		await vi.advanceTimersByTimeAsync(DEBOUNCE - 1);
		expect(h.calls).toEqual([]);
		await vi.advanceTimersByTimeAsync(1);
		expect(h.calls.map((c) => c.text)).toEqual(["um erroo", "tudo certo"]);
		expect(h.underlined()).toEqual(["erroo"]);
		expect(h.spell().dirty).toEqual([]);
	});

	it("restarts the debounce on each edit and then checks only the edited block", async () => {
		const h = harness(doc(p("um erroo"), p("tudo certo")), {
			wrong: ["erroo"],
		});
		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		h.calls.length = 0;

		h.type(21, "!");
		await vi.advanceTimersByTimeAsync(DEBOUNCE - 50);
		h.type(22, "!");
		await vi.advanceTimersByTimeAsync(DEBOUNCE - 50);
		expect(h.calls).toEqual([]);
		await vi.advanceTimersByTimeAsync(50);
		expect(h.calls.map((c) => c.text)).toEqual(["tudo certo!!"]);
		expect(h.underlined()).toEqual(["erroo"]);
	});

	it("checks the visible blocks first", async () => {
		const blocks = ["zero", "um", "dois", "tres", "quatro"].map((t) => p(t));
		// each block is 2 + length: starts 0, 6, 10, 16, 22
		const h = harness(doc(...blocks), { visible: [10, 20] });
		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		expect(h.calls.map((c) => c.text)).toEqual([
			"dois",
			"tres",
			"zero",
			"um",
			"quatro",
		]);
	});

	it("passes each block's language, and none when it has none", async () => {
		const h = harness(doc(p("a"), pLang("pt-PT", "b")), { lang: undefined });
		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		expect(h.calls).toEqual([
			{ text: "a", lang: undefined },
			{ text: "b", lang: "pt-PT" },
		]);
	});

	it("uses the language of the text for the answer: pt-PT does not flag what pt-BR flags", async () => {
		const h = harness(doc(p("contato"), pLang("pt-PT", "contato")), {
			perLang: { "pt-BR": [], "pt-PT": ["contato"] },
			lang: "pt-BR",
		});
		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		expect(
			h
				.spell()
				.decorations.find()
				.map((deco) => deco.from),
		).toEqual([10]);
	});

	it("drops an answer for text that changed in flight, and checks the new text", async () => {
		const h = harness(doc(p("um erroo")), { wrong: ["erroo"], manual: true });
		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		expect(h.pending).toHaveLength(1);

		h.type(1, "x");
		h.pending[0]?.resolve();
		await vi.advanceTimersByTimeAsync(0);
		expect(h.underlined()).toEqual([]);
		expect(h.spell().dirty).toEqual([0]);

		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		expect(h.pending).toHaveLength(2);
		expect(h.pending[1]?.call.text).toBe("xum erroo");
		h.pending[1]?.resolve();
		await vi.advanceTimersByTimeAsync(0);
		expect(h.underlined()).toEqual(["erroo"]);
		expect(h.spell().dirty).toEqual([]);
	});

	it("does not start a second check of the same blocks while one is in flight", async () => {
		const h = harness(doc(p("a"), p("b")), { manual: true });
		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		expect(h.pending).toHaveLength(2);
		h.type(1, "x");
		await vi.advanceTimersByTimeAsync(DEBOUNCE * 3);
		expect(h.pending).toHaveLength(2);
		for (const d of h.pending) d.resolve();
		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		expect(h.pending).toHaveLength(3);
		expect(h.pending[2]?.call.text).toBe("xa");
	});

	it("leaves a block without underlines when its language has no dictionary, and does not retry", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		const h = harness(doc(pLang("en", "hello"), p("erroo")), {
			wrong: ["erroo"],
			unknownLangs: ["en"],
		});
		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		expect(h.underlined()).toEqual(["erroo"]);
		expect(h.spell().dirty).toEqual([]);
		await vi.advanceTimersByTimeAsync(DEBOUNCE * 5);
		expect(h.calls).toHaveLength(2);
		expect(error).toHaveBeenCalledTimes(1);
		error.mockRestore();
	});

	it("rechecks every block after the language changes", async () => {
		const h = harness(doc(p("a"), p("b")), { lang: "pt-BR" });
		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		h.calls.length = 0;
		h.host.dispatch(
			h.host.state.tr.setMeta(spellcheckKey, {
				type: "language",
				lang: "pt-PT",
			}),
		);
		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		expect(h.calls).toEqual([
			{ text: "a", lang: "pt-PT" },
			{ text: "b", lang: "pt-PT" },
		]);
	});

	it("hands the underlined words of the visible blocks to prefetch", async () => {
		const h = harness(doc(p("um erroo"), p("outro erroo")), {
			wrong: ["erroo"],
			visible: [0, 10],
		});
		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		expect(h.prefetched).toEqual([[{ word: "erroo", lang: "pt-BR" }]]);
	});

	it("does not log a check that fails because the editor is gone", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		const h = harness(doc(p("um erroo")), { manual: true });
		await vi.advanceTimersByTimeAsync(DEBOUNCE);
		h.scheduler.destroy();
		h.pending[0]?.reject(new Error("The spellchecker was disposed"));
		await vi.advanceTimersByTimeAsync(0);
		expect(h.pending).toHaveLength(1);
		expect(error).not.toHaveBeenCalled();
		error.mockRestore();
	});

	it("does nothing after destroy", async () => {
		const h = harness(doc(p("a")));
		h.scheduler.destroy();
		await vi.advanceTimersByTimeAsync(DEBOUNCE * 2);
		expect(h.calls).toEqual([]);
	});
});
