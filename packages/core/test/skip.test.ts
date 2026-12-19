import { describe, expect, test } from "vitest";
import { applySkipRules, DEFAULT_SKIP_RULES } from "../src/skip.ts";
import { tokenize } from "../src/tokenize.ts";
import type { SkipRule } from "../src/types.ts";

const checked = (text: string, rules: SkipRule[]) =>
	applySkipRules(text, tokenize(text), rules).map((t) => t.word);

type Case = [text: string, checked: string[]];

const table: Record<SkipRule, Case[]> = {
	urls: [
		["veja http://exemplo.com/pg-1 agora", ["veja", "agora"]],
		["https://exemplo.com/a_b?x=1#frag, depois", ["depois"]],
		["www.exemplo.com.br e mais", ["e", "mais"]],
		["(www.exemplo.com).", []],
		["http sem barras", ["http", "sem", "barras"]],
		["awww.exemplo palavra", ["awww.exemplo", "palavra"]],
	],
	emails: [
		["escreva a joao.silva@exemplo.com.br hoje", ["escreva", "a", "hoje"]],
		["contato: ana+lista@exemplo.pt.", ["contato"]],
		["arroba @ sozinho", ["arroba", "sozinho"]],
	],
	numbers: [
		["1.000,50 reais", ["reais"]],
		["o 3º lugar e a 2ª vez", ["o", "lugar", "e", "a", "vez"]],
		["mp3 player 123", ["player"]],
		["2020-2021 foi um ano", ["foi", "um", "ano"]],
		["texto sem número", ["texto", "sem", "número"]],
	],
	camelCase: [
		["usar camelCase e PascalCase e iPhone", ["usar", "e", "e"]],
		["Texto normal em Lisboa", ["Texto", "normal", "em", "Lisboa"]],
		["TODO ficou", ["TODO", "ficou"]],
	],
	snakeCase: [
		["var snake_case e __init__ ok", ["var", "e", "ok"]],
		["sem sublinhado", ["sem", "sublinhado"]],
	],
	inlineCode: [
		["use `foo bar` aqui e `baz`", ["use", "aqui", "e"]],
		["`x`y", ["y"]],
		["use `foo bar sem fechar", ["use", "foo", "bar", "sem", "fechar"]],
		["duas ``` crases", ["duas", "crases"]],
	],
	acronyms: [
		["a API HTTP e o PDF", ["a", "e", "o"]],
		["OK Lisboa A", ["Lisboa", "A"]],
		["APIs ficam", ["APIs", "ficam"]],
	],
};

describe("skip rules", () => {
	for (const [rule, cases] of Object.entries(table) as [SkipRule, Case[]][]) {
		describe(rule, () => {
			test.each(cases)("%s", (text, expected) => {
				expect(checked(text, [rule])).toEqual(expected);
			});
		});
	}

	test("a rule that is off leaves its matches checked", () => {
		expect(checked("veja http://exemplo.com ok", [])).toEqual([
			"veja",
			"http",
			"exemplo.com",
			"ok",
		]);
		expect(checked("a API", DEFAULT_SKIP_RULES)).toEqual(["a", "API"]);
	});

	test("rules combine", () => {
		const text = "`code_x` www.a.pt ana@b.pt 3º camelCase ok";
		expect(checked(text, DEFAULT_SKIP_RULES)).toEqual(["ok"]);
	});

	test("default rules are all but acronyms", () => {
		expect([...DEFAULT_SKIP_RULES].sort()).toEqual(
			(Object.keys(table) as SkipRule[]).filter((r) => r !== "acronyms").sort(),
		);
	});
});
