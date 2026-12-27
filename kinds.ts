// What a file is, told by its first bytes and its name together: a wrong extension never sends the wrong thing, and a
// signature two kinds share (ZIP, RIFF, MP4) is settled by the name.

/** The kinds of file a model may take natively. Text and pictures aren't here: Pi Roam already passes those. */
export const FILE_KINDS = ["pdf", "office", "audio", "video"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export type FileType = { readonly kind: FileKind; readonly mime: string };

/** How many bytes `fileType` needs from the start of a file. */
export const HEAD_BYTES = 16;

type Signature = (head: Uint8Array) => boolean;

const bytes =
	(expected: readonly number[], at = 0): Signature =>
	(head) =>
		expected.every((byte, index) => head[at + index] === byte);
const text = (expected: string, at = 0) =>
	bytes(
		[...expected].map((char) => char.charCodeAt(0)),
		at,
	);
const all =
	(...signatures: readonly Signature[]): Signature =>
	(head) =>
		signatures.every((signature) => signature(head));
const any =
	(...signatures: readonly Signature[]): Signature =>
	(head) =>
		signatures.some((signature) => signature(head));

const ZIP = bytes([0x50, 0x4b, 0x03, 0x04]);
const MP4 = text("ftyp", 4);
const OGG = text("OggS");
const WEBM = bytes([0x1a, 0x45, 0xdf, 0xa3]);
/** An MPEG audio frame: eleven set bits, then a layer that isn't the reserved one ADTS uses. */
const MPEG_FRAME: Signature = (head) => head[0] === 0xff && (head[1]! & 0xe0) === 0xe0 && (head[1]! & 0x06) !== 0;
const ADTS: Signature = (head) => head[0] === 0xff && (head[1]! & 0xf6) === 0xf0;
const MPEG_VIDEO = any(bytes([0, 0, 1, 0xba]), bytes([0, 0, 1, 0xb3]));

const OFFICE = "application/vnd.openxmlformats-officedocument";

/** Each extension's kind, media type and signature. */
const TYPES: Readonly<Record<string, FileType & { readonly is: Signature }>> = {
	pdf: { kind: "pdf", mime: "application/pdf", is: text("%PDF-") },
	docx: { kind: "office", mime: `${OFFICE}.wordprocessingml.document`, is: ZIP },
	xlsx: { kind: "office", mime: `${OFFICE}.spreadsheetml.sheet`, is: ZIP },
	pptx: { kind: "office", mime: `${OFFICE}.presentationml.presentation`, is: ZIP },
	wav: { kind: "audio", mime: "audio/wav", is: all(text("RIFF"), text("WAVE", 8)) },
	mp3: { kind: "audio", mime: "audio/mpeg", is: any(text("ID3"), MPEG_FRAME) },
	flac: { kind: "audio", mime: "audio/flac", is: text("fLaC") },
	ogg: { kind: "audio", mime: "audio/ogg", is: OGG },
	oga: { kind: "audio", mime: "audio/ogg", is: OGG },
	opus: { kind: "audio", mime: "audio/ogg", is: OGG },
	m4a: { kind: "audio", mime: "audio/mp4", is: MP4 },
	aac: { kind: "audio", mime: "audio/aac", is: ADTS },
	aiff: { kind: "audio", mime: "audio/aiff", is: text("FORM") },
	aif: { kind: "audio", mime: "audio/aiff", is: text("FORM") },
	weba: { kind: "audio", mime: "audio/webm", is: WEBM },
	mp4: { kind: "video", mime: "video/mp4", is: MP4 },
	m4v: { kind: "video", mime: "video/mp4", is: MP4 },
	mov: { kind: "video", mime: "video/quicktime", is: MP4 },
	webm: { kind: "video", mime: "video/webm", is: WEBM },
	mpg: { kind: "video", mime: "video/mpeg", is: MPEG_VIDEO },
	mpeg: { kind: "video", mime: "video/mpeg", is: MPEG_VIDEO },
	avi: { kind: "video", mime: "video/x-msvideo", is: all(text("RIFF"), text("AVI ", 8)) },
};

/** The extension of `name`, lower case and without its dot; `""` for none. */
export function extensionOf(name: string): string {
	const dot = name.lastIndexOf(".");
	return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
}

/** What a file called `name` should be, before its bytes are read; `undefined` for a name this plugin has no use for. */
export function namedType(name: string): FileType | undefined {
	const extension = extensionOf(name);
	if (!Object.hasOwn(TYPES, extension)) return undefined;
	const { kind, mime } = TYPES[extension]!;
	return { kind, mime };
}

/** What `head`, the first bytes of a file called `name`, says it is; `undefined` for anything not passed natively. */
export function fileType(name: string, head: Uint8Array): FileType | undefined {
	const named = namedType(name);
	return named !== undefined && TYPES[extensionOf(name)]!.is(head) ? named : undefined;
}
