import type { Editor } from "@tiptap/core";

export interface SetupOptions {
	/** HTML. */
	content?: string;
	/** The extension's default language. */
	lang?: string;
	dictionaries?: ("pt-BR" | "pt-PT")[];
	/** Delay added to every checkText answer, to make answers arrive late. */
	latencyMs?: number;
	contextMenu?: boolean;
	debounceMs?: number;
}

interface Probe {
	start: number;
	duration: number;
}

declare global {
	interface Window {
		setup(options?: SetupOptions): Promise<void>;
		editor: Editor;
		spellchecker: { exportPersonal(): Promise<string[]> };
		/** checkText answers delivered to the plugin so far. */
		answers: number;
		checkedTexts: string[];
		suggestedWords: string[];
		probes: { longtaskApi: boolean; longtasks: Probe[]; lags: Probe[] };
		pageReady: boolean;
	}
}
