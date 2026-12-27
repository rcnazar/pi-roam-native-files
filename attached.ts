// Which files a conversation holds and where in its messages. Told only from what Pi Roam itself recorded: an input
// entry's mentions (a person's attachment or `@` mention) and the details this plugin put on a `read` result. A text that
// merely looks like either, in a web page or a file an agent read, never gets a file sent.

import type { Message } from "@earendil-works/pi-roam/v1/worker";
import type { FileKind } from "./kinds.ts";
import type { FilePlace } from "./reader.ts";

/** What this plugin keeps on a `read` result, beside the tool's own details. */
export type ReadDetails = FilePlace & {
	readonly name: string;
	readonly mime: string;
	readonly kind: FileKind;
	readonly size: number;
	readonly hash: string;
};
export const DETAILS = "native.files";
export const READ_TOOL = "read";

/** A file at a place in the messages: after part `part` of message `message`. */
export type Appearance = FilePlace & {
	readonly message: number;
	readonly part: number;
	readonly name: string;
	/** What is known of it already, from the time it was read. */
	readonly read: ReadDetails | undefined;
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
	value !== null && typeof value === "object" && !Array.isArray(value);

/** The details this plugin put on a `read` result; `undefined` for any other. */
export function readDetails(details: unknown): ReadDetails | undefined {
	const kept = isRecord(details) ? details[DETAILS] : undefined;
	// Cast: only this plugin writes the key, on the built-in tool's results alone.
	return isRecord(kept) && typeof kept.path === "string" ? (kept as unknown as ReadDetails) : undefined;
}

/** A mention's texts by the file it names, from an input entry's own record (see `history.ts`). */
export type MentionTexts = ReadonlyMap<string, MentionedFile>;
/** A mentioned file, by the name the person sees. */
export type MentionedFile = FilePlace & { readonly name: string };

/** Where `messages` hold a file, oldest first. */
export function appearances(messages: readonly Message[], mentions: MentionTexts): Appearance[] {
	return messages.flatMap((message, at): Appearance[] => {
		if (message.role === "user" && Array.isArray(message.content))
			return message.content.flatMap((part, index) => {
				const place = part.type === "text" ? mentions.get(part.text) : undefined;
				return place === undefined ? [] : [{ ...place, message: at, part: index, read: undefined }];
			});
		if (message.role !== "toolResult" || message.toolName !== READ_TOOL) return [];
		const read = readDetails(message.details);
		if (read === undefined) return [];
		return [
			{
				machine: read.machine,
				path: read.path,
				name: read.name,
				message: at,
				part: message.content.length - 1,
				read,
			},
		];
	});
}

/** What Pi Roam says of an attachment it can't show, which is no longer so once this plugin passes it. */
const NOT_SHOWN = / cut="a binary file of \d+ bytes; not shown"/;

/** `messages` with `texts` (by message, then part) put in right after the parts they belong to. */
export function withTexts(
	messages: readonly Message[],
	texts: ReadonlyMap<number, ReadonlyMap<number, string>>,
): readonly Message[] {
	return messages.map((message, at) => {
		const here = texts.get(at);
		if (here === undefined || (message.role !== "user" && message.role !== "toolResult")) return message;
		if (!Array.isArray(message.content)) return message;
		const content = message.content.flatMap((part, index) => {
			const text = here.get(index);
			if (text === undefined) return [part];
			const shown = part.type === "text" ? { ...part, text: part.text.replace(NOT_SHOWN, "") } : part;
			return [shown, { type: "text" as const, text }];
		});
		return { ...message, content } as Message;
	});
}
