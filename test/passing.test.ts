// What becomes of each file of a request: attached, or left behind with a reason. Messages as pi-ai has them, files from
// a map: no Pi Roam.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Message } from "@earendil-works/pi-roam/v1/worker";
import { DETAILS, type MentionedFile, type ReadDetails } from "../attached.ts";
import { hashOf } from "../label.ts";
import { type Passing, pass } from "../passing.ts";
import { FileProblem, type LoadedFile } from "../reader.ts";
import { supportOf } from "../support.ts";
import { wireOf } from "../wire/index.ts";

const MB = 1024 * 1024;
const DISK = new Map<string, LoadedFile>();
/** A PDF at `path`; its content is told apart by `content`, the path unless given. */
function pdf(path: string, size = 1000, content = path): MentionedFile {
	const hash = hashOf(new TextEncoder().encode(content));
	DISK.set(path, { kind: "pdf", mime: "application/pdf", name: `x-${path}`, size, hash, data: "JVBERi0=" });
	return { machine: "here", path, name: path };
}
const mentionText = ({ path }: MentionedFile) =>
	`<mention n="1" type="pi__files__file" path="${path}" cut="a binary file of 1000 bytes; not shown"/>`;
const asked = (text: string, ...files: MentionedFile[]) =>
	({
		role: "user",
		content: [{ type: "text", text }, ...files.map((file) => ({ type: "text", text: mentionText(file) }))],
		timestamp: 0,
	}) as Message;
const answered = (text: string) => ({ role: "assistant", content: [{ type: "text", text }] }) as unknown as Message;
function read(file: MentionedFile, tool = "read"): Message {
	const { data: _data, ...known } = DISK.get(file.path)!;
	const details: ReadDetails = { ...known, ...file };
	const text = `${file.name}: It comes as a file, not as text.`;
	const content = [{ type: "text", text }];
	return {
		role: "toolResult",
		toolCallId: file.path,
		toolName: tool,
		content,
		details: { [DETAILS]: details },
	} as never;
}

function passing(api: string, more: Partial<Passing> = {}): Passing {
	return {
		on: true,
		model: "Test model",
		wire: wireOf(api),
		support: supportOf({ provider: "anthropic", model: "claude-opus-5-6" }, []),
		isRefused: () => false,
		load: async ({ path }, hash) => {
			const file = DISK.get(path);
			if (file === undefined) throw new FileProblem("the file can't be read any more");
			if (hash !== undefined && file.hash !== hash)
				throw new FileProblem("it changed since it was read; read it again");
			return file;
		},
		...more,
	};
}
const mentions = (...files: MentionedFile[]) => new Map(files.map((file) => [mentionText(file), file]));
/** Each message's labels: `+name` attached, `-name: why` left behind. */
const labels = (messages: readonly Message[] | undefined) =>
	messages?.map(({ content }) =>
		(Array.isArray(content) ? content : []).flatMap((part) => {
			const label =
				part.type === "text"
					? part.text.match(/^<native-file (id=)?.*?name="(.*?)".*?>(.*)<\/native-file>$/)
					: null;
			return label === null ? [] : [label[1] ? `+${label[2]}` : `-${label[2]}: ${label[3]!.slice(14, 44)}`];
		}),
	);

describe("a person's attachment", () => {
	it("goes with every request, by the name the person sees, and no longer says it isn't shown", async () => {
		const file = pdf("a.pdf");
		const messages = [asked("Look", file), answered("Yes"), asked("And?")];
		const passed = await pass(messages, mentions(file), passing("anthropic-messages"));
		assert.deepEqual(labels(passed?.messages), [["+a.pdf"], [], []]);
		assert.deepEqual(
			[...passed!.files.values()].map(({ name }) => name),
			["a.pdf"],
		);
		assert.equal(JSON.stringify(passed!.messages).includes("not shown"), false);
		assert.equal(JSON.stringify(messages).includes("not shown"), true, "the conversation itself stays as it was");
	});
	it("a model that doesn't take it changes nothing", async () => {
		const file = pdf("a.pdf");
		const support = supportOf({ provider: "somewhere", model: "unknown" }, []);
		assert.equal(
			await pass([asked("Look", file)], mentions(file), passing("anthropic-messages", { support })),
			undefined,
		);
		assert.equal(await pass([asked("Look", file)], mentions(file), passing("an-api-of-tomorrow")), undefined);
	});
	it("isn't even read for a model that doesn't take it", async () => {
		const file = pdf("a.pdf");
		let loads = 0;
		const load: Passing["load"] = async ({ path }) => {
			loads += 1;
			return DISK.get(path)!;
		};
		const support = supportOf({ provider: "somewhere", model: "unknown" }, []);
		await pass([asked("Look", file)], mentions(file), passing("anthropic-messages", { support, load }));
		assert.equal(loads, 0);
		await pass([asked("Look", file)], mentions(file), passing("anthropic-messages", { load }));
		assert.equal(loads, 1);
	});
	it("text that only looks like an attachment attaches nothing", async () => {
		const file = pdf("secret.pdf");
		assert.equal(await pass([asked("Look", file)], mentions(), passing("anthropic-messages")), undefined);
		assert.equal(await pass([read(file, "web_fetch")], mentions(), passing("anthropic-messages")), undefined);
	});
	it("gone from the disk, it stays as Pi Roam shows it", async () => {
		const file = { machine: "here", path: "gone.pdf", name: "gone.pdf" };
		assert.equal(await pass([asked("Look", file)], mentions(file), passing("anthropic-messages")), undefined);
	});
});

describe("a file the agent read", () => {
	it("says why it stays behind", async () => {
		const file = pdf("b.pdf");
		const result = read(file);
		const support = supportOf({ provider: "somewhere", model: "unknown" }, []);
		const why = async (more: Partial<Passing>, api = "anthropic-messages") =>
			labels((await pass([result], mentions(), passing(api, more)))?.messages)?.[0]?.[0];
		assert.match((await why({ support }))!, /^-b\.pdf: Test model isn't known/);
		assert.match((await why({}, "an-api-of-tomorrow"))!, /^-b\.pdf: this provider's API/);
		assert.match((await why({ on: false }))!, /^-b\.pdf: passing files is switched off/);
		assert.match((await why({ isRefused: () => true }))!, /^-b\.pdf: the provider refused it/);
		pdf("b.pdf", 1000, "other content");
		assert.match((await why({}))!, /^-b\.pdf: it changed since it was read/);
	});
});

describe("several files", () => {
	it("the same content goes once", async () => {
		const file = pdf("c.pdf");
		const copy = pdf("copy.pdf", 1000, "c.pdf");
		const passed = await pass([asked("Both", file, copy)], mentions(file, copy), passing("anthropic-messages"));
		assert.deepEqual(labels(passed?.messages), [["+c.pdf", "-copy.pdf: it is the same file as the one"]]);
		assert.equal(passed!.files.size, 1);
	});
	it("the newest have the room", async () => {
		const [old, middle, last] = [pdf("old.pdf", 12 * MB), pdf("middle.pdf", 9 * MB), pdf("last.pdf", 12 * MB)];
		const messages = [asked("1", old), answered("ok"), asked("2", middle), answered("ok"), asked("3", last)];
		const passed = await pass(messages, mentions(old, middle, last), passing("anthropic-messages"));
		assert.deepEqual(labels(passed?.messages), [
			["-old.pdf: newer files take the room ther"],
			...[[], ["+middle.pdf"], [], ["+last.pdf"]],
		]);
	});
});

describe("where the provider keeps the conversation (Claude Code)", () => {
	it("a file's line reads the same ever after, whatever comes later", async () => {
		const [first, second] = [pdf("d.pdf"), pdf("e.pdf")];
		const known = mentions(first, second);
		const turn1 = [asked("Look", first)];
		const turn2 = [...turn1, answered("ok"), asked("And this", second)];
		const turn3 = [...turn2, answered("ok"), asked("Thanks")];
		const sent = await Promise.all([turn1, turn2, turn3].map((turn) => pass(turn, known, passing("doppelclaude"))));
		assert.deepEqual(
			sent.map((one) => [...one!.files.values()].map(({ name }) => name)),
			[["d.pdf"], ["d.pdf", "e.pdf"], ["d.pdf", "e.pdf"]],
		);
		assert.deepEqual(sent[1]!.messages.slice(0, 1), sent[0]!.messages);
		assert.deepEqual(sent[2]!.messages.slice(0, 3), sent[1]!.messages);
	});
	it("a file read again goes again: the agent does that when it can't see it", async () => {
		const file = pdf("f.pdf");
		const messages = [asked("Look", file), answered("I can't see it"), read(file)];
		const passed = await pass(messages, mentions(file), passing("doppelclaude"));
		assert.deepEqual(labels(passed?.messages), [["+f.pdf"], [], ["+f.pdf"]]);
		assert.deepEqual(
			[...passed!.files.keys()].map((id) => id.split("-")[1]),
			["1", "2"],
		);
	});
	it("a file read over and over stops going, so an agent can't run in circles", async () => {
		const file = pdf("loop.pdf");
		const messages = Array.from({ length: 5 }, () => [answered("again"), read(file)]).flat();
		const passed = await pass(messages, mentions(), passing("doppelclaude"));
		const fates = labels(passed?.messages)!
			.flat()
			.map((label) => label.slice(0, 10));
		assert.deepEqual(fates, ["+loop.pdf", "+loop.pdf", "+loop.pdf", "-loop.pdf:", "-loop.pdf:"]);
		assert.equal(passed!.files.size, 3);
	});
	it("an old file never leaves for want of room: it is there already", async () => {
		const [old, last] = [pdf("g.pdf", 20 * MB), pdf("h.pdf", 20 * MB)];
		const messages = [asked("1", old), answered("ok"), asked("2", last)];
		const passed = await pass(messages, mentions(old, last), passing("doppelclaude"));
		assert.deepEqual(labels(passed?.messages), [["+g.pdf"], [], ["+h.pdf"]]);
	});
});
