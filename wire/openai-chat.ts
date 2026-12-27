// OpenAI's Chat Completions and the many servers that speak it (OpenRouter, Alibaba, vLLM, llama.cpp, LM Studio, ...):
// `file` for PDF, `input_audio` for WAV and MP3, `video_url` for video. A tool's message holds only text there, so its
// files follow in a message of their own once the round's results are all in, as pi-ai does with pictures.

import type { NativeFile } from "../label.ts";
import { afterLabels, dataUrl, isJson, type Json, MEGABYTE, take, type Wire } from "./wire.ts";

const AUDIO: Readonly<Record<string, string>> = { "audio/wav": "wav", "audio/mpeg": "mp3" };

function part(file: NativeFile): Json {
	if (file.kind === "audio")
		return { type: "input_audio", input_audio: { data: file.data, format: AUDIO[file.mime] ?? "wav" } };
	if (file.kind === "video") return { type: "video_url", video_url: { url: dataUrl(file) } };
	return { type: "file", file: { filename: file.name, file_data: dataUrl(file) } };
}

const textOf = ({ type, text }: Json) => (type === "text" ? text : undefined);

export const openaiChat: Wire = {
	carries: ({ kind, mime }) => (kind === "audio" ? Object.hasOwn(AUDIO, mime) : kind !== "office"),
	budget: 20 * MEGABYTE,
	place: (body, placing) => {
		if (!Array.isArray(body.messages)) return body;
		const messages: unknown[] = [];
		let waiting: NativeFile[] = [];
		const flush = () => {
			if (waiting.length === 0) return;
			const names = waiting.map(({ name }) => name).join(", ");
			messages.push({
				role: "user",
				content: [{ type: "text", text: `Files from the tool results above: ${names}` }, ...waiting.map(part)],
			});
			waiting = [];
		};
		for (const message of body.messages) {
			if (!isJson(message)) {
				messages.push(message);
				continue;
			}
			if (message.role === "tool") {
				const texts = Array.isArray(message.content)
					? message.content.filter(isJson).map(textOf)
					: [message.content];
				waiting.push(...texts.flatMap((text) => take(text, placing)));
				messages.push(message);
				continue;
			}
			flush();
			if (message.role !== "user") {
				messages.push(message);
				continue;
			}
			const { content } = message;
			const parts = typeof content === "string" ? [{ type: "text", text: content }] : content;
			const next = Array.isArray(parts) ? afterLabels(parts, placing, textOf, part) : parts;
			messages.push(next === parts ? message : { ...message, content: next });
		}
		flush();
		return { ...body, messages };
	},
};
