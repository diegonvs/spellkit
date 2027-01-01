import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export interface Entry {
	/** npm name and version of the upstream tarball. */
	upstream: string;
	version: string;
	url: string;
	/** SHA-256 of `package/index.aff`, `package/index.dic` and `package/license` in the tarball. */
	aff: string;
	dic: string;
	license: string;
}

/** An entry that also becomes a `packages/dict-*` package. */
export interface PackagedEntry extends Entry {
	/** npm name of the package generated from this entry. */
	package: string;
	/** The `license` field of the generated package.json. */
	packageLicense: string;
	/** Markdown for the README: what the upstream license file says and why `packageLicense` was chosen. */
	licenseNote: string;
}

export const root = new URL("../", import.meta.url);
export const cacheDir = new URL(".cache/dicts/", root);
export const manifest: Record<string, Entry | PackagedEntry> = JSON.parse(
	readFileSync(new URL("scripts/dicts.json", root), "utf8"),
);
export const packaged: Record<string, PackagedEntry> = Object.fromEntries(
	Object.entries(manifest).filter(
		(pair): pair is [string, PackagedEntry] => "package" in pair[1],
	),
);

export const sha256 = (bytes: Uint8Array) =>
	createHash("sha256").update(bytes).digest("hex");
