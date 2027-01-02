import type { Node } from "@tiptap/pm/model";

/** Stands for one position of a non-text inline node, so string offsets stay document offsets. */
export const LEAF = "\uFFFC";

/** A textblock and the position just before it. */
export interface Block {
	pos: number;
	node: Node;
}

/** The block's text, with `LEAF` in place of code and of anything that is not text. */
export function blockText(block: Node): string {
	let text = "";
	block.forEach((child) => {
		const isCode =
			block.type.spec.code || child.marks.some((mark) => mark.type.spec.code);
		text += child.isText && !isCode ? child.text : LEAF.repeat(child.nodeSize);
	});
	return text;
}

/** Document position of a UTF-16 offset into `blockText` of the block that starts at `blockPos`. */
export const toDocPos = (blockPos: number, offset: number) =>
	blockPos + 1 + offset;

/** The `lang` attribute of the block or its nearest ancestor that has one, else `fallback`. */
export function blockLanguage(
	doc: Node,
	blockPos: number,
	fallback: string | undefined,
): string | undefined {
	const $pos = doc.resolve(blockPos + 1);
	for (let depth = $pos.depth; depth > 0; depth--) {
		const lang: unknown = $pos.node(depth).attrs.lang;
		if (typeof lang === "string" && lang !== "") return lang;
	}
	return fallback;
}
