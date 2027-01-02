import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { LANGUAGE_CODES } from "./src/state.ts";

const dicts = join(import.meta.dirname, "../../.cache/dicts");

/** The site redistributes the dictionaries, so it serves each license at licenses/<lang>.txt. */
function dictionaryLicenses(): Plugin {
	const licenses = LANGUAGE_CODES.map((lang) => ({
		fileName: `licenses/${lang}.txt`,
		read: () => readFileSync(join(dicts, lang, "license")),
	}));
	return {
		name: "dictionary-licenses",
		configureServer(server) {
			for (const { fileName, read } of licenses) {
				server.middlewares.use(`/${fileName}`, (_request, response) => {
					response.setHeader("Content-Type", "text/plain; charset=utf-8");
					response.end(read());
				});
			}
		},
		generateBundle() {
			for (const { fileName, read } of licenses) {
				this.emitFile({ type: "asset", fileName, source: read() });
			}
		},
	};
}

export default defineConfig({
	// Relative URLs, so the built site works under any path.
	base: "./",
	plugins: [dictionaryLicenses()],
});
