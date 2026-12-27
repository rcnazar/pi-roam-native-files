// The settings on the server: one value, changed in its own transaction, so two people's changes at once both hold.

import { defineFacet, invalid } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { FIRST_VALUES, MAX_RULES, SettingsKind, Values } from "./contract.ts";
import { FILE_KINDS } from "./kinds.ts";
import { messages } from "./messages.ts";
import { nativeFiles } from "./plugin.ts";
import { withRule } from "./rules.ts";

const Stored = nativeFiles.thingValue(SettingsKind, "values", { version: 1, schema: Values, empty: FIRST_VALUES });

export default defineFacet((host) => {
	thingServer(host, SettingsKind, {
		values: [Stored],
		implement: ({ thing, self }) => {
			const stored = Stored.at(self, thing);
			return {
				values: () => stored.value,
				configure: async ({ on, maxMegabytes }, ctx) => {
					await stored.update((now) => {
						now.on = on ?? now.on;
						now.maxMegabytes = maxMegabytes ?? now.maxMegabytes;
						return now;
					}, ctx);
					return null;
				},
				setRule: async ({ model, kind, on }, ctx) => {
					const named = FILE_KINDS.find((one) => one === kind);
					if (named === undefined) throw invalid("args", `native.files: no kind of file is called ${kind}`);
					await stored.update((now) => {
						const rules = withRule(now.rules, model, named, on);
						if (rules.length > MAX_RULES)
							throw invalid("args", "native.files: too many rules", {
								message: messages.message("tooManyRules"),
							});
						now.rules = rules;
						return now;
					}, ctx);
					return null;
				},
				removeRule: async ({ model }, ctx) => {
					await stored.update((now) => {
						now.rules = now.rules.filter((rule) => rule.model !== model);
						return now;
					}, ctx);
					return null;
				},
			};
		},
	});
});
