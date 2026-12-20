import { type Node, Schema } from "@tiptap/pm/model";

const lang = { default: null };

export const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: {
			group: "block",
			content: "inline*",
			attrs: { lang },
			toDOM: () => ["p", 0],
		},
		blockquote: {
			group: "block",
			content: "block+",
			attrs: { lang },
			toDOM: () => ["blockquote", 0],
		},
		text: { group: "inline" },
		hard_break: {
			group: "inline",
			inline: true,
			selectable: false,
			toDOM: () => ["br"],
		},
		mention: {
			group: "inline",
			inline: true,
			atom: true,
			toDOM: () => ["span"],
		},
	},
});

type Inline = string | Node;

const inline = (content: Inline[]) =>
	content.map((c) => (typeof c === "string" ? schema.text(c) : c));

export const br = () => schema.node("hard_break");
export const mention = () => schema.node("mention");
export const p = (...content: Inline[]) =>
	schema.node("paragraph", null, inline(content));
export const pLang = (lang: string, ...content: Inline[]) =>
	schema.node("paragraph", { lang }, inline(content));
export const quote = (lang: string | null, ...blocks: Node[]) =>
	schema.node("blockquote", { lang }, blocks);
export const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);
