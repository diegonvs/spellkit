import { describe, expect, it } from "vitest";
import { createSuggestions, type Idle } from "../src/suggestions.ts";
import { fakeSpellchecker } from "./fake.ts";

function manualIdle() {
	const queue: (() => void)[] = [];
	const cancelled: (() => void)[] = [];
	const idle: Idle = (callback) => {
		queue.push(callback);
		return () => void cancelled.push(callback);
	};
	const runNext = async () => {
		const next = queue.shift();
		if (next && !cancelled.includes(next)) next();
		await new Promise((resolve) => setTimeout(resolve, 0));
	};
	return { idle, queue, runNext };
}

describe("suggestions cache", () => {
	it("asks the spellchecker once per word and language", async () => {
		const { spellchecker } = fakeSpellchecker();
		const cache = createSuggestions(spellchecker, manualIdle().idle);
		expect(await cache.get("erroo", "pt-BR")).toEqual(["erroo-1", "erroo-2"]);
		await cache.get("erroo", "pt-BR");
		await cache.get("erroo", "pt-PT");
		expect(spellchecker.suggest.mock.calls).toEqual([
			["erroo", { lang: "pt-BR" }],
			["erroo", { lang: "pt-PT" }],
		]);
	});

	it("shares an in-flight lookup", async () => {
		const { spellchecker } = fakeSpellchecker();
		const cache = createSuggestions(spellchecker, manualIdle().idle);
		await Promise.all([cache.get("a", "pt-BR"), cache.get("a", "pt-BR")]);
		expect(spellchecker.suggest).toHaveBeenCalledTimes(1);
	});

	it("does not cache a failure", async () => {
		const { spellchecker } = fakeSpellchecker();
		spellchecker.suggest.mockRejectedValueOnce(new Error("boom"));
		const cache = createSuggestions(spellchecker, manualIdle().idle);
		await expect(cache.get("a", "pt-BR")).rejects.toThrow("boom");
		expect(await cache.get("a", "pt-BR")).toEqual(["a-1", "a-2"]);
	});

	it("forgets everything on clear", async () => {
		const { spellchecker } = fakeSpellchecker();
		const cache = createSuggestions(spellchecker, manualIdle().idle);
		await cache.get("a", "pt-BR");
		cache.clear();
		await cache.get("a", "pt-BR");
		expect(spellchecker.suggest).toHaveBeenCalledTimes(2);
	});

	it("precomputes one word per idle callback, so the next lookup is a cache hit", async () => {
		const { spellchecker } = fakeSpellchecker();
		const { idle, queue, runNext } = manualIdle();
		const cache = createSuggestions(spellchecker, idle);
		cache.precompute([
			{ word: "a", lang: "pt-BR" },
			{ word: "b", lang: "pt-BR" },
			{ word: "a", lang: "pt-BR" },
		]);
		expect(spellchecker.suggest).not.toHaveBeenCalled();
		expect(queue).toHaveLength(1);
		await runNext();
		expect(spellchecker.suggest).toHaveBeenCalledTimes(1);
		await runNext();
		expect(spellchecker.suggest).toHaveBeenCalledTimes(2);
		expect(queue).toHaveLength(0);
		await cache.get("a", "pt-BR");
		await cache.get("b", "pt-BR");
		expect(spellchecker.suggest).toHaveBeenCalledTimes(2);
	});

	it("skips words that are already cached", async () => {
		const { spellchecker } = fakeSpellchecker();
		const { idle, runNext } = manualIdle();
		const cache = createSuggestions(spellchecker, idle);
		await cache.get("a", "pt-BR");
		cache.precompute([{ word: "a", lang: "pt-BR" }]);
		await runNext();
		expect(spellchecker.suggest).toHaveBeenCalledTimes(1);
	});

	it("drops the queue on clear and on destroy", async () => {
		const { spellchecker } = fakeSpellchecker();
		const { idle, runNext } = manualIdle();
		const cache = createSuggestions(spellchecker, idle);
		cache.precompute([{ word: "a", lang: "pt-BR" }]);
		cache.clear();
		await runNext();
		cache.precompute([{ word: "b", lang: "pt-BR" }]);
		cache.destroy();
		await runNext();
		expect(spellchecker.suggest).not.toHaveBeenCalled();
	});
});
