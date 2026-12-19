import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { initSync, Speller } from "../pkg/orthokit_wasm.js";

const repo = new URL("../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, repo));

initSync({ module: read("crates/orthokit-wasm/pkg/orthokit_wasm_bg.wasm") });
const dict = (ext: "aff" | "dic") =>
	read(`.cache/dicts/pt-BR/index.${ext}`).toString("utf8");
const speller = new Speller(dict("aff"), dict("dic"));

test("accepts a correct word", () => {
	assert.equal(speller.check("ortografia"), true);
});

test("rejects a misspelling", () => {
	assert.equal(speller.check("ortogafia"), false);
});

test("suggests the correction and drops parts that are not words", () => {
	const suggestions = speller.suggest("ortogafia", 100);
	assert.ok(suggestions.includes("ortografia"), suggestions.join(", "));
	assert.ok(!suggestions.includes("o rtogafia"));
	for (const suggestion of suggestions) {
		for (const part of suggestion.split(" ")) {
			assert.ok(part !== "" && speller.check(part), `${suggestion}: ${part}`);
		}
	}
	assert.equal(speller.suggest("ortogafia", 3).length, 3);
});

test("add_word keeps a slash inside the word", () => {
	assert.equal(speller.check("orthokit/wasm"), false);
	speller.add_word("orthokit/wasm");
	assert.equal(speller.check("orthokit/wasm"), true);
	assert.equal(speller.check("orthokit"), false);
});

test("an invalid .aff throws a readable Error", () => {
	assert.throws(() => new Speller("SET UTF-8\nPFX A Y many\n", "0\n"), {
		name: "Error",
		message: /\.aff/,
	});
});
