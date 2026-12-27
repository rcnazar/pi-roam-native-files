// Who takes what: a person's rules over the catalog over the families.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withRule } from "../rules.ts";
import { type ModelName, matches, type Rule, supportOf } from "../support.ts";

const taken = (name: ModelName, rules: readonly Rule[] = []) =>
	Object.entries(supportOf(name, rules))
		.filter(([, { on }]) => on)
		.map(([kind, { by }]) => `${kind}:${by}`);
const model = (provider: string, id: string, aliases?: string[]): ModelName => ({
	provider,
	model: id,
	...(aliases && { aliases }),
});

describe("the built-in table", () => {
	it("knows the four families by their direct providers", () => {
		assert.deepEqual(taken(model("anthropic", "claude-opus-5-6")), ["pdf:catalog"]);
		assert.deepEqual(taken(model("openai", "gpt-5.6-terra")), ["pdf:catalog", "office:family"]);
		assert.deepEqual(taken(model("google", "gemini-4-neon")), ["pdf:catalog", "audio:catalog", "video:catalog"]);
		assert.deepEqual(taken(model("alibaba", "qwen4-max")).includes("pdf:catalog"), true);
	});
	it("reads a Claude Code model as Anthropic's, its context mark aside", () => {
		assert.deepEqual(taken(model("doppelclaude", "claude-opus-5-6[1m]")), ["pdf:catalog"]);
	});
	it("trusts a family for a model newer than the catalog", () => {
		assert.deepEqual(taken(model("anthropic", "claude-opus-9")), ["pdf:family"]);
	});
	it("passes nothing to a model the catalog knows to take no files, whatever its family", () => {
		assert.deepEqual(taken(model("openai", "gpt-5.4-mini")), []);
	});
	it("passes nothing where nothing is known: a server of one's own, though the model has a known name", () => {
		assert.deepEqual(taken(model("my-server", "qwen4-35b-a3b")), []);
		assert.deepEqual(taken(model("constructor", "toString")), []);
	});
});

describe("a person's rules", () => {
	const mine = model("0199-id", "qwen4-omni", ["My server"]);
	it("win over the table both ways, kind by kind", () => {
		assert.deepEqual(taken(mine, [{ model: "My server/*", video: true }]), ["video:rule"]);
		const opus = model("anthropic", "claude-opus-5-6");
		assert.deepEqual(taken(opus, [{ model: "claude-*", pdf: false, audio: true }]), ["audio:rule"]);
		assert.deepEqual(taken(opus, [{ model: "claude-*", audio: true }]), ["pdf:catalog", "audio:rule"]);
	});
	it("the last that names a kind wins", () => {
		const rules = [
			{ model: "*", video: true },
			{ model: "My server/qwen4-omni", video: false },
		];
		assert.deepEqual(taken(mine, rules), []);
	});
	it("match a whole name, letter case aside, and take everything but * by the letter", () => {
		const terra = model("openai", "gpt-5.6-terra");
		assert.deepEqual(
			["gpt-5.6-terra", "GPT-5.6-*", "openai/*", "*", "gpt-5", "gpt-5x6-terra", "azure/*", "(", ""].map((pattern) =>
				matches(pattern, terra),
			),
			[true, true, true, true, false, false, false, false, false],
		);
	});
	it("a pattern goes before the rules for one model, so those still win", () => {
		const one = withRule([], "openai/gpt-6-luna", "pdf", false);
		const both = withRule(one, " openai/* ", "pdf", true);
		assert.deepEqual(both, [
			{ model: "openai/*", pdf: true },
			{ model: "openai/gpt-6-luna", pdf: false },
		]);
	});
	it("a rule left with nothing to say goes", () => {
		const rules = withRule([{ model: "a/b", pdf: true, audio: false }], "a/b", "pdf", undefined);
		assert.deepEqual(rules, [{ model: "a/b", audio: false }]);
		assert.deepEqual(withRule(rules, "a/b", "audio", undefined), []);
	});
});
