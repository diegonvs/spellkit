import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const paragraph = new TextDecoder()
	.decode(
		readFileSync(new URL("../test/fixtures/paragraph.txt", import.meta.url)),
	)
	.trim();
const typos = ["excessão", "concerteza", "ortogafia"];

const words = paragraph.split(/\s+/);
const longText = Array.from(
	{ length: 10_000 },
	(_, i) => words[i % words.length],
).join(" ");
const longTextTypos = longText
	.split(" ")
	.filter((word) => typos.some((typo) => word.includes(typo))).length;

test.beforeEach(async ({ page }) => {
	await page.goto("/index.html");
	await page.waitForFunction(() => window.pageReady);
});

const servedPaths = async (page: Page) =>
	(await (await page.request.get("/__log")).json()).map(
		(entry: { path: string }) => entry.path,
	);

test("a real worker answers check, checkText and suggest", async ({ page }) => {
	await page.request.get("/__log");
	const worker = page.waitForEvent("worker");
	const result = await page.evaluate(
		async ({ text }) => {
			const sc = window.orthokit.createSpellchecker({
				dictionaries: [window.dictionaries["pt-BR"]],
			});
			const early = sc.check("ortografia");
			await sc.ready;
			return {
				early: await early,
				bad: await sc.check("ortogafia"),
				found: await sc.checkText(text),
				suggestions: await sc.suggest("ortogafia"),
				limited: await sc.suggest("ortogafia", { limit: 1 }),
			};
		},
		{ text: paragraph },
	);

	expect((await worker).url()).toMatch(/\/dist\/worker\.js$/);
	expect(result.early).toBe(true);
	expect(result.bad).toBe(false);
	expect(result.found.map((m) => m.word)).toEqual(typos);
	for (const m of result.found) {
		expect(m.start).toBe(paragraph.indexOf(m.word));
		expect(m.end).toBe(m.start + m.word.length);
		expect(m.lang).toBe("pt-BR");
	}
	expect(result.suggestions).toContain("ortografia");
	expect(result.limited).toHaveLength(1);
});

test("loads the wasm and the dictionaries by URL, in the worker", async ({
	page,
}) => {
	await page.request.get("/__log");
	await page.evaluate(async () => {
		const sc = window.orthokit.createSpellchecker({
			dictionaries: [
				{
					lang: "pt-BR",
					aff: new URL("/dicts/pt-BR/index.aff", location.href),
					dic: "/dicts/pt-BR/index.dic",
				},
			],
		});
		await sc.ready;
		sc.dispose();
	});
	const paths = await servedPaths(page);
	expect(paths).toEqual(
		expect.arrayContaining([
			"/dist/worker.js",
			"/dist/orthokit_wasm_bg.wasm",
			"/dicts/pt-BR/index.aff",
			"/dicts/pt-BR/index.dic",
		]),
	);
});

test("an explicit wasm URL is used instead of the default", async ({
	page,
}) => {
	const message = await page.evaluate(async () => {
		const sc = window.orthokit.createSpellchecker({
			dictionaries: [window.dictionaries["pt-BR"]],
			wasm: "/missing.wasm",
		});
		return sc.ready.then(
			() => "resolved",
			(error: Error) => error.message,
		);
	});
	expect(message).toContain("/missing.wasm");
	expect(message).toContain("404");
});

test("multi-language: each variant belongs to one dictionary", async ({
	page,
}) => {
	const r = await page.evaluate(async () => {
		const sc = window.orthokit.createSpellchecker({
			dictionaries: [
				window.dictionaries["pt-BR"],
				window.dictionaries["pt-PT"],
			],
		});
		return {
			anyBanho: await sc.check("casa-de-banho"),
			ptBanho: await sc.check("casa-de-banho", "pt-PT"),
			brBanho: await sc.check("casa-de-banho", "pt-BR"),
			anyContato: await sc.check("contato"),
			brContato: await sc.check("contato", "pt-BR"),
			ptContato: await sc.check("contato", "pt-PT"),
			flagged: await sc.checkText("a casa-de-banho", { lang: "pt-BR" }),
		};
	});
	expect(r).toEqual({
		anyBanho: true,
		ptBanho: true,
		brBanho: false,
		anyContato: true,
		brContato: true,
		ptContato: false,
		flagged: [{ word: "casa-de-banho", start: 2, end: 15, lang: "pt-BR" }],
	});
});

test("addWord, ignore, personal and exportPersonal", async ({ page }) => {
	const r = await page.evaluate(async () => {
		const sc = window.orthokit.createSpellchecker({
			dictionaries: [window.dictionaries["pt-BR"]],
			personal: ["Kubernetes"],
		});
		const before = await sc.check("Orthokitzz");
		await sc.addWord("Orthokitzz");
		await sc.ignore("ortogafia");
		return {
			before,
			added: await sc.check("Orthokitzz"),
			ignored: await sc.check("ortogafia"),
			personal: await sc.check("Kubernetes"),
			exported: await sc.exportPersonal(),
		};
	});
	expect(r).toEqual({
		before: false,
		added: true,
		ignored: true,
		personal: true,
		exported: ["Kubernetes", "Orthokitzz"],
	});
});

test("dispose terminates the worker and rejects pending and later calls", async ({
	page,
}) => {
	const closed = page
		.waitForEvent("worker")
		.then(
			(worker) =>
				new Promise<void>((resolve) => worker.on("close", () => resolve())),
		);
	const r = await page.evaluate(async () => {
		const sc = window.orthokit.createSpellchecker({
			dictionaries: [window.dictionaries["pt-BR"]],
		});
		await sc.ready;
		const message = (promise: Promise<unknown>) =>
			promise.then(
				() => "resolved",
				(error: Error) => error.message,
			);
		const pending = message(sc.checkText("ortografia ".repeat(1000)));
		sc.dispose();
		return {
			pending: await pending,
			later: await message(sc.check("ortografia")),
		};
	});
	expect(r.pending).toMatch(/disposed/);
	expect(r.later).toMatch(/disposed/);
	await closed;
	expect(page.workers()).toHaveLength(0);
});

test("checking 10,000 words causes no long task on the main thread", async ({
	page,
	browserName,
}) => {
	const r = await page.evaluate(async (text) => {
		const sc = window.orthokit.createSpellchecker({
			dictionaries: [window.dictionaries["pt-BR"]],
		});
		await sc.ready;
		// WebKit can pause while the dictionary loads; only pauses during the checks count.
		await new Promise((resolve) => setTimeout(resolve, 200));
		const { longtaskApi, longtasks, lags } = window.probes;
		const before = { longtasks: longtasks.length, lags: lags.length };
		const flagged: number[] = [];
		const roundTrips: number[] = [];
		for (let i = 0; i < 5; i++) {
			const t = performance.now();
			flagged.push((await sc.checkText(text)).length);
			roundTrips.push(performance.now() - t);
		}
		await new Promise((resolve) => setTimeout(resolve, 200));
		const during = {
			longtaskApi,
			longtasks: longtasks.slice(before.longtasks),
			lags: lags.slice(before.lags),
		};
		const seen = { longtasks: longtasks.length, lags: lags.length };

		// Canary: a deliberate 100 ms block must be seen by the probes, or the zeros above prove nothing.
		setTimeout(() => {
			const end = performance.now() + 100;
			while (performance.now() < end);
		});
		await new Promise((resolve) => setTimeout(resolve, 300));
		const canary = {
			longtask: longtasks.length - seen.longtasks,
			lag: lags.length - seen.lags,
		};
		sc.dispose();
		return { flagged, roundTrips, during, canary };
	}, longText);

	expect(r.flagged).toEqual(Array(5).fill(longTextTypos));
	expect(r.canary.lag).toBeGreaterThan(0);
	if (r.during.longtaskApi) expect(r.canary.longtask).toBeGreaterThan(0);
	if (browserName === "chromium") expect(r.during.longtaskApi).toBe(true);
	expect(r.during.lags).toEqual([]);
	expect(r.during.longtasks).toEqual([]);
	test.info().annotations.push({
		type: "round trips (ms)",
		description: r.roundTrips.map((ms) => ms.toFixed(1)).join(", "),
	});
});

test("control: with the page at 4x CPU, the same check on the main thread does cause a long task and the worker does not", async ({
	page,
	browserName,
}) => {
	test.skip(browserName !== "chromium", "CDP CPU throttling is Chromium-only");
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

	const longTasksFor = (worker: boolean) =>
		page.evaluate(
			async ({ text, worker }) => {
				const sc = window.orthokit.createSpellchecker({
					dictionaries: [window.dictionaries["pt-BR"]],
					worker,
				});
				await sc.ready;
				await new Promise((resolve) => setTimeout(resolve, 200));
				const before = window.probes.longtasks.length;
				await sc.checkText(text);
				await new Promise((resolve) => setTimeout(resolve, 200));
				sc.dispose();
				return window.probes.longtasks.length - before;
			},
			{ text: longText, worker },
		);

	expect(await longTasksFor(false)).toBeGreaterThan(0);
	expect(await longTasksFor(true)).toBe(0);
});
