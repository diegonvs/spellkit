import { expect, type Page, test } from "@playwright/test";

type Tab = "Textarea" | "Tiptap";
type Lang = "pt-BR" | "pt-PT" | "en-US";

const PORTUGUESE = "O contato fica na casa-de-banho.";

const status = (page: Page) => page.getByRole("status");
const textarea = (page: Page) =>
	page.getByRole("textbox", { name: "Text to check" });
const editor = (page: Page) =>
	page.getByRole("textbox", { name: "Rich text to check" });
const field = (page: Page, tab: Tab) =>
	tab === "Textarea" ? textarea(page) : editor(page);

const underlined = (page: Page, tab: Tab) =>
	page.locator(
		tab === "Textarea" ? ".field mark" : ".field .orthokit-misspelling",
	);

const openTab = (page: Page, tab: Tab) =>
	page.getByRole("tab", { name: tab }).click();

const pick = (page: Page, lang: Lang) =>
	page.getByRole("radio", { name: lang }).check();

async function write(page: Page, tab: Tab, text: string) {
	if (tab === "Textarea") return textarea(page).fill(text);
	await editor(page).click();
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.insertText(text);
}

const expectText = (page: Page, tab: Tab, text: string) =>
	tab === "Textarea"
		? expect(textarea(page)).toHaveValue(text)
		: expect(editor(page)).toHaveText(text);

function consoleProblems(page: Page): string[] {
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") problems.push(message.text());
	});
	return problems;
}

test.beforeEach(async ({ page }) => {
	await page.goto("./");
});

for (const tab of ["Textarea", "Tiptap"] as const) {
	test(`${tab}: each language underlines its own misspellings`, async ({
		page,
	}) => {
		await openTab(page, tab);
		await write(page, tab, PORTUGUESE);
		await expect(underlined(page, tab)).toHaveText(["casa-de-banho"]);
		await expect(status(page)).toContainText(/checked .*in [\d.]+ ms/i);

		await pick(page, "pt-PT");
		await expect(underlined(page, tab)).toHaveText(["contato"]);

		await pick(page, "en-US");
		await write(page, tab, "I like this color and that colour.");
		await expect(underlined(page, tab)).toHaveText(["colour"]);
		await expect(field(page, tab)).toHaveAttribute("lang", "en-US");
	});
}

test("the sample of each language shows misspellings until the user edits it", async ({
	page,
}) => {
	await expect(underlined(page, "Textarea")).toHaveText([
		"ortogafia",
		"erors",
		"exeção",
	]);
	await pick(page, "en-US");
	await expect(underlined(page, "Textarea")).toHaveText([
		"speling",
		"mistke",
		"acepts",
		"colour",
	]);
	await openTab(page, "Tiptap");
	await pick(page, "pt-PT");
	await expect(underlined(page, "Tiptap")).toHaveText([
		"ortogafia",
		"erors",
		"contato",
	]);
});

test("the user's text survives tab and language switches", async ({ page }) => {
	const mine = "Um texto só meu, com erors.";
	await write(page, "Textarea", mine);
	await openTab(page, "Tiptap");
	await expectText(page, "Tiptap", mine);
	await pick(page, "en-US");
	await expectText(page, "Tiptap", mine);
	await write(page, "Tiptap", "Changed in Tiptap.");
	await openTab(page, "Textarea");
	await expectText(page, "Textarea", "Changed in Tiptap.");
	await pick(page, "pt-PT");
	await expectText(page, "Textarea", "Changed in Tiptap.");
});

test("lines and blank lines survive a round trip through Tiptap", async ({
	page,
}) => {
	const lines = "primeira\n\nterceira\n";
	await write(page, "Textarea", lines);
	await openTab(page, "Tiptap");
	await editor(page).locator("p").first().click();
	await page.keyboard.press("End");
	await page.keyboard.insertText("!");
	await openTab(page, "Textarea");
	await expectText(page, "Textarea", "primeira!\n\nterceira\n");
});

test("Textarea: undo after a suggestion restores the sample", async ({
	page,
}) => {
	const sample = await textarea(page).inputValue();
	await page.getByRole("button", { name: "ortografia", exact: true }).click();
	await expectText(page, "Textarea", sample.replace("ortogafia", "ortografia"));
	await page.keyboard.press("ControlOrMeta+z");
	await expectText(page, "Textarea", sample);
});

test("Textarea: a suggestion replaces the word and undo keeps the typing", async ({
	page,
	browserName,
}) => {
	// Playwright's WebKit puts a scripted edit in the same undo step as the typing
	// before it, in a bare page too. Not verified in Safari itself.
	test.skip(
		browserName === "webkit",
		"WebKit automation merges the undo steps",
	);
	await write(page, "Textarea", "Um erors aqui.");
	await page.getByRole("button", { name: "erros", exact: true }).click();
	await expectText(page, "Textarea", "Um erros aqui.");
	await expect(underlined(page, "Textarea")).toHaveCount(0);
	await page.keyboard.press("ControlOrMeta+z");
	await expectText(page, "Textarea", "Um erors aqui.");
	await expect(underlined(page, "Textarea")).toHaveText(["erors"]);
});

test("Textarea: a suggestion replaces a word with decomposed accents", async ({
	page,
}) => {
	await textarea(page).fill("a exeção aqui".normalize("NFD"));
	await page.getByRole("button", { name: "exceção", exact: true }).click();
	await expect(textarea(page)).toHaveValue("a exceção aqui");
});

test("Tiptap: a suggestion replaces the word and undo restores it", async ({
	page,
}) => {
	await openTab(page, "Tiptap");
	await write(page, "Tiptap", "Um erors aqui.");
	await underlined(page, "Tiptap")
		.filter({ hasText: "erors" })
		.click({ button: "right" });
	await page.getByRole("menuitem", { name: "erros", exact: true }).click();
	await expectText(page, "Tiptap", "Um erros aqui.");
	await page.keyboard.press("ControlOrMeta+z");
	await expectText(page, "Tiptap", "Um erors aqui.");
	await expect(underlined(page, "Tiptap")).toHaveText(["erors"]);
});

test("switching quickly, also while loading, logs no error", async ({
	page,
}) => {
	const problems = consoleProblems(page);
	for (const tab of ["Textarea", "Tiptap"] as const) {
		await openTab(page, tab);
		for (const lang of ["pt-PT", "en-US", "pt-BR", "en-US"] as const) {
			await pick(page, lang);
		}
		// Long enough for the Tiptap debounce to send a check before the dictionary has loaded.
		await page.waitForTimeout(250);
		await pick(page, "pt-PT");
		await pick(page, "pt-BR");
	}
	for (let i = 0; i < 4; i++) {
		await openTab(page, "Textarea");
		await openTab(page, "Tiptap");
	}
	await pick(page, "pt-PT");
	await write(page, "Tiptap", PORTUGUESE);
	await expect(underlined(page, "Tiptap")).toHaveText(["contato"]);
	expect(problems).toEqual([]);
});

test("a dictionary that fails to load is reported in words", async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page
		.context()
		.route("**/*.dic", (route) => route.fulfill({ status: 404, body: "" }));
	await page.reload();
	await expect(status(page)).toContainText(
		"Could not load the pt-BR dictionary",
	);
	await expect(status(page)).toContainText("404");
	await openTab(page, "Tiptap");
	await expect(status(page)).toContainText(
		"Could not load the pt-BR dictionary",
	);
	expect(errors).toEqual([]);
});

/** Pixels that differ clearly between two screenshots of the same size. */
const differingPixels = (page: Page, a: Buffer, b: Buffer) =>
	page.evaluate(
		async (images) => {
			const [left, right] = await Promise.all(
				images.map(async (data) => {
					const image = new Image();
					image.src = `data:image/png;base64,${data}`;
					await image.decode();
					const canvas = document.createElement("canvas");
					canvas.width = image.width;
					canvas.height = image.height;
					const context = canvas.getContext("2d");
					if (!context) throw new Error("no 2d context");
					context.drawImage(image, 0, 0);
					return context.getImageData(0, 0, image.width, image.height).data;
				}),
			);
			if (!left || !right || left.length !== right.length) return -1;
			let count = 0;
			for (let i = 0; i < left.length; i += 4) {
				if (Math.abs((left[i] ?? 0) - (right[i] ?? 0)) > 96) count++;
			}
			return count;
		},
		[a.toString("base64"), b.toString("base64")],
	);

// The underlines are drawn under a copy of the text. They are in the right place when
// that copy paints the same glyphs in the same pixels as the textarea does.
for (const width of [1280, 375]) {
	test(`Textarea: underlines line up with wrapped and scrolled text at ${width}px`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 700 });
		const line =
			"Uma linha bem comprida com erors e exeção que precisa quebrar várias vezes no campo de texto. ";
		await write(
			page,
			"Textarea",
			`${`${line.repeat(3)}\n`.repeat(8)}supercalifragilisticoexpialidoso${"x".repeat(80)}\n\n\n`,
		);
		await expect(underlined(page, "Textarea").first()).toBeVisible();
		await expect(underlined(page, "Textarea")).toHaveCount(49);
		const scrolled = await textarea(page).evaluate((area) => {
			area.scrollTop = area.scrollHeight;
			(area as HTMLTextAreaElement).blur();
			return area.scrollTop;
		});
		expect(scrolled).toBeGreaterThan(0);

		const shot = async (css: string) => {
			const style = await page.addStyleTag({
				content: `textarea { caret-color: transparent !important }
					.field mark { text-decoration: none !important } ${css}`,
			});
			const image = await page.locator(".field").screenshot();
			await style.evaluate((node) => (node as HTMLStyleElement).remove());
			return image;
		};
		const typed = await shot(
			".backdrop { visibility: hidden } textarea { color: #000 !important }",
		);
		const copy = await shot(
			"textarea { color: transparent !important } .backdrop, .backdrop mark { color: #000 !important }",
		);
		const shifted = await shot(
			"textarea { color: transparent !important } .backdrop, .backdrop mark { color: #000 !important } .backdrop { padding-left: 18px !important }",
		);
		expect(await differingPixels(page, typed, shifted)).toBeGreaterThan(500);
		expect(await differingPixels(page, typed, copy)).toBeLessThan(50);
	});
}

test("the footer links the repository and each dictionary's license", async ({
	page,
	request,
}) => {
	const footer = page.getByRole("contentinfo");
	await expect(footer.getByRole("link", { name: "GitHub" })).toHaveAttribute(
		"href",
		"https://github.com/diegonvs/spellkit",
	);
	for (const lang of ["pt-BR", "pt-PT", "en-US"]) {
		const link = footer.getByRole("link", { name: `${lang} license` });
		const href = await link.evaluate((a) => (a as HTMLAnchorElement).href);
		expect(new URL(href).pathname).toMatch(/^\/spellkit\//);
		const response = await request.get(href);
		expect(response.status()).toBe(200);
		expect(response.headers()["content-type"]).toContain("text/plain");
		expect((await response.text()).length).toBeGreaterThan(200);
	}
});

test("tabs and languages work from the keyboard", async ({ page }) => {
	const tab = (name: Tab) => page.getByRole("tab", { name });
	await tab("Textarea").focus();
	await page.keyboard.press("ArrowRight");
	await expect(tab("Tiptap")).toBeFocused();
	await expect(tab("Tiptap")).toHaveAttribute("aria-selected", "true");
	await expect(editor(page)).toBeVisible();
	await page.keyboard.press("ArrowRight");
	await expect(tab("Textarea")).toBeFocused();
	await expect(textarea(page)).toBeVisible();

	await page.getByRole("radio", { name: "pt-BR" }).focus();
	await page.keyboard.press("ArrowRight");
	await expect(page.getByRole("radio", { name: "pt-PT" })).toBeChecked();
	await expect(textarea(page)).toHaveAttribute("lang", "pt-PT");
});

test("nothing overflows a 375px screen", async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 700 });
	const overflow = () =>
		page.evaluate(
			() =>
				document.documentElement.scrollWidth -
				document.documentElement.clientWidth,
		);
	const long = `${"a".repeat(120)} ${"palavra ".repeat(20)}erors`;
	for (const tab of ["Textarea", "Tiptap"] as const) {
		await openTab(page, tab);
		await write(page, tab, long);
		await expect(underlined(page, tab).last()).toHaveText("erors");
		expect(await overflow()).toBeLessThanOrEqual(0);
	}
	// A menu opened at the right edge of the screen.
	await write(page, "Tiptap", `${"ab ".repeat(11)}erors`);
	await expect(underlined(page, "Tiptap")).toHaveText(["erors"]);
	const word = underlined(page, "Tiptap");
	const box = await word.boundingBox();
	if (!box) throw new Error("no box");
	await word.click({
		button: "right",
		position: { x: box.width - 2, y: box.height / 2 },
	});
	await expect(page.getByRole("menu")).toBeVisible();
	expect(await overflow()).toBeLessThanOrEqual(0);
});
