import { readFileSync } from "node:fs";
import type { DictionarySource } from "../src/types.ts";

const here = (path: string) => new URL(path, import.meta.url);

export const readBytes = (url: URL): ArrayBuffer => {
	const bytes = readFileSync(url);
	return bytes.buffer.slice(
		bytes.byteOffset,
		bytes.byteOffset + bytes.byteLength,
	) as ArrayBuffer;
};

export const cachedDictionaryUrl = (lang: string, ext: "aff" | "dic") =>
	here(`../../../.cache/dicts/${lang}/index.${ext}`);

export const cachedDictionary = (lang: string): DictionarySource => ({
	lang,
	aff: readBytes(cachedDictionaryUrl(lang, "aff")),
	dic: readBytes(cachedDictionaryUrl(lang, "dic")),
});

export const wasmUrl = () =>
	here("../../../crates/orthokit-wasm/pkg/orthokit_wasm_bg.wasm");

export const paragraph = new TextDecoder().decode(
	readBytes(here("fixtures/paragraph.txt")),
);

export const latin1 = (text: string): ArrayBuffer =>
	Uint8Array.from(text, (c) => c.charCodeAt(0)).buffer;
