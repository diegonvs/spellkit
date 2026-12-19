import { beforeAll, describe, expect, test } from "vitest";
import { createEngine } from "../src/engine.ts";
import { type LoadedDictionary, loadDictionary } from "../src/load.ts";
import { cachedDictionary, latin1, paragraph } from "./support.ts";
import { wasm } from "./wasm.ts";

let ptBR: LoadedDictionary;
let ptPT: LoadedDictionary;

beforeAll(async () => {
	[ptBR, ptPT] = await Promise.all([
		loadDictionary(cachedDictionary("pt-BR")),
		loadDictionary(cachedDictionary("pt-PT")),
	]);
});

const brOnly = () => createEngine(wasm, [ptBR]);
const both = () => createEngine(wasm, [ptBR, ptPT]);

describe("checkText on the fixture paragraph", () => {
	const typos = ["excessão", "concerteza", "ortogafia"];

	test("flags exactly the three typos with correct offsets", () => {
		const found = brOnly().checkText(paragraph);
		expect(found.map((m) => m.word)).toEqual(typos);
		for (const m of found) {
			expect(m.start).toBe(paragraph.indexOf(m.word));
			expect(m.end).toBe(m.start + m.word.length);
			expect(paragraph.slice(m.start, m.end)).toBe(m.word);
			expect(m.lang).toBe("pt-BR");
		}
	});

	test("flags the same words in the NFD form, with offsets into the NFD text", () => {
		const nfd = paragraph.normalize("NFD");
		expect(nfd).not.toBe(paragraph);
		const found = brOnly().checkText(nfd);
		expect(found.map((m) => m.word)).toEqual(typos);
		for (const m of found) {
			expect(nfd.slice(m.start, m.end).normalize("NFC")).toBe(m.word);
			expect(nfd.slice(m.start, m.end)).toBe(m.word.normalize("NFD"));
		}
	});
});

describe("check and suggest", () => {
	test("check normalizes to NFC", () => {
		expect(brOnly().check("ação".normalize("NFD"))).toBe(true);
	});

	test("suggest returns the correction and honors the limit", () => {
		const engine = brOnly();
		expect(engine.suggest("ortogafia")).toContain("ortografia");
		expect(engine.suggest("ortogafia", undefined, 1)).toHaveLength(1);
	});

	test("an unknown lang throws", () => {
		expect(() => brOnly().check("a", "en-US")).toThrow(/en-US/);
	});

	test("no dictionaries throws", () => {
		expect(() => createEngine(wasm, [])).toThrow(/dictionar/);
	});
});

describe("several dictionaries", () => {
	// pt-BR (VERO) accepts both spellings of facto and registo, so the variant
	// differences used here are casa-de-banho (pt-PT only) and contato (pt-BR only).
	test("a word is correct when any dictionary accepts it", () => {
		const engine = both();
		expect(engine.check("casa-de-banho")).toBe(true);
		expect(engine.check("casa-de-banho", "pt-PT")).toBe(true);
		expect(engine.check("casa-de-banho", "pt-BR")).toBe(false);
		expect(engine.check("contato")).toBe(true);
		expect(engine.check("contato", "pt-PT")).toBe(false);
		expect(engine.checkText("a casa-de-banho")).toEqual([]);
		expect(engine.checkText("a casa-de-banho", "pt-BR")).toEqual([
			{ word: "casa-de-banho", start: 2, end: 15, lang: "pt-BR" },
		]);
	});

	test("Misspelling.lang is the first dictionary's without a lang", () => {
		const text = "ortogafia";
		expect(both().checkText(text)[0]?.lang).toBe("pt-BR");
		expect(createEngine(wasm, [ptPT, ptBR]).checkText(text)[0]?.lang).toBe(
			"pt-PT",
		);
		expect(both().checkText(text, "pt-PT")[0]?.lang).toBe("pt-PT");
	});

	test("suggest uses the first dictionary when no lang is given", () => {
		const forBR = both().suggest("contatto", "pt-BR");
		const forPT = both().suggest("contatto", "pt-PT");
		expect(forBR[0]).toBe("contato");
		expect(forBR).not.toEqual(forPT);
		expect(both().suggest("contatto")).toEqual(forBR);
		expect(createEngine(wasm, [ptPT, ptBR]).suggest("contatto")).toEqual(forPT);
	});
});

describe("personal words and ignore", () => {
	test("addWord is accepted in every dictionary and exported", () => {
		const engine = both();
		expect(engine.check("Orthokitzz")).toBe(false);
		engine.addWord("Orthokitzz");
		for (const lang of [undefined, "pt-BR", "pt-PT"]) {
			expect(engine.check("Orthokitzz", lang)).toBe(true);
		}
		expect(engine.checkText("Orthokitzz")).toEqual([]);
		expect(engine.exportPersonal()).toEqual(["Orthokitzz"]);
	});

	test("addWord with a slash, twice and in NFD, exports one NFC entry", () => {
		const engine = brOnly();
		engine.addWord("a/b");
		engine.addWord("Várzea".normalize("NFD"));
		engine.addWord("Várzea");
		expect(engine.check("a/b")).toBe(true);
		expect(engine.exportPersonal()).toEqual(["a/b", "Várzea"]);
	});

	test("the personal option is loaded as if added", () => {
		const engine = createEngine(wasm, [ptBR, ptPT], ["Kubernetes", "Tiptap"]);
		expect(engine.checkText("Kubernetes e Tiptap")).toEqual([]);
		expect(engine.exportPersonal()).toEqual(["Kubernetes", "Tiptap"]);
	});

	test("ignore hides a word from checkText but not from exportPersonal", () => {
		const engine = brOnly();
		engine.ignore("ortogafia");
		expect(engine.checkText(paragraph).map((m) => m.word)).toEqual([
			"excessão",
			"concerteza",
		]);
		expect(engine.check("ortogafia")).toBe(true);
		expect(engine.exportPersonal()).toEqual([]);
	});
});

describe("skip rules in checkText", () => {
	const text = "veja http://exemplo.xyzq e XPTO e ortogafia";
	const words = (found: { word: string }[]) => found.map((m) => m.word);

	test("defaults skip URLs and keep acronyms checked", () => {
		expect(words(brOnly().checkText(text))).toEqual(["XPTO", "ortogafia"]);
	});

	test("an explicit list replaces the defaults", () => {
		expect(words(brOnly().checkText(text, undefined, ["acronyms"]))).toEqual([
			"exemplo.xyzq",
			"ortogafia",
		]);
		expect(words(brOnly().checkText(text, undefined, []))).toEqual([
			"exemplo.xyzq",
			"XPTO",
			"ortogafia",
		]);
	});
});

describe("ISO-8859-1 dictionary", () => {
	test("is decoded and checked", async () => {
		const loaded = await loadDictionary({
			lang: "x",
			aff: latin1("SET ISO8859-1\n"),
			dic: latin1("2\na\u00E7\u00E3o\ncaf\u00E9\n"),
		});
		const engine = createEngine(wasm, [loaded]);
		expect(engine.check("ação")).toBe(true);
		expect(engine.check("café")).toBe(true);
		expect(engine.check("acao")).toBe(false);
	});
});
