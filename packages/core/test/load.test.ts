import { afterEach, describe, expect, test, vi } from "vitest";
import { loadDictionary } from "../src/load.ts";
import {
	cachedDictionary,
	cachedDictionaryUrl,
	latin1,
	readBytes,
} from "./support.ts";

afterEach(() => vi.unstubAllGlobals());

const dataUrl = (text: string) =>
	`data:text/plain;base64,${btoa(String.fromCharCode(...new TextEncoder().encode(text)))}`;

describe("loadDictionary", () => {
	test("UTF-8 files from the cache, as ArrayBuffers", async () => {
		const loaded = await loadDictionary(cachedDictionary("pt-BR"));
		expect(loaded.lang).toBe("pt-BR");
		expect(loaded.aff).toMatch(/^SET UTF-8/);
		expect(loaded.dic).toContain("\nortografia");
		expect(loaded.dic).toContain("ç");
	});

	test("ISO-8859-1 .aff and .dic are decoded with the SET charset", async () => {
		const loaded = await loadDictionary({
			lang: "x",
			aff: latin1("SET ISO8859-1\nTRY a\u00E7\u00E3o\n"),
			dic: latin1("2\na\u00E7\u00E3o\ncaf\u00E9\n"),
		});
		expect(loaded.aff).toContain("TRY a\u00E7\u00E3o");
		expect(loaded.dic).toBe("2\na\u00E7\u00E3o\ncaf\u00E9\n");
	});

	test("SET names Hunspell uses and TextDecoder spells differently", async () => {
		const loaded = await loadDictionary({
			lang: "ru",
			aff: latin1("SET microsoft-cp1251\n"),
			dic: Uint8Array.from([0x31, 0x0a, 0xe0, 0xe1, 0x0a]).buffer,
		});
		expect(loaded.dic).toBe("1\n\u0430\u0431\n");
	});

	test("without SET the files are UTF-8", async () => {
		const bytes = new TextEncoder().encode("1\nação\n");
		const loaded = await loadDictionary({
			lang: "x",
			aff: latin1("TRY a\n"),
			dic: bytes.buffer as ArrayBuffer,
		});
		expect(loaded.dic).toBe("1\nação\n");
	});

	test("a UTF-8 BOM before SET is ignored", async () => {
		const bytes = Uint8Array.from([
			0xef,
			0xbb,
			0xbf,
			...new TextEncoder().encode("SET ISO8859-1\n"),
		]);
		const loaded = await loadDictionary({
			lang: "x",
			aff: bytes.buffer,
			dic: latin1("1\ncaf\u00E9\n"),
		});
		expect(loaded.dic).toBe("1\ncaf\u00E9\n");
	});

	test("{ text } is used as is and never decoded", async () => {
		const loaded = await loadDictionary({
			lang: "x",
			aff: { text: "SET ISO8859-1\n" },
			dic: { text: "1\nação\n" },
		});
		expect(loaded).toEqual({
			lang: "x",
			aff: "SET ISO8859-1\n",
			dic: "1\nação\n",
		});
	});

	test("the .aff text still sets the charset of a binary .dic", async () => {
		const loaded = await loadDictionary({
			lang: "x",
			aff: { text: "SET ISO8859-1\n" },
			dic: latin1("1\ncaf\u00E9\n"),
		});
		expect(loaded.dic).toBe("1\ncaf\u00E9\n");
	});

	test("string and URL sources are fetched (data: URLs)", async () => {
		const loaded = await loadDictionary({
			lang: "x",
			aff: dataUrl("SET UTF-8\n"),
			dic: new URL(dataUrl("1\nação\n")),
		});
		expect(loaded.aff).toBe("SET UTF-8\n");
		expect(loaded.dic).toBe("1\nação\n");
	});

	test("file: URLs are read with node:fs because Node's fetch rejects them", async () => {
		const aff = cachedDictionaryUrl("pt-PT", "aff");
		const expected = new TextDecoder().decode(readBytes(aff));
		const asUrl = await loadDictionary({
			lang: "pt-PT",
			aff,
			dic: cachedDictionaryUrl("pt-PT", "dic"),
		});
		const asString = await loadDictionary({
			lang: "pt-PT",
			aff: aff.href,
			dic: { text: "0\n" },
		});
		expect(asUrl.aff).toBe(expected);
		expect(asString.aff).toBe(expected);
	});

	test("a failed fetch names the source and the status", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("", { status: 404 })),
		);
		await expect(
			loadDictionary({
				lang: "x",
				aff: "https://example.test/index.aff",
				dic: { text: "0\n" },
			}),
		).rejects.toThrow("https://example.test/index.aff: HTTP 404");
	});

	test("an unknown charset fails with the name", async () => {
		await expect(
			loadDictionary({
				lang: "x",
				aff: { text: "SET NOPE-1\n" },
				dic: latin1("0\n"),
			}),
		).rejects.toThrow(/NOPE-1/);
	});
});
