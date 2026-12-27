// The line that stands beside a native file in the conversation. The model reads which file it is; the wire adapters find
// it in the provider's own request body and put the file right after it, whatever format that body has.

import { createHash } from "node:crypto";

/** A file on its way to the model. */
export type NativeFile = {
	/** Unique within a request: the content's hash and which appearance of it this is. */
	readonly id: string;
	readonly name: string;
	readonly mime: string;
	readonly kind: "pdf" | "office" | "audio" | "video";
	readonly size: number;
	/** The whole file, in base64. */
	readonly data: string;
};

/** What tells a file's content apart from another's, whichever appearance of it this is. */
export const contentOf = ({ id }: Pick<NativeFile, "id">): string => id.split("-")[0]!;

export const hashOf = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/** The id of the `appearance`-th time (from 1) content `hash` appears in a request. */
export const fileId = (hash: string, appearance: number): string => `${hash.slice(0, 12)}-${appearance}`;

const escaped = (text: string) =>
	text.replace(/[&<>"\n\r]/g, (char) => (char === "\n" || char === "\r" ? " " : `&#${char.charCodeAt(0)};`));

export function sizeText(bytes: number): string {
	if (bytes < 1024) return `${bytes} bytes`;
	const kilobytes = bytes / 1024;
	return kilobytes < 1024 ? `${kilobytes.toFixed(1)} KB` : `${(kilobytes / 1024).toFixed(1)} MB`;
}

type Named = Pick<NativeFile, "name" | "mime" | "size">;
const attributes = ({ name, mime, size }: Named) =>
	`name="${escaped(name)}" type="${escaped(mime)}" size="${sizeText(size)}"`;

/** Beside a file that goes with the request. */
export const attachedLabel = (file: Named & Pick<NativeFile, "id">): string =>
	`<native-file id="${file.id}" ${attributes(file)}>The whole file follows, as the person has it. If you can't see it, read its path again.</native-file>`;

/** In place of a file that stays behind, with `why` and what to do about it. */
export const absentLabel = (file: Named, why: string): string =>
	`<native-file ${attributes(file)}>Not attached: ${escaped(why)}</native-file>`;

const LABEL = /<native-file id="([0-9a-f]{12}-\d+)"/g;

/** The files of `files` whose label stands in `text`, in order. */
export function labelled(text: string, files: ReadonlyMap<string, NativeFile>): NativeFile[] {
	const found: NativeFile[] = [];
	for (const [, id] of text.matchAll(LABEL)) {
		const file = files.get(id!);
		if (file !== undefined && !found.includes(file)) found.push(file);
	}
	return found;
}
