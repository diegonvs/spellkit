import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export interface Entry {
	/** npm name of the package generated from this entry. */
	package: string;
	/** npm name and version of the upstream tarball. */
	upstream: string;
	version: string;
	url: string;
	/** SHA-256 of `package/index.aff`, `package/index.dic` and `package/license` in the tarball. */
	aff: string;
	dic: string;
	license: string;
	/** The `license` field of the generated package.json. */
	packageLicense: string;
	/** Markdown for the README: what the upstream license file says and why `packageLicense` was chosen. */
	licenseNote: string;
	/** A license text that does not ship in the tarball, fetched and kept beside the upstream one. */
	extraLicense?: { file: string; url: string; sha256: string };
}

export const root = new URL("../", import.meta.url);
export const cacheDir = new URL(".cache/dicts/", root);
export const manifest: Record<string, Entry> = JSON.parse(
	readFileSync(new URL("scripts/dicts.json", root), "utf8"),
);

export const sha256 = (bytes: Uint8Array) =>
	createHash("sha256").update(bytes).digest("hex");
