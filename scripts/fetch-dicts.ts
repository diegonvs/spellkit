import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { cacheDir, type Entry, manifest, sha256 } from "./manifest.ts";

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

/** Cached file name, path inside the tarball, expected SHA-256. */
const tarballFiles = (entry: Entry) =>
	[
		["index.aff", "package/index.aff", entry.aff],
		["index.dic", "package/index.dic", entry.dic],
		["license", "package/license", entry.license],
	] as const;

async function isCached(dir: URL, name: string, hash: string) {
	const path = new URL(name, dir);
	return existsSync(path) && sha256(await readFile(path)) === hash;
}

function verify(lang: string, name: string, bytes: Uint8Array, hash: string) {
	const actual = sha256(bytes);
	if (actual !== hash) {
		throw new Error(
			`${lang}: ${name} sha256 mismatch\n  expected ${hash}\n  actual   ${actual}`,
		);
	}
}

async function download(url: string) {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
	return new Uint8Array(await res.arrayBuffer());
}

async function fetchLang(lang: string, entry: Entry) {
	const dir = new URL(`${lang}/`, cacheDir);
	const { extraLicense } = entry;
	const wanted: [name: string, hash: string][] = tarballFiles(entry).map(
		([name, , hash]) => [name, hash],
	);
	if (extraLicense) wanted.push([extraLicense.file, extraLicense.sha256]);
	const missing: string[] = [];
	for (const [name, hash] of wanted) {
		if (!(await isCached(dir, name, hash))) missing.push(name);
	}
	if (missing.length === 0) {
		console.log(`${lang}: up to date`);
		return;
	}

	const writes: [name: string, bytes: Uint8Array][] = [];
	if (tarballFiles(entry).some(([name]) => missing.includes(name))) {
		const files = untar(gunzipSync(await download(entry.url)));
		for (const [name, inTar, hash] of tarballFiles(entry)) {
			const bytes = files.get(inTar);
			if (!bytes) throw new Error(`${lang}: ${inTar} missing from tarball`);
			verify(lang, inTar, bytes, hash);
			writes.push([name, bytes]);
		}
	}
	if (extraLicense && missing.includes(extraLicense.file)) {
		const bytes = await download(extraLicense.url);
		verify(lang, extraLicense.file, bytes, extraLicense.sha256);
		writes.push([extraLicense.file, bytes]);
	}
	await mkdir(dir, { recursive: true });
	for (const [name, bytes] of writes) {
		await writeFile(new URL(name, dir), bytes);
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
