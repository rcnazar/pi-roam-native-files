// The settings on the server: one per Pi from the start, each change keeping the others.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { FIRST_VALUES, SettingsKind } from "../contract.ts";
import { nativeFiles } from "../plugin.ts";
import server from "../server.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
let k: KindServer<typeof SettingsKind>;
before(async () => {
	k = await kindServer({ name: nativeFiles.name, root, server }, SettingsKind, context);
});
after(() => k?.close());

it("starts on, without rules, and keeps what a change doesn't name", async () => {
	const ann = await k.person("Ann");
	const settings = await k.thingIn(k.pi);
	await k.holding(ann, k.pi, settings, async (ref, ctx) => {
		assert.deepEqual(ref.values!.value, FIRST_VALUES);
		await ref.setRule!({ model: "openrouter/*", kind: "pdf", on: true }, ctx);
		await ref.setRule!({ model: "openrouter/*", kind: "video", on: false }, ctx);
		await ref.configure!({ maxMegabytes: 5 }, ctx);
		const rules = [{ model: "openrouter/*", pdf: true, video: false }];
		const expected = JSON.stringify({ on: true, rules, maxMegabytes: 5 });
		await until(ref.values!, (now) => JSON.stringify(now) === expected, within("the three changes", ctx));
		await ref.removeRule!({ model: "openrouter/*" }, ctx);
		await until(ref.values!, ({ rules: now }) => now.length === 0, within("the rule gone", ctx));
		await assert.rejects(ref.setRule!({ model: "x", kind: "pictures", on: true }, ctx), /no kind of file/);
	});
});
