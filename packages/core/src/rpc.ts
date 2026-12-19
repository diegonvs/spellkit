import type { DictionarySource, Engine } from "./types.ts";

/** What `postMessage` and the `message` event of a Worker, `self` in a worker or a MessagePort share. */
export interface Port {
	postMessage(message: unknown, transfer?: Transferable[]): void;
	addEventListener(
		type: "message",
		listener: (event: { data: unknown }) => void,
	): void;
	start?(): void;
}

/** Everything the server needs to build its Engine. URLs are already strings: a URL does not clone. */
export interface InitRequest {
	dictionaries: DictionarySource[];
	personal: string[];
	wasm: string | ArrayBuffer;
}

/** The one list of operations; `Record<keyof Engine, true>` fails to compile when the Engine and this table drift. */
const ENGINE_METHODS: Record<keyof Engine, true> = {
	check: true,
	suggest: true,
	checkText: true,
	addWord: true,
	ignore: true,
	exportPersonal: true,
};

export type Remote<T> = {
	[K in keyof T]: T[K] extends (...args: infer A) => infer R
		? (...args: A) => Promise<Awaited<R>>
		: never;
};

type Request = { id: number; method: string; args: unknown[] };
type Response =
	| { id: number; ok: true; value: unknown }
	| { id: number; ok: false; error: string };

export interface Connection {
	engine: Remote<Engine>;
	ready: Promise<void>;
	/** Rejects every pending call and ready, and every later call, with `reason`. */
	close(reason: Error): void;
}

export function connect(
	port: Port,
	init: InitRequest,
	transfer: Transferable[] = [],
): Connection {
	const pending = new Map<
		number,
		{ resolve(value: unknown): void; reject(reason: Error): void }
	>();
	let nextId = 0;
	let closed: Error | undefined;

	port.addEventListener("message", ({ data }) => {
		const response = data as Response;
		const call = pending.get(response.id);
		if (!call) return;
		pending.delete(response.id);
		if (response.ok) call.resolve(response.value);
		else call.reject(new Error(response.error));
	});
	port.start?.();

	const call = (
		method: string,
		args: unknown[],
		transferList?: Transferable[],
	) =>
		new Promise<unknown>((resolve, reject) => {
			if (closed) return reject(closed);
			const id = nextId++;
			pending.set(id, { resolve, reject });
			try {
				port.postMessage({ id, method, args } satisfies Request, transferList);
			} catch (error) {
				pending.delete(id);
				reject(error);
			}
		});

	const ready = call("init", [init], transfer).then(() => undefined);
	ready.catch(() => {});

	const engine = Object.fromEntries(
		Object.keys(ENGINE_METHODS).map((method) => [
			method,
			(...args: unknown[]) => call(method, args),
		]),
	) as Remote<Engine>;

	return {
		engine,
		ready,
		close(reason) {
			closed = reason;
			for (const { reject } of pending.values()) reject(reason);
			pending.clear();
		},
	};
}

/**
 * Handles `init` first and holds every other call until it has settled, so a caller
 * never has to wait for ready before calling. An init failure fails every call with its message.
 */
export function serve(
	port: Port,
	boot: (init: InitRequest) => Promise<Engine>,
): void {
	let engine: Promise<Engine> | undefined;

	port.addEventListener("message", async ({ data }) => {
		const { id, method, args } = data as Request;
		let response: Response;
		try {
			if (method === "init") {
				engine = boot(args[0] as InitRequest);
				await engine;
				response = { id, ok: true, value: undefined };
			} else {
				if (!Object.hasOwn(ENGINE_METHODS, method)) {
					throw new Error(`Unknown method "${method}"`);
				}
				if (!engine) throw new Error("Not initialized");
				const target = (await engine) as unknown as Record<
					string,
					(...a: unknown[]) => unknown
				>;
				response = { id, ok: true, value: target[method]?.(...args) };
			}
		} catch (error) {
			response = {
				id,
				ok: false,
				error: error instanceof Error ? error.message : String(error),
			};
		}
		port.postMessage(response);
	});
	port.start?.();
}

/** Two ends of an in-thread channel, for running the server on the calling thread. */
export function createPortPair(): [Port, Port] {
	const listeners: ((event: { data: unknown }) => void)[][] = [[], []];
	const end = (self: 0 | 1): Port => ({
		postMessage: (data) =>
			queueMicrotask(() => {
				for (const listener of listeners[1 - self] ?? []) listener({ data });
			}),
		addEventListener: (_type, listener) => void listeners[self]?.push(listener),
	});
	return [end(0), end(1)];
}
