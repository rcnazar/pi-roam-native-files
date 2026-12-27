// Google's two formats. `generateContent` (the Gemini API and Vertex AI) writes every file as `inlineData`, beside a
// person's text or inside a function's response. The Interactions API writes a typed part in a step's content.

import type { NativeFile } from "../label.ts";
import { afterLabels, eachJson, isJson, type Json, MEGABYTE, type Placing, take, type Wire } from "./wire.ts";

/** Gemini's own names for the media types it lists under another one. */
const RENAMED: Readonly<Record<string, string>> = {
	"audio/mpeg": "audio/mp3",
	"audio/mp4": "audio/m4a",
	"video/quicktime": "video/mov",
	"video/x-msvideo": "video/avi",
};
const mimeOf = ({ mime }: NativeFile) => RENAMED[mime] ?? mime;

const inline = (file: NativeFile): Json => ({ inlineData: { mimeType: mimeOf(file), data: file.data } });

function inContent(content: Json, placing: Placing): Json {
	if (content.role !== "user" || !Array.isArray(content.parts)) return content;
	const before = placing.placed.size;
	const inResponses = content.parts.map((part) => {
		const response = isJson(part) ? part.functionResponse : undefined;
		if (!isJson(response) || !isJson(response.response)) return part;
		const found = take(response.response.output, placing);
		if (found.length === 0) return part;
		const parts = Array.isArray(response.parts) ? response.parts : [];
		return { ...(part as Json), functionResponse: { ...response, parts: [...parts, ...found.map(inline)] } };
	});
	const parts = afterLabels(inResponses, placing, ({ text }) => text, inline);
	return placing.placed.size === before ? content : { ...content, parts };
}

export const gemini: Wire = {
	carries: () => true,
	budget: 14 * MEGABYTE,
	place: (body, placing) => ({ ...body, contents: eachJson(body.contents, (one) => inContent(one, placing)) }),
};

const typed = (file: NativeFile): Json => ({
	type: file.kind === "audio" || file.kind === "video" ? file.kind : "document",
	mime_type: mimeOf(file),
	data: file.data,
});

/** The field that holds a step's parts. */
const FIELDS: Readonly<Record<string, "content" | "result">> = { user_input: "content", function_result: "result" };

export const geminiInteractions: Wire = {
	carries: () => true,
	budget: 14 * MEGABYTE,
	place: (body, placing) => ({
		...body,
		input: eachJson(body.input, (step) => {
			const field = typeof step.type === "string" ? FIELDS[step.type] : undefined;
			if (field === undefined) return step;
			const value = step[field];
			const parts = typeof value === "string" ? [{ type: "text", text: value }] : value;
			if (!Array.isArray(parts)) return step;
			const next = afterLabels(parts, placing, ({ type, text }) => (type === "text" ? text : undefined), typed);
			return next === parts ? step : { ...step, [field]: next };
		}),
	}),
};
