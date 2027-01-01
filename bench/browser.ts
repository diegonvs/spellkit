// Browser bench for @orthokit/core in Chromium. Run with `mise run bench:browser`, which builds first.
// Progress goes to stderr; stdout is one JSON line. Local only: shared CI runners are too noisy for it.
//
// CDP CPU throttling does not reach a dedicated worker, so the throttled rows run the same
// engine inline on the throttled main thread (`worker: false`). The 1x rows compare that proxy
// with the real worker, and the busy-loop proof shows where the throttle lands.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import os from "node:os";
import { chromium } from "@playwright/test";
import { startServer } from "../packages/core/e2e/server.ts";
import { WASM_PATH } from "./size.ts";

const repo = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, repo));
const sha256 = (bytes: Uint8Array) =>
	createHash("sha256").update(bytes).digest("hex");
const log = (...parts: unknown[]) => console.error(...parts);
const run = (cmd: string, ...args: string[]) => {
	try {
		return execFileSync(cmd, args, {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
	} catch {
		return null;
	}
};

const COLD_RUNS = 5;
const PARAGRAPH_RUNS = 50;
const TEXT_10K_RUNS = 5;
const SUGGEST_PASSES = 10;
const BUSY_RUNS = 3;

const paragraphBytes = read("packages/core/test/fixtures/paragraph.txt");
const typosBytes = read("bench/real-typos.txt");
const paragraph = new TextDecoder().decode(paragraphBytes).trim();
const typos = new TextDecoder().decode(typosBytes).split("\n").filter(Boolean);
const paragraphWords = paragraph.split(/\s+/);
const text10k = Array.from(
	{ length: 10_000 },
	(_, i) => paragraphWords[i % paragraphWords.length],
).join(" ");

const round = (x: number, digits = 3) =>
	Math.round(x * 10 ** digits) / 10 ** digits;
// Nearest rank: the ceil(p * n)-th smallest sample.
function stats(samples: number[]) {
	const sorted = [...samples].sort((a, b) => a - b);
	const at = (p: number) => sorted[Math.ceil(p * sorted.length) - 1] as number;
	return {
		n: sorted.length,
		min: round(sorted[0] as number),
		p50: round(at(0.5)),
		p95: round(at(0.95)),
		max: round(sorted.at(-1) as number),
	};
}

const server = await startServer(0);
const base = `http://127.0.0.1:${server.port}`;
const browser = await chromium.launch({ channel: "chromium" });

async function openPage(rate: number) {
	const context = await browser.newContext();
	const page = await context.newPage();
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(String(error)));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	// Before navigation, so loading and booting are throttled too.
	await (await context.newCDPSession(page)).send(
		"Emulation.setCPUThrottlingRate",
		{ rate },
	);
	await page.goto(`${base}/index.html`);
	await page.waitForFunction(() => window.pageReady);
	return { context, page, errors };
}

type Page = Awaited<ReturnType<typeof openPage>>["page"];

/** Fixed CPU work whose wall time shows whether throttling reaches this thread. */
const busyLoop = () => {
	const t = performance.now();
	let x = 0;
	for (let i = 0; i < 3e7; i++) x = (x * 31 + i) | 0;
	(window as { sink?: number }).sink = x;
	return performance.now() - t;
};

async function throttleProof() {
	const out: Record<string, unknown> = {};
	const medians: Record<number, { main: number; worker: number }> = {};
	for (const rate of [1, 4, 6]) {
		const { context, page } = await openPage(rate);
		const main: number[] = [];
		for (let i = 0; i < BUSY_RUNS; i++)
			main.push(await page.evaluate(busyLoop));
		const worker = await page.evaluate(async (runs) => {
			const source = `onmessage = () => { const t = performance.now(); let x = 0; for (let i = 0; i < 3e7; i++) x = (x * 31 + i) | 0; postMessage(performance.now() - t); }`;
			const w = new Worker(
				URL.createObjectURL(new Blob([source], { type: "text/javascript" })),
			);
			const times: number[] = [];
			for (let i = 0; i < runs; i++) {
				times.push(
					await new Promise<number>((resolve) => {
						w.onmessage = (e) => resolve(e.data);
						w.postMessage(0);
					}),
				);
			}
			w.terminate();
			return times;
		}, BUSY_RUNS);
		medians[rate] = {
			main: stats(main).p50,
			worker: stats(worker).p50,
		};
		await context.close();
	}
	for (const rate of [1, 4, 6]) {
		out[`${rate}x`] = {
			mainThreadBusyMs: medians[rate]?.main,
			workerBusyMs: medians[rate]?.worker,
			mainSlowdownVs1x: round(
				(medians[rate]?.main as number) / (medians[1]?.main as number),
			),
			workerSlowdownVs1x: round(
				(medians[rate]?.worker as number) / (medians[1]?.worker as number),
			),
		};
	}
	return out;
}

async function coldStart(worker: boolean, rate: number) {
	const runs: {
		readyMs: number;
		phases: Record<string, number>;
		errors: string[];
	}[] = [];
	for (let i = 0; i < COLD_RUNS; i++) {
		const { context, page, errors } = await openPage(rate);
		runs.push({
			...(await page.evaluate(async (worker) => {
				const t0 = performance.now();
				const sc = window.orthokit.createSpellchecker({
					dictionaries: [window.dictionaries["pt-BR"]],
					worker,
				});
				await sc.ready;
				const readyMs = performance.now() - t0;
				const phases = Object.fromEntries(
					performance
						.getEntriesByType("measure")
						.filter((m) => m.name.startsWith("orthokit:"))
						.map((m) => [m.name.slice(9), m.duration]),
				);
				sc.dispose();
				return { readyMs, phases };
			}, worker)),
			errors,
		});
		await context.close();
	}
	const phase = (name: string) =>
		worker ? undefined : stats(runs.map((r) => r.phases[name] as number));
	return {
		runs: COLD_RUNS,
		readyMs: stats(runs.map((r) => r.readyMs)),
		// The phases are performance measures made by boot code; a page cannot read a worker's.
		breakdownMs: worker
			? "not visible from the page for a worker; see the inline rows"
			: {
					fetch: phase("fetch"),
					instantiate: phase("instantiate"),
					build: phase("build"),
				},
		errors: runs.flatMap((r) => r.errors),
	};
}

async function session(worker: boolean, rate: number) {
	const { context, page, errors } = await openPage(rate);
	const result = await measureSession(page, worker);
	await context.close();
	return { ...result, errors };
}

function measureSession(page: Page, worker: boolean) {
	return page.evaluate(
		async ({ worker, paragraph, text10k, typos, counts }) => {
			const sc = window.orthokit.createSpellchecker({
				dictionaries: [window.dictionaries["pt-BR"]],
				worker,
			});
			await sc.ready;
			const timed = async <T>(fn: () => Promise<T>) => {
				const t = performance.now();
				const value = await fn();
				return { ms: performance.now() - t, value };
			};

			await sc.checkText(paragraph);
			const paragraphRuns = [];
			for (let i = 0; i < counts.paragraph; i++) {
				paragraphRuns.push(await timed(() => sc.checkText(paragraph)));
			}

			await sc.checkText(text10k);
			const text10kRuns = [];
			for (let i = 0; i < counts.text10k; i++) {
				text10kRuns.push(await timed(() => sc.checkText(text10k)));
			}

			for (const word of typos) await sc.suggest(word);
			const suggestRuns = [];
			for (let pass = 0; pass < counts.suggest; pass++) {
				for (const word of typos) {
					suggestRuns.push({ word, ...(await timed(() => sc.suggest(word))) });
				}
			}

			await new Promise((resolve) => setTimeout(resolve, 200));
			const { longtasks, lags } = window.probes;
			const first = paragraphRuns[0]?.value ?? [];
			sc.dispose();
			return {
				paragraphMs: paragraphRuns.map((r) => r.ms),
				paragraphFlagged: first.map((m) => m.word),
				text10kMs: text10kRuns.map((r) => r.ms),
				text10kFlagged: text10kRuns[0]?.value.length ?? 0,
				suggestMs: suggestRuns.map((r) => r.ms),
				suggestSlowest: [...suggestRuns]
					.sort((a, b) => b.ms - a.ms)
					.slice(0, 3)
					.map((r) => [r.word, r.ms] as const),
				wordsWithoutSuggestion: [
					...new Set(
						suggestRuns.filter((r) => r.value.length === 0).map((r) => r.word),
					),
				],
				longTasks: {
					count: longtasks.length,
					totalMs: longtasks.reduce((a, t) => a + t.duration, 0),
				},
				lagsOver50ms: lags.length,
			};
		},
		{
			worker,
			paragraph,
			text10k,
			typos,
			counts: {
				paragraph: PARAGRAPH_RUNS,
				text10k: TEXT_10K_RUNS,
				suggest: SUGGEST_PASSES,
			},
		},
	);
}

const mustFlag = ["excessão", "concerteza", "ortogafia"];

async function row(name: string, worker: boolean, rate: number) {
	log(name);
	const cold = await coldStart(worker, rate);
	const s = await session(worker, rate);
	return {
		name,
		mode: worker ? "worker" : "inline (main thread)",
		cpuThrottle: `${rate}x`,
		cold,
		paragraph: {
			words: paragraphWords.length,
			warmup: 1,
			ms: stats(s.paragraphMs),
			flagsExactlyTheThreeTypos:
				JSON.stringify([...s.paragraphFlagged].sort()) ===
				JSON.stringify([...mustFlag].sort()),
		},
		text10k: {
			words: 10_000,
			flagged: s.text10kFlagged,
			ms: stats(s.text10kMs),
		},
		suggest: {
			words: typos.length,
			passes: SUGGEST_PASSES,
			warmup: "1 untimed pass",
			ms: stats(s.suggestMs),
			slowest: s.suggestSlowest.map(([word, ms]) => [word, round(ms)]),
			wordsWithoutSuggestion: s.wordsWithoutSuggestion,
		},
		mainThread: {
			longTasks: s.longTasks,
			lagsOver50ms: s.lagsOver50ms,
		},
		errors: [...cold.errors, ...s.errors],
	};
}

// Compress everything on the server before the first measured load.
{
	const { context, page } = await openPage(1);
	await page.evaluate(async () => {
		const sc = window.orthokit.createSpellchecker({
			dictionaries: [window.dictionaries["pt-BR"]],
		});
		await sc.ready;
		sc.dispose();
	});
	await context.close();
}

const loadStart = os.loadavg();
log("throttle proof");
const proof = await throttleProof();
const worker1 = await row("worker@1x", true, 1);
const inline1 = await row("inline@1x", false, 1);
const inline4 = await row("inline@4x", false, 4);
const ratio = (a: number, b: number) => round(a / b);
const wasm = readFileSync(WASM_PATH);

console.log(
	JSON.stringify({
		env: {
			machine: run("sysctl", "-n", "machdep.cpu.brand_string"),
			cores: os.cpus().length,
			memBytes: os.totalmem(),
			os: `${os.type()} ${os.release()} ${os.arch()}`,
			loadavgStart: loadStart,
			loadavgEnd: os.loadavg(),
			node: process.version,
			chromium: browser.version(),
			playwright: JSON.parse(
				readFileSync(
					new URL("node_modules/@playwright/test/package.json", repo),
					"utf8",
				),
			).version,
			wasmSha256: sha256(wasm),
			wasmBytes: wasm.length,
			paragraphSha256: sha256(paragraphBytes),
			typosSha256: sha256(typosBytes),
		},
		throttleProof: proof,
		rows: [worker1, inline1, inline4],
		// Same engine, 1x CPU: if the inline proxy matches the worker, its 4x numbers stand for a worker's.
		proxyVsWorkerAt1x: {
			paragraphP50Ratio: ratio(
				inline1.paragraph.ms.p50,
				worker1.paragraph.ms.p50,
			),
			suggestP50Ratio: ratio(inline1.suggest.ms.p50, worker1.suggest.ms.p50),
			suggestP95Ratio: ratio(inline1.suggest.ms.p95, worker1.suggest.ms.p95),
		},
		targetsAt4x: {
			paragraphP95UnderMs: 16,
			paragraphP95Ms: inline4.paragraph.ms.p95,
			suggestP95UnderMs: 100,
			suggestP95Ms: inline4.suggest.ms.p95,
		},
	}),
);

await browser.close();
server.close();
