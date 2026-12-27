// A conversation's file mentions as the harness recorded them, read once each: a request asks only for what is new.

import type { Context } from "@earendil-works/pi-roam/v1";
import { inputMentions } from "@earendil-works/pi-roam/v1/harness";
import type { ConversationId, EntryId, EntryRecord, HookApi } from "@earendil-works/pi-roam/v1/worker";
import type { MentionedFile, MentionTexts } from "./attached.ts";
import { namedType } from "./kinds.ts";
import type { FilePlace } from "./reader.ts";

/** The mention type of a file, `pi.files`'s own. */
const FILE_MENTION = "pi.files.file";
const PAGE = 200;

/** The file a mention's subject names, when it is one this plugin could pass. */
function placeOf(subject: unknown): FilePlace | undefined {
	if (subject === null || typeof subject !== "object") return undefined;
	const { machine, path } = subject as Readonly<Record<string, unknown>>;
	return typeof machine === "string" && typeof path === "string" && namedType(path) !== undefined
		? { machine, path }
		: undefined;
}

/** Each of `entry`'s file mentions by the last text the model reads of it. */
export function mentionTexts(entry: EntryRecord): [string, MentionedFile][] {
	const mentions = inputMentions(entry);
	const content = entry.model?.[0]?.role === "user" ? entry.model[0].content : undefined;
	if (mentions.length === 0 || !Array.isArray(content)) return [];
	// The mentions' blocks are the message's last ones, in the mentions' order.
	let end = content.length - mentions.reduce((sum, { blocks }) => sum + blocks, 0);
	return mentions.flatMap(({ type, subject, label, blocks }): [string, MentionedFile][] => {
		const own = content.slice(end, end + blocks);
		end += blocks;
		const place = type === FILE_MENTION ? placeOf(subject) : undefined;
		const last = own.findLast((part) => part.type === "text");
		return place === undefined || last?.type !== "text" ? [] : [[last.text, { ...place, name: label }]];
	});
}

export class History {
	readonly #seen = new Map<
		ConversationId,
		{ newest: EntryId | undefined; readonly texts: Map<string, MentionedFile> }
	>();

	async mentions(api: HookApi, context: Context): Promise<MentionTexts> {
		const seen = this.#seen.get(api.conversationId) ?? { newest: undefined, texts: new Map<string, MentionedFile>() };
		let cursor: Awaited<ReturnType<HookApi["entries"]>>["next"];
		let { newest } = seen;
		do {
			const page = await api.entries(
				{ order: "ascending", ...(seen.newest === undefined ? {} : { minEntryId: seen.newest }) },
				PAGE,
				cursor,
				context,
			);
			for (const entry of page.items) {
				for (const [text, place] of mentionTexts(entry)) seen.texts.set(text, place);
				newest = entry.id;
			}
			cursor = page.next;
		} while (cursor !== undefined);
		seen.newest = newest;
		this.#seen.set(api.conversationId, seen);
		return seen.texts;
	}
}
