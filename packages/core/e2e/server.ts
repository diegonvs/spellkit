// Static server for the e2e tests and the browser bench. Serves:
//   /            the test page (e2e/page)
//   /dist/*      the built package
//   /dicts/<lang>/index.(aff|dic)   the dictionaries cached by `mise run fetch-dicts`
//   /fixtures/*  extra files named in FIXTURES_DIR, when set
// GET /__log returns and clears the list of served requests.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const here = import.meta.dirname;
const types: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".wasm": "application/wasm",
	".aff": "text/plain; charset=utf-8",
	".dic": "text/plain; charset=utf-8",
};

const roots: [prefix: string, dir: string][] = [
	["/dist/", join(here, "../dist")],
	["/dicts/", join(here, "../../../.cache/dicts")],
	["/", join(here, "page")],
];

function resolve(path: string): string | undefined {
	const [prefix, dir] = roots.find(([p]) => path.startsWith(p)) ?? [];
	if (prefix === undefined || dir === undefined) return undefined;
	const rel = normalize(path.slice(prefix.length) || "index.html");
	return rel.startsWith("..") ? undefined : join(dir, rel);
}

const compressed = new Map<string, Buffer>();
function body(file: string, encoding: "br" | "gzip" | "identity"): Buffer {
	const key = `${encoding} ${file}`;
	let cached = compressed.get(key);
	if (!cached) {
		const raw = readFileSync(file);
		cached =
			encoding === "br"
				? brotliCompressSync(raw, {
						params: { [constants.BROTLI_PARAM_QUALITY]: 5 },
					})
				: encoding === "gzip"
					? gzipSync(raw)
					: raw;
		compressed.set(key, cached);
	}
	return cached;
}

let log: { path: string; contentEncoding: string; bytes: number }[] = [];

export function startServer(
	port = 0,
): Promise<{ port: number; close(): void }> {
	const server = createServer((req, res) => {
		const path = decodeURIComponent(
			new URL(req.url ?? "/", "http://x").pathname,
		);
		if (path === "/__log") {
			res.writeHead(200, { "Content-Type": "application/json" });
			res.end(JSON.stringify(log));
			log = [];
			return;
		}
		const file = resolve(path);
		const type = file && types[extname(file)];
		if (!file || !type) return void res.writeHead(404).end();
		const accepted = String(req.headers["accept-encoding"] ?? "");
		const encoding = accepted.includes("br")
			? "br"
			: accepted.includes("gzip")
				? "gzip"
				: "identity";
		let payload: Buffer;
		try {
			payload = body(file, encoding);
		} catch {
			return void res.writeHead(404).end();
		}
		log.push({ path, contentEncoding: encoding, bytes: payload.length });
		res.writeHead(200, {
			"Content-Type": type,
			"Content-Length": payload.length,
			"Cache-Control": "no-store",
			Vary: "Accept-Encoding",
			...(encoding !== "identity" && { "Content-Encoding": encoding }),
		});
		res.end(payload);
	});
	return new Promise((resolveStart) =>
		server.listen(port, "127.0.0.1", () =>
			resolveStart({
				port: (server.address() as { port: number }).port,
				close: () => server.close(),
			}),
		),
	);
}

if (import.meta.main) {
	const { port } = await startServer(Number(process.env.PORT ?? 4173));
	console.log(`http://127.0.0.1:${port}`);
}
