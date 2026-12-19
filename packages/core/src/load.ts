import type { DictionarySource, Source } from "./types.ts";

export interface LoadedDictionary {
	lang: string;
	aff: string;
	dic: string;
}

/**
 * Reads a source as bytes. `fetch` handles http(s): and data: URLs and, in browsers,
 * relative paths. Node's `fetch` rejects `file:` URLs, so those are read with
 * `node:fs/promises`; a bare filesystem path is not a URL and is not supported, pass
 * `pathToFileURL(path)` instead.
 */
export async function loadBytes(
	source: string | URL | ArrayBuffer,
): Promise<Uint8Array> {
	if (source instanceof ArrayBuffer) return new Uint8Array(source);
	const href = String(source);
	if (href.startsWith("file:")) {
		const specifier = "node:fs/promises";
		const { readFile } = (await import(
			/* @vite-ignore */ /* webpackIgnore: true */ specifier
		)) as { readFile(url: URL): Promise<Uint8Array> };
		return readFile(new URL(href));
	}
	const response = await fetch(source);
	if (!response.ok) throw new Error(`${href}: HTTP ${response.status}`);
	return new Uint8Array(await response.arrayBuffer());
}

const read = (source: Source): Promise<Uint8Array | string> =>
	typeof source === "object" && "text" in source
		? Promise.resolve(source.text)
		: loadBytes(source);

const SET = /^(?:\u00EF\u00BB\u00BF)?\s*SET[ \t]+(\S+)/m;

/** Hunspell names `SET` charsets that TextDecoder spells differently. */
function decoderLabel(charset: string): string {
	return charset.toLowerCase().replace(/^microsoft-cp(\d+)$/, "windows-$1");
}

function charsetOf(aff: Uint8Array | string): string {
	const text =
		typeof aff === "string" ? aff : new TextDecoder("latin1").decode(aff);
	return SET.exec(text)?.[1] ?? "UTF-8";
}

function decode(raw: Uint8Array | string, charset: string): string {
	if (typeof raw === "string") return raw;
	try {
		return new TextDecoder(decoderLabel(charset)).decode(raw);
	} catch {
		throw new Error(`Unsupported dictionary encoding "${charset}" in .aff SET`);
	}
}

/**
 * Loads both files in parallel and decodes them with the `SET` charset of the .aff
 * (UTF-8 when absent). `{ text }` sources are already strings and are not decoded.
 */
export async function loadDictionary({
	lang,
	aff,
	dic,
}: DictionarySource): Promise<LoadedDictionary> {
	const [affRaw, dicRaw] = await Promise.all([read(aff), read(dic)]);
	const charset = charsetOf(affRaw);
	return { lang, aff: decode(affRaw, charset), dic: decode(dicRaw, charset) };
}
