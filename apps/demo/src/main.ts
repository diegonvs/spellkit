import { createSpellchecker, type Spellchecker } from "@orthokit/core";
import { LANGUAGES } from "./languages.ts";
import { silence } from "./silence.ts";
import {
	type AppState,
	LANGUAGE_CODES,
	type LanguageCode,
	switchLanguage,
	type Tab,
} from "./state.ts";
import { mountTextarea } from "./textarea.ts";
import { mountTiptap } from "./tiptap.ts";
import type { Mount } from "./view.ts";
import "./style.css";

const VIEWS: Record<Tab, Mount> = {
	textarea: mountTextarea,
	tiptap: mountTiptap,
};

function byId(id: string): HTMLElement {
	const found = document.getElementById(id);
	if (!found) throw new Error(`#${id} is missing from index.html`);
	return found;
}

const panel = byId("panel");
const field = byId("field");
const below = byId("below");
const status = byId("status");
const tabs = [...document.querySelectorAll<HTMLButtonElement>("[role=tab]")];

/** One dictionary at a time: a language change replaces the whole session. */
interface Session {
	checker: Spellchecker;
	dictionary: "loading" | "ready" | { error: string };
	report: string;
}

let state: AppState = {
	lang: "pt-BR",
	tab: "textarea",
	text: LANGUAGES["pt-BR"].sample,
};
let session = openSession(state.lang);
let unmount = () => {};

function showStatus() {
	const { dictionary, report } = session;
	status.textContent =
		dictionary === "ready"
			? report
			: dictionary === "loading"
				? `Loading the ${state.lang} dictionary…`
				: `Could not load the ${state.lang} dictionary. ${dictionary.error}`;
}

function openSession(lang: LanguageCode): Session {
	const opened: Session = {
		checker: createSpellchecker({
			dictionaries: [LANGUAGES[lang].dictionary],
		}),
		dictionary: "loading",
		report: "",
	};
	const settle = (dictionary: Session["dictionary"]) => {
		if (session !== opened) return;
		opened.dictionary = dictionary;
		showStatus();
	};
	opened.checker.ready.then(
		() => settle("ready"),
		(error: unknown) =>
			settle({
				error: error instanceof Error ? error.message : String(error),
			}),
	);
	return opened;
}

function mount() {
	unmount();
	const current = session;
	current.report = "";
	const view = silence(current.checker);
	const remove = VIEWS[state.tab]({
		field,
		below,
		spellchecker: view.spellchecker,
		lang: state.lang,
		text: state.text,
		onText: (text) => {
			state = { ...state, text };
		},
		report: (message) => {
			current.report = message;
			showStatus();
		},
	});
	unmount = () => {
		view.release();
		remove();
	};
	showStatus();
}

function selectTab(tab: Tab) {
	for (const button of tabs) {
		const selected = button.dataset.tab === tab;
		button.setAttribute("aria-selected", String(selected));
		button.tabIndex = selected ? 0 : -1;
		if (selected) panel.setAttribute("aria-labelledby", button.id);
	}
	if (tab === state.tab) return;
	state = { ...state, tab };
	mount();
}

for (const [index, button] of tabs.entries()) {
	button.addEventListener("click", () => selectTab(button.dataset.tab as Tab));
	button.addEventListener("keydown", (event) => {
		const to = {
			ArrowRight: index + 1,
			ArrowLeft: index - 1,
			Home: 0,
			End: tabs.length - 1,
		}[event.key];
		if (to === undefined) return;
		event.preventDefault();
		const next = tabs[(to + tabs.length) % tabs.length];
		next?.focus();
		next?.click();
	});
}

for (const code of LANGUAGE_CODES) {
	const radio = document.createElement("input");
	radio.type = "radio";
	radio.name = "lang";
	radio.value = code;
	radio.checked = code === state.lang;
	radio.addEventListener("change", () => {
		state = switchLanguage(state, code, LANGUAGES);
		unmount();
		session.checker.dispose();
		session = openSession(code);
		mount();
	});
	const label = document.createElement("label");
	label.append(radio, code);
	byId("languages").append(label);

	const link = document.createElement("a");
	link.href = LANGUAGES[code].license;
	link.textContent = `${code} license`;
	byId("licenses").append(link);
}

selectTab(state.tab);
mount();
