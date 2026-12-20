import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import type { SetupOptions } from "./globals.d.ts";

const paragraph = new TextDecoder()
	.decode(
		readFileSync(
			new URL("../../core/test/fixtures/paragraph.txt", import.meta.url),
		),
	)
	.trim();
const typos = ["excessão", "concerteza", "ortogafia"];

test.beforeEach(async ({ page }) => {
	await page.goto("/index.html");
	await page.waitForFunction(() => window.pageReady);
});

const setup = (page: Page, options: SetupOptions = {}) =>
	page.evaluate((o) => window.setup(o), options);

const underlined = (page: Page) =>
	page.evaluate(() =>
		[...document.querySelectorAll(".orthokit-misspelling")].map(
			(el) => el.textContent ?? "",
		),
	);

const underlinedIn = (page: Page, paragraphIndex: number) =>
	page.evaluate(
		(index) =>
			[
				...(document
					.querySelectorAll("#editor p")
					[index]?.querySelectorAll(".orthokit-misspelling") ?? []),
			].map((el) => el.textContent ?? ""),
		paragraphIndex,
	);

const text = (page: Page) => page.evaluate(() => window.editor.getText());

const expectUnderlined = (page: Page, words: string[]) =>
	expect.poll(() => underlined(page)).toEqual(words);

/** Document position just after the first occurrence of `needle` in the text. */
const posAfter = (page: Page, needle: string) =>
	page.evaluate((n) => {
		let found = -1;
		window.editor.state.doc.descendants((node, pos) => {
			if (found < 0 && node.isText && node.text?.includes(n)) {
				found = pos + (node.text?.indexOf(n) ?? 0) + n.length;
			}
		});
		return found;
	}, needle);

const menuItems = (page: Page) =>
	page.locator(".orthokit-menu .orthokit-menu-item").allTextContents();

test("typing a paragraph underlines exactly excessão, concerteza and ortogafia", async ({
	page,
}) => {
	await setup(page);
	await page.locator("#editor .tiptap").click();
	await page.keyboard.type(paragraph);
	await expectUnderlined(page, typos);
	expect(await text(page)).toBe(paragraph);
	await expect(page.locator("#editor .tiptap")).toHaveAttribute(
		"spellcheck",
		"false",
	);
});

test("typing before the first error never moves an underline off its word", async ({
	page,
}) => {
	await setup(page, {
		content:
			"<p>Um texto inicial correto. A excessão, a concerteza e a ortogafia.</p>",
	});
	await expectUnderlined(page, typos);
	await page.evaluate(
		(pos) => window.editor.chain().focus().setTextSelection(pos).run(),
		await posAfter(page, "inicial"),
	);

	const typed = " e muito bom, com mais algumas palavras certas";
	const answersBefore = await page.evaluate(() => window.answers);
	let pendingSteps = 0;
	for (const [i, ch] of [...typed].entries()) {
		const sent = await page.evaluate(() => window.checkedTexts.length);
		await page.keyboard.type(ch);
		const now = await underlined(page);
		expect(now, `after key ${i} (${JSON.stringify(ch)})`).toEqual(typos);
		const answered = await page.evaluate(
			(s) => window.checkedTexts.length - s,
			sent,
		);
		if (answered === 0) pendingSteps++;
		if (i === 20) {
			await page.waitForTimeout(500);
			expect(await underlined(page)).toEqual(typos);
		}
	}
	expect(pendingSteps).toBeGreaterThan(20);
	expect(await page.evaluate(() => window.answers)).toBeGreaterThan(
		answersBefore,
	);
	await page.waitForTimeout(500);
	expect(await underlined(page)).toEqual(typos);
	expect(await text(page)).toContain(`inicial${typed} correto`);
});

test("an answer that arrives after more typing is dropped and nothing jumps", async ({
	page,
}) => {
	await setup(page, {
		latencyMs: 400,
		content:
			"<p>Um texto inicial correto. A excessão, a concerteza e a ortogafia.</p>",
	});
	await expectUnderlined(page, typos);
	await page.evaluate(
		(pos) => window.editor.chain().focus().setTextSelection(pos).run(),
		await posAfter(page, "inicial"),
	);
	const answers = await page.evaluate(() => window.answers);
	const sentBefore = await page.evaluate(() => window.checkedTexts.length);
	await page.keyboard.type(" ");
	// The check of the first edit starts 200 ms later and takes 400 ms; the typing goes on meanwhile.
	await page.waitForTimeout(250);
	for (let i = 0; i < 7; i++) {
		await page.keyboard.type(" ");
		expect(await underlined(page)).toEqual(typos);
		await page.waitForTimeout(80);
	}
	await page.waitForTimeout(1500);
	expect(await underlined(page)).toEqual(typos);
	expect(await page.evaluate(() => window.checkedTexts.at(-1))).toMatch(
		/inicial {9}correto/,
	);
	expect(await page.evaluate(() => window.answers)).toBe(
		answers +
			(await page.evaluate(() => window.checkedTexts.length)) -
			sentBefore,
	);
});

test("choosing a suggestion in the menu replaces the word, and one undo restores the misspelling", async ({
	page,
}) => {
	await setup(page, { content: "<p>A ortogafia correta.</p>" });
	await expectUnderlined(page, ["ortogafia"]);

	await page.locator(".orthokit-misspelling").click({ button: "right" });
	await expect(page.locator(".orthokit-menu")).toBeVisible();
	const items = await menuItems(page);
	expect(items).toContain("ortografia");
	expect(items.slice(-2)).toEqual(["Add to dictionary", "Ignore"]);
	await page
		.locator(".orthokit-menu-item", { hasText: /^ortografia$/ })
		.click();

	await expect(page.locator(".orthokit-menu")).toHaveCount(0);
	expect(await text(page)).toBe("A ortografia correta.");
	await expectUnderlined(page, []);

	await page.keyboard.press("ControlOrMeta+z");
	expect(await text(page)).toBe("A ortogafia correta.");
	await expectUnderlined(page, ["ortogafia"]);

	await page.keyboard.press("ControlOrMeta+z");
	expect(await text(page)).toBe("A ortogafia correta.");
});

test("suggestions of the underlined words are fetched while idle, so the menu opens from the cache", async ({
	page,
}) => {
	await setup(page, { content: "<p>A ortogafia correta.</p>" });
	await expectUnderlined(page, ["ortogafia"]);
	await expect
		.poll(() => page.evaluate(() => window.suggestedWords))
		.toEqual(["ortogafia"]);

	await page.locator(".orthokit-misspelling").click({ button: "right" });
	await expect(page.locator(".orthokit-menu")).toBeVisible();
	expect(await page.evaluate(() => window.suggestedWords)).toEqual([
		"ortogafia",
	]);
});

test("the blocks on screen are checked first", async ({ page }) => {
	const content = Array.from(
		{ length: 50 },
		(_, i) => `<p>Parágrafo ${i + 1} com ortogafia.</p>`,
	).join("");
	await page.evaluate(async (html) => {
		await window.setup({ content: html });
		window.scrollTo(0, document.body.scrollHeight);
	}, content);
	await expect
		.poll(() => page.evaluate(() => window.checkedTexts.length))
		.toBe(50);
	const order = (await page.evaluate(() => window.checkedTexts)).map((t) =>
		Number(/Parágrafo (\d+)/.exec(t)?.[1]),
	);
	expect(Math.min(...order.slice(0, 10))).toBeGreaterThan(25);
	expect(order.indexOf(50)).toBeLessThan(order.indexOf(1));
});

test("the menu works from the keyboard: arrows, Enter and Escape", async ({
	page,
}) => {
	await setup(page, { content: "<p>A ortogafia correta.</p>" });
	await expectUnderlined(page, ["ortogafia"]);

	await page.locator(".orthokit-misspelling").click({ button: "right" });
	await expect(page.locator(".orthokit-menu")).toBeVisible();
	const items = await menuItems(page);
	await expect(page.locator(".orthokit-menu-item-active")).toHaveText(
		items[0] ?? "",
	);
	await page.keyboard.press("ArrowDown");
	await expect(page.locator(".orthokit-menu-item-active")).toHaveText(
		items[1] ?? "",
	);
	await page.keyboard.press("ArrowUp");
	await page.keyboard.press("ArrowUp");
	await expect(page.locator(".orthokit-menu-item-active")).toHaveText("Ignore");
	await page.keyboard.press("Escape");
	await expect(page.locator(".orthokit-menu")).toHaveCount(0);
	expect(await text(page)).toBe("A ortogafia correta.");
	expect(await page.evaluate(() => window.editor.isFocused)).toBe(true);

	await page.locator(".orthokit-misspelling").click({ button: "right" });
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Enter");
	expect(await text(page)).toBe(`A ${items[1]} correta.`);
	await page.keyboard.press("ControlOrMeta+z");
	expect(await text(page)).toBe("A ortogafia correta.");
});

test("a click elsewhere closes the menu, and a right-click on a correct word opens none", async ({
	page,
}) => {
	await setup(page, { content: "<p>A ortogafia correta.</p>" });
	await expectUnderlined(page, ["ortogafia"]);
	await page.locator(".orthokit-misspelling").click({ button: "right" });
	await expect(page.locator(".orthokit-menu")).toBeVisible();
	await page.mouse.click(2, 2);
	await expect(page.locator(".orthokit-menu")).toHaveCount(0);
	await page.getByText("correta", { exact: false }).click({ button: "right" });
	await expect(page.locator(".orthokit-menu")).toHaveCount(0);
});

test("addToDictionary and ignoreWord remove the underline everywhere the word appears", async ({
	page,
}) => {
	await setup(page, {
		content:
			"<p>Um ortogafia aqui e outra ortogafia ali.</p><p>Outro parágrafo com ortogafia e concerteza.</p><p>A excessão fica.</p>",
	});
	await expectUnderlined(page, [
		"ortogafia",
		"ortogafia",
		"ortogafia",
		"concerteza",
		"excessão",
	]);

	await page
		.locator(".orthokit-misspelling")
		.first()
		.click({ button: "right" });
	await page
		.locator(".orthokit-menu-item", { hasText: "Add to dictionary" })
		.click();
	await expectUnderlined(page, ["concerteza", "excessão"]);
	expect(
		await page.evaluate(() => window.spellchecker.exportPersonal()),
	).toEqual(["ortogafia"]);

	await page.evaluate(() => window.editor.commands.ignoreWord("concerteza"));
	await expectUnderlined(page, ["excessão"]);

	await page.evaluate(() =>
		window.editor
			.chain()
			.focus("end")
			.insertContent(" Outra ortogafia concerteza.")
			.run(),
	);
	await expectUnderlined(page, ["excessão"]);
});

test("the Ignore item works from the menu", async ({ page }) => {
	await setup(page, { content: "<p>Uma concerteza e uma ortogafia.</p>" });
	await expectUnderlined(page, ["concerteza", "ortogafia"]);
	await page
		.locator(".orthokit-misspelling")
		.first()
		.click({ button: "right" });
	await page.locator(".orthokit-menu-item", { hasText: "Ignore" }).click();
	await expectUnderlined(page, ["ortogafia"]);
});

test("a paragraph with lang=pt-PT is checked against pt-PT", async ({
	page,
}) => {
	await setup(page, {
		content:
			'<p>contato e casa-de-banho</p><p lang="pt-PT">contato e casa-de-banho</p>',
		lang: "pt-BR",
	});
	await expect.poll(() => underlinedIn(page, 1)).toEqual(["contato"]);
	expect(await underlinedIn(page, 0)).toEqual(["casa-de-banho"]);
});

test("setSpellcheckLanguage rechecks the document", async ({ page }) => {
	await setup(page, {
		content: "<p>contato e casa-de-banho</p>",
		lang: "pt-BR",
	});
	await expectUnderlined(page, ["casa-de-banho"]);
	await page.evaluate(() =>
		window.editor.commands.setSpellcheckLanguage("pt-PT"),
	);
	await expectUnderlined(page, ["contato"]);
	await page.evaluate(() =>
		window.editor.commands.setSpellcheckLanguage("pt-BR"),
	);
	await expectUnderlined(page, ["casa-de-banho"]);
});

test("misspellingAt reports the word under a position, and contextMenu: false opens no menu", async ({
	page,
}) => {
	await setup(page, {
		content: "<p>A ortogafia correta.</p>",
		contextMenu: false,
	});
	await expectUnderlined(page, ["ortogafia"]);
	const found = await page.evaluate(async () => {
		const storage = window.editor.storage.spellcheck;
		const at = storage.misspellingAt(5);
		return (
			at && {
				from: at.from,
				to: at.to,
				word: at.word,
				lang: at.lang,
				suggestions: await at.suggestions(),
				outside: storage.misspellingAt(1),
			}
		);
	});
	expect(found).toMatchObject({
		from: 3,
		to: 12,
		word: "ortogafia",
		lang: "pt-BR",
		outside: null,
	});
	expect(found?.suggestions).toContain("ortografia");

	await page.locator(".orthokit-misspelling").click({ button: "right" });
	await expect(page.locator(".orthokit-menu")).toHaveCount(0);
});

test("a 50-paragraph document stays responsive while typing", async ({
	page,
	browserName,
}) => {
	const paragraphs = Array.from({ length: 50 }, () => `<p>${paragraph}</p>`);
	await setup(page, { content: paragraphs.join("") });
	await expect
		.poll(
			() =>
				page.evaluate(
					() => document.querySelectorAll(".orthokit-misspelling").length,
				),
			{
				timeout: 30_000,
			},
		)
		.toBe(150);
	await page.waitForTimeout(500);

	const at = await posAfter(page, "ortografia da língua ");
	await page.evaluate(
		(pos) => window.editor.chain().focus().setTextSelection(pos).run(),
		at,
	);
	const before = await page.evaluate(() => ({
		longtasks: window.probes.longtasks.length,
		lags: window.probes.lags.length,
		sent: window.checkedTexts.length,
	}));
	for (let i = 0; i < 6; i++) {
		await page.keyboard.type("casa verde ", { delay: 20 });
		await page.waitForTimeout(350);
	}
	await page.waitForTimeout(500);
	const during = await page.evaluate(
		(b) => ({
			longtaskApi: window.probes.longtaskApi,
			longtasks: window.probes.longtasks.length - b.longtasks,
			lags: window.probes.lags.length - b.lags,
			lagDetails: window.probes.lags.slice(b.lags),
			sent: window.checkedTexts.length - b.sent,
			underlined: document.querySelectorAll(".orthokit-misspelling").length,
		}),
		before,
	);

	const canary = await page.evaluate(async () => {
		const start = {
			longtasks: window.probes.longtasks.length,
			lags: window.probes.lags.length,
		};
		setTimeout(() => {
			const end = performance.now() + 100;
			while (performance.now() < end);
		});
		await new Promise((resolve) => setTimeout(resolve, 300));
		return {
			longtask: window.probes.longtasks.length - start.longtasks,
			lag: window.probes.lags.length - start.lags,
		};
	});

	expect(canary.lag).toBeGreaterThan(0);
	if (during.longtaskApi) expect(canary.longtask).toBeGreaterThan(0);
	if (browserName === "chromium") expect(during.longtaskApi).toBe(true);
	expect(during.sent).toBeGreaterThan(0);
	expect(during.sent).toBeLessThanOrEqual(6 * 2);
	expect(during.underlined).toBe(150);
	expect(during.lags, JSON.stringify(during.lagDetails)).toBe(0);
	expect(during.longtasks).toBe(0);
});
