import assert from "node:assert/strict";
import { test } from "node:test";
import { switchLanguage } from "../src/state.ts";

const table = {
	"pt-BR": { sample: "amostra do Brasil" },
	"pt-PT": { sample: "amostra de Portugal" },
	"en-US": { sample: "an English sample" },
};

test("an untouched sample becomes the sample of the new language", () => {
	const next = switchLanguage(
		{ lang: "pt-BR", tab: "tiptap", text: "amostra do Brasil" },
		"en-US",
		table,
	);
	assert.deepEqual(next, {
		lang: "en-US",
		tab: "tiptap",
		text: "an English sample",
	});
});

test("text the user changed survives a language switch", () => {
	const next = switchLanguage(
		{ lang: "pt-BR", tab: "textarea", text: "meu texto" },
		"pt-PT",
		table,
	);
	assert.equal(next.text, "meu texto");
	assert.equal(next.lang, "pt-PT");
});

test("another language's sample is the user's text", () => {
	const next = switchLanguage(
		{ lang: "pt-BR", tab: "textarea", text: "an English sample" },
		"pt-PT",
		table,
	);
	assert.equal(next.text, "an English sample");
});
