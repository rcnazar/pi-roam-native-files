// Whose fault a failure is, and which file is to blame.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isRetryableAssistantError } from "../node_modules/@earendil-works/pi-ai/dist/utils/retry.js";
import { blamesFiles, Verdicts } from "../refusals.ts";

describe("a provider's failure", () => {
	it("is about what was sent", () => {
		for (const message of [
			'400 {"type":"error","error":{"type":"invalid_request_error","message":"messages.0.content.1.pdf.source.base64.data: The PDF specified was not valid."}}',
			"413 Payload Too Large",
			"Unsupported MIME type: video/x-msvideo",
			"Invalid 'input[2].content[1]'. This model does not support file inputs.",
			"Codex error: The 'input' parameter is not supported for this request.",
		])
			assert.equal(blamesFiles(message), true, message);
	});
	it("is about the provider's state, though a file is named", () => {
		for (const message of [
			"429 rate_limit_error: too many requests with a document",
			"529 overloaded_error",
			"401 authentication_error: invalid x-api-key",
			"You've hit your usage limit. File uploads count too.",
			"fetch failed: ECONNRESET",
			"The operation was aborted",
			"400 invalid_request_error: prompt is too long: 1000500 tokens > 1000000 maximum",
			"Your input exceeds the context window of this model.",
			"",
		])
			assert.equal(blamesFiles(message), false, message);
	});
});

describe("a refused request", () => {
	const refused = (verdicts: Verdicts, model: string, ...hashes: string[]) => verdicts.refused(model, hashes, "400");
	it("blames the files never taken before, for that model alone", () => {
		const verdicts = new Verdicts();
		verdicts.taken("a/one", ["old"]);
		refused(verdicts, "a/one", "old", "new");
		const fates = [
			["a/one", "old"],
			["a/one", "new"],
			["a/two", "new"],
		].map(([model, hash]) => verdicts.isRefused(model!, hash!));
		assert.deepEqual(fates, [false, true, false]);
	});
	it("blames all of them when each was taken before: together they may be too many", () => {
		const verdicts = new Verdicts();
		verdicts.taken("m", ["a", "b"]);
		refused(verdicts, "m", "a", "b");
		assert.deepEqual([verdicts.isRefused("m", "a"), verdicts.isRefused("m", "b")], [true, true]);
	});
	it("where a second try may pass, only the second refusal in a row counts", () => {
		const verdicts = new Verdicts();
		const fate = () => {
			verdicts.refused("m", ["a"], "not here", /not here/);
			return verdicts.isRefused("m", "a");
		};
		assert.equal(fate(), false);
		verdicts.taken("m", ["a"]);
		assert.deepEqual([fate(), fate()], [false, true]);
		const other = new Verdicts();
		other.refused("m", ["a"], "the file is corrupted", /not here/);
		assert.equal(other.isRefused("m", "a"), true, "other words are believed at once");
	});
	it("is made again: Pi's own rule finds the new words worth another try, and not the provider's", () => {
		const why = "Codex error: The 'input' parameter is not supported for this request.";
		const again = (errorMessage: string) => isRetryableAssistantError({ stopReason: "error", errorMessage } as never);
		assert.equal(again(why), false);
		for (const secondTry of [/not supported/, undefined])
			assert.equal(again(new Verdicts().refused("m", ["a"], why, secondTry)), true);
	});
});
