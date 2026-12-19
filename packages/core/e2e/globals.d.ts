import type { createSpellchecker } from "../src/index.ts";
import type { DictionarySource } from "../src/types.ts";

interface Probe {
	start: number;
	duration: number;
}

declare global {
	interface Window {
		orthokit: { createSpellchecker: typeof createSpellchecker };
		dictionaries: Record<"pt-BR" | "pt-PT", DictionarySource>;
		probes: { longtaskApi: boolean; longtasks: Probe[]; lags: Probe[] };
		pageReady: boolean;
	}
}
