import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";

interface Entry {
	url: string;
	aff: string;
	dic: string;
}

const root = new URL("../", import.meta.url);
const cacheDir = new URL(".cache/dicts/", root);
const manifest: Record<string, Entry> = JSON.parse(
	await readFile(new URL("scripts/dicts.json", root), "utf8"),
);

const sha256 = (bytes: Uint8Array) =>
	createHash("sha256").update(bytes).digest("hex");

function untar(tar: Uint8Array): Map<string, Uint8Array> {
	const files = new Map<string, Uint8Array>();
	const text = (start: number, end: number) =>
		new TextDecoder().decode(tar.subarray(start, end)).replace(/\0.*$/s, "");
	for (let at = 0; at + 512 <= tar.length; ) {
		const name = text(at, at + 100);
		if (name === "") break;
		const size = Number.parseInt(text(at + 124, at + 136), 8);
		files.set(name, tar.subarray(at + 512, at + 512 + size));
		at += 512 + Math.ceil(size / 512) * 512;
	}
	return files;
}

async function isValid(lang: string, entry: Entry) {
	for (const ext of ["aff", "dic"] as const) {
		const path = new URL(`${lang}/index.${ext}`, cacheDir);
		if (!existsSync(path) || sha256(await readFile(path)) !== entry[ext]) {
			return false;
		}
	}
	return true;
}

async function fetchLang(lang: string, entry: Entry) {
	if (await isValid(lang, entry)) {
		console.log(`${lang}: up to date`);
		return;
	}
	const res = await fetch(entry.url);
	if (!res.ok) throw new Error(`${lang}: GET ${entry.url} -> ${res.status}`);
	const files = untar(gunzipSync(new Uint8Array(await res.arrayBuffer())));
	const verified = (["aff", "dic"] as const).map((ext) => {
		const bytes = files.get(`package/index.${ext}`);
		if (!bytes) throw new Error(`${lang}: index.${ext} missing from tarball`);
		const actual = sha256(bytes);
		if (actual !== entry[ext]) {
			throw new Error(
				`${lang}: index.${ext} sha256 mismatch\n  expected ${entry[ext]}\n  actual   ${actual}`,
			);
		}
		return [ext, bytes] as const;
	});
	const dir = new URL(`${lang}/`, cacheDir);
	await mkdir(dir, { recursive: true });
	for (const [ext, bytes] of verified) {
		await writeFile(new URL(`index.${ext}`, dir), bytes);
	}
	console.log(`${lang}: downloaded and verified`);
}

try {
	for (const [lang, entry] of Object.entries(manifest)) {
		await fetchLang(lang, entry);
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
}
