import type { Token } from "./tokenize.ts";
import type { SkipRule } from "./types.ts";

/**
 * A span rule marks ranges of the text; a token rule tests one NFC token.
 * A token that overlaps a span or matches a token rule is not checked.
 */
type Matcher = { span: RegExp } | { token: RegExp };

const MATCHERS: Record<SkipRule, Matcher> = {
	urls: {
		span: /(?<![\p{L}\p{N}])(?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,;:!?)\]}]/giu,
	},
	emails: {
		span: /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu,
	},
	inlineCode: { span: /`[^`\n]+`/g },
	// Any digit, so "1.000,50", "3º", "mp3" and "10h30" are all skipped.
	numbers: { token: /\p{Nd}/u },
	camelCase: { token: /\p{Ll}\p{Lu}/u },
	snakeCase: { token: /_/ },
	acronyms: { token: /^\p{Lu}{2,}$/u },
};

export const DEFAULT_SKIP_RULES: SkipRule[] = [
	"urls",
	"emails",
	"numbers",
	"camelCase",
	"snakeCase",
	"inlineCode",
];

export function applySkipRules(
	text: string,
	tokens: Token[],
	rules: SkipRule[],
): Token[] {
	const spanRules: RegExp[] = [];
	const tokenRules: RegExp[] = [];
	for (const rule of rules) {
		const matcher = MATCHERS[rule];
		if ("span" in matcher) spanRules.push(matcher.span);
		else tokenRules.push(matcher.token);
	}
	const spans = spanRules
		.flatMap((re) =>
			[...text.matchAll(re)].map((m) => ({
				start: m.index,
				end: m.index + m[0].length,
			})),
		)
		.sort((a, b) => a.start - b.start);

	let next = 0;
	return tokens.filter((token) => {
		while ((spans[next]?.end ?? Number.POSITIVE_INFINITY) <= token.start) {
			next++;
		}
		if ((spans[next]?.start ?? Number.POSITIVE_INFINITY) < token.end) {
			return false;
		}
		return !tokenRules.some((re) => re.test(token.word));
	});
}
