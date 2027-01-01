import type { Node } from "@tiptap/pm/model";
import type { Transform } from "@tiptap/pm/transform";
import type { Block } from "./text.ts";

/** Textblocks that overlap `from..to`; an empty range selects the block that contains it. */
export function textblocksBetween(
	doc: Node,
	from: number,
	to: number,
): Block[] {
	const blocks: Block[] = [];
	const end = Math.min(to, doc.content.size);
	doc.nodesBetween(Math.min(from, end), end, (node, pos) => {
		if (!node.isTextblock) return true;
		blocks.push({ pos, node });
		return false;
	});
	return blocks;
}

export const allBlocks = (doc: Node): number[] =>
	textblocksBetween(doc, 0, doc.content.size).map(({ pos }) => pos);

/**
 * The start positions of the textblocks whose text may have changed. Earlier entries are
 * carried through the steps (and dropped when their block is gone), and every block that a
 * step touched is added. Result is sorted and unique.
 */
export function nextDirty(prev: readonly number[], tr: Transform): number[] {
	const { mapping, doc } = tr;
	const next = new Set<number>();
	for (const pos of prev) {
		const mapped = mapping.mapResult(pos, 1);
		if (!mapped.deletedAfter) next.add(mapped.pos);
	}
	mapping.maps.forEach((map, i) => {
		const rest = mapping.slice(i + 1);
		map.forEach((_from, _to, newFrom, newTo) => {
			const range = [rest.map(newFrom, -1), rest.map(newTo, 1)] as const;
			for (const { pos } of textblocksBetween(doc, ...range)) next.add(pos);
		});
	});
	return [...next]
		.filter((pos) => pos <= doc.content.size && doc.nodeAt(pos)?.isTextblock)
		.sort((a, b) => a - b);
}
