import { afterEach, describe, expect, test } from "vitest";
import { createEngine } from "../src/engine.ts";
import { loadDictionary } from "../src/load.ts";
import { connect, type InitRequest, serve } from "../src/rpc.ts";
import { cachedDictionary, paragraph } from "./support.ts";
import { wasm } from "./wasm.ts";

const closers: (() => void)[] = [];
afterEach(() => {
	for (const close of closers.splice(0)) close();
});

const bootEngine = async (init: InitRequest) =>
	createEngine(
		wasm,
		await Promise.all(init.dictionaries.map(loadDictionary)),
		init.personal,
	);

const initFor = (...langs: string[]): [InitRequest, ArrayBuffer[]] => {
	const dictionaries = langs.map(cachedDictionary);
	const buffers = dictionaries.flatMap(({ aff, dic }) => [aff, dic]);
	return [
		{ dictionaries, personal: [], wasm: new ArrayBuffer(0) },
		buffers as ArrayBuffer[],
	];
};

const deferred = () => {
	let open: () => void = () => {};
	const opened = new Promise<void>((resolve) => {
		open = resolve;
	});
	return { opened, open };
};

function pair(
	boot: Parameters<typeof serve>[1],
	langs: string[] = ["pt-BR"],
	personal: string[] = [],
) {
	const { port1, port2 } = new MessageChannel();
	closers.push(() => {
		port1.close();
		port2.close();
	});
	serve(port2, boot);
	const [init, buffers] = initFor(...langs);
	return connect(port1, { ...init, personal }, buffers);
}

const settled = (promise: Promise<unknown>) =>
	Promise.race([
		promise.then(
			() => "settled",
			() => "settled",
		),
		new Promise((resolve) => setTimeout(() => resolve("pending"), 50)),
	]);

describe("calls before init completes", () => {
	test("wait for init and then succeed, in order", async () => {
		const gate = deferred();
		const rpc = pair(async (init) => {
			await gate.opened;
			return bootEngine(init);
		});
		const added = rpc.engine.addWord("Orthokitzz");
		const checked = rpc.engine.check("Orthokitzz");
		const typos = rpc.engine.checkText(paragraph);
		expect(await settled(checked)).toBe("pending");
		expect(await settled(rpc.ready)).toBe("pending");

		gate.open();
		await rpc.ready;
		await added;
		expect(await checked).toBe(true);
		expect((await typos).map((m) => m.word)).toEqual([
			"excessão",
			"concerteza",
			"ortogafia",
		]);
	});

	test("the personal words of the init request are loaded", async () => {
		const rpc = pair(bootEngine, ["pt-BR"], ["Kubernetes"]);
		expect(await rpc.engine.check("Kubernetes")).toBe(true);
		expect(await rpc.engine.exportPersonal()).toEqual(["Kubernetes"]);
	});
});

describe("errors", () => {
	test("an engine error rejects that call only", async () => {
		const rpc = pair(bootEngine);
		const [bad, good, other] = await Promise.allSettled([
			rpc.engine.check("a", "xx-XX"),
			rpc.engine.check("ortografia"),
			rpc.engine.check("ortogafia"),
		]);
		expect(bad).toMatchObject({ status: "rejected" });
		expect((bad as PromiseRejectedResult).reason).toBeInstanceOf(Error);
		expect((bad as PromiseRejectedResult).reason.message).toContain("xx-XX");
		expect(good).toEqual({ status: "fulfilled", value: true });
		expect(other).toEqual({ status: "fulfilled", value: false });
		expect(await rpc.engine.check("ortografia")).toBe(true);
	});

	test("a failed init rejects ready and every call with its message", async () => {
		const rpc = pair(async () => {
			throw new Error("wasm: HTTP 404");
		});
		await expect(rpc.ready).rejects.toThrow("wasm: HTTP 404");
		await expect(rpc.engine.check("a")).rejects.toThrow("wasm: HTTP 404");
	});

	test("a method outside the engine table is rejected by the server", async () => {
		const { port1, port2 } = new MessageChannel();
		closers.push(() => {
			port1.close();
			port2.close();
		});
		serve(port2, bootEngine);
		const [init] = initFor("pt-BR");
		const replies: unknown[] = [];
		const done = new Promise<void>((resolve) => {
			port1.addEventListener("message", ({ data }) => {
				replies.push(data);
				if (replies.length === 2) resolve();
			});
		});
		port1.start();
		port1.postMessage({ id: 0, method: "init", args: [init] });
		port1.postMessage({ id: 1, method: "constructor", args: [] });
		await done;
		expect(replies[0]).toEqual({ id: 0, ok: true, value: undefined });
		expect(replies[1]).toMatchObject({ id: 1, ok: false });
	});
});

describe("ids", () => {
	test("each call gets its own answer in a burst", async () => {
		const rpc = pair(bootEngine);
		const words = Array.from({ length: 60 }, (_, i) =>
			i % 3 === 0 ? "ortografia" : i % 3 === 1 ? "ortogafia" : "exceção",
		);
		const answers = await Promise.all(words.map((w) => rpc.engine.check(w)));
		expect(answers).toEqual(words.map((w) => w !== "ortogafia"));
	});

	test("two connections do not see each other's ids", async () => {
		const br = pair(bootEngine, ["pt-BR"]);
		const pt = pair(bootEngine, ["pt-PT"]);
		const [brAnswers, ptAnswers] = await Promise.all([
			Promise.all([
				br.engine.check("casa-de-banho"),
				br.engine.check("contato"),
			]),
			Promise.all([
				pt.engine.check("casa-de-banho"),
				pt.engine.check("contato"),
			]),
		]);
		expect(brAnswers).toEqual([false, true]);
		expect(ptAnswers).toEqual([true, false]);
	});
});

describe("close", () => {
	test("rejects pending and later calls with the reason", async () => {
		const gate = deferred();
		const rpc = pair(async (init) => {
			await gate.opened;
			return bootEngine(init);
		});
		const pending = rpc.engine.check("ortografia");
		rpc.close(new Error("disposed"));
		await expect(pending).rejects.toThrow("disposed");
		await expect(rpc.ready).rejects.toThrow("disposed");
		await expect(rpc.engine.check("ortografia")).rejects.toThrow("disposed");
		gate.open();
	});
});
