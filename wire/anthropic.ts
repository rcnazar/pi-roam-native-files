// Anthropic's Messages API: a PDF is a `document` block, in a person's message or inside a tool's result.

import { contentOf, type NativeFile } from "../label.ts";
import { afterLabels, eachJson, isJson, type Json, MEGABYTE, type Placing, type Wire } from "./wire.ts";

const document = ({ mime, data, name }: NativeFile): Json => ({
	type: "document",
	source: { type: "base64", media_type: mime, data },
	title: name,
});

/** The blocks with their documents. A cache mark on a label moves to the last document after it, which it is to cover. */
function withDocuments(blocks: readonly unknown[], placing: Placing): readonly unknown[] {
	const next = afterLabels(blocks, placing, (block) => (block.type === "text" ? block.text : undefined), document);
	if (next === blocks) return blocks;
	return next.map((block, at) => {
		if (!isJson(block)) return block;
		const after = next[at + 1];
		const before = next[at - 1];
		if (block.type === "text" && isJson(after) && after.type === "document" && block.cache_control !== undefined) {
			const { cache_control: _moved, ...rest } = block;
			return rest;
		}
		if (block.type === "document" && isJson(before) && before.cache_control !== undefined)
			return { ...block, cache_control: before.cache_control };
		return block;
	});
}

function inMessage(message: Json, placing: Placing): Json {
	if (message.role !== "user") return message;
	const blocks = typeof message.content === "string" ? [{ type: "text", text: message.content }] : message.content;
	if (!Array.isArray(blocks)) return message;
	const before = placing.placed.size;
	const inResults = blocks.map((block) => {
		if (!isJson(block) || block.type !== "tool_result") return block;
		const inner = typeof block.content === "string" ? [{ type: "text", text: block.content }] : block.content;
		if (!Array.isArray(inner)) return block;
		const next = withDocuments(inner, placing);
		return next === inner ? block : { ...block, content: next };
	});
	const content = withDocuments(inResults, placing);
	return placing.placed.size === before ? message : { ...message, content };
}

export const anthropic: Wire = {
	carries: ({ mime }) => mime === "application/pdf",
	budget: 22 * MEGABYTE,
	place: (body, placing) => ({ ...body, messages: eachJson(body.messages, (message) => inMessage(message, placing)) }),
};

/**
 * Claude Code through Doppelclaude: Anthropic's messages, but Claude Code keeps the conversation and takes the newest
 * one alone. A document inside a tool's result makes Doppelclaude start the conversation over from its text, without
 * the files of before; so those go along, in the same result.
 */
export const claudeCode: Wire = {
	...anthropic,
	newestOnly: true,
	place: (body, placing) => {
		const { messages } = body;
		const newest = Array.isArray(messages) ? messages.at(-1) : undefined;
		if (!Array.isArray(messages) || !isJson(newest)) return body;
		const message = inMessage(newest, placing);
		return { ...body, messages: [...messages.slice(0, -1), withEarlier(message, placing)] };
	},
};

const isRead = (block: unknown): block is Json & { readonly content: readonly unknown[] } =>
	isJson(block) &&
	block.type === "tool_result" &&
	Array.isArray(block.content) &&
	block.content.some((inner) => isJson(inner) && inner.type === "document");

/** `message` with the conversation's earlier files in its last result that holds a document; as it is without one. */
function withEarlier(message: Json, { files, placed }: Placing): Json {
	const blocks = message.content;
	const at = Array.isArray(blocks) ? blocks.findLastIndex(isRead) : -1;
	if (!Array.isArray(blocks) || at === -1) return message;
	const there = new Set([...placed].map(contentOf));
	let room = anthropic.budget - [...placed].reduce((sum, { size }) => sum + size, 0);
	const earlier: NativeFile[] = [];
	// The newest first, while there is room.
	for (const file of [...files.values()].reverse()) {
		if (there.has(contentOf(file)) || file.size > room) continue;
		there.add(contentOf(file));
		room -= file.size;
		earlier.unshift(file);
	}
	if (earlier.length === 0) return message;
	for (const file of earlier) placed.add(file);
	const names = earlier.map(({ name }) => name).join(", ");
	const text = `Again, the files from earlier in this conversation: ${names}`;
	const content = [...blocks[at].content, { type: "text", text }, ...earlier.map(document)];
	return { ...message, content: blocks.with(at, { ...blocks[at], content }) };
}
