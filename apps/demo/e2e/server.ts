// Serves the built site (dist/) under /spellkit/, as GitHub Pages does for a project site.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const dist = join(import.meta.dirname, "../dist");
const base = "/spellkit/";
const types: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".wasm": "application/wasm",
	".aff": "text/plain; charset=utf-8",
	".dic": "text/plain; charset=utf-8",
	".txt": "text/plain; charset=utf-8",
};

const port = Number(process.env.PORT ?? 4175);
createServer((req, res) => {
	const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
	const rel = normalize(path.slice(base.length) || "index.html");
	const type = types[extname(rel)];
	if (!path.startsWith(base) || rel.startsWith("..") || !type) {
		return void res.writeHead(404).end();
	}
	try {
		const body = readFileSync(join(dist, rel));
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
