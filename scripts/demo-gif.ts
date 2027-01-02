// Records docs/demo.gif from the built demo site. Needs ffmpeg on the PATH.
//   mise run build:demo && node scripts/demo-gif.ts
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const root = join(import.meta.dirname, "..");
const frames = mkdtempSync(join(tmpdir(), "orthokit-gif-"));
const port = 4176;
const server = spawn(process.execPath, ["apps/demo/e2e/server.ts"], {
	cwd: root,
	env: { ...process.env, PORT: String(port) },
	stdio: ["ignore", "pipe", "inherit"],
});
await new Promise((resolve) => server.stdout.once("data", resolve));

const browser = await chromium.launch();
try {
	const page = await browser.newPage({
		viewport: { width: 760, height: 480 },
		colorScheme: "light",
	});
	const shots: { file: string; seconds: number }[] = [];
	const shoot = async (seconds: number) => {
		const file = join(frames, `${shots.length}.png`);
		await page.screenshot({ path: file });
		shots.push({ file, seconds });
	};

	await page.goto(`http://127.0.0.1:${port}/spellkit/`);
	await page.getByRole("tab", { name: "Tiptap" }).click();
	const editor = page.getByRole("textbox", { name: "Rich text to check" });
	const words = page.locator(".orthokit-misspelling");
	await editor.click();
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.press("Backspace");
	await shoot(0.6);
	for (const letter of "A ortogafia deste contato está certa.") {
		await page.keyboard.type(letter);
		await shoot(0.06);
	}
	await words.filter({ hasText: /^ortogafia$/ }).waitFor();
	await shoot(1);
	await words.first().click({ button: "right" });
	await page.getByRole("menu").waitFor();
	await shoot(1.2);
	await page.getByRole("menuitem", { name: "ortografia", exact: true }).click();
	await words.first().waitFor({ state: "detached" });
	await shoot(1.2);
	await page.getByRole("radio", { name: "pt-PT" }).check();
	await words.filter({ hasText: /^contato$/ }).waitFor();
	await shoot(2);

	const list = join(frames, "list.txt");
	const last = shots.at(-1);
	writeFileSync(
		list,
		[
			...shots.map(
				({ file, seconds }) => `file '${file}'\nduration ${seconds}`,
			),
			`file '${last?.file}'`,
		].join("\n"),
	);
	mkdirSync(join(root, "docs"), { recursive: true });
	execFileSync("ffmpeg", [
		...["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list],
		"-vf",
		"split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none",
		...["-fps_mode", "vfr", join(root, "docs/demo.gif")],
	]);
} finally {
	await browser.close();
	server.kill();
	rmSync(frames, { recursive: true, force: true });
}
