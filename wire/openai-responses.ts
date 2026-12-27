// OpenAI's Responses API, also Azure's and Codex's: an `input_file` part for PDF and Office files, `input_audio` for
// audio, in a message or in a function's output.
//
// Codex, a ChatGPT plan's own endpoint, has a rule of its own. Pi keeps one connection open there per conversation, and
// Codex refuses a file on a connection whose first request had none ("The 'input' parameter is not supported for this
// request."). The very same request passes on a new connection, which is what Pi opens after a failure.

import type { NativeFile } from "../label.ts";
import { afterLabels, dataUrl, eachJson, type Json, MEGABYTE, type Placing, type Wire } from "./wire.ts";

const part = (file: NativeFile): Json =>
	file.kind === "audio"
		? { type: "input_audio", audio_url: dataUrl(file) }
		: { type: "input_file", filename: file.name, file_data: dataUrl(file) };

/** The field that holds an item's parts; `undefined` for an item no file goes into. A message may leave its type out. */
function fieldOf({ type, role }: Json): "content" | "output" | undefined {
	if (type === "function_call_output" || type === "custom_tool_call_output") return "output";
	return (type === undefined || type === "message") && role !== "assistant" ? "content" : undefined;
}

function withFiles(item: Json, placing: Placing): Json {
	const field = fieldOf(item);
	if (field === undefined) return item;
	const value = item[field];
	const parts = typeof value === "string" ? [{ type: "input_text", text: value }] : value;
	if (!Array.isArray(parts)) return item;
	const next = afterLabels(parts, placing, ({ type, text }) => (type === "input_text" ? text : undefined), part);
	return next === parts ? item : { ...item, [field]: next };
}

export const openaiResponses: Wire = {
	carries: ({ kind }) => kind !== "video",
	budget: 36 * MEGABYTE,
	place: (body, placing) => ({ ...body, input: eachJson(body.input, (item) => withFiles(item, placing)) }),
};

export const codexResponses: Wire = {
	...openaiResponses,
	secondTry: /'input' parameter is not supported for this request/,
};
