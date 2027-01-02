import type { Node } from "@tiptap/pm/model";
import {
	AddMarkStep,
	AttrStep,
	RemoveMarkStep,
	type Step,
	type Transform,
} from "@tiptap/pm/transform";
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

/** What a step changed without moving any position, so its map is empty. */
function changedInPlace(step: Step, doc: Node): [number, number] | null {
	if (step instanceof AddMarkStep || step instanceof RemoveMarkStep) {
		return [step.from, step.to];
	}
	if (step instanceof AttrStep) {
		return [step.pos, step.pos + (doc.nodeAt(step.pos)?.nodeSize ?? 0)];
	}
	return null;
}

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
		const touch = (from: number, to: number) => {
			const range = [rest.map(from, -1), rest.map(to, 1)] as const;
			for (const { pos } of textblocksBetween(doc, ...range)) next.add(pos);
		};
		map.forEach((_from, _to, newFrom, newTo) => {
			touch(newFrom, newTo);
		});
		const step = tr.steps[i];
		const inPlace = step && changedInPlace(step, tr.docs[i] ?? doc);
		if (inPlace) touch(...inPlace);
	});
	return [...next]
		.filter((pos) => pos <= doc.content.size && doc.nodeAt(pos)?.isTextblock)
		.sort((a, b) => a - b);
}
