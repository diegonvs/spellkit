// Packs @orthokit/core and @orthokit/dict-pt-br, installs the tarballs into fresh
// Vite, webpack 5 and Next.js apps with no bundler configuration, and checks a word in
// headless Chromium: Vite dev, Vite build + preview, webpack production, Next.js dev,
// Next.js build + start.
//   node scripts/e2e-bundlers.ts        (run `mise run build` first, or use `mise run e2e:bundlers`)
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
	createReadStream,
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const VITE = "8.4.4";
const WEBPACK = "5.114.1";
const WEBPACK_CLI = "7.3.3";
const NEXT = "16.5.2";
const REACT = "19.2.0";

const repo = fileURLToPath(new URL("../", import.meta.url));
const work = mkdtempSync(join(tmpdir(), "orthokit-bundlers-"));
const children = new Set<ChildProcess>();
const servers = new Set<Server>();

const imports = `import { createSpellchecker } from "@orthokit/core";
import dictionary from "@orthokit/dict-pt-br";
`;

const probe = `try {
	const spellchecker = createSpellchecker({ dictionaries: [dictionary] });
	await spellchecker.ready;
	window.__result = {
		ready: true,
		good: await spellchecker.check("ortografia"),
		// Only valid through the .aff, so an HTML fallback served in its place fails.
		inflected: await spellchecker.check("ortografias"),
		bad: await spellchecker.check("ortogafia"),
	};
} catch (error) {
	window.__result = { error: String(error?.stack ?? error) };
}
`;

const main = `${imports}\n${probe}`;

function run(command: string, args: string[], cwd: string) {
	const done = spawnSync(command, args, { cwd, encoding: "utf8" });
	if (done.status !== 0) {
		throw new Error(
			`${command} ${args.join(" ")} exited ${done.status}\n${done.stdout}${done.stderr}`,
		);
	}
	return done.stdout;
}

function pack(pkg: string): string {
	const out = run(
		"pnpm",
		["pack", "--pack-destination", join(work, "tarballs"), "--json"],
		join(repo, "packages", pkg),
	);
	return JSON.parse(out).filename;
}

function createApp(name: string, tarballs: string[], tools: string[]) {
	const dir = join(work, name);
	mkdirSync(join(dir, "src"), { recursive: true });
	writeFileSync(
		join(dir, "package.json"),
		'{"name":"app","private":true,"type":"module"}\n',
	);
	run(
		"npm",
		[
			"install",
			"--no-audit",
			"--no-fund",
			"--save-exact",
			...tools,
			...tarballs,
		],
		dir,
	);
	return dir;
}

async function freePort(): Promise<number> {
	const server = createServer().listen(0, "127.0.0.1");
	await once(server, "listening");
	const { port } = server.address() as AddressInfo;
	server.close();
	await once(server, "close");
	return port;
}

async function waitFor(url: string, child?: ChildProcess, log = () => "") {
	for (let attempt = 0; attempt < 120; attempt++) {
		if (child && child.exitCode !== null) {
			throw new Error(
				`server exited (${child.exitCode}) before ${url}\n${log()}`,
			);
		}
		try {
			if ((await fetch(url)).ok) return;
		} catch {}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	throw new Error(`${url} did not come up\n${log()}`);
}

async function stop(child: ChildProcess) {
	if (child.exitCode === null && child.signalCode === null) {
		const exited = once(child, "exit");
		child.kill("SIGTERM");
		await exited;
	}
	children.delete(child);
}

/** Runs a node script directly, so the PID we kill is the server's own. */
async function serve(
	script: string,
	args: string[],
	cwd: string,
	port: number,
) {
	const child = spawn(process.execPath, [script, ...args], {
		cwd,
		stdio: ["ignore", "pipe", "pipe"],
	});
	children.add(child);
	let output = "";
	for (const stream of [child.stdout, child.stderr]) {
		stream.on("data", (chunk) => {
			output += chunk;
		});
	}
	const url = `http://127.0.0.1:${port}/`;
	await waitFor(url, child, () => output);
	return { url, stop: () => stop(child) };
}

const types: Record<string, string> = {
	".html": "text/html",
	".js": "text/javascript",
	".wasm": "application/wasm",
};

async function serveDir(root: string) {
	const server = createServer((req, res) => {
		const path = new URL(req.url ?? "/", "http://x").pathname;
		const file = join(root, normalize(path === "/" ? "/index.html" : path));
		if (
			!file.startsWith(root) ||
			!existsSync(file) ||
			statSync(file).isDirectory()
		) {
			return void res.writeHead(404).end();
		}
		res.writeHead(200, {
			"Content-Type": types[extname(file)] ?? "application/octet-stream",
		});
		createReadStream(file).pipe(res);
	});
	servers.add(server);
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const { port } = server.address() as AddressInfo;
	return {
		url: `http://127.0.0.1:${port}/`,
		stop: async () => {
			server.close();
			servers.delete(server);
		},
	};
}

interface Result {
	ready?: boolean;
	good?: boolean;
	inflected?: boolean;
	bad?: boolean;
	error?: string;
}

async function check(
	url: string,
): Promise<{ result: Result; errors: string[] }> {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const errors: string[] = [];
		page.on("console", (m) => {
			if (m.type() === "error") errors.push(`console: ${m.text()}`);
		});
		page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
		page.on("requestfailed", (r) =>
			errors.push(`request failed: ${r.url()} ${r.failure()?.errorText}`),
		);
		page.on("response", (r) => {
			if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`);
		});
		page.on("worker", (w) =>
			w.on("console", (m) => {
				if (m.type() === "error") errors.push(`worker: ${m.text()}`);
			}),
		);
		await page.goto(url);
		await page.waitForFunction(
			() => (window as unknown as { __result?: unknown }).__result,
			null,
			{ timeout: 60_000 },
		);
		const result = await page.evaluate(
			() => (window as unknown as { __result: Result }).__result,
		);
		return { result, errors };
	} finally {
		await browser.close();
	}
}

const failures: string[] = [];
async function verify(
	mode: string,
	start: () => Promise<{ url: string; stop(): Promise<void> }>,
) {
	let outcome: string;
	const server = await start();
	try {
		const { result, errors } = await check(server.url);
		const ok =
			result.ready === true &&
			result.good === true &&
			result.inflected === true &&
			result.bad === false &&
			errors.length === 0;
		outcome = `${ok ? "PASS" : "FAIL"} ${mode}: ${JSON.stringify(result)}`;
		if (!ok) {
			failures.push(mode);
			outcome += `\n  ${errors.join("\n  ")}`;
		}
	} finally {
		await server.stop();
	}
	console.log(outcome);
}

async function cleanup() {
	await Promise.all([...children].map(stop));
	for (const server of servers) server.close();
	rmSync(work, { recursive: true, force: true });
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
	process.on(signal, () => void cleanup().finally(() => process.exit(1)));
}

try {
	mkdirSync(join(work, "tarballs"));
	const tarballs = [pack("core"), pack("dict-pt-br")];

	const vite = createApp("vite", tarballs, [`vite@${VITE}`]);
	writeFileSync(join(vite, "src/main.js"), main);
	writeFileSync(
		join(vite, "index.html"),
		'<!doctype html><html><head><link rel="icon" href="data:,"></head><body><script type="module" src="/src/main.js"></script></body></html>\n',
	);
	const viteBin = join(vite, "node_modules/vite/bin/vite.js");
	const viteArgs = async (...args: string[]) => {
		const port = await freePort();
		return {
			port,
			args: [
				...args,
				"--port",
				String(port),
				"--strictPort",
				"--host",
				"127.0.0.1",
			],
		};
	};
	await verify("vite dev", async () => {
		const { port, args } = await viteArgs();
		return serve(viteBin, args, vite, port);
	});
	run(process.execPath, [viteBin, "build"], vite);
	await verify("vite build + preview", async () => {
		const { port, args } = await viteArgs("preview");
		return serve(viteBin, args, vite, port);
	});

	const webpack = createApp("webpack", tarballs, [
		`webpack@${WEBPACK}`,
		`webpack-cli@${WEBPACK_CLI}`,
	]);
	writeFileSync(join(webpack, "src/index.js"), main);
	run(
		process.execPath,
		[
			join(webpack, "node_modules/webpack/bin/webpack.js"),
			"--mode",
			"production",
		],
		webpack,
	);
	writeFileSync(
		join(webpack, "dist/index.html"),
		'<!doctype html><html><head><link rel="icon" href="data:,"></head><body><script src="main.js"></script></body></html>\n',
	);
	await verify("webpack production", () => serveDir(join(webpack, "dist")));

	const next = createApp("next", tarballs, [
		`next@${NEXT}`,
		`react@${REACT}`,
		`react-dom@${REACT}`,
	]);
	mkdirSync(join(next, "app"));
	writeFileSync(
		join(next, "app/layout.jsx"),
		`export default function Layout({ children }) {
	return <html><head><link rel="icon" href="data:," /></head><body>{children}</body></html>;
}
`,
	);
	writeFileSync(
		join(next, "app/page.jsx"),
		`"use client";
import { useEffect } from "react";
${imports}
async function probe() {
	${probe}}

export default function Page() {
	useEffect(() => void probe(), []);
	return null;
}
`,
	);
	const nextBin = join(next, "node_modules/next/dist/bin/next");
	const nextArgs = async (command: string) => {
		const port = await freePort();
		return {
			port,
			args: [command, "--port", String(port), "--hostname", "127.0.0.1"],
		};
	};
	await verify("next dev", async () => {
		const { port, args } = await nextArgs("dev");
		return serve(nextBin, args, next, port);
	});
	run(process.execPath, [nextBin, "build"], next);
	await verify("next build + start", async () => {
		const { port, args } = await nextArgs("start");
		return serve(nextBin, args, next, port);
	});
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	failures.push("setup");
} finally {
	await cleanup();
}
if (failures.length > 0) {
	console.error(`FAILED: ${failures.join(", ")}`);
	process.exit(1);
}
