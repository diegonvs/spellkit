// Static server for the e2e tests. Serves:
//   /            the test page (e2e/page)
//   /app/*       the bundled page script (e2e/dist)
//   /core/*      the built @orthokit/core (its worker and .wasm sit beside index.js)
//   /dicts/<lang>/index.(aff|dic)   the dictionaries cached by `mise run fetch-dicts`
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const here = import.meta.dirname;
const types: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".wasm": "application/wasm",
	".aff": "text/plain; charset=utf-8",
	".dic": "text/plain; charset=utf-8",
};

const roots: [prefix: string, dir: string][] = [
	["/app/", join(here, "dist")],
	["/core/", join(here, "../../core/dist")],
	["/dicts/", join(here, "../../../.cache/dicts")],
	["/", join(here, "page")],
];

function resolve(path: string): string | undefined {
	const [prefix, dir] = roots.find(([p]) => path.startsWith(p)) ?? [];
	if (prefix === undefined || dir === undefined) return undefined;
	const rel = normalize(path.slice(prefix.length) || "index.html");
	return rel.startsWith("..") ? undefined : join(dir, rel);
}

const port = Number(process.env.PORT ?? 4174);
createServer((req, res) => {
	const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
	const file = resolve(path);
	const type = file && types[extname(file)];
	if (!file || !type) return void res.writeHead(404).end();
	try {
		const body = readFileSync(file);
		res.writeHead(200, {
			"Content-Type": type,
			"Content-Length": body.length,
			"Cache-Control": "no-store",
		});
		res.end(body);
	} catch {
		res.writeHead(404).end();
	}
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}`));
