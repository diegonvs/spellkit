import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.DEMO_PORT ?? 4175);
const url = `http://127.0.0.1:${port}/spellkit/`;

export default defineConfig({
	testDir: "e2e",
	workers: 1,
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? "github" : "list",
	use: { baseURL: url },
	webServer: {
		command: "node e2e/server.ts",
		env: { PORT: String(port) },
		url,
		reuseExistingServer: !process.env.CI,
	},
	projects: [
		{ name: "chromium", use: { ...devices["Desktop Chrome"] } },
		{ name: "firefox", use: { ...devices["Desktop Firefox"] } },
		{ name: "webkit", use: { ...devices["Desktop Safari"] } },
	],
});
