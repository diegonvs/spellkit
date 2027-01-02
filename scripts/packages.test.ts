// Packs the four published packages and checks what npm users would receive.
//   mise run check:packages        (builds first: the tarballs must carry dist)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { root } from "./manifest.ts";

const repo = fileURLToPath(root);
const work = mkdtempSync(join(tmpdir(), "orthokit-packages-"));
after(() => rmSync(work, { recursive: true, force: true }));

const dictFiles = ["index.js", "index.d.ts", "index.aff", "index.dic"];
const packages: Record<string, string[]> = {
	core: [
		"dist/index.js",
		"dist/index.d.ts",
		"dist/worker.js",
		"dist/orthokit_wasm_bg.wasm",
		"NOTICE",
	],
	tiptap: ["dist/index.js", "dist/index.d.ts"],
	"dict-pt-br": dictFiles,
	"dict-pt-pt": dictFiles,
};

for (const [dir, expected] of Object.entries(packages)) {
	const out = execFileSync(
		"pnpm",
		["pack", "--pack-destination", work, "--json"],
		{ cwd: join(repo, "packages", dir), encoding: "utf8" },
	);
	const packed = JSON.parse(out);
	const files: string[] = packed.files.map(
		(file: { path: string }) => file.path,
	);
	const read = (name: string) =>
		execFileSync("tar", ["-xOf", packed.filename, `package/${name}`], {
			encoding: "utf8",
		});
	const manifest = JSON.parse(read("package.json"));

	test(`${dir}: the tarball has every file the package needs`, () => {
		for (const name of [...expected, "LICENSE", "README.md"]) {
			assert.ok(files.includes(name), `missing ${name} in ${files.join(", ")}`);
		}
	});

	test(`${dir}: package.json can be published`, () => {
		assert.equal(manifest.name, `@orthokit/${dir}`);
		assert.notEqual(
			manifest.private,
			true,
			"private packages are not published",
		);
		assert.ok(manifest.description, "no description");
		assert.ok(manifest.license, "no license");
		assert.ok(manifest.keywords?.length > 0, "no keywords");
		assert.equal(manifest.homepage, "https://diegonvs.github.io/spellkit/");
		assert.deepEqual(manifest.bugs, {
			url: "https://github.com/diegonvs/spellkit/issues",
		});
		// npm rejects provenance when this URL is not the repository that built it.
		assert.deepEqual(manifest.repository, {
			type: "git",
			url: "git+https://github.com/diegonvs/spellkit.git",
			directory: `packages/${dir}`,
		});
		assert.doesNotMatch(JSON.stringify(manifest), /workspace:/);
	});

	// pnpm pack adds the repository LICENSE to a package that has none.
	if (!dir.startsWith("dict-")) {
		test(`${dir}: ships the repository LICENSE`, () => {
			assert.equal(
				read("LICENSE"),
				readFileSync(join(repo, "LICENSE"), "utf8"),
			);
		});
	}
	if (expected.includes("NOTICE")) {
		test(`${dir}: ships the repository NOTICE`, () => {
			assert.equal(read("NOTICE"), readFileSync(join(repo, "NOTICE"), "utf8"));
		});
	}
}

const notice = readFileSync(join(repo, "NOTICE"), "utf8");
const assertNamed = (name: string, version: string) =>
	assert.ok(
		notice.includes(`  ${name} ${version}\n`),
		`NOTICE does not name ${name} ${version}`,
	);

test("NOTICE names every crate that Cargo links into the wasm", () => {
	const tree = execFileSync(
		"cargo",
		[
			...["tree", "--locked", "-p", "orthokit-wasm"],
			...["--target", "wasm32-unknown-unknown"],
			...["-e", "normal,no-proc-macro", "--prefix", "none", "-f", "{p}"],
		],
		{ cwd: repo, encoding: "utf8" },
	);
	const crates = [...tree.matchAll(/^(\S+) v(\S+)/gm)].filter(
		([, name]) => name !== "orthokit-wasm",
	);
	assert.ok(crates.length > 0, "cargo tree lists no crates");
	for (const [, name, version] of crates) {
		assertNamed(name as string, version as string);
	}
});

// The standard library brings crates that are not in Cargo.lock, such as dlmalloc. The
// source paths in panic messages name them.
test("NOTICE names the crates and the Rust version found in the built wasm", () => {
	const wasm = readFileSync(
		join(repo, "packages/core/dist/orthokit_wasm_bg.wasm"),
		"latin1",
	);
	const crates = [...wasm.matchAll(/\/([a-z][\w-]*)-(\d+\.\d+\.\d+)\/src\//g)];
	assert.ok(crates.length > 0, "the wasm has no crate paths");
	for (const [, name, version] of crates) {
		assertNamed(name as string, version as string);
	}
	const toolchain = readFileSync(join(repo, "rust-toolchain.toml"), "utf8");
	const rust = /channel = "([^"]+)"/.exec(toolchain)?.[1];
	assert.ok(rust, "rust-toolchain.toml has no channel");
	assertNamed("Rust standard library", rust);
});

test("NOTICE links the source of the Spellbook version it names", () => {
	const version = /^ {2}spellbook (\S+)$/m.exec(notice)?.[1];
	assert.ok(version, "NOTICE does not name spellbook");
	assert.ok(notice.includes(`/spellbook/tree/v${version}\n`));
});
