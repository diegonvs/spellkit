import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.TIPTAP_PORT ?? 4174);

export default defineConfig({
	testDir: "e2e",
	// One test at a time, so the long-task probes are not disturbed by another browser's CPU use.
	workers: 1,
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? "github" : "list",
	use: { baseURL: `http://127.0.0.1:${port}` },
	webServer: {
		command: "node e2e/server.ts",
		env: { PORT: String(port) },
		url: `http://127.0.0.1:${port}/index.html`,
		reuseExistingServer: !process.env.CI,
	},
	projects: [
		{ name: "chromium", use: { ...devices["Desktop Chrome"] } },
		{ name: "firefox", use: { ...devices["Desktop Firefox"] } },
		{ name: "webkit", use: { ...devices["Desktop Safari"] } },
	],
});
