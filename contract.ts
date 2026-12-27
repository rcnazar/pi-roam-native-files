// The one settings thing of the plugin, seeded in Pi: whether files are passed, the person's own rules over the built-in
// table, and the largest file. Agents read it (a session's worker follows it live); people at Editor change it.

import { arr, bool, editor, int, method, obj, opt, type Static, str, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { nativeFiles } from "./plugin.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

/** A rule's pattern: `provider/model`, or a model alone, `*` for anything. */
export const Pattern = str({ min: 1, max: 200 });

/** Which kinds a rule sets for the models it matches; one left out is left to the rules before it and the table. */
export const RULE_FIELDS = { pdf: opt(bool()), office: opt(bool()), audio: opt(bool()), video: opt(bool()) };
export const RuleSchema = obj({ model: Pattern, ...RULE_FIELDS });

/** The largest file passed, in megabytes: more than 25 can't be attached, but an agent may read one. */
export const MaxMegabytes = int({ min: 1, max: 50 });
export const DEFAULT_MAX_MEGABYTES = 20;
export const MAX_RULES = 200;

export const Values = obj({ on: bool(), rules: arr(RuleSchema, { max: MAX_RULES }), maxMegabytes: MaxMegabytes });
export type Values = Static<typeof Values>;
export const FIRST_VALUES: Values = { on: true, rules: [], maxMegabytes: DEFAULT_MAX_MEGABYTES };

export const SettingsKind = nativeFiles.thing("settings", {
	version: 1,
	state: { values: Values },
	methods: {
		configure: method(obj({ on: opt(bool()), maxMegabytes: opt(MaxMegabytes) })),
		// One kind of one rule, by its pattern: on, off, or (without `on`) back to the table. A rule left empty goes.
		setRule: method(obj({ model: Pattern, kind: str({ max: 10 }), on: opt(bool()) })),
		removeRule: method(obj({ model: Pattern })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["values"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["read"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "configure", "setRule", "removeRule"],
			atLeast: editor,
		},
	},
	seed: { name: "Native files", input: {} },
});
