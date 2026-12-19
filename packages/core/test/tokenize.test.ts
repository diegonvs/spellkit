import { describe, expect, test } from "vitest";
import { tokenize } from "../src/tokenize.ts";

type Case = [name: string, text: string, tokens: [number, number, string][]];

const cases: Case[] = [
	["empty input", "", []],
	["punctuation only", "... ,; !? \u2014 ()", []],
	[
		"plain words",
		"ortografia correta",
		[
			[0, 10, "ortografia"],
			[11, 18, "correta"],
		],
	],
	[
		"hyphenated compound: guarda-chuva",
		"guarda-chuva",
		[[0, 12, "guarda-chuva"]],
	],
	["hyphenated compound: bem-estar", "bem-estar", [[0, 9, "bem-estar"]]],
	["clitic: dá-lo", "dá-lo", [[0, 5, "dá-lo"]]],
	["clitic: fazia-se", "fazia-se", [[0, 8, "fazia-se"]]],
	["ASCII apostrophe: d'água", "d'água", [[0, 6, "d'água"]]],
	[
		"typographic apostrophe: d\u2019água",
		"d\u2019água",
		[[0, 6, "d\u2019água"]],
	],
	[
		"quotes around a word are not part of it",
		"'olá' \u201Cmundo\u201D",
		[
			[1, 4, "olá"],
			[7, 12, "mundo"],
		],
	],
	[
		"trailing hyphen does not join",
		"foo- bar",
		[
			[0, 3, "foo"],
			[5, 8, "bar"],
		],
	],
	["leading hyphen is not part of the word", "-foo", [[1, 4, "foo"]]],
	[
		"doubled hyphen does not join",
		"a--b",
		[
			[0, 1, "a"],
			[3, 4, "b"],
		],
	],
	[
		"a hyphen between spaces does not join",
		"a - b",
		[
			[0, 1, "a"],
			[4, 5, "b"],
		],
	],
	[
		"punctuation after a compound",
		"dá-lo, fazia-se.",
		[
			[0, 5, "dá-lo"],
			[7, 15, "fazia-se"],
		],
	],
	[
		"emoji between words keeps UTF-16 offsets",
		"olá\u{1F600}mundo",
		[
			[0, 3, "olá"],
			[5, 10, "mundo"],
		],
	],
	[
		"emoji before a compound",
		"\u{1F600} guarda-chuva \u{1F600}",
		[[3, 15, "guarda-chuva"]],
	],
	[
		"emoji ZWJ sequence",
		"a \u{1F468}\u200D\u{1F469}\u200D\u{1F467} b",
		[
			[0, 1, "a"],
			[11, 12, "b"],
		],
	],
	[
		"NFD input: offsets into the original, word in NFC",
		"ação está".normalize("NFD"),
		[
			[0, 6, "ação"],
			[7, 12, "está"],
		],
	],
	[
		"numbers are tokens",
		"3º e 1.000,50 reais",
		[
			[0, 2, "3º"],
			[3, 4, "e"],
			[5, 13, "1.000,50"],
			[14, 19, "reais"],
		],
	],
	[
		"line breaks separate words",
		"um\ndois\r\ntrês",
		[
			[0, 2, "um"],
			[3, 7, "dois"],
			[9, 13, "três"],
		],
	],
];

describe("tokenize", () => {
	test.each(cases)("%s", (_name, text, expected) => {
		const tokens = tokenize(text);
		expect(tokens.map((t) => [t.start, t.end, t.word])).toEqual(expected);
		for (const { start, end, word } of tokens) {
			expect(text.slice(start, end).normalize("NFC")).toBe(word);
		}
	});

	test("NFD offsets differ from the NFC length", () => {
		const nfd = "ação".normalize("NFD");
		expect(nfd.length).toBeGreaterThan("ação".length);
		expect(tokenize(nfd)[0]).toEqual({
			start: 0,
			end: nfd.length,
			word: "ação",
		});
	});
});
