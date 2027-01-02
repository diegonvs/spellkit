import { expect, type Page, test } from "@playwright/test";
import type { SetupOptions } from "./globals.d.ts";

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

const expectUnderlined = (page: Page, words: string[]) =>
	expect.poll(() => underlined(page)).toEqual(words);

const text = (page: Page) => page.evaluate(() => window.editor.getText());
const html = (page: Page) => page.evaluate(() => window.editor.getHTML());
const menu = (page: Page) => page.locator(".orthokit-menu");
const item = (page: Page, name: string) =>
	page.getByRole("menuitem", { name, exact: true });

const openMenu = async (page: Page, index = 0) => {
	await page
		.locator(".orthokit-misspelling")
		.nth(index)
		.click({ button: "right" });
	await expect(menu(page)).toBeVisible();
};

const paste = (page: Page, data: Record<string, string>) =>
	page.evaluate((entries) => {
		const transfer = new DataTransfer();
		for (const [type, value] of Object.entries(entries)) {
			transfer.setData(type, value);
		}
		// Firefox ignores the clipboardData given to the ClipboardEvent constructor.
		const event = Object.defineProperty(
			new Event("paste", { bubbles: true, cancelable: true }),
			"clipboardData",
			{ value: transfer },
		);
		window.editor.view.dom.dispatchEvent(event);
	}, data);

test.describe("editing", () => {
	test("pasted plain text and HTML are checked in every new block", async ({
		page,
	}) => {
		await setup(page, { content: "<p></p>" });
		await page.locator("#editor .tiptap").click();
		await paste(page, { "text/plain": "Uma ortogafia.\n\nOutra excessão." });
		await expectUnderlined(page, ["ortogafia", "excessão"]);
		await page.evaluate(() => window.editor.commands.setContent("<p></p>"));
		await page.locator("#editor .tiptap").click();
		await paste(page, {
			"text/html":
				"<h2>Título com concerteza</h2><p>texto com <b>ortogafia</b></p>",
		});
		await expectUnderlined(page, ["concerteza", "ortogafia"]);
	});

	test("undo and redo of a paste leave no stray underline", async ({
		page,
	}) => {
		await setup(page, { content: "<p>Início.</p>" });
		await page.evaluate(() => window.editor.commands.focus("end"));
		await paste(page, { "text/plain": " Uma ortogafia." });
		await expectUnderlined(page, ["ortogafia"]);
		await page.keyboard.press("ControlOrMeta+z");
		expect(await text(page)).toBe("Início.");
		await expectUnderlined(page, []);
		await page.keyboard.press("ControlOrMeta+Shift+z");
		await expectUnderlined(page, ["ortogafia"]);
	});

	test("joining two paragraphs into a misspelling underlines it, and splitting them clears it", async ({
		page,
	}) => {
		await setup(page, { content: "<p>casa</p><p>verde</p>" });
		await page.locator("#editor p").nth(1).click();
		await page.evaluate(() => window.editor.commands.setTextSelection(7));
		await page.keyboard.press("Backspace");
		expect(await text(page)).toBe("casaverde");
		await expectUnderlined(page, ["casaverde"]);
		await page.keyboard.press("Enter");
		expect(await text(page)).toBe("casa\n\nverde");
		await expectUnderlined(page, []);
	});

	test("undoing a correction made right after typing keeps the typing", async ({
		page,
	}) => {
		await setup(page, { content: "<p>Uma frase</p>" });
		await page.locator("#editor .tiptap").click();
		await page.evaluate(() => {
			window.editor.commands.setTextSelection(10);
			window.editor.view.dispatch(window.editor.state.tr.insertText(" erors"));
			window.editor.commands.replaceMisspelling(11, 16, "erros");
		});
		expect(await text(page)).toBe("Uma frase erros");
		await page.keyboard.press("ControlOrMeta+z");
		expect(await text(page)).toBe("Uma frase erors");
	});

	test("replacing the document checks the new content", async ({ page }) => {
		await setup(page, { content: "<p>Uma ortogafia.</p>" });
		await expectUnderlined(page, ["ortogafia"]);
		await page.evaluate(() =>
			window.editor.commands.setContent("<p>Uma excessão.</p>"),
		);
		await expectUnderlined(page, ["excessão"]);
	});
});

test.describe("document structure", () => {
	test("headings, lists, quotes and text after a hard break are underlined on the exact word", async ({
		page,
	}) => {
		await setup(page, {
			content:
				"<h2>Título com excessão</h2><ol><li><p>item</p><ul><li><p>ortogafia</p></li></ul></li></ol><blockquote><p>linha 😀<br>concerteza</p></blockquote>",
		});
		await expectUnderlined(page, ["excessão", "ortogafia", "concerteza"]);
	});

	test("code blocks and inline code are not checked, and the text around them is", async ({
		page,
	}) => {
		await setup(page, {
			content:
				"<p>Uma ortogafia e <code>excessão</code> aqui.</p><pre><code>concerteza ortogafia</code></pre><p>Outra concerteza.</p>",
		});
		await expectUnderlined(page, ["ortogafia", "concerteza"]);
	});

	test("turning a paragraph into a code block removes its underlines, and back restores them", async ({
		page,
	}) => {
		await setup(page, { content: "<p>Uma ortogafia.</p>" });
		await expectUnderlined(page, ["ortogafia"]);
		await page.evaluate(() =>
			window.editor.chain().focus().toggleCodeBlock().run(),
		);
		await expectUnderlined(page, []);
		await page.evaluate(() =>
			window.editor.chain().focus().toggleCodeBlock().run(),
		);
		await expectUnderlined(page, ["ortogafia"]);
	});

	test("marking a misspelling as code removes its underline, and unmarking restores it", async ({
		page,
	}) => {
		await setup(page, { content: "<p>Uma ortogafia.</p>" });
		await expectUnderlined(page, ["ortogafia"]);
		const toggle = () =>
			page.evaluate(() =>
				window.editor
					.chain()
					.setTextSelection({ from: 5, to: 14 })
					.toggleCode()
					.run(),
			);
		await toggle();
		await expectUnderlined(page, []);
		await toggle();
		await expectUnderlined(page, ["ortogafia"]);
	});

	test("changing only the lang attribute of a node rechecks it", async ({
		page,
	}) => {
		await setup(page, { content: "<p>contato e casa-de-banho</p>" });
		await expectUnderlined(page, ["casa-de-banho"]);
		await page.evaluate(() =>
			window.editor.view.dispatch(
				window.editor.state.tr.setNodeAttribute(0, "lang", "pt-PT"),
			),
		);
		await expectUnderlined(page, ["contato"]);
	});

	test("a correction keeps the formatting of the word", async ({ page }) => {
		await setup(page, {
			content: "<p>A <strong><em>ortogafia</em></strong> correta.</p>",
		});
		await expectUnderlined(page, ["ortogafia"]);
		await openMenu(page);
		await item(page, "ortografia").click();
		expect(await html(page)).toBe(
			"<p>A <strong><em>ortografia</em></strong> correta.</p>",
		);
	});

	test("a word with formatting on one part is one misspelling", async ({
		page,
	}) => {
		await setup(page, {
			content: "<p>A orto<strong>gafia</strong> correta.</p>",
		});
		await expectUnderlined(page, ["orto", "gafia"]);
		await openMenu(page, 1);
		await item(page, "ortografia").click();
		expect(await text(page)).toBe("A ortografia correta.");
		await expectUnderlined(page, []);
	});
});

test.describe("menu", () => {
	test("stays inside the viewport near the bottom right corner", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 640, height: 300 });
		await setup(page, {
			content: `${"<p>linha</p>".repeat(5)}<p style="text-align:right">ortogafia</p>`,
		});
		await page.addStyleTag({
			content:
				"body { margin: 0 } #editor p { margin: 0 0 20px } #editor p:last-child { text-align: right }",
		});
		await expectUnderlined(page, ["ortogafia"]);
		await openMenu(page);
		const box = await menu(page).boundingBox();
		expect(box).not.toBeNull();
		if (!box) return;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.y).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(640);
		expect(box.y + box.height).toBeLessThanOrEqual(300);
	});

	test("opens next to the word on a scrolled page", async ({ page }) => {
		await setup(page, {
			content: `${"<p>linha</p>".repeat(60)}<p>ortogafia</p>${"<p>linha</p>".repeat(60)}`,
		});
		await expectUnderlined(page, ["ortogafia"]);
		await page.locator(".orthokit-misspelling").scrollIntoViewIfNeeded();
		await openMenu(page);
		expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
		const word = await page.locator(".orthokit-misspelling").boundingBox();
		const box = await menu(page).boundingBox();
		if (!word || !box) throw new Error("the word or the menu has no box");
		expect(box.x).toBeGreaterThanOrEqual(word.x);
		expect(box.x).toBeLessThanOrEqual(word.x + word.width);
		expect(Math.abs(box.y - word.y)).toBeLessThan(box.height + word.height);
	});

	test("the keyboard context-menu event opens it for the word at the caret", async ({
		page,
	}) => {
		await setup(page, { content: "<p>A ortogafia correta.</p>" });
		await expectUnderlined(page, ["ortogafia"]);
		await page.evaluate(() => {
			window.editor.chain().focus().setTextSelection(6).run();
			// Shift+F10 and the Menu key send a contextmenu event with no pointer position.
			window.editor.view.dom.dispatchEvent(
				new PointerEvent("contextmenu", {
					bubbles: true,
					cancelable: true,
					button: 0,
					clientX: 0,
					clientY: 0,
				}),
			);
		});
		await expect(menu(page)).toBeVisible();
		await item(page, "ortografia").press("Enter");
		expect(await text(page)).toBe("A ortografia correta.");
	});

	test("a long press opens it for the pressed word, not the word at the caret", async ({
		page,
	}) => {
		await setup(page, { content: "<p>A ortogafia tem erors.</p>" });
		await expectUnderlined(page, ["ortogafia", "erors"]);
		await page.evaluate(() => {
			window.editor.chain().focus().setTextSelection(6).run();
			const word = document.querySelectorAll(".orthokit-misspelling")[1];
			if (!word) throw new Error("no second misspelling");
			const { left, top } = word.getBoundingClientRect();
			const init = {
				bubbles: true,
				cancelable: true,
				button: 0,
				clientX: left + 5,
				clientY: top + 5,
			};
			word.dispatchEvent(
				new PointerEvent("pointerdown", { ...init, pointerType: "pen" }),
			);
			// A plain MouseEvent does not say what kind of pointer sent it.
			word.dispatchEvent(new MouseEvent("contextmenu", init));
		});
		await expect(item(page, "erros")).toBeVisible();
	});

	test("the keyboard opens it at the caret after a click elsewhere", async ({
		page,
	}) => {
		await setup(page, { content: "<p>A ortogafia tem erors.</p>" });
		await expectUnderlined(page, ["ortogafia", "erors"]);
		await page.locator(".orthokit-misspelling").nth(1).click();
		await page.evaluate(() => window.editor.commands.setTextSelection(6));
		await page.keyboard.press("Shift");
		await page.evaluate(() =>
			window.editor.view.dom.dispatchEvent(
				new PointerEvent("contextmenu", { bubbles: true, cancelable: true }),
			),
		);
		await expect(item(page, "ortografia")).toBeVisible();
	});

	test("Shift+F10 opens it for the word at the caret", async ({ page }) => {
		test.skip(process.platform === "darwin", "macOS has no context-menu key");
		await setup(page, { content: "<p>A ortogafia correta.</p>" });
		await expectUnderlined(page, ["ortogafia"]);
		await page.locator("#editor .tiptap").click();
		await page.evaluate(() => {
			window.editor.commands.setTextSelection(6);
			window.addEventListener(
				"contextmenu",
				(event) => {
					const { button, ctrlKey, clientX, clientY } = event;
					const { pointerType } = event as PointerEvent;
					window.contextMenuEvent = JSON.stringify({
						button,
						ctrlKey,
						clientX,
						clientY,
						pointerType,
					});
				},
				true,
			);
		});
		await page.keyboard.press("Shift+F10");
		await page.waitForTimeout(500);
		const event = await page.evaluate(() => window.contextMenuEvent);
		test.skip(!event, "this browser build sends no contextmenu event");
		await expect(menu(page), event).toBeVisible();
	});

	test("does not change a read-only editor", async ({ page }) => {
		await setup(page, { content: "<p>A ortogafia correta.</p>" });
		await page.evaluate(() => window.editor.setEditable(false));
		await expectUnderlined(page, ["ortogafia"]);
		await page.locator(".orthokit-misspelling").click({ button: "right" });
		await page.waitForTimeout(200);
		await expect(item(page, "ortografia")).toHaveCount(0);
		expect(await text(page)).toBe("A ortogafia correta.");
	});

	test("closes when the editor becomes read-only", async ({ page }) => {
		await setup(page, { content: "<p>A ortogafia correta.</p>" });
		await expectUnderlined(page, ["ortogafia"]);
		await openMenu(page);
		await page.evaluate(() => window.editor.setEditable(false));
		await expect(menu(page)).toHaveCount(0);
	});

	test("does not open when the editor became read-only while suggestions loaded", async ({
		page,
	}) => {
		await setup(page, {
			content: "<p>A ortogafia correta.</p>",
			suggestLatencyMs: 300,
		});
		await expectUnderlined(page, ["ortogafia"]);
		await page.locator(".orthokit-misspelling").click({ button: "right" });
		await page.evaluate(() => window.editor.setEditable(false));
		await page.waitForTimeout(600);
		await expect(menu(page)).toHaveCount(0);
	});

	test("does not open after the editor is destroyed", async ({ page }) => {
		await setup(page, {
			content: "<p>A ortogafia correta.</p>",
			suggestLatencyMs: 300,
		});
		await expectUnderlined(page, ["ortogafia"]);
		await page.locator(".orthokit-misspelling").click({ button: "right" });
		await page.evaluate(() => window.editor.destroy());
		await page.waitForTimeout(600);
		await expect(menu(page)).toHaveCount(0);
	});

	test("corrects the right word when the text moved while suggestions loaded", async ({
		page,
	}) => {
		await setup(page, {
			content: "<p>A ortogafia correta.</p>",
			suggestLatencyMs: 300,
		});
		await expectUnderlined(page, ["ortogafia"]);
		await page.locator(".orthokit-misspelling").click({ button: "right" });
		await page.evaluate(() =>
			window.editor.view.dispatch(window.editor.state.tr.insertText("Eis ", 1)),
		);
		await expect(menu(page)).toBeVisible();
		await item(page, "ortografia").click();
		expect(await text(page)).toBe("Eis A ortografia correta.");
	});
});

test("two editors share one spellchecker, and a learned word clears in both", async ({
	page,
}) => {
	await setup(page, { content: "<p>Uma ortogafia.</p>", second: true });
	await expectUnderlined(page, ["ortogafia", "ortogafia"]);
	await openMenu(page);
	await item(page, "Add to dictionary").click();
	await expectUnderlined(page, []);
});

test("an IME composition is not interrupted by an answer that arrives during it", async ({
	page,
	browserName,
}) => {
	test.skip(browserName !== "chromium", "only CDP can drive an IME");
	await setup(page, { content: "<p>Uma ortogafia</p>" });
	await expectUnderlined(page, ["ortogafia"]);
	await page.evaluate(() => {
		window.editor.commands.focus("end");
		window.compositionEnds = 0;
		window.editor.view.dom.addEventListener("compositionend", () => {
			window.compositionEnds++;
		});
	});
	await page.keyboard.type(" ");
	const cdp = await page.context().newCDPSession(page);
	for (const part of ["e", "er", "ero", "eror", "erors"]) {
		await cdp.send("Input.imeSetComposition", {
			text: part,
			selectionStart: part.length,
			selectionEnd: part.length,
		});
		await page.waitForTimeout(350);
		expect(await page.evaluate(() => window.compositionEnds)).toBe(0);
	}
	await cdp.send("Input.insertText", { text: "erors" });
	expect(await text(page)).toMatch(/^Uma ortogafia\serors$/);
	await expectUnderlined(page, ["ortogafia", "erors"]);
});
