import assert from "node:assert/strict";
import { test } from "node:test";
import { remapMisspellings, toDocument } from "../src/text.ts";

const paragraph = (text: string) => ({
	type: "paragraph",
	content: [{ type: "text", text }],
});

test("each line is a paragraph, blank and trailing lines included", () => {
	assert.deepEqual(toDocument("um\n\ndois\n"), {
		type: "doc",
		content: [
			paragraph("um"),
			{ type: "paragraph" },
			paragraph("dois"),
			{ type: "paragraph" },
		],
	});
});

/** The words the remapped marks cover in the new text. */
const covered = (before: string, after: string, ...words: string[]) => {
	const marks = words.map((word) => {
		const start = before.indexOf(word);
		return { word, start, end: start + word.length };
	});
	return remapMisspellings(before, after, marks).map((mark) =>
		after.slice(mark.start, mark.end),
	);
};

test("typing elsewhere keeps and moves the underlines", () => {
	assert.deepEqual(
		covered(
			"um erors aqui exeção",
			"um erors bem aqui exeção",
			"erors",
			"exeção",
		),
		["erors", "exeção"],
	);
	assert.deepEqual(covered("erors fim", "no erors fim", "erors"), ["erors"]);
});

test("editing inside or against a word drops only its underline", () => {
	assert.deepEqual(
		covered("erors e exeção", "erorrs e exeção", "erors", "exeção"),
		["exeção"],
	);
	assert.deepEqual(covered("erors", "erorss", "erors"), []);
	assert.deepEqual(covered("um erors", "um xerors", "erors"), []);
});

test("a space or punctuation typed after a word keeps its underline", () => {
	assert.deepEqual(covered("erors", "erors ", "erors"), ["erors"]);
	assert.deepEqual(covered("erors", "erors.", "erors"), ["erors"]);
});

test("deleting a word removes its underline", () => {
	assert.deepEqual(covered("um erors fim", "um  fim", "erors"), []);
});
