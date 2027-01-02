export interface Span {
	start: number;
	end: number;
}

/** The Tiptap document for a text: one paragraph per line, so the text reads back unchanged. */
export const toDocument = (text: string) => ({
	type: "doc",
	content: text
		.split("\n")
		.map((line) =>
			line
				? { type: "paragraph", content: [{ type: "text", text: line }] }
				: { type: "paragraph" },
		),
});

/** A character that would make the word next to it a different word. */
const WORD = /^[\p{L}\p{N}\p{M}'’-]/u;

/**
 * Carries the underlines of `before` over to `after`, so they stay on screen while the
 * next check runs. Words the edit changed or extended lose theirs.
 */
export function remapMisspellings<T extends Span>(
	before: string,
	after: string,
	marks: readonly T[],
): T[] {
	const limit = Math.min(before.length, after.length);
	let head = 0;
	while (head < limit && before[head] === after[head]) head++;
	let tail = 0;
	while (
		tail < limit - head &&
		before[before.length - 1 - tail] === after[after.length - 1 - tail]
	) {
		tail++;
	}
	const shift = after.length - before.length;

	return marks.flatMap((mark) => {
		if (mark.end <= head && !WORD.test(after.slice(mark.end))) return [mark];
		const start = mark.start + shift;
		if (
			mark.start >= before.length - tail &&
			!WORD.test(after.charAt(start - 1))
		) {
			return [{ ...mark, start, end: mark.end + shift }];
		}
		return [];
	});
}
