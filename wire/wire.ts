// What every wire adapter shares. An adapter knows one request format: where its texts are, and how it writes a file. It
// looks for the labels (`label.ts`) in the body pi-ai built and puts each file right after its own, touching nothing else.

import { labelled, type NativeFile } from "../label.ts";

export type Json = Record<string, unknown>;

export const isJson = (value: unknown): value is Json =>
	value !== null && typeof value === "object" && !Array.isArray(value);

export type Files = ReadonlyMap<string, NativeFile>;

/** Where files go into a body: `place` answers the new one, and `placed` collects what went in. */
export type Placing = { readonly files: Files; readonly placed: Set<NativeFile> };

export type Wire = {
	/** Whether this format can write such a file at all, whatever the model takes. */
	readonly carries: (file: Pick<NativeFile, "kind" | "mime">) => boolean;
	/** The most bytes of files one request holds, before base64: the provider's own limit with room for the conversation. */
	readonly budget: number;
	/** Only the newest message may change; what went before is already with the provider. */
	readonly newestOnly?: true;
	readonly place: (body: Json, placing: Placing) => Json;
	/** A refusal in these words isn't about the file: the same request may pass when it is made again. */
	readonly secondTry?: RegExp;
};

export const MEGABYTE = 1024 * 1024;
export const dataUrl = ({ mime, data }: NativeFile): string => `data:${mime};base64,${data}`;

/** The files labelled in `text` that aren't in the body yet, marked as placed. */
export function take(text: unknown, { files, placed }: Placing): NativeFile[] {
	if (typeof text !== "string") return [];
	const found = labelled(text, files).filter((file) => !placed.has(file));
	for (const file of found) placed.add(file);
	return found;
}

/** `parts` with each file after the part whose text labels it; the same array when none does. */
export function afterLabels(
	parts: readonly unknown[],
	placing: Placing,
	textOf: (part: Json) => unknown,
	write: (file: NativeFile, part: Json) => Json,
): readonly unknown[] {
	let changed = false;
	const next = parts.flatMap((part) => {
		const found = isJson(part) ? take(textOf(part), placing) : [];
		if (found.length === 0) return [part];
		changed = true;
		return [part, ...found.map((file) => write(file, part as Json))];
	});
	return changed ? next : parts;
}

/** `list` with `change` applied to every object in it. */
export const eachJson = (list: unknown, change: (item: Json) => Json): unknown =>
	Array.isArray(list) ? list.map((item) => (isJson(item) ? change(item) : item)) : list;
