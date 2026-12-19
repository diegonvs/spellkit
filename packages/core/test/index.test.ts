import { describe, expect, test } from "vitest";
import { createSpellchecker } from "../src/index.ts";
import { cachedDictionary, paragraph, readBytes, wasmUrl } from "./support.ts";

const wasm = readBytes(wasmUrl());

const make = (langs: string[] = ["pt-BR"], personal?: string[]) =>
	createSpellchecker({
		dictionaries: langs.map(cachedDictionary),
		personal,
		worker: false,
		wasm,
	});

describe("createSpellchecker with worker: false", () => {
	test("is synchronous, and calls made before ready wait for it", async () => {
		const spellchecker = make();
		const early = spellchecker.check("ortografia");
		await spellchecker.ready;
		expect(await early).toBe(true);
		expect(await spellchecker.check("ortogafia")).toBe(false);
	});

	test("checkText flags the three typos with UTF-16 offsets", async () => {
		const found = await make().checkText(paragraph);
		expect(found.map((m) => m.word)).toEqual([
			"excessão",
			"concerteza",
			"ortogafia",
		]);
		for (const m of found) {
			expect(paragraph.slice(m.start, m.end)).toBe(m.word);
			expect(m.lang).toBe("pt-BR");
		}
	});

	test("suggest honors lang and limit", async () => {
		const spellchecker = make();
		expect(await spellchecker.suggest("ortogafia")).toContain("ortografia");
		expect(await spellchecker.suggest("ortogafia", { limit: 1 })).toHaveLength(
			1,
		);
	});

	test("skip rules are passed through", async () => {
		const spellchecker = make();
		const text = "veja XPTO";
		expect(await spellchecker.checkText(text)).toEqual([
			{ word: "XPTO", start: 5, end: 9, lang: "pt-BR" },
		]);
		expect(await spellchecker.checkText("veja http://exemplo.xyzq")).toEqual(
			[],
		);
		expect(
			await spellchecker.checkText("veja http://exemplo.xyzq", { skip: [] }),
		).toHaveLength(1);
	});

	test("multi-language: each variant word belongs to one dictionary", async () => {
		const spellchecker = make(["pt-BR", "pt-PT"]);
		expect(await spellchecker.check("casa-de-banho")).toBe(true);
		expect(await spellchecker.check("casa-de-banho", "pt-PT")).toBe(true);
		expect(await spellchecker.check("casa-de-banho", "pt-BR")).toBe(false);
		expect(await spellchecker.check("contato")).toBe(true);
		expect(await spellchecker.check("contato", "pt-BR")).toBe(true);
		expect(await spellchecker.check("contato", "pt-PT")).toBe(false);
		expect(
			await spellchecker.checkText("a casa-de-banho", { lang: "pt-BR" }),
		).toEqual([{ word: "casa-de-banho", start: 2, end: 15, lang: "pt-BR" }]);
	});

	test("addWord, ignore, personal and exportPersonal", async () => {
		const spellchecker = make(["pt-BR"], ["Kubernetes"]);
		expect(await spellchecker.check("Orthokitzz")).toBe(false);
		await spellchecker.addWord("Orthokitzz");
		expect(await spellchecker.check("Orthokitzz")).toBe(true);
		await spellchecker.ignore("ortogafia");
		expect(await spellchecker.check("ortogafia")).toBe(true);
		expect(await spellchecker.exportPersonal()).toEqual([
			"Kubernetes",
			"Orthokitzz",
		]);
	});

	test("the caller's ArrayBuffers are not detached", async () => {
		const dictionaries = ["pt-BR"].map(cachedDictionary);
		const sizes = dictionaries.map(
			({ aff }) => (aff as ArrayBuffer).byteLength,
		);
		const spellchecker = createSpellchecker({
			dictionaries,
			worker: false,
			wasm,
		});
		await spellchecker.ready;
		expect(wasm.byteLength).toBeGreaterThan(0);
		expect(
			dictionaries.map(({ aff }) => (aff as ArrayBuffer).byteLength),
		).toEqual(sizes);
	});

	test("a bad wasm rejects ready and every call with the reason", async () => {
		const spellchecker = createSpellchecker({
			dictionaries: [cachedDictionary("pt-BR")],
			worker: false,
			wasm: new ArrayBuffer(8),
		});
		await expect(spellchecker.ready).rejects.toThrow();
		await expect(spellchecker.check("a")).rejects.toThrow();
	});

	test("dispose rejects pending and later calls", async () => {
		const spellchecker = make();
		const pending = spellchecker.check("ortografia");
		spellchecker.dispose();
		await expect(pending).rejects.toThrow(/disposed/);
		await expect(spellchecker.ready).rejects.toThrow(/disposed/);
		await expect(spellchecker.checkText("a")).rejects.toThrow(/disposed/);
	});
});
