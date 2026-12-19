export interface Token {
	/** UTF-16 offsets into the original text. */
	start: number;
	end: number;
	/** The slice normalized to NFC. */
	word: string;
}

const segmenter = new Intl.Segmenter("und", { granularity: "word" });

/**
 * Word-like segments, with segments separated by exactly one hyphen joined into one
 * token. ICU already keeps apostrophes (U+0027, U+2019) inside words.
 */
export function tokenize(text: string): Token[] {
	const tokens: Token[] = [];
	let start = -1;
	let end = -1;
	let hyphenAt = -1;
	const flush = () => {
		if (start >= 0) {
			tokens.push({
				start,
				end,
				word: text.slice(start, end).normalize("NFC"),
			});
		}
		start = -1;
		hyphenAt = -1;
	};
	for (const { segment, index, isWordLike } of segmenter.segment(text)) {
		if (isWordLike) {
			if (start >= 0 && hyphenAt === end && index === end + 1) {
				end = index + segment.length;
				hyphenAt = -1;
			} else {
				flush();
				start = index;
				end = index + segment.length;
			}
		} else if (segment === "-" && start >= 0 && index === end) {
			hyphenAt = index;
		} else {
			flush();
		}
	}
	flush();
	return tokens;
}
