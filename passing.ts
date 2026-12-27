// What becomes of each file of one request: it goes with it, or it stays behind with a reason the model reads. Pure over
// what it is given, so that every rule here has a plain test.
//
// Two kinds of provider ask for two ways. Most get the whole conversation with every request, so every file goes every
// time, at its first appearance. Claude Code keeps the conversation itself and gets only the newest turn: a file goes
// once, in its own turn, and its line must read the same ever after, or Claude Code takes the past for changed and starts
// over without the file.

import type { Message } from "@earendil-works/pi-roam/v1/worker";
import { type Appearance, appearances, type MentionTexts, withTexts } from "./attached.ts";
import { type FileKind, namedType } from "./kinds.ts";
import { absentLabel, attachedLabel, fileId, type NativeFile } from "./label.ts";
import { type FilePlace, FileProblem, type LoadedFile } from "./reader.ts";
import type { Support } from "./support.ts";
import type { Wire } from "./wire/index.ts";

export type Passing = {
	/** Whether files are passed at all (Settings). */
	readonly on: boolean;
	readonly model: string;
	readonly wire: Wire | undefined;
	readonly support: Support;
	readonly isRefused: (hash: string) => boolean;
	readonly load: (place: FilePlace, hash: string | undefined) => Promise<LoadedFile>;
};

export type Passed = {
	readonly messages: readonly Message[];
	/** The files that go, by their ids; where only the newest turn is sent, the adapter picks its own. */
	readonly files: ReadonlyMap<string, NativeFile>;
	/** Their contents' hashes, by the same ids. */
	readonly hashes: ReadonlyMap<string, string>;
};

const KIND_NAMES: Readonly<Record<FileKind, string>> = {
	pdf: "PDF files",
	office: "Office files",
	audio: "audio",
	video: "video",
};
const OTHERWISE = "Work on the file at its path with your other tools instead.";

/** Why a file of this kind can't go to the model at all; `undefined` when it can. */
export function unsupported(
	{ on, model, wire, support }: Pick<Passing, "on" | "model" | "wire" | "support">,
	file: Pick<NativeFile, "kind" | "mime">,
): string | undefined {
	if (!on) return `passing files is switched off. ${OTHERWISE}`;
	if (!support[file.kind].on) return `${model} isn't known to take ${KIND_NAMES[file.kind]} natively. ${OTHERWISE}`;
	if (wire?.carries(file) !== true) return `this provider's API has no place for ${file.mime}. ${OTHERWISE}`;
	return undefined;
}

/**
 * How often one file goes, where each reading sends it again. An agent that reads a file for the fourth time doesn't get
 * what it needs from it, and would go on forever.
 */
const MOST_READINGS = 3;

type Candidate = { readonly at: Appearance; readonly file: LoadedFile };

/** A file to send, or the line that says why not; `undefined`: nothing to say, Pi Roam's own words stand. */
async function candidateOf(at: Appearance, passing: Passing): Promise<LoadedFile | string | undefined> {
	// By its name, before it is read: a model that takes no such file costs nothing.
	const type = at.read ?? namedType(at.path);
	const why = type === undefined ? undefined : unsupported(passing, type);
	// A person's attachment the model can't take is left as Pi Roam shows it: it says already that it isn't shown.
	if (why !== undefined) return at.read === undefined ? undefined : absentLabel(at.read, why);
	try {
		// By the name the person sees: an attachment is kept under one with a prefix.
		const file = { ...(await passing.load(at, at.read?.hash)), name: at.name };
		if (!passing.isRefused(file.hash)) return file;
		return absentLabel(file, `the provider refused it for ${passing.model}. ${OTHERWISE}`);
	} catch (error) {
		if (!(error instanceof FileProblem)) throw error;
		return at.read === undefined ? undefined : absentLabel(at.read, `${error.message}.`);
	}
}

/** `messages` as this request sends them, and the files that go with them; `undefined` when it changes nothing. */
export async function pass(
	messages: readonly Message[],
	mentions: MentionTexts,
	passing: Passing,
): Promise<Passed | undefined> {
	const texts = new Map<number, Map<number, string>>();
	const say = (at: Appearance, text: string) => {
		const parts = texts.get(at.message) ?? new Map<number, string>();
		parts.set(at.part, text);
		texts.set(at.message, parts);
	};
	const candidates: Candidate[] = [];
	for (const at of appearances(messages, mentions)) {
		const found = await candidateOf(at, passing);
		if (typeof found === "string") say(at, found);
		else if (found !== undefined) candidates.push({ at, file: found });
	}

	const files = new Map<string, NativeFile>();
	const hashes = new Map<string, string>();
	const counts = new Map<string, number>();
	const budget = passing.wire?.budget ?? 0;
	const newestOnly = passing.wire?.newestOnly === true;
	const turns = newestOnly
		? Map.groupBy(candidates, ({ at }) => turnOf(messages, at.message))
		: new Map([[0, candidates]]);
	for (const here of turns.values()) {
		const chosen = withinBudget(here, budget);
		const first = new Set<string>();
		for (const { at, file } of here) {
			if (!chosen.has(file.hash)) {
				say(
					at,
					absentLabel(file, "newer files take the room there is in one request. Read it again if you need it."),
				);
				continue;
			}
			if (first.has(file.hash)) {
				say(at, absentLabel(file, "it is the same file as the one attached above."));
				continue;
			}
			first.add(file.hash);
			const appearance = (counts.get(file.hash) ?? 0) + 1;
			counts.set(file.hash, appearance);
			if (appearance > MOST_READINGS) {
				say(at, absentLabel(file, `it went ${MOST_READINGS} times already. ${OTHERWISE}`));
				continue;
			}
			const id = fileId(file.hash, appearance);
			say(at, attachedLabel({ ...file, id }));
			files.set(id, { id, name: file.name, mime: file.mime, kind: file.kind, size: file.size, data: file.data });
			hashes.set(id, file.hash);
		}
	}
	return texts.size === 0 ? undefined : { messages: withTexts(messages, texts), files, hashes };
}

/** Which turn message `at` is of: how many times the agent spoke before it. */
const turnOf = (messages: readonly Message[], at: number): number =>
	messages.slice(0, at).filter(({ role }) => role === "assistant").length;

/** The contents that fit in `budget`, the newest first: an old file makes room for the one asked about now. */
function withinBudget(candidates: readonly Candidate[], budget: number): ReadonlySet<string> {
	const chosen = new Set<string>();
	let used = 0;
	for (const { file } of candidates.toReversed()) {
		if (chosen.has(file.hash) || used + file.size > budget) continue;
		chosen.add(file.hash);
		used += file.size;
	}
	return chosen;
}
