import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { cacheDir, manifest, packaged, root, sha256 } from "./manifest.ts";

const repo = fileURLToPath(root);

test("en-US is downloaded and verified, but not packaged", () => {
	const entry = manifest["en-US"];
	assert.ok(entry, "scripts/dicts.json has no en-US entry");
	for (const [file, hash] of [
		["index.aff", entry.aff],
		["index.dic", entry.dic],
		["license", entry.license],
	] as const) {
		assert.equal(
			sha256(readFileSync(new URL(`en-US/${file}`, cacheDir))),
			hash,
		);
	}
	assert.deepEqual(Object.keys(packaged), ["pt-BR", "pt-PT"]);
	assert.equal(existsSync(join(repo, "packages/dict-en-us")), false);
});

for (const [lang, entry] of Object.entries(packaged)) {
	const dir = join(repo, "packages", entry.package.split("/")[1] as string);
	const read = (name: string) => readFileSync(join(dir, name));
	const pkg = () => JSON.parse(read("package.json").toString("utf8"));

	test(`${lang}: committed files match the generator`, () => {
		const run = spawnSync(
			process.execPath,
			["scripts/dict-packages.ts", "--check"],
			{ cwd: repo, encoding: "utf8" },
		);
		assert.equal(run.status, 0, run.stderr);
	});

	test(`${lang}: LICENSE is the upstream file, unmodified`, () => {
		assert.equal(sha256(read("LICENSE")), entry.license);
	});

	test(`${lang}: package.json`, () => {
		const json = pkg();
		assert.equal(json.name, entry.package);
		assert.equal(json.private, true);
		assert.equal(json.type, "module");
		assert.equal(json.license, entry.packageLicense);
		assert.deepEqual(json.peerDependencies, {
			"@orthokit/core": "workspace:^",
		});
	});

	test(`${lang}: README records the provenance`, () => {
		const readme = read("README.md").toString("utf8");
		for (const text of [
			`${entry.upstream} ${entry.version}`,
			entry.url,
			entry.aff,
			entry.dic,
			entry.license,
			entry.licenseNote,
		]) {
			assert.ok(readme.includes(text), `README lacks: ${text}`);
		}
	});

	test(`${lang}: the default export points at the unmodified files beside it`, async () => {
		const { default: dict } = await import(join(dir, "index.js"));
		assert.deepEqual(Object.keys(dict), ["lang", "aff", "dic"]);
		assert.equal(dict.lang, lang);
		for (const ext of ["aff", "dic"] as const) {
			assert.ok(dict[ext] instanceof URL);
			const path = fileURLToPath(dict[ext]);
			assert.equal(path, join(dir, `index.${ext}`));
			assert.equal(sha256(readFileSync(path)), entry[ext]);
		}
	});

	test(`${lang}: index.d.ts types the export as core's DictionarySource`, (t) => {
		const tmp = mkdtempSync(join(tmpdir(), "orthokit-types-"));
		t.after(() => rmSync(tmp, { recursive: true, force: true }));
		writeFileSync(
			join(tmp, "check.ts"),
			[
				`import type { DictionarySource } from "@orthokit/core";`,
				`import dict from "${entry.package}";`,
				"export const ok: DictionarySource = dict;",
				`// @ts-expect-error lang is a string`,
				"export const bad: number = dict.lang;",
			].join("\n"),
		);
		writeFileSync(
			join(tmp, "tsconfig.json"),
			JSON.stringify({
				extends: join(repo, "tsconfig.base.json"),
				compilerOptions: {
					allowImportingTsExtensions: true,
					paths: {
						"@orthokit/core": [join(repo, "packages/core/src/index.ts")],
						[entry.package]: [join(dir, "index.d.ts")],
					},
				},
				files: ["check.ts"],
			}),
		);
		const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", tmp], {
			cwd: repo,
			encoding: "utf8",
		});
		assert.equal(tsc.status, 0, tsc.stdout + tsc.stderr);
	});

	test(`${lang}: pnpm pack ships the dictionary, the LICENSE and the README`, () => {
		const out = execFileSync("pnpm", ["pack", "--dry-run", "--json"], {
			cwd: dir,
			encoding: "utf8",
		});
		const files: string[] = JSON.parse(out).files.map(
			(file: { path: string }) => file.path,
		);
		const expected = [
			"index.js",
			"index.d.ts",
			"index.aff",
			"index.dic",
			"LICENSE",
			"README.md",
			"package.json",
		];
		assert.deepEqual(files.sort(), expected.sort());
	});
}
