import type { DictionarySource } from "@orthokit/core";
import ptBR from "@orthokit/dict-pt-br";
import ptPT from "@orthokit/dict-pt-pt";
// en-US is not a package; `mise run fetch-dicts` downloads it and checks its hash.
import enAff from "../../../.cache/dicts/en-US/index.aff?url";
import enDic from "../../../.cache/dicts/en-US/index.dic?url";
import type { LanguageCode } from "./state.ts";

export interface Language {
	dictionary: DictionarySource;
	sample: string;
	/** The dictionary's license, shipped with the site (see vite.config.ts). */
	license: string;
}

export const LANGUAGES: Record<LanguageCode, Language> = {
	"pt-BR": {
		dictionary: ptBR,
		sample:
			"A ortogafia correta ajuda quem lê. Escreva aqui um texto com erors e veja o sublinhado.\n\nO contato ficou registrado, mas a exeção não.",
		license: "./licenses/pt-BR.txt",
	},
	"pt-PT": {
		dictionary: ptPT,
		sample:
			"A ortogafia correta ajuda quem lê. Escreva aqui um texto com erors e veja o sublinhado.\n\nA casa-de-banho fica ao fundo, e o contato não existe neste dicionário.",
		license: "./licenses/pt-PT.txt",
	},
	"en-US": {
		dictionary: { lang: "en-US", aff: enAff, dic: enDic },
		sample:
			"Good speling helps the reader. Type some text with a mistke and watch the underline.\n\nThe dictionary acepts color and flags colour.",
		license: "./licenses/en-US.txt",
	},
};
