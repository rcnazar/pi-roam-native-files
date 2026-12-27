// What a file is: its first bytes and its name must agree.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileType, namedType } from "../kinds.ts";

const head = (...parts: (string | number)[]) =>
	Uint8Array.from(
		parts.flatMap((part) => (typeof part === "number" ? [part] : [...part].map((c) => c.charCodeAt(0)))),
	);

describe("a file's kind", () => {
	const cases: [string, Uint8Array, string | undefined][] = [
		["report.pdf", head("%PDF-1.7"), "pdf application/pdf"],
		["REPORT.PDF", head("%PDF-1.4"), "pdf application/pdf"],
		["note.ogg", head("OggS"), "audio audio/ogg"],
		["voice.opus", head("OggS"), "audio audio/ogg"],
		["song.mp3", head("ID3"), "audio audio/mpeg"],
		["song.mp3", head(0xff, 0xfb, 0x90), "audio audio/mpeg"],
		["sound.wav", head("RIFF", 0, 0, 0, 0, "WAVE"), "audio audio/wav"],
		["clip.avi", head("RIFF", 0, 0, 0, 0, "AVI "), "video video/x-msvideo"],
		["memo.m4a", head(0, 0, 0, 32, "ftypM4A "), "audio audio/mp4"],
		["clip.mp4", head(0, 0, 0, 32, "ftypisom"), "video video/mp4"],
		["clip.mov", head(0, 0, 0, 20, "ftypqt  "), "video video/quicktime"],
		["sheet.xlsx", head("PK", 3, 4), "office application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
		// The name lies about the bytes, the bytes say nothing of the name, or it is no kind this plugin passes.
		["page.pdf", head("<html>"), undefined],
		["sound.wav", head("RIFF", 0, 0, 0, 0, "AVI "), undefined],
		["report", head("%PDF-1.7"), undefined],
		["archive.zip", head("PK", 3, 4), undefined],
		["photo.png", head(0x89, "PNG"), undefined],
		["empty.pdf", head(), undefined],
	];
	for (const [name, bytes, expected] of cases)
		it(`${name} is ${expected ?? "nothing to pass"}`, () => {
			const type = fileType(name, bytes);
			assert.equal(type === undefined ? undefined : `${type.kind} ${type.mime}`, expected);
		});

	it("a name decides whether the bytes are worth reading, and no name reaches the object's own fields", () => {
		assert.deepEqual(
			["a.pdf", "a.b.MP4", "a.txt", ".pdf", "constructor", "a.constructor"].map((name) => namedType(name)?.kind),
			["pdf", "video", undefined, undefined, undefined, undefined],
		);
	});
});
