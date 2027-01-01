import { Transform } from "@tiptap/pm/transform";
import { describe, expect, it } from "vitest";
import { allBlocks, nextDirty } from "../src/dirty.ts";
import { doc, p, schema } from "./support.ts";

// "aaaa" at 0, "bbbb" at 6, "cccc" at 12, in a document of size 18.
const three = () => doc(p("aaaa"), p("bbbb"), p("cccc"));

describe("allBlocks", () => {
	it("lists the start of every textblock, nested ones included", () => {
		expect(allBlocks(three())).toEqual([0, 6, 12]);
		expect(
			allBlocks(doc(p("a"), schema.node("blockquote", null, [p("b")]))),
		).toEqual([0, 4]);
	});
});

describe("nextDirty", () => {
	it("marks only the block that received an insertion", () => {
		const tr = new Transform(three()).insert(8, schema.text("x"));
		expect(nextDirty([], tr)).toEqual([6]);
	});

	it("marks only the block that lost text", () => {
		const tr = new Transform(three()).delete(14, 16);
		expect(nextDirty([], tr)).toEqual([12]);
	});

	it("marks both halves of a split block", () => {
		const tr = new Transform(three()).split(9);
		expect(nextDirty([], tr)).toEqual([6, 10]);
	});

	it("marks the merged block of a join and drops the block that disappeared", () => {
		const tr = new Transform(three()).join(6);
		expect(nextDirty([0, 6, 12], tr)).toEqual([0, 10]);
	});

	it("marks a pasted block and shifts the blocks that were already dirty", () => {
		const tr = new Transform(three()).insert(6, p("zz"));
		expect(nextDirty([12], tr)).toEqual([6, 16]);
	});

	it("keeps earlier dirty blocks after a later edit, moved by it", () => {
		const tr = new Transform(three())
			.insert(1, schema.text("xyz"))
			.insert(11, schema.text("q"));
		expect(nextDirty([6], tr)).toEqual([0, 9]);
	});

	it("drops a dirty block that was deleted", () => {
		const tr = new Transform(three()).delete(6, 12);
		expect(nextDirty([6], tr)).toEqual([]);
	});

	it("is empty for a transform that changes nothing", () => {
		expect(nextDirty([], new Transform(three()))).toEqual([]);
	});

	it("does not lose track of a block after two steps move it", () => {
		const tr = new Transform(three()).insert(0, p("n1")).insert(0, p("n2"));
		expect(nextDirty([12], tr)).toEqual([0, 4, 20]);
	});
});
