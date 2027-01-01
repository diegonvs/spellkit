import { describe, expect, it } from "vitest";
import { blockLanguage, blockText, LEAF, toDocPos } from "../src/text.ts";
import { br, doc, mention, p, pLang, quote } from "./support.ts";

describe("blockText", () => {
	it("is the plain text of a paragraph", () => {
		expect(blockText(p("a ortogafia"))).toBe("a ortogafia");
	});

	it("turns each leaf node into one U+FFFC so offsets keep mapping to positions", () => {
		const d = doc(p("um erro", br(), "ortogafia", mention(), "fim"));
		const block = d.child(0);
		const text = blockText(block);
		expect(text).toBe(`um erro${LEAF}ortogafia${LEAF}fim`);
		for (const word of ["ortogafia", "fim"]) {
			const start = text.indexOf(word);
			const from = toDocPos(0, start);
			expect(d.textBetween(from, from + word.length)).toBe(word);
		}
	});

	it("counts an emoji as two UTF-16 units, like the document does", () => {
		const d = doc(p("😀 ", br(), "erroo 😀 fim"));
		const text = blockText(d.child(0));
		const start = text.indexOf("erroo");
		const from = toDocPos(0, start);
		expect(d.textBetween(from, from + 5)).toBe("erroo");
		expect(text.indexOf("fim")).toBe(text.length - 3);
	});

	it("maps offsets of a later block through its start position", () => {
		const d = doc(p("primeiro"), p("segundo ", br(), "erroo"));
		const second = d.child(1);
		const pos = d.child(0).nodeSize;
		const start = blockText(second).indexOf("erroo");
		const from = toDocPos(pos, start);
		expect(d.textBetween(from, from + 5)).toBe("erroo");
	});
});

describe("blockLanguage", () => {
	const d = doc(
		p("sem lang"),
		pLang("pt-PT", "casa"),
		quote("pt-PT", p("dentro"), pLang("pt-BR", "outro")),
		quote(null, p("fora")),
	);
	const posOf = (index: number, ...inner: number[]) => {
		let pos = 0;
		for (let i = 0; i < index; i++) pos += d.child(i).nodeSize;
		let node = d.child(index);
		for (const i of inner) {
			pos += 1;
			for (let j = 0; j < i; j++) pos += node.child(j).nodeSize;
			node = node.child(i);
		}
		return pos;
	};

	it("falls back to the extension language, or none", () => {
		expect(blockLanguage(d, posOf(0), "pt-BR")).toBe("pt-BR");
		expect(blockLanguage(d, posOf(0), undefined)).toBeUndefined();
	});

	it("uses the lang attribute of the block itself", () => {
		expect(blockLanguage(d, posOf(1), "pt-BR")).toBe("pt-PT");
	});

	it("uses the nearest ancestor, and the block wins over it", () => {
		expect(blockLanguage(d, posOf(2, 0), "pt-BR")).toBe("pt-PT");
		expect(blockLanguage(d, posOf(2, 1), "pt-PT")).toBe("pt-BR");
	});

	it("ignores an ancestor whose lang is empty", () => {
		expect(blockLanguage(d, posOf(3, 0), "pt-BR")).toBe("pt-BR");
	});
});
